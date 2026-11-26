import { pgQuery } from '@/lib/db/postgres'
import { getIAdminContext } from '@/lib/auth'
import { boardAuthorLabel, type BoardPost, type BoardPostStatus } from '@/lib/board'
import { adminBuildingIds, resolveVecinoBuildingId } from '@/lib/board-access'
import { listAnnouncementsForRecipientFromPostgres } from '@/lib/db/announcements'
import { listBoardPostsForAdmin, listBoardPostsForVecino } from '@/lib/db/board'
import { listBuildingNeighbors } from '@/lib/db/iadmin-vecinos'
import { IADMIN_SECTIONS, VECINO_RECLAMOS } from '@/lib/features'
import type { Profile } from '@/lib/types'
import { todayAR } from '@/lib/dates'

function today() {
  return todayAR()
}

// ─── Vecino context ──────────────────────────────────────────────────────────

export interface CiroBoardPost {
  body: string
  status: BoardPostStatus
  /** "vos", "Vecino anónimo" o "Nombre · Unidad". */
  author: string
  isMine: boolean
  isAnonymous: boolean
  supportCount: number
  supportedByMe: boolean
  hidden: boolean
  createdAt: string
  replies: string[]
}

export interface CiroAnnouncement {
  title: string
  body: string
  pinned: boolean
  publishedAt: string
  /** Vecino: si ya lo leyo. */
  isRead?: boolean
  /** Administrador: cuantos vecinos lo leyeron. */
  readCount?: number
}

export interface VecinoContext {
  role: 'vecino'
  profile: {
    fullName: string
    floor: string | null
    unit: string | null
    buildingName: string | null
    buildingAddress: string | null
  }
  promotions: { title: string; businessName: string; discount: string; expirationDate: string; isActive: boolean }[]
  savedCoupons: { title: string; businessName: string; discount: string; isUsed: boolean }[]
  marketplaceItems: { title: string; price: number; condition: string; sellerName: string }[]
  board: CiroBoardPost[]
  announcements: CiroAnnouncement[]
  /** Solo si los reclamos viejos estan prendidos (lib/features.ts). */
  myComplaints: { title: string; status: string; createdAt: string }[] | null
}

// Lo que entra en el prompt: textos recortados y una cantidad acotada, para no
// mandar la pizarra entera a OpenRouter ni pasarse del contexto del modelo.
const BOARD_LIMIT = 30
const ANNOUNCEMENT_LIMIT = 15

function cut(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** Las sin resolver primero (es lo que mas se pregunta), y despues por fecha. */
function boardForCiro(posts: BoardPost[], viewer: 'vecino' | 'admin'): CiroBoardPost[] {
  return posts
    .slice()
    .sort((a, b) => Number(a.status === 'resuelta') - Number(b.status === 'resuelta') || b.createdAt.localeCompare(a.createdAt))
    .slice(0, BOARD_LIMIT)
    .map((p) => ({
      body: cut(p.body, 280),
      status: p.status,
      // El autor de una anonima no llega nunca (lib/db/board.ts no lo manda):
      // ni el vecino ni el administrador lo pueden saber, tampoco por Ciro.
      author: viewer === 'vecino' && p.isMine ? 'vos' : boardAuthorLabel(p),
      isMine: viewer === 'vecino' && p.isMine,
      isAnonymous: p.isAnonymous,
      supportCount: p.supportCount,
      supportedByMe: viewer === 'vecino' && p.supportedByMe,
      hidden: p.hidden,
      createdAt: p.createdAt.slice(0, 10),
      replies: p.replies.slice(-3).map((r) => cut(r.body, 220)),
    }))
}

export async function buildVecinoContext(viewer: Profile): Promise<VecinoContext | null> {
  const userId = viewer.id
  const profileResult = await pgQuery<{
    full_name: string | null
    floor: string | null
    unit: string | null
  }>(
    `select full_name, floor, unit from citify.profiles where id = $1 limit 1`,
    [userId],
  )
  const profile = profileResult.rows[0]
  if (!profile) return null

  // El mismo edificio que usa la Pizarra: el del perfil o el de su primera unidad.
  const buildingId = await resolveVecinoBuildingId(viewer)

  const [building, promotions, saved, used, marketplace, board, announcements, complaints] = await Promise.all([
    buildingId
      ? pgQuery<{ name: string; address: string | null }>(
          `select name, address from citify.buildings where id = $1 limit 1`,
          [buildingId],
        ).then((r) => r.rows[0] ?? null)
      : Promise.resolve(null),
    pgQuery<{
      title: string
      discount: string
      expiration_date: string | null
      is_active: boolean
      business_name: string | null
      building_id: string | null
    }>(
      `
        select p.title, p.discount, p.expiration_date::text as expiration_date, p.is_active,
               b.name as business_name, p.building_id
        from shared.promotions p
        left join shared.businesses b on b.id = p.business_id
        where p.is_active = true and p.expiration_date >= $1::date
        order by p.created_at desc
        limit 20
      `,
      [today()],
    ).then((r) => r.rows),
    pgQuery<{ promotion_id: string }>(
      `select promotion_id from citify.saved_promotions where profile_id = $1`,
      [userId],
    ).then((r) => r.rows.map((row: { promotion_id: string }) => row.promotion_id)),
    pgQuery<{ promotion_id: string }>(
      `select promotion_id from citify.promotion_redemptions where profile_id = $1`,
      [userId],
    ).then((r) => r.rows.map((row: { promotion_id: string }) => row.promotion_id)),
    buildingId
      ? pgQuery<{ title: string; price: string; condition: string; seller_name: string | null }>(
          `
            select m.title, m.price::text as price, m.condition, p.full_name as seller_name
            from citify.marketplace_items m
            left join citify.profiles p on p.id = m.seller_profile_id
            where m.building_id = $1 and m.is_active = true
            limit 15
          `,
          [buildingId],
        ).then((r) => r.rows)
      : Promise.resolve([]),
    buildingId ? listBoardPostsForVecino(userId, buildingId) : Promise.resolve([] as BoardPost[]),
    buildingId
      ? listAnnouncementsForRecipientFromPostgres({ profileId: userId, buildingId, limit: ANNOUNCEMENT_LIMIT })
      : Promise.resolve([]),
    VECINO_RECLAMOS && buildingId
      ? pgQuery<{ title: string; status: string; created_at: string }>(
          `
            select title, status::text as status, created_at::text as created_at
            from citify.complaint_cases
            where author_profile_id = $1
            order by created_at desc
            limit 10
          `,
          [userId],
        ).then((r) => r.rows)
      : Promise.resolve(null),
  ])

  const savedIds = new Set(saved)
  const usedIds = new Set(used)

  const filteredPromos = promotions.filter((p: any) => !p.building_id || p.building_id === buildingId)

  let savedCouponsData: Array<{ id: string; title: string; discount: string; business_name: string | null }> = []
  if (savedIds.size > 0) {
    const r = await pgQuery<{ id: string; title: string; discount: string; business_name: string | null }>(
      `
        select p.id, p.title, p.discount, b.name as business_name
        from shared.promotions p
        left join shared.businesses b on b.id = p.business_id
        where p.id = any($1::uuid[])
      `,
      [Array.from(savedIds)],
    )
    savedCouponsData = r.rows
  }

  return {
    role: 'vecino',
    profile: {
      fullName: profile.full_name ?? 'Usuario',
      floor: profile.floor,
      unit: profile.unit,
      buildingName: building?.name ?? null,
      buildingAddress: building?.address ?? null,
    },
    promotions: filteredPromos.map((p: any) => ({
      title: p.title,
      businessName: p.business_name ?? 'Negocio',
      discount: p.discount,
      expirationDate: p.expiration_date ?? '',
      isActive: p.is_active,
    })),
    savedCoupons: savedCouponsData.map((p: any) => ({
      title: p.title,
      businessName: p.business_name ?? 'Negocio',
      discount: p.discount,
      isUsed: usedIds.has(p.id),
    })),
    marketplaceItems: marketplace.map((item: any) => ({
      title: item.title,
      price: Number(item.price ?? 0),
      condition: item.condition,
      sellerName: item.seller_name ?? 'Vecino',
    })),
    board: boardForCiro(board, 'vecino'),
    announcements: announcements.map((a) => ({
      title: a.title,
      body: cut(a.body, 400),
      pinned: a.pinned,
      publishedAt: a.published_at.slice(0, 10),
      isRead: a.is_read,
    })),
    myComplaints: complaints
      ? complaints.map((c: any) => ({ title: c.title, status: c.status, createdAt: c.created_at }))
      : null,
  }
}

// ─── Consorcio Admin context ──────────────────────────────────────────────────

export interface ConsorcioContext {
  role: 'consorcio_admin'
  adminName: string
  buildings: {
    name: string
    address: string
    totalUnits: number
    registeredNeighbors: number
    occupancyRate: number
    neighbors: { fullName: string; unit: string | null; neverLoggedIn: boolean }[]
    board: CiroBoardPost[]
    announcements: CiroAnnouncement[]
    /** Solo si los reclamos viejos estan prendidos (lib/features.ts). */
    complaints: { title: string; status: string; createdAt: string }[] | null
  }[]
}

export async function buildConsorcioContext(viewer: Profile): Promise<ConsorcioContext | null> {
  const adminName = viewer.fullName || 'Administrador'

  // Los mismos edificios que la Pizarra y la pantalla Vecinos: los de las
  // administraciones del usuario (lib/board-access.ts).
  const buildingIds = (await adminBuildingIds(await getIAdminContext(viewer))) ?? []
  if (buildingIds.length === 0) {
    return { role: 'consorcio_admin', adminName, buildings: [] }
  }

  const [buildings, neighborLists, board, announcements, complaints] = await Promise.all([
    pgQuery<{ id: string; name: string; address: string | null; total_units: number | null }>(
      `select id, name, address, total_units from citify.buildings where id = any($1::uuid[]) order by name`,
      [buildingIds],
    ).then((r) => r.rows),
    Promise.all(buildingIds.map(async (id) => [id, await listBuildingNeighbors(id)] as const)),
    listBoardPostsForAdmin(buildingIds),
    pgQuery<{ building_id: string; title: string; body: string; pinned: boolean; published_at: string; read_count: number }>(
      `select a.building_id, a.title, a.body, a.pinned, a.published_at::text as published_at,
              (select count(*)::int from citify.building_announcement_reads r where r.announcement_id = a.id) as read_count
         from citify.building_announcements a
        where a.building_id = any($1::uuid[])
        order by a.published_at desc
        limit ${ANNOUNCEMENT_LIMIT * 2}`,
      [buildingIds],
    ).then((r) => r.rows),
    IADMIN_SECTIONS.reclamos
      ? pgQuery<{ title: string; status: string; building_id: string; created_at: string }>(
          `
            select title, status::text as status, building_id, created_at::text as created_at
            from citify.complaint_cases
            where building_id = any($1::uuid[])
            order by (status in ('resuelto', 'cerrado')), created_at desc
            limit 30
          `,
          [buildingIds],
        ).then((r) => r.rows)
      : Promise.resolve(null),
  ])

  const neighborsByBuilding = new Map(neighborLists)

  return {
    role: 'consorcio_admin',
    adminName,
    buildings: buildings.map((b: any) => {
      // Sin mail ni telefono: no hace falta para contestar y no se manda a OpenRouter.
      const list = neighborsByBuilding.get(b.id) ?? []
      const totalUnits = b.total_units ?? 0
      return {
        name: b.name,
        address: b.address ?? '',
        totalUnits,
        registeredNeighbors: list.length,
        occupancyRate: Math.round((list.length / Math.max(totalUnits, 1)) * 100),
        neighbors: list.map((n) => ({ fullName: n.fullName, unit: n.unitCode, neverLoggedIn: n.pendingFirstLogin })),
        board: boardForCiro(board.filter((p) => p.buildingId === b.id), 'admin'),
        announcements: announcements
          .filter((a) => a.building_id === b.id)
          .slice(0, ANNOUNCEMENT_LIMIT)
          .map((a) => ({
            title: a.title,
            body: cut(a.body, 300),
            pinned: a.pinned,
            publishedAt: a.published_at.slice(0, 10),
            readCount: a.read_count,
          })),
        complaints: complaints
          ? complaints
              .filter((c) => c.building_id === b.id)
              .map((c) => ({ title: c.title, status: c.status, createdAt: c.created_at }))
          : null,
      }
    }),
  }
}

// ─── Negocio Admin context ────────────────────────────────────────────────────

export interface NegocioContext {
  role: 'negocio_admin'
  adminName: string
  business: {
    name: string
    category: string
    description: string
  } | null
  promotions: {
    title: string
    discount: string
    expirationDate: string
    isActive: boolean
    totalRedemptions: number
  }[]
  totalRedemptions: number
  totalVecinos: number
}

export async function buildNegocioContext(userId: string): Promise<NegocioContext | null> {
  const profileResult = await pgQuery<{ full_name: string | null; business_id: string | null }>(
    `select full_name, business_id from citify.profiles where id = $1 limit 1`,
    [userId],
  )
  const profile = profileResult.rows[0]
  const businessId = profile?.business_id ?? null

  const [business, promotions, vecinoCountResult] = await Promise.all([
    businessId
      ? pgQuery<{ name: string; category: string; description: string | null }>(
          `select name, category, description from shared.businesses where id = $1 limit 1`,
          [businessId],
        ).then((r) => r.rows[0] ?? null)
      : Promise.resolve(null),
    businessId
      ? pgQuery<{
          title: string
          discount: string
          expiration_date: string | null
          is_active: boolean
          redemption_count: number
        }>(
          `
            select p.title, p.discount, p.expiration_date::text as expiration_date, p.is_active,
                   coalesce((select count(*)::int from citify.promotion_redemptions r where r.promotion_id = p.id), 0) as redemption_count
            from shared.promotions p
            where p.business_id = $1
            order by p.created_at desc
          `,
          [businessId],
        ).then((r) => r.rows)
      : Promise.resolve([]),
    pgQuery<{ c: number }>(
      `select count(*)::int as c from citify.profiles where role = 'vecino'`,
    ).then((r) => r.rows[0]?.c ?? 0),
  ])

  const mapped = promotions.map((p: any) => ({
    title: p.title,
    discount: p.discount,
    expirationDate: p.expiration_date ?? '',
    isActive: Boolean(p.is_active),
    totalRedemptions: p.redemption_count,
  }))

  return {
    role: 'negocio_admin',
    adminName: profile?.full_name ?? 'Administrador',
    business: business
      ? {
          name: business.name,
          category: business.category,
          description: business.description ?? '',
        }
      : null,
    promotions: mapped,
    totalRedemptions: mapped.reduce((sum: number, p: any) => sum + p.totalRedemptions, 0),
    totalVecinos: vecinoCountResult,
  }
}

// ─── Super Admin context ──────────────────────────────────────────────────────

export interface SuperAdminContext {
  role: 'super_admin'
  totalUsers: number
  totalVecinos: number
  totalBuildings: number
  totalBusinesses: number
  totalPromotions: number
  totalRedemptions: number
  buildings: { name: string; address: string; totalUnits: number; registeredNeighbors: number }[]
  businesses: { name: string; category: string; promotionCount: number; redemptionCount: number }[]
  recentPromotions: { title: string; businessName: string; discount: string; expirationDate: string; isActive: boolean }[]
}

export async function buildSuperAdminContext(): Promise<SuperAdminContext | null> {
  const [users, buildings, businesses, promotions, redemptionCountResult] = await Promise.all([
    pgQuery<{ role: string; building_id: string | null }>(
      `select role::text as role, building_id from citify.profiles`,
    ).then((r) => r.rows),
    pgQuery<{ id: string; name: string; address: string | null; total_units: number | null }>(
      `select id, name, address, total_units from citify.buildings order by name`,
    ).then((r) => r.rows),
    pgQuery<{ id: string; name: string; category: string }>(
      `select id, name, category from shared.businesses order by name`,
    ).then((r) => r.rows),
    pgQuery<{
      id: string
      title: string
      discount: string
      expiration_date: string | null
      is_active: boolean
      business_id: string
      business_name: string | null
      redemption_count: number
    }>(
      `
        select p.id, p.title, p.discount, p.expiration_date::text as expiration_date, p.is_active,
               p.business_id, b.name as business_name,
               coalesce((select count(*)::int from citify.promotion_redemptions r where r.promotion_id = p.id), 0) as redemption_count
        from shared.promotions p
        left join shared.businesses b on b.id = p.business_id
        order by p.created_at desc
        limit 20
      `,
    ).then((r) => r.rows),
    pgQuery<{ c: number }>(
      `select count(*)::int as c from citify.promotion_redemptions`,
    ).then((r) => r.rows[0]?.c ?? 0),
  ])

  const neighborsByBuilding = new Map<string, number>()
  for (const u of users) {
    if (u.role === 'vecino' && u.building_id) {
      neighborsByBuilding.set(u.building_id, (neighborsByBuilding.get(u.building_id) ?? 0) + 1)
    }
  }

  const businessPromoMap = new Map<string, { promos: number; redemptions: number }>()
  for (const p of promotions) {
    const current = businessPromoMap.get(p.business_id) ?? { promos: 0, redemptions: 0 }
    current.promos += 1
    current.redemptions += p.redemption_count
    businessPromoMap.set(p.business_id, current)
  }

  return {
    role: 'super_admin',
    totalUsers: users.length,
    totalVecinos: users.filter((u: any) => u.role === 'vecino').length,
    totalBuildings: buildings.length,
    totalBusinesses: businesses.length,
    totalPromotions: promotions.length,
    totalRedemptions: redemptionCountResult,
    buildings: buildings.map((b: any) => ({
      name: b.name,
      address: b.address ?? '',
      totalUnits: b.total_units ?? 0,
      registeredNeighbors: neighborsByBuilding.get(b.id) ?? 0,
    })),
    businesses: businesses.map((b: any) => {
      const stats = businessPromoMap.get(b.id) ?? { promos: 0, redemptions: 0 }
      return { name: b.name, category: b.category, promotionCount: stats.promos, redemptionCount: stats.redemptions }
    }),
    recentPromotions: promotions.slice(0, 15).map((p: any) => ({
      title: p.title,
      businessName: p.business_name ?? 'Negocio',
      discount: p.discount,
      expirationDate: p.expiration_date ?? '',
      isActive: Boolean(p.is_active),
    })),
  }
}
