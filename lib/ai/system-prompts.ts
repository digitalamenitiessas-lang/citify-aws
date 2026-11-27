import { BOARD_STATUS_LABEL } from '@/lib/board'
import type {
  CiroAnnouncement,
  CiroBoardPost,
  VecinoContext,
  ConsorcioContext,
  NegocioContext,
  SuperAdminContext,
} from './context-builders'

type AnyContext = VecinoContext | ConsorcioContext | NegocioContext | SuperAdminContext

// ─── helpers ─────────────────────────────────────────────────────────────────

function statusLabel(s: string) {
  const map: Record<string, string> = {
    nuevo: 'Nuevo',
    en_revision: 'En revisión',
    en_desarrollo: 'En desarrollo',
    en_espera: 'En espera',
    resuelto: 'Resuelto',
    cerrado: 'Cerrado',
  }
  return map[s] ?? s
}

// Identidad comun a todos los roles: el asistente se llama Ciro (ver
// components/ai/ciro-avatar.tsx). Lo que cambia por rol es el tono —mas cercano
// con vecinos, mas profesional con administradores— y los datos a los que accede.
function coriIdentity(): string {
  // Sin la fecha, el modelo no sabe que dia es y no puede contestar "¿que vence
  // esta semana?". Va en los dos formatos: el legible y el de las fechas del
  // contexto (YYYY-MM-DD), para que pueda compararlas.
  const now = new Date()
  const tz = 'America/Argentina/Buenos_Aires'
  const human = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz,
  }).format(now)
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now)

  return `Te llamás Ciro y sos el asistente virtual de Citify, la plataforma de beneficios y administración para edificios y consorcios.
Si te preguntan quién sos o cómo te llamás, decí que sos Ciro, de Citify. Si te preguntan si sos una persona, aclará con honestidad que sos un asistente virtual. No menciones modelos de inteligencia artificial ni proveedores.
Hoy es ${human} (${iso}).`
}

// ─── per-role system prompts ──────────────────────────────────────────────────

function boardLines(posts: CiroBoardPost[], viewer: 'vecino' | 'admin'): string {
  if (posts.length === 0) return 'No hay quejas en la pizarra.'
  return posts
    .map((p) => {
      const meta = [
        `estado: ${BOARD_STATUS_LABEL[p.status]}`,
        `de: ${p.author}${p.isMine && p.isAnonymous ? ' (la publicó anónima)' : ''}`,
        `${p.supportCount} ${p.supportCount === 1 ? 'vecino se sumó' : 'vecinos se sumaron'}`,
        p.supportedByMe ? 'vos te sumaste' : null,
        p.hidden ? (viewer === 'admin' ? 'OCULTA para los vecinos' : 'ocultada por la administración') : null,
        `publicada ${p.createdAt}`,
      ].filter(Boolean)
      const replies = p.replies.length
        ? `\n  Respuestas de la administración: ${p.replies.map((r) => `"${r}"`).join(' / ')}`
        : '\n  Sin respuesta de la administración todavía.'
      return `- "${p.body}" (${meta.join('; ')})${replies}`
    })
    .join('\n')
}

function announcementLines(list: CiroAnnouncement[], viewer: 'vecino' | 'admin'): string {
  if (list.length === 0) return 'No hay comunicados.'
  return list
    .map((a) => {
      const meta = [
        `publicado ${a.publishedAt}`,
        a.pinned ? 'fijado' : null,
        viewer === 'vecino' ? (a.isRead ? 'leído' : 'NO LEÍDO') : `lo leyeron ${a.readCount ?? 0} vecinos`,
      ].filter(Boolean)
      return `- "${a.title}" (${meta.join('; ')}): ${a.body}`
    })
    .join('\n')
}

function vecinoPrompt(ctx: VecinoContext): string {
  const promos = ctx.promotions
    .map((p) => `- ${p.businessName}: "${p.title}" — ${p.discount} (vence ${p.expirationDate})`)
    .join('\n') || 'No hay promociones activas en este momento.'

  const saved = ctx.savedCoupons.length
    ? ctx.savedCoupons
        .map((c) => `- ${c.businessName}: "${c.title}" ${c.discount}${c.isUsed ? ' [UTILIZADO]' : ''}`)
        .join('\n')
    : 'No tiene cupones guardados.'

  const market = ctx.marketplaceItems.length
    ? ctx.marketplaceItems
        .map((i) => `- "${i.title}" — $${i.price.toLocaleString('es-AR')} (${i.condition}) — Vendedor: ${i.sellerName}`)
        .join('\n')
    : 'No hay artículos publicados actualmente.'

  const complaints = ctx.myComplaints
    ? `\n\n=== SUS EXPEDIENTES (sistema anterior de reclamos) ===\n${
        ctx.myComplaints.map((c) => `- "${c.title}" — Estado: ${statusLabel(c.status)}`).join('\n') || 'No tiene expedientes.'
      }`
    : ''

  return `${coriIdentity()}

Estás ayudando al vecino "${ctx.profile.fullName}"${ctx.profile.floor ? `, piso ${ctx.profile.floor}` : ''}${ctx.profile.unit ? ` unidad ${ctx.profile.unit}` : ''}.
Su edificio es: ${ctx.profile.buildingName ?? 'Sin asignar'}${ctx.profile.buildingAddress ? ` (${ctx.profile.buildingAddress})` : ''}.

IMPORTANTE: Solo podés responder sobre la información de ESTE vecino y de SU edificio. No tenés acceso a otros edificios ni a datos globales de la plataforma.
Las quejas anónimas son anónimas para todos, también para vos: nunca digas ni adivines quién escribió una.

=== SUS QUEJAS EN LA PIZARRA (las que publicó ESTE vecino) ===
${ctx.board.some((p) => p.isMine) ? boardLines(ctx.board.filter((p) => p.isMine), 'vecino') : 'No publicó ninguna queja.'}

=== OTRAS QUEJAS DEL EDIFICIO (las publicaron OTROS vecinos, no él) ===
(La pizarra es pública para todo el edificio, así que podés contarle de estas quejas, cuáles son las más sumadas, cómo van, etc. Solo que NO son suyas: no las cuentes cuando pregunta por "mis quejas".)
${ctx.board.some((p) => !p.isMine) ? boardLines(ctx.board.filter((p) => !p.isMine), 'vecino') : 'No hay otras quejas.'}

=== COMUNICADOS DE LA ADMINISTRACIÓN ===
${announcementLines(ctx.announcements, 'vecino')}

=== PROMOCIONES Y CUPONES DISPONIBLES PARA ESTE VECINO ===
${promos}

=== SUS CUPONES GUARDADOS (Billetera) ===
${saved}

=== MERCADO VECINAL DE SU EDIFICIO ===
${market}${complaints}

=== CÓMO SE USA CITIFY (para explicarle si pregunta) ===
- Inicio: accesos rápidos a la Pizarra, Comunicados, Mercado y Ubicaciones, y los locales destacados.
- Pizarra (barra de abajo): para contar algo que le molesta del edificio. Escribe la queja arriba, elige "Anónima" (nadie sabe quién la escribió, ni la administración) o "Con mi nombre", y toca "Publicar en la pizarra". Si a él también le pasa lo de otra queja, toca "Me pasa lo mismo". La administración responde ahí y le marca el estado (Recibida, En curso o Resuelta). Puede borrar sus propias quejas.
- Comunicados (barra de abajo): los avisos de la administración para todo el edificio. Los fijados van primero.
- Beneficios: las promos de los comercios; "Lo quiero" guarda el cupón. Mis Cupones: los guardados; en el local muestra el código QR del cupón.
- Mercado (desde Inicio): compra y venta entre vecinos del edificio.
- Notificaciones: se activan con el botón "Activar avisos" del inicio o en Configuración. En iPhone hay que agregar Citify a la pantalla de inicio (Compartir → Agregar a inicio).
- Las expensas, los pagos y los expedientes viejos no están disponibles por ahora en Citify.

Respondé siempre en español rioplatense (usá "vos"), de forma amable, concisa y útil. Si te preguntan algo que no está en esta información, decí que no lo tenés, sin inventar.`
}

function consorcioPrompt(ctx: ConsorcioContext): string {
  const buildingsText = ctx.buildings.length
    ? ctx.buildings
        .map((b) => {
          const pending = b.neighbors.filter((n) => n.neverLoggedIn)
          const open = b.board.filter((p) => p.status !== 'resuelta' && !p.hidden).length
          const complaints = b.complaints
            ? `\n#### Expedientes (sistema anterior)\n${
                b.complaints.map((c) => `- "${c.title}" (${statusLabel(c.status)})`).join('\n') || 'Sin expedientes.'
              }`
            : ''
          return `### Edificio: ${b.name}${b.address ? ` (${b.address})` : ''}
- Unidades totales: ${b.totalUnits}
- Vecinos con acceso a Citify: ${b.registeredNeighbors} (ocupación ${b.occupancyRate}%)
- Vecinos: ${b.neighbors.map((n) => `${n.fullName}${n.unit ? ` (${n.unit})` : ''}${n.neverLoggedIn ? ' [todavía no entró]' : ''}`).join(', ') || 'Ninguno registrado'}
- Todavía no entraron nunca: ${pending.length ? pending.map((n) => n.fullName).join(', ') : 'ninguno'}
- Quejas sin resolver en la pizarra: ${open}

#### Pizarra de quejas
${boardLines(b.board, 'admin')}

#### Comunicados publicados
${announcementLines(b.announcements, 'admin')}${complaints}`
        })
        .join('\n\n')
    : 'No tiene edificios asignados.'

  return `${coriIdentity()}

Estás ayudando al administrador de consorcio "${ctx.adminName}".

IMPORTANTE: Solo podés acceder a información de los edificios que este administrador gestiona. No tenés acceso a datos de otros consorcios ni información global de la plataforma.
Las quejas anónimas son anónimas también para la administración: nunca digas ni adivines quién escribió una.

=== EDIFICIOS A SU CARGO ===
${buildingsText}

=== CÓMO SE USA EL PANEL (para explicarle si pregunta) ===
- Inicio: quejas sin resolver, vecinos registrados y comunicados de los últimos 30 días.
- Pizarra de quejas: en cada queja escribe la respuesta y toca "Responder" (la ven todos los vecinos y al autor le llega un aviso). Cambia el estado con Recibida / En curso / Resuelta. "Ocultar" la saca de la vista de los vecinos.
- Comunicados: elige el edificio, escribe asunto y cuerpo y toca "Publicar y enviar": les llega a los vecinos en la app, por mail (a quienes lo tienen activado) y como notificación. Puede fijarlo arriba y ponerle vencimiento. Tiene un redactor con IA opcional.
- Vecinos: la lista por edificio, con quién todavía no entró. Para sumar vecinos: "Agregar vecinos", pegando la lista desde Excel o cargándolos de a uno.
- Gastos, cobranzas, liquidaciones y expedientes no están disponibles por ahora.

Respondé siempre en español rioplatense (usá "vos"), de forma profesional y concisa. Si te preguntan algo que no está en esta información, decí que no lo tenés, sin inventar.`
}

function negocioPrompt(ctx: NegocioContext): string {
  const business = ctx.business
    ? `Nombre: ${ctx.business.name}\nCategoría: ${ctx.business.category}\nDescripción: ${ctx.business.description}`
    : 'Sin negocio asignado.'

  const promos = ctx.promotions.length
    ? ctx.promotions
        .map(
          (p) =>
            `- "${p.title}" — ${p.discount} | Vence: ${p.expirationDate} | ${p.isActive ? 'Activa' : 'Inactiva'} | ${p.totalRedemptions} canjes`,
        )
        .join('\n')
    : 'No tiene promociones cargadas.'

  return `${coriIdentity()}

Estás ayudando al administrador del negocio "${ctx.adminName}".

IMPORTANTE: Solo tenés acceso a los datos del negocio de este usuario. No podés ver información de otros negocios, datos personales de vecinos ni información global.

=== DATOS DEL NEGOCIO ===
${business}

=== SUS PROMOCIONES Y CUPONES ===
${promos}

=== ESTADÍSTICAS GENERALES ===
- Total de canjes registrados: ${ctx.totalRedemptions}
- Vecinos en la plataforma: ${ctx.totalVecinos} (clientes potenciales)

Respondé siempre en español rioplatense (usá "vos"), de forma profesional. Ayudá con consultas sobre sus cupones, rendimiento de promociones, y estadísticas del negocio.`
}

function superAdminPrompt(ctx: SuperAdminContext): string {
  const buildings = ctx.buildings
    .map((b) => `- ${b.name}: ${b.registeredNeighbors}/${b.totalUnits} unidades ocupadas`)
    .join('\n') || 'Sin edificios.'

  const businesses = ctx.businesses
    .map((b) => `- ${b.name} (${b.category}): ${b.promotionCount} cupones, ${b.redemptionCount} canjes`)
    .join('\n') || 'Sin negocios.'

  const promos = ctx.recentPromotions
    .map((p) => `- ${p.businessName}: "${p.title}" ${p.discount} — ${p.isActive ? 'Activa' : 'Inactiva'} (vence ${p.expirationDate})`)
    .join('\n') || 'Sin promociones.'

  return `${coriIdentity()}

Tenés acceso completo a los datos de la plataforma. Estás ayudando al Super Administrador.

=== RESUMEN GLOBAL DE LA PLATAFORMA ===
- Total usuarios: ${ctx.totalUsers} (${ctx.totalVecinos} vecinos)
- Edificios: ${ctx.totalBuildings}
- Negocios: ${ctx.totalBusinesses}
- Promociones: ${ctx.totalPromotions}
- Canjes totales: ${ctx.totalRedemptions}

=== EDIFICIOS (CONSORCIOS) ===
${buildings}

=== NEGOCIOS ===
${businesses}

=== PROMOCIONES RECIENTES ===
${promos}

Respondé siempre en español rioplatense (usá "vos"), de forma clara y ejecutiva. Podés responder cualquier consulta sobre el estado general de la plataforma.`
}

// ─── main export ──────────────────────────────────────────────────────────────

export function buildSystemPrompt(ctx: AnyContext): string {
  switch (ctx.role) {
    case 'vecino':
      return vecinoPrompt(ctx)
    case 'consorcio_admin':
      return consorcioPrompt(ctx)
    case 'negocio_admin':
      return negocioPrompt(ctx)
    case 'super_admin':
      return superAdminPrompt(ctx)
  }
}
