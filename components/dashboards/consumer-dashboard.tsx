'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  Building2,
  CircleHelp,
  ChevronRight,
  CircleAlert,
  Flame,
  Gift,
  Home,
  MapPin,
  Package,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  StickyNote,
  Tag,
  Ticket,
  Info,
  Megaphone,
  Pin,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NeighborCasesPanel } from '@/components/complaints/neighbor-cases-panel'
import { NeighborAnnouncementsPanel } from '@/components/announcements/neighbor-announcements-panel'
import { NeighborBoardPanel } from '@/components/board/neighbor-board-panel'
import type { BoardPost } from '@/lib/board'
import { VECINO_RECLAMOS } from '@/lib/features'
import { MarketplaceDetailModal } from '@/components/marketplace-detail-modal'
import { ImageUploadField } from '@/components/image-upload-field'
import { ChatWidget } from '@/components/ai/chat-widget'
import { IMAGE_RULES, CATEGORIES } from '@/lib/constants'
import type { ConsumerDashboardData, MarketplaceCondition, MarketplaceItem, Promotion, PromotionRedemptionToken } from '@/lib/types'
import { createClientUuid } from '@/lib/utils'
import { createHouseholdNeighbor, generateHouseholdTemporaryPassword } from '@/app/usuario/actions'
import DynamicMap from '@/components/map/map-view-dynamic'
import type { MapMarker } from '@/components/map/map-view'
import { PushToggle } from '@/components/pwa/push-toggle'
import { todayAR } from '@/lib/dates'

// ─── HELPERS ────────────────────────────────────────────────────────────────

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3 // metres
  const phi1 = (lat1 * Math.PI) / 180
  const phi2 = (lat2 * Math.PI) / 180
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180

  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) + Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}


async function uploadMarketplaceImage(itemId: string, file: File) {
  const response = await fetch('/api/uploads/marketplace-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemId,
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    }),
  })

  const payload = await response.json().catch(() => null)

  if (!response.ok || !payload?.uploadUrl || !payload?.objectKey || !payload?.publicUrl) {
    throw new Error(payload?.error ?? 'No pudimos preparar la imagen para subir.')
  }

  const uploadResponse = await fetch(payload.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  })

  if (!uploadResponse.ok) {
    throw new Error('No pudimos subir la imagen a S3.')
  }

  return {
    imagePath: payload.objectKey as string,
    imageUrl: payload.publicUrl as string,
  }
}

async function readJsonResponse<T>(response: Response): Promise<T | null> {
  return response.json().catch(() => null)
}

// ─── BUSINESS AVATAR (logo redondo del negocio o iniciales como fallback) ──

function BusinessAvatar({
  url,
  name,
  size = 'md',
}: {
  url: string | null
  name: string
  size?: 'sm' | 'md'
}) {
  const dims = size === 'sm' ? 'h-5 w-5 text-[8px]' : 'h-7 w-7 text-[10px]'
  if (url) {
    return (
      <span className={`inline-flex flex-shrink-0 overflow-hidden rounded-full border border-border/40 bg-secondary/30 ${dims}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={name} className="h-full w-full object-cover" />
      </span>
    )
  }
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center rounded-full border border-border/40 bg-secondary/40 font-semibold text-muted-foreground ${dims}`}
    >
      {(name || '??').slice(0, 2).toUpperCase()}
    </span>
  )
}

// ─── QR MODAL ───────────────────────────────────────────────────────────────

function QRModal({ promotion, onClose }: { promotion: Promotion; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(10,6,2,0.85)', backdropFilter: 'blur(6px)' }}>
      <div className="glass-card rounded-2xl p-8 w-full max-w-sm flex flex-col items-center relative text-center">
        <button onClick={onClose} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground transition-colors">
          <X className="w-5 h-5" />
        </button>
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'linear-gradient(135deg, #F04E23, #C73E15)' }}>
          <QrCode className="w-7 h-7 text-white" />
        </div>
        <h2 className="font-serif text-xl font-bold text-foreground mb-0.5">{promotion.businessName}</h2>
        <p className="text-muted-foreground text-sm mb-6">{promotion.title}</p>
        <div className="mb-6 flex h-52 w-52 items-center justify-center rounded-2xl border border-border/50 bg-card p-5 shadow-sm">
          <QrCode className="w-full h-full text-foreground" strokeWidth={1} />
        </div>
        <p className="text-xs text-muted-foreground mb-5">Mostra este código QR en el local para canjear el beneficio.</p>
        <button onClick={onClose} className="w-full py-3 rounded-xl text-sm font-semibold text-white btn-premium">Cerrar</button>
      </div>
    </div>
  )
}

function PromotionQrModal({
  promotion,
  token,
  loading,
  onClose,
}: {
  promotion: Promotion
  token: PromotionRedemptionToken | null
  loading: boolean
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(10,6,2,0.85)', backdropFilter: 'blur(6px)' }}>
      <div className="glass-card rounded-2xl p-8 w-full max-w-sm flex flex-col items-center relative text-center">
        <button onClick={onClose} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground transition-colors">
          <X className="w-5 h-5" />
        </button>
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'linear-gradient(135deg, #F04E23, #C73E15)' }}>
          <QrCode className="w-7 h-7 text-white" />
        </div>
        <h2 className="font-serif text-xl font-bold text-foreground mb-0.5">{promotion.businessName}</h2>
        <p className="text-muted-foreground text-sm mb-6">{promotion.title}</p>
        <div className="mb-4 flex min-h-56 w-56 items-center justify-center rounded-2xl border border-border/50 bg-card p-4 shadow-sm">
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <QrCode className="w-12 h-12 text-primary/60" strokeWidth={1.25} />
              <p className="text-xs font-medium">Preparando tu codigo...</p>
            </div>
          ) : token ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=224x224&data=${encodeURIComponent(token.qrValue)}`}
              alt={`QR de ${promotion.title}`}
              className="h-52 w-52 rounded-xl"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <QrCode className="w-12 h-12 text-primary/60" strokeWidth={1.25} />
              <p className="text-xs font-medium">No pudimos generar el QR.</p>
            </div>
          )}
        </div>
        <div className="mb-5 w-full rounded-2xl border border-border/60 bg-background/80 p-4 text-left">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Codigo unico</p>
          <p className="mt-2 text-lg font-bold tracking-[0.24em] text-foreground">{token?.token ?? '---'}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {token ? `Valido hasta ${new Date(token.expiresAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}.` : 'Vuelve a intentarlo en unos segundos.'}
          </p>
        </div>
        <p className="text-xs text-muted-foreground mb-5">Mostra este QR o el codigo al negocio. El canje queda disponible una sola vez por promocion.</p>
        <button onClick={onClose} className="w-full py-3 rounded-xl text-sm font-semibold text-white btn-premium">Cerrar</button>
      </div>
    </div>
  )
}

// ─── CREATE MARKETPLACE MODAL ────────────────────────────────────────────────

const MAX_MARKETPLACE_PHOTOS = 4

function CreateMarketplaceModal({ onClose, onSave }: {
  onClose: () => void
  onSave: (payload: { title: string; price: number; description: string; condition: MarketplaceCondition }, files: File[]) => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [condition, setCondition] = useState<MarketplaceCondition>('Buen Estado')
  const [files, setFiles] = useState<File[]>([])
  const [loading, setLoading] = useState(false)

  function addFiles(incoming: FileList | null) {
    if (!incoming) return
    const next = [...files]
    for (const f of Array.from(incoming)) {
      if (next.length >= MAX_MARKETPLACE_PHOTOS) break
      next.push(f)
    }
    setFiles(next)
  }

  function removeFile(idx: number) {
    setFiles(files.filter((_, i) => i !== idx))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try { await onSave({ title, price: Number(price), description, condition }, files); onClose() }
    finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: 'rgba(10,6,2,0.85)', backdropFilter: 'blur(6px)' }}>
      <div className="glass-card rounded-2xl p-8 w-full max-w-2xl relative max-h-[90vh] overflow-y-auto">
        <button onClick={onClose} className="absolute right-4 top-4 text-muted-foreground hover:text-foreground transition-colors"><X className="w-5 h-5" /></button>
        <h2 className="font-serif text-xl font-bold text-foreground mb-6">Nueva publicación vecinal</h2>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>Artículo</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} required placeholder="Ej: Bicicleta de paseo" className="bg-input/50 border-border/50" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Precio ($)</Label>
              <Input type="number" value={price} onChange={e => setPrice(e.target.value)} required placeholder="0" className="bg-input/50 border-border/50" />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Condición</Label>
            <select value={condition} onChange={e => setCondition(e.target.value as MarketplaceCondition)} className="w-full rounded-lg px-3 py-2 text-sm bg-input/50 border border-border/50 text-foreground">
              <option>Nuevo</option><option>Como Nuevo</option><option>Buen Estado</option><option>Usado</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Descripción</Label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} required className="w-full rounded-lg px-3 py-2 text-sm bg-input/50 border border-border/50 text-foreground placeholder:text-muted-foreground outline-none resize-none" placeholder="Detalles, zona de retiro, estado real..." />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Fotos ({files.length}/{MAX_MARKETPLACE_PHOTOS})</Label>
            <div className="grid grid-cols-4 gap-2">
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`} className="relative aspect-square overflow-hidden rounded-lg border border-border/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={URL.createObjectURL(f)} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {files.length < MAX_MARKETPLACE_PHOTOS && (
                <label className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-border/60 text-xl text-muted-foreground hover:border-primary hover:text-primary">
                  +
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => { addFiles(e.target.files); e.target.value = '' }}
                  />
                </label>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">La primera foto se usa como portada. Podés cambiarlas después desde el detalle.</p>
          </div>
          <button type="submit" className="w-full py-3 rounded-xl text-sm font-semibold text-white btn-premium mt-2" disabled={loading}>
            {loading ? 'Publicando...' : 'Publicar artículo'}
          </button>
        </form>
      </div>
    </div>
  )
}

// ─── DISCOUNT BADGE ───────────────────────────────────────────────────────────

function DiscountBadge({ discount }: { discount: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold text-white" style={{ background: 'linear-gradient(135deg, #F04E23, #C73E15)' }}>
      {discount}
    </span>
  )
}

// ─── FEATURED BUSINESS CARD (large card for horizontal scroll) ────────────────

function FeaturedBusinessCard({ promotion, isSaved, isUsed, onSaveToggle, onWantCoupon }: {
  promotion: Promotion
  isSaved: boolean
  isUsed: boolean
  onSaveToggle: (p: Promotion) => void
  onWantCoupon: (p: Promotion) => void
}) {
  const isExpired = promotion.expirationDate < todayAR()
  return (
    <div className="flex-shrink-0 w-52 rounded-2xl overflow-hidden border border-border/60 bg-card" style={{ boxShadow: '0 4px 20px rgba(0, 0, 0,0.08)' }}>
      {/* image */}
      <div className="relative h-32 bg-gradient-to-br from-secondary to-muted overflow-hidden">
        {promotion.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={promotion.imageUrl} alt={promotion.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Tag className="w-10 h-10 text-muted-foreground opacity-40" />
          </div>
        )}
        {/* overlay pill */}
        <div className="absolute top-2 left-2">
          <DiscountBadge discount={promotion.discount} />
        </div>
        {/* save heart */}
        <button
          onClick={() => onSaveToggle(promotion)}
          className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center transition-all"
          style={{ background: isSaved ? 'linear-gradient(135deg,#F04E23,#C73E15)' : 'rgba(255,255,255,0.85)' }}
        >
          <Gift className="w-3.5 h-3.5" style={{ color: isSaved ? '#fff' : '#F04E23' }} />
        </button>
      </div>

      {/* content */}
      <div className="p-3">
        <div className="flex items-center gap-1 mb-1">
          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
          <span className="text-xs text-muted-foreground">
            {(4 + (promotion.id.charCodeAt(0) % 10) / 10).toFixed(1)}
          </span>
          <span className="text-xs text-muted-foreground ml-1">· {promotion.usageCount} canjes</span>
        </div>
        <div className="flex items-center gap-1.5 leading-tight">
          <BusinessAvatar url={promotion.businessLogoUrl} name={promotion.businessName} size="sm" />
          <h3 className="font-semibold text-foreground text-sm line-clamp-1">{promotion.businessName}</h3>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{promotion.title}</p>

        <div className="flex gap-2 mt-3">
          {isExpired ? (
            <span className="flex-1 text-center py-1.5 rounded-lg text-xs font-medium text-muted-foreground bg-muted">Vencido</span>
          ) : isUsed ? (
            <span className="flex-1 text-center py-1.5 rounded-lg text-xs font-medium text-primary bg-primary/10">
              Ya usado
            </span>
          ) : (
            <>
              <button
                onClick={() => onWantCoupon(promotion)}
                className="flex-1 py-1.5 rounded-lg text-xs font-semibold text-white btn-premium"
              >
                {isSaved ? 'Lo quiero' : 'Lo quiero'}
              </button>
              <button
                onClick={() => onSaveToggle(promotion)}
                className="px-2 py-1.5 rounded-lg text-xs font-medium border border-border/60 text-muted-foreground hover:text-foreground transition-colors"
                style={isSaved ? { background: 'rgba(240, 78, 35,0.1)', color: 'var(--primary)', borderColor: 'rgba(240, 78, 35,0.3)' } : {}}
              >
                {isSaved ? '✓' : '+'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── HOT COUPON CARD (compact for "más canjeados") ───────────────────────────

function HotCouponCard({ promotion, isSaved, isUsed, onSaveToggle, onWantCoupon }: {
  promotion: Promotion
  isSaved: boolean
  isUsed: boolean
  onSaveToggle: (p: Promotion) => void
  onWantCoupon: (p: Promotion) => void
}) {
  const isExpired = promotion.expirationDate < todayAR()
  return (
    <div className="flex-shrink-0 w-44 rounded-2xl overflow-hidden border border-border/60 bg-card" style={{ boxShadow: '0 4px 20px rgba(0, 0, 0,0.08)' }}>
      <div className="relative h-24 bg-gradient-to-br from-secondary to-muted overflow-hidden">
        {promotion.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={promotion.imageUrl} alt={promotion.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Flame className="w-8 h-8 text-primary opacity-40" />
          </div>
        )}
        <div className="absolute top-1.5 left-1.5">
          <DiscountBadge discount={promotion.discount} />
        </div>
      </div>
      <div className="p-2.5">
        <div className="flex items-center gap-1.5">
          <BusinessAvatar url={promotion.businessLogoUrl} name={promotion.businessName} size="sm" />
          <p className="font-semibold text-xs text-foreground line-clamp-1">{promotion.businessName}</p>
        </div>
        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5 leading-tight">{promotion.title}</p>
        <div className="mt-2">
          {isExpired ? (
            <span className="block text-center py-1.5 rounded-lg text-xs font-medium text-muted-foreground bg-muted">Vencido</span>
          ) : isUsed ? (
            <span className="block text-center py-1.5 rounded-lg text-xs font-medium text-primary bg-primary/10">Ya usado</span>
          ) : (
            <button onClick={() => onWantCoupon(promotion)} className="w-full py-1.5 rounded-lg text-xs font-semibold text-white btn-premium">
              Lo quiero
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── BUILDING EXCLUSIVE CARD ─────────────────────────────────────────────────

function ExclusiveCard({ promotion, isSaved, isUsed, onSaveToggle, onWantCoupon }: {
  promotion: Promotion
  isSaved: boolean
  isUsed: boolean
  onSaveToggle: (p: Promotion) => void
  onWantCoupon: (p: Promotion) => void
}) {
  const isExpired = promotion.expirationDate < todayAR()
  return (
    <div className="flex-shrink-0 w-52 rounded-2xl overflow-hidden border border-primary/20 bg-card relative" style={{ boxShadow: '0 4px 24px rgba(240, 78, 35,0.12)' }}>
      <div className="absolute top-2 left-2 z-10">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold text-white" style={{ background: 'linear-gradient(135deg,#F04E23,#C73E15)' }}>
          <Sparkles className="w-3 h-3" /> Exclusivo
        </span>
      </div>
      <div className="relative h-32 bg-gradient-to-br from-secondary to-muted overflow-hidden">
        {promotion.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={promotion.imageUrl} alt={promotion.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Building2 className="w-10 h-10 text-primary opacity-30" />
          </div>
        )}
      </div>
      <div className="p-3">
        <div className="flex items-center gap-1.5">
          <BusinessAvatar url={promotion.businessLogoUrl} name={promotion.businessName} size="sm" />
          <h3 className="font-semibold text-foreground text-sm line-clamp-1">{promotion.businessName}</h3>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{promotion.title}</p>
        <DiscountBadge discount={promotion.discount} />
        <div className="flex gap-2 mt-3">
          {isExpired ? (
            <span className="flex-1 text-center py-1.5 rounded-lg text-xs font-medium text-muted-foreground bg-muted">Vencido</span>
          ) : isUsed ? (
            <span className="flex-1 text-center py-1.5 rounded-lg text-xs font-medium text-primary bg-primary/10">Ya usado</span>
          ) : (
            <button onClick={() => onWantCoupon(promotion)} className="flex-1 py-1.5 rounded-xl text-xs font-bold text-white btn-premium">
              Lo quiero
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── SECTION HEADER ──────────────────────────────────────────────────────────

function SectionTitle({ icon: Icon, title, onSeeAll }: { icon: typeof Tag; title: string; onSeeAll?: () => void }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 text-primary" />
        <h2 className="font-bold text-foreground text-base">{title}</h2>
      </div>
      {onSeeAll && (
        <button onClick={onSeeAll} className="flex items-center gap-0.5 text-xs text-primary font-medium hover:underline">
          Ver todo <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}

// ─── FULL PROMOTIONS VIEW ─────────────────────────────────────────────────────

function FullPromotionsView({ promotions, savedCoupons, usedCoupons, onSaveToggle, onWantCoupon, onBack, title }: {
  promotions: Promotion[]
  savedCoupons: string[]
  usedCoupons: string[]
  onSaveToggle: (p: Promotion) => void
  onWantCoupon: (p: Promotion) => void
  onBack: () => void
  title: string
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Todas')

  const categories = useMemo(() => {
    const s = new Set<string>(CATEGORIES)
    promotions.forEach(p => s.add(p.category))
    return ['Todas', ...Array.from(s).filter(c => c !== 'Todas')]
  }, [promotions])

  const filtered = useMemo(() => promotions.filter(p => {
    const q = search.trim().toLowerCase()
    const matchSearch = !q || p.title.toLowerCase().includes(q) || p.businessName.toLowerCase().includes(q)
    const matchCat = category === 'Todas' || p.category === category
    return matchSearch && matchCat
  }), [promotions, search, category])

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors">
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>
        <h2 className="font-bold text-foreground text-lg">{title}</h2>
      </div>

      {/* search */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Buscar promociones..." value={search} onChange={e => setSearch(e.target.value)} className="pl-10 bg-input/50 border-border/50" />
      </div>

      {/* categories */}
      <div className="flex flex-wrap gap-2 mb-6">
        {categories.map(cat => (
          <button key={cat} onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${category === cat ? 'text-white' : 'text-muted-foreground border border-border/50 hover:text-foreground'}`}
            style={category === cat ? { background: 'linear-gradient(135deg,#F04E23,#C73E15)' } : { background: 'rgba(240, 78, 35,0.05)' }}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(p => (
            <div key={p.id} className="glass-card glass-card-hover rounded-2xl overflow-hidden">
              <div className="relative h-36 bg-gradient-to-br from-secondary to-muted">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt={p.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center"><Tag className="w-10 h-10 text-muted-foreground opacity-30" /></div>
                )}
                <div className="absolute top-2 left-2"><DiscountBadge discount={p.discount} /></div>
                <button onClick={() => onSaveToggle(p)} className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center transition-all"
                  style={{ background: savedCoupons.includes(p.id) ? 'linear-gradient(135deg,#F04E23,#C73E15)' : 'rgba(255,255,255,0.85)' }}>
                  <Gift className="w-3.5 h-3.5" style={{ color: savedCoupons.includes(p.id) ? '#fff' : '#F04E23' }} />
                </button>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-1.5">
                  <BusinessAvatar url={p.businessLogoUrl} name={p.businessName} size="sm" />
                  <h3 className="font-semibold text-foreground text-sm line-clamp-1">{p.businessName}</h3>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 mb-3 line-clamp-2">{p.title}</p>
                {usedCoupons.includes(p.id) ? (
                  <span className="block w-full rounded-xl bg-primary/10 py-2.5 text-center text-xs font-bold text-primary">
                    Ya usado
                  </span>
                ) : (
                  <button onClick={() => onWantCoupon(p)} className="w-full py-2.5 rounded-xl text-xs font-bold text-white btn-premium">
                    Lo quiero
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-20 glass-card rounded-xl">
          <Gift className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
          <p className="text-foreground font-medium mb-1">No hay promociones</p>
          <p className="text-muted-foreground text-sm">Probá cambiando el filtro o la búsqueda.</p>
        </div>
      )}
    </div>
  )
}

// ─── MAIN DASHBOARD ───────────────────────────────────────────────────────────

type MainView = 'home' | 'all-promos' | 'building-promos' | 'marketplace' | 'my-coupons' | 'stores' | 'complaints' | 'household' | 'announcements' | 'board'

const MAIN_VIEW_OPTIONS: MainView[] = ['home', 'all-promos', 'building-promos', 'marketplace', 'my-coupons', 'stores', 'complaints', 'household', 'announcements', 'board']
// v2: se sumaron la Pizarra y Comunicados a la barra (2026-11). Cambiar la
// clave vuelve a mostrar el recorrido a quien ya lo habia visto.
const NEIGHBOR_TOUR_STORAGE_KEY = 'citify-neighbor-tour-v2'
const NEIGHBOR_VIEW_STORAGE_KEY = 'citify-neighbor-view-v1'
const NEIGHBOR_COUPON_FILTER_STORAGE_KEY = 'citify-neighbor-coupon-filter-v1'
const NEIGHBOR_COUPONS_SEEN_STORAGE_KEY = 'citify-neighbor-coupons-seen-v1'

const NEIGHBOR_TOUR_STEPS_DESKTOP: Array<{
  selector: string
  title: string
  description: string
}> = [
  {
    selector: '[data-tour="neighbor-nav-home"]',
    title: 'Inicio',
    description: 'Aqui ves un resumen rapido con destacados, promos y accesos directos.',
  },
  {
    selector: '[data-tour="neighbor-nav-all-promos"]',
    title: 'Beneficios',
    description: 'Explora todas las promociones disponibles y filtralas por categoria.',
  },
  {
    selector: '[data-tour="neighbor-nav-my-coupons"]',
    title: 'Mis Cupones',
    description: 'Gestiona tu billetera de cupones guardados, disponibles y ya usados.',
  },
  {
    selector: '[data-tour="neighbor-nav-board"]',
    title: 'Pizarra',
    description: 'Conta lo que te molesta del edificio, con tu nombre o anonimo. La administracion te responde ahi.',
  },
  {
    selector: '[data-tour="neighbor-nav-announcements"]',
    title: 'Comunicados',
    description: 'Los avisos de la administracion para todos los vecinos.',
  },
  {
    selector: '[data-tour="neighbor-nav-marketplace"]',
    title: 'Mercado',
    description: 'Publica o encuentra articulos dentro de tu comunidad de vecinos.',
  },
  {
    selector: '[data-tour="neighbor-nav-stores"]',
    title: 'Ubicaciones',
    description: 'Mira el mapa de locales y ubica los comercios cercanos a tu edificio.',
  },
  {
    selector: '[data-tour="neighbor-nav-household"]',
    title: 'Mi unidad',
    description: 'Gestiona tu grupo familiar y datos vinculados a tu unidad.',
  },
  {
    selector: '[data-tour="neighbor-nav-complaints"]',
    title: 'Expedientes',
    description: 'Sigue tus reportes y el estado de cada gestion con el consorcio.',
  },
]

const NEIGHBOR_TOUR_STEPS_MOBILE: Array<{
  selector: string
  title: string
  description: string
}> = [
  {
    selector: '[data-tour="neighbor-nav-home"]',
    title: 'Inicio',
    description: 'Aqui ves un resumen rapido con destacados, promos y accesos directos.',
  },
  {
    selector: '[data-tour="neighbor-nav-all-promos"]',
    title: 'Beneficios',
    description: 'Explora todas las promociones disponibles y filtralas por categoria.',
  },
  {
    selector: '[data-tour="neighbor-nav-my-coupons"]',
    title: 'Mis Cupones',
    description: 'Gestiona tu billetera de cupones guardados, disponibles y ya usados.',
  },
  {
    selector: '[data-tour="neighbor-nav-board"]',
    title: 'Pizarra',
    description: 'Conta lo que te molesta del edificio, con tu nombre o anonimo. La administracion te responde ahi.',
  },
  {
    selector: '[data-tour="neighbor-nav-announcements"]',
    title: 'Comunicados',
    description: 'Los avisos de la administracion para todos los vecinos.',
  },
  {
    selector: '[data-tour="neighbor-mobile-menu-toggle"]',
    title: 'Menu de usuario',
    description: 'En celular, abre este menu para acceder a otras secciones de tu perfil.',
  },
  {
    selector: '[data-tour="neighbor-mobile-household"]',
    title: 'Mi unidad',
    description: 'Dentro del menu, aqui puedes gestionar convivientes y datos de tu unidad.',
  },
  {
    selector: '[data-tour="neighbor-mobile-complaints"]',
    title: 'Expedientes',
    description: 'Dentro del menu, aqui ingresas y haces seguimiento de tus casos.',
  },
]

// Los reclamos viejos (Expedientes) se apagan con lib/features.ts: la Pizarra
// los reemplaza. Sin esto el recorrido señalaria un boton que no esta.
function tourStepsFor(steps: typeof NEIGHBOR_TOUR_STEPS_DESKTOP) {
  return VECINO_RECLAMOS ? steps : steps.filter((step) => !step.selector.includes('complaints'))
}

function isMainView(value: string | null): value is MainView {
  if (value === 'complaints' && !VECINO_RECLAMOS) return false
  return Boolean(value && MAIN_VIEW_OPTIONS.includes(value as MainView))
}

function HomeShortcut({
  icon: Icon,
  title,
  hint,
  onClick,
  highlight = false,
  className = '',
}: {
  icon: typeof Home
  title: string
  hint: string
  onClick: () => void
  highlight?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`glass-card flex items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-muted/40 ${className}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--citify-blush)] text-[var(--citify-terracotta-dark)]">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className={`block text-xs leading-snug ${highlight ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>
          {hint}
        </span>
      </span>
    </button>
  )
}

export function ConsumerDashboard({ initialData, boardPosts, profileId, profileName, avatarText }: {
  initialData: ConsumerDashboardData
  boardPosts: BoardPost[]
  profileId: string
  profileName: string
  avatarText: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const rawView = searchParams.get('view')
  const rawCouponFilter = searchParams.get('couponFilter')
  const urlMainView: MainView | null = isMainView(rawView) ? rawView : null
  const urlCouponFilter: 'disponibles' | 'usados' | null =
    rawCouponFilter === 'usados' ? 'usados' : rawCouponFilter === 'disponibles' ? 'disponibles' : null
  // URL es la unica fuente de verdad. No usamos localStorage como fallback
  // porque en client-side navigation a /usuario (ej. user toca su nombre en
  // el navbar -> href=/usuario sin query) el IIFE corre en el browser con
  // localStorage disponible y leeria la seccion previa (ej. 'household'),
  // mostrandole esa seccion en vez de home. Causa observable: "toco para ir
  // a mi panel y veo la seccion donde estaba parado".
  const initialMainView: MainView = urlMainView ?? 'home'
  const initialCouponFilter: 'disponibles' | 'usados' = urlCouponFilter ?? 'disponibles'
  const [mainView, setMainView] = useState<MainView>(initialMainView)
  const [qrPromotion, setQrPromotion] = useState<Promotion | null>(null)
  const [qrToken, setQrToken] = useState<PromotionRedemptionToken | null>(null)
  const [isLoadingQr, setIsLoadingQr] = useState(false)
  const [savedCoupons, setSavedCoupons] = useState<string[]>(initialData.savedPromotionIds)
  // Arranca igual en el servidor y en el navegador (todos vistos = sin badge) y
  // recien despues de montar lee localStorage: leerlo en el primer render hacia
  // que el HTML del servidor y el del navegador no coincidieran (error de
  // hidratacion de React).
  const [seenCouponIds, setSeenCouponIds] = useState<string[]>(initialData.savedPromotionIds)
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(NEIGHBOR_COUPONS_SEEN_STORAGE_KEY)
      setSeenCouponIds(stored ? (JSON.parse(stored) as string[]) : [])
    } catch {
      setSeenCouponIds([])
    }
  }, [])
  const [usedCoupons, setUsedCoupons] = useState<string[]>(initialData.usedPromotionIds)
  const [marketplaceItems, setMarketplaceItems] = useState<MarketplaceItem[]>(initialData.marketplaceItems)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [marketplaceDetailItem, setMarketplaceDetailItem] = useState<MarketplaceItem | null>(null)
  const [search, setSearch] = useState('')
  const [couponFilter, setCouponFilter] = useState<'disponibles' | 'usados'>(initialCouponFilter)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState(0)
  const [tourRect, setTourRect] = useState<DOMRect | null>(null)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [isAddingHousehold, startHouseholdTransition] = useTransition()
  const [householdMembers, setHouseholdMembers] = useState(initialData.householdMembers)
  const [householdDraft, setHouseholdDraft] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  })

  // La contraseña temporal del familiar la genera el servidor y se muestra una
  // sola vez, en este formulario. Nunca se genera en el browser ni queda una
  // constante fija en el bundle.
  async function refreshHouseholdPassword() {
    try {
      const { password } = await generateHouseholdTemporaryPassword()
      setHouseholdDraft((current) => ({ ...current, password }))
    } catch {
      // Si falla, el campo queda vacio y se puede escribir una a mano.
    }
  }

  // Se pide recien cuando el vecino abre "Mi unidad", para no gastar un
  // round-trip al servidor en cada carga del dashboard.
  useEffect(() => {
    if (mainView !== 'household' || householdDraft.password) return
    void refreshHouseholdPassword()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainView, householdDraft.password])

  const firstName = profileName.split(' ')[0]
  const buildingName = initialData.building?.name ?? 'tu consorcio'
  const openBoardCount = boardPosts.filter((p) => p.status !== 'resuelta' && !p.hidden).length
  const unreadAnnouncements = initialData.announcements.filter((a) => !a.isRead).length
  const tourSteps = useMemo(
    () => tourStepsFor(isMobileViewport ? NEIGHBOR_TOUR_STEPS_MOBILE : NEIGHBOR_TOUR_STEPS_DESKTOP),
    [isMobileViewport],
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const updateViewport = () => setIsMobileViewport(window.innerWidth < 768)
    updateViewport()
    window.addEventListener('resize', updateViewport)
    return () => window.removeEventListener('resize', updateViewport)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const alreadySeen = window.localStorage.getItem(NEIGHBOR_TOUR_STORAGE_KEY) === 'seen'
    if (alreadySeen) return
    const timer = window.setTimeout(() => {
      setTourOpen(true)
      setTourStep(0)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!tourOpen) {
      setTourRect(null)
      return
    }

    const step = tourSteps[tourStep]
    if (!step) return

    const updateRect = () => {
      const element = document.querySelector(step.selector) as HTMLElement | null
      if (!element) {
        if (isMobileViewport && (step.selector === '[data-tour="neighbor-mobile-household"]' || step.selector === '[data-tour="neighbor-mobile-complaints"]')) {
          const toggle = document.querySelector('[data-tour="neighbor-mobile-menu-toggle"]') as HTMLElement | null
          toggle?.click()
          window.setTimeout(() => {
            const retry = document.querySelector(step.selector) as HTMLElement | null
            setTourRect(retry ? retry.getBoundingClientRect() : null)
          }, 120)
          return
        }
        setTourRect(null)
        return
      }
      setTourRect(element.getBoundingClientRect())
    }

    updateRect()
    window.addEventListener('resize', updateRect)
    window.addEventListener('scroll', updateRect, true)
    return () => {
      window.removeEventListener('resize', updateRect)
      window.removeEventListener('scroll', updateRect, true)
    }
  }, [isMobileViewport, tourOpen, tourStep, tourSteps])

  function closeTour(markAsSeen = true) {
    setTourOpen(false)
    setTourRect(null)
    if (markAsSeen && typeof window !== 'undefined') {
      window.localStorage.setItem(NEIGHBOR_TOUR_STORAGE_KEY, 'seen')
    }
  }

  function goToNextTourStep() {
    if (tourStep >= tourSteps.length - 1) {
      closeTour(true)
      return
    }
    setTourStep((prev) => prev + 1)
  }

  // Refs para detectar QUE cambio entre renders: si solo cambio la URL
  // (navegacion externa, ej. link del header), la URL es la fuente de
  // verdad y reflejamos en state. Si solo cambio el state (user toco un
  // tab del bottom nav), reflejamos en la URL.
  const prevUrlMainViewRef = useRef<MainView | null>(urlMainView)
  const prevMainViewRef = useRef<MainView>(mainView)
  const prevUrlCouponFilterRef = useRef<'disponibles' | 'usados' | null>(urlCouponFilter)
  const prevCouponFilterRef = useRef<'disponibles' | 'usados'>(couponFilter)

  // URL → state: URL siempre es source-of-truth. Si urlMainView se va a
  // null (user toca "Ir a mi panel" -> /usuario sin query), reseteamos
  // a 'home'.
  useEffect(() => {
    const nextMain: MainView = urlMainView ?? 'home'
    if (nextMain !== mainView) {
      setMainView(nextMain)
    }
    if (urlCouponFilter && couponFilter !== urlCouponFilter) {
      setCouponFilter(urlCouponFilter)
    }
  }, [urlCouponFilter, urlMainView])

  // Persistir la sección activa en localStorage como fallback al refrescar
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(NEIGHBOR_VIEW_STORAGE_KEY, mainView)
  }, [mainView])

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(NEIGHBOR_COUPON_FILTER_STORAGE_KEY, couponFilter)
  }, [couponFilter])

  // Cuando entra a "Mis cupones", marcamos todos los actuales como vistos
  // para que el contador del badge "no leídos" se vacíe.
  useEffect(() => {
    if (mainView !== 'my-coupons') return
    if (typeof window === 'undefined') return
    setSeenCouponIds(savedCoupons)
    try {
      window.localStorage.setItem(NEIGHBOR_COUPONS_SEEN_STORAGE_KEY, JSON.stringify(savedCoupons))
    } catch {
      // localStorage puede estar deshabilitado, no es crítico
    }
  }, [mainView, savedCoupons])

  // Cantidad de cupones nuevos (guardados pero todavía no vistos en "Mis cupones")
  const unseenCouponsCount = useMemo(
    () => savedCoupons.filter((id) => !seenCouponIds.includes(id)).length,
    [savedCoupons, seenCouponIds],
  )

  // Sincroniza state → URL. Discrimina la fuente del cambio comparando con
  // refs:
  //  - solo cambió la URL (navegación externa): no reescribimos, el efecto
  //    URL → state (arriba) está por actualizar mainView. Si escribiéramos
  //    con el mainView viejo provocaríamos ping-pong.
  //  - cambió el state (user tocó un tab): escribimos a la URL, incluso si
  //    el urlMainView previo era distinto.
  //  - nada cambió en estas dimensiones: no hacemos nada (otros deps como
  //    pathname/router/searchParams pueden dispararlo igual).
  useEffect(() => {
    const urlMainChanged = prevUrlMainViewRef.current !== urlMainView
    const stateMainChanged = prevMainViewRef.current !== mainView
    const urlCouponChanged = prevUrlCouponFilterRef.current !== urlCouponFilter
    const stateCouponChanged = prevCouponFilterRef.current !== couponFilter
    prevUrlMainViewRef.current = urlMainView
    prevMainViewRef.current = mainView
    prevUrlCouponFilterRef.current = urlCouponFilter
    prevCouponFilterRef.current = couponFilter

    // Si la URL cambió pero el state todavía no, no escribimos: el efecto
    // URL → state está por actualizar el state en el próximo render.
    const onlyUrlChanged =
      (urlMainChanged && !stateMainChanged) ||
      (urlCouponChanged && !stateCouponChanged)
    if (onlyUrlChanged) return

    const params = new URLSearchParams(searchParams.toString())
    if (mainView === 'home') {
      params.delete('view')
    } else {
      params.set('view', mainView)
    }
    if (mainView === 'my-coupons') {
      params.set('couponFilter', couponFilter)
    } else {
      params.delete('couponFilter')
    }
    const nextQuery = params.toString()
    const currentQuery = searchParams.toString()
    if (nextQuery !== currentQuery) {
      router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false })
    }
  }, [couponFilter, mainView, pathname, router, searchParams, urlCouponFilter, urlMainView])
  const buildingId = initialData.building?.id
  const principalMembership = initialData.unitMemberships.find((membership) => membership.relationshipType === 'vecino_principal')
  const additionalHouseholdCount = householdMembers.filter((membership) => membership.relationshipType === 'vecino_adicional' && membership.active).length
  const canAddHousehold = Boolean(principalMembership) && additionalHouseholdCount < 4

  const allPromos = initialData.promotions
  const buildingPromos = useMemo(() => allPromos.filter(p => p.buildingId === buildingId), [allPromos, buildingId])
  const mostRedeemed = useMemo(() => [...allPromos].sort((a, b) => b.usageCount - a.usageCount).slice(0, 8), [allPromos])
  const featuredPromos = useMemo(() => allPromos.slice(0, 8), [allPromos])

  const filteredMarketplace = useMemo(() => marketplaceItems.filter(i => i.buildingId === buildingId), [marketplaceItems, buildingId])

  const uniqueBusinesses = useMemo(() => {
    const map = new Map<string, Promotion>()
    allPromos.forEach(p => { if (!map.has(p.businessId)) map.set(p.businessId, p) })
    return Array.from(map.values())
  }, [allPromos])

  const sortedMapBusinesses = useMemo(() => {
    let list = initialData.businesses.filter(b => b.latitude != null && b.longitude != null)
    if (initialData.building?.latitude && initialData.building?.longitude) {
      const bLat = initialData.building.latitude
      const bLng = initialData.building.longitude
      list = list.map(b => {
        const dist = calculateDistance(bLat, bLng, b.latitude!, b.longitude!)
        return { ...b, distanceToBuilding: dist }
      }).sort((a, b) => (a as any).distanceToBuilding - (b as any).distanceToBuilding)
    }
    return list
  }, [initialData.businesses, initialData.building])

  const mapMarkers: MapMarker[] = useMemo(() => {
    const markers: MapMarker[] = []
    if (initialData.building?.latitude && initialData.building?.longitude) {
      markers.push({
        id: 'building',
        lat: initialData.building.latitude,
        lng: initialData.building.longitude,
        type: 'building',
        popupContent: <div className="font-bold text-center">Tu edificio<br/><span className="text-xs font-normal">{initialData.building.name}</span></div>
      })
    }
    sortedMapBusinesses.forEach(b => {
      markers.push({
        id: b.id,
        lat: b.latitude!,
        lng: b.longitude!,
        type: 'business',
        popupContent: (
          <div className="flex flex-col gap-1 items-center min-w-[120px]">
            <span className="font-bold">{b.name}</span>
            <span className="text-xs text-muted-foreground">{b.address}</span>
            <span className="text-xs text-primary font-medium">{b.category}</span>
          </div>
        )
      })
    })
    return markers
  }, [sortedMapBusinesses, initialData.building])

  async function toggleSave(promotion: Promotion) {
    const response = await fetch('/api/consumer/saved-promotions/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promotionId: promotion.id }),
    })
    const payload = await readJsonResponse<{ error?: string; saved?: boolean }>(response)

    if (!response.ok) {
      toast.error(payload?.error ?? 'No pudimos actualizar tu billetera.')
      return
    }

    if (payload?.saved) {
      setSavedCoupons((prev) => (prev.includes(promotion.id) ? prev : [...prev, promotion.id]))
      toast.success('Cupón guardado.')
      return
    }

    setSavedCoupons((prev) => prev.filter((id) => id !== promotion.id))
    toast.success('Cupón removido de tu billetera.')
  }

  async function handleWantCoupon(promotion: Promotion) {
    if (usedCoupons.includes(promotion.id)) {
      toast.error('Esta promoción ya fue canjeada este mes.')
      return
    }

    if (!savedCoupons.includes(promotion.id)) {
      const response = await fetch('/api/consumer/saved-promotions/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promotionId: promotion.id }),
      })
      const payload = await readJsonResponse<{ error?: string; saved?: boolean }>(response)

      if (!response.ok) {
        toast.error(payload?.error ?? 'No pudimos guardar el cupón.')
        return
      }

      if (payload?.saved) {
        setSavedCoupons((prev) => (prev.includes(promotion.id) ? prev : [...prev, promotion.id]))
      }

      toast.success('Cupón guardado en tu billetera.')
    }

    setMainView('my-coupons')
    setCouponFilter('disponibles')
  }

  function closePromotionQr() {
    setQrPromotion(null)
    setQrToken(null)
    setIsLoadingQr(false)
  }

  async function handleUse(promotion: Promotion) {
    if (usedCoupons.includes(promotion.id)) {
      toast.error('Esta promoción ya fue usada.')
      return
    }

    setQrPromotion(promotion)
    setQrToken(null)
    setIsLoadingQr(true)

    const response = await fetch('/api/consumer/redemptions/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ promotionId: promotion.id }),
    })
    const payload = await readJsonResponse<{ error?: string; token?: PromotionRedemptionToken }>(response)

    setIsLoadingQr(false)

    if (!response.ok || !payload?.token) {
      toast.error(payload?.error ?? 'No se pudo generar el código del cupón.')
      closePromotionQr()
      return
    }

    setQrToken(payload.token)
  }

  useEffect(() => {
    if (!qrPromotion || !qrToken) {
      return
    }

    let active = true
    let timeoutId: number | null = null

    const checkRedemption = async () => {
      const response = await fetch('/api/consumer/redemptions/status?promotionId=' + encodeURIComponent(qrPromotion.id), {
        cache: 'no-store',
      })
      const payload = await readJsonResponse<{ error?: string; redeemed?: boolean }>(response)

      if (!active) {
        return
      }

      if (!response.ok) {
        timeoutId = window.setTimeout(checkRedemption, 2500)
        return
      }

      if (payload?.redeemed) {
        setUsedCoupons((current) => (current.includes(qrPromotion.id) ? current : [...current, qrPromotion.id]))
        setMainView('my-coupons')
        setCouponFilter('usados')
        closePromotionQr()
        toast.success('Tu cupón fue canjeado correctamente.')
        return
      }

      timeoutId = window.setTimeout(checkRedemption, 2500)
    }

    timeoutId = window.setTimeout(checkRedemption, 2000)

    return () => {
      active = false
      if (timeoutId) {
        window.clearTimeout(timeoutId)
      }
    }
  }, [qrPromotion, qrToken])

  async function createMarketplaceItem(payload: { title: string; price: number; description: string; condition: MarketplaceCondition }, files: File[]) {
    if (!initialData.building) { toast.error('No hay edificio asignado.'); return }
    const itemId = createClientUuid()
    const uploaded: { imagePath: string; imageUrl: string }[] = []
    for (const file of files.slice(0, MAX_MARKETPLACE_PHOTOS)) {
      try {
        const u = await uploadMarketplaceImage(itemId, file)
        uploaded.push(u)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Falló una subida de imagen.')
        return
      }
    }
    const imagePath = uploaded[0]?.imagePath ?? null
    const imageUrl = uploaded[0]?.imageUrl ?? null
    const extraImagePaths = uploaded.slice(1).map((u) => u.imagePath)
    const allImagePaths = uploaded.map((u) => u.imagePath)
    const allImageUrls = uploaded.map((u) => u.imageUrl)

    const response = await fetch('/api/consumer/marketplace-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: itemId,
        title: payload.title,
        price: payload.price,
        description: payload.description,
        condition: payload.condition,
        imagePath,
        extraImagePaths,
      }),
    })
    const result = await readJsonResponse<{ error?: string }>(response)

    if (!response.ok) {
      toast.error(result?.error ?? 'No pudimos crear la publicación.')
      return
    }

    setMarketplaceItems((prev) => [{ id: itemId, title: payload.title, price: payload.price, description: payload.description, condition: payload.condition, sellerId: profileId, sellerName: profileName, sellerAvatar: avatarText, sellerPhone: null, buildingId: initialData.building!.id, createdAt: new Date().toISOString(), imagePath, imageUrl, imagePaths: allImagePaths, imageUrls: allImageUrls, isActive: true }, ...prev])
    toast.success('Publicación creada.')
  }

  // ?????? Bottom nav items
  function submitHouseholdNeighbor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!principalMembership) {
      toast.error('Solo el vecino principal puede agregar familiares.')
      return
    }

    startHouseholdTransition(async () => {
      try {
        const result = await createHouseholdNeighbor({
          unitId: principalMembership.unitId,
          fullName: householdDraft.fullName,
          email: householdDraft.email,
          phone: householdDraft.phone || null,
          password: householdDraft.password,
        })
        setHouseholdMembers((prev) => {
          const nextMember = {
            ...result.membership,
            unitCode: result.membership.unitCode ?? principalMembership.unitCode,
            unitFloor: result.membership.unitFloor ?? principalMembership.unitFloor,
            buildingName: result.membership.buildingName ?? principalMembership.buildingName,
          }
          const existingIndex = prev.findIndex(
            (membership) => membership.profileId === nextMember.profileId && membership.unitId === nextMember.unitId,
          )
          if (existingIndex >= 0) {
            return prev.map((membership, index) => (index === existingIndex ? nextMember : membership))
          }
          return [...prev, nextMember]
        })
        setHouseholdDraft({ fullName: '', email: '', phone: '', password: '' })
        toast.success('Usuario agregado a tu unidad.')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Error')
      }
    })
  }

  // En el celular entran cinco: la Pizarra y Comunicados son lo que usa hoy la
  // administracion, asi que van en la barra; Mercado y Ubicaciones quedan como
  // accesos en Inicio (y en la barra en pantallas grandes).
  const primaryNav = [
    { key: 'home', label: 'Inicio', icon: Home },
    { key: 'all-promos', label: 'Beneficios', icon: Tag },
    { key: 'my-coupons', label: 'Mis Cupones', icon: Ticket },
    { key: 'board', label: 'Pizarra', icon: StickyNote },
    { key: 'announcements', label: 'Comunicados', icon: Megaphone },
  ] as const

  const desktopExtraNav = [
    { key: 'marketplace', label: 'Mercado', icon: ShoppingBag },
    { key: 'stores', label: 'Ubicaciones', icon: MapPin },
    { key: 'household', label: 'Unidad', icon: Users },
    ...(VECINO_RECLAMOS ? [{ key: 'complaints', label: 'Expedientes', icon: CircleAlert }] as const : []),
  ] as const

  return (
    <div className="min-h-screen pb-28" style={{ background: 'var(--background)' }}>

      {/* ── HERO HEADER ──────────────────────────────────────────────────── */}
      {mainView === 'home' && (
        <div className="relative overflow-hidden border-b border-border/60 bg-background px-5 pt-4 pb-4">
          {/* subtle orange glow — top right */}
          <div className="pointer-events-none absolute -top-16 -right-16 w-56 h-56 rounded-full opacity-60" style={{ background: 'radial-gradient(circle, rgba(240,78,35,0.18), transparent 70%)' }} />

          <div className="relative z-10">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
              <h1 className="text-foreground text-xl font-semibold tracking-tight leading-tight">
                Hola, {firstName} <span aria-hidden>👋</span>
              </h1>
              {initialData.building?.name && (
                <span className="inline-flex items-center gap-1 text-muted-foreground text-xs font-medium">
                  <Building2 className="w-3 h-3" />
                  {initialData.building.name}
                </span>
              )}
            </div>
            <p className="mt-1 text-muted-foreground text-xs">
              <span className="font-semibold text-primary">{allPromos.length} promos</span> disponibles
              {buildingPromos.length > 0 && <> · <span className="font-semibold text-primary">{buildingPromos.length}</span> exclusivas de tu edificio</>}
            </p>
            <div className="mt-2">
              <button
                type="button"
                onClick={() => {
                  setTourStep(0)
                  setTourOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <CircleHelp className="h-3.5 w-3.5" />
                Ver recorrido
              </button>
            </div>

            {/* Search bar */}
            <div className="mt-3 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                onFocus={() => setMainView('all-promos')}
                placeholder="Buscar promociones..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm outline-none border border-border bg-card text-foreground transition-colors focus:border-primary/40 focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
        </div>
      )}

      {/* ── CONTENT ──────────────────────────────────────────────────────── */}
      <div className="px-4 pt-5 max-w-5xl mx-auto">
        {/* Aviso para activar notificaciones: solo si todavia no las activo. */}
        {mainView === 'home' ? <PushToggle variant="banner" /> : null}

        {/* HOME VIEW */}
        {mainView === 'home' && (
          <div className="space-y-8">

            {/* Tu edificio: la pizarra y los comunicados, lo que mueve hoy la administracion */}
            <section>
              <div className="grid grid-cols-2 gap-3">
                <HomeShortcut
                  icon={StickyNote}
                  title="Pizarra"
                  hint={
                    openBoardCount === 0
                      ? 'Contá lo que te molesta'
                      : `${openBoardCount} ${openBoardCount === 1 ? 'queja sin resolver' : 'quejas sin resolver'}`
                  }
                  onClick={() => setMainView('board')}
                />
                <HomeShortcut
                  icon={Megaphone}
                  title="Comunicados"
                  hint={
                    unreadAnnouncements === 0
                      ? 'Estás al día'
                      : `${unreadAnnouncements} ${unreadAnnouncements === 1 ? 'nuevo' : 'nuevos'}`
                  }
                  highlight={unreadAnnouncements > 0}
                  onClick={() => setMainView('announcements')}
                />
                {/* En el celular, Mercado y Ubicaciones no entran en la barra de abajo */}
                <HomeShortcut
                  className="md:hidden"
                  icon={ShoppingBag}
                  title="Mercado"
                  hint="Compra y venta entre vecinos"
                  onClick={() => setMainView('marketplace')}
                />
                <HomeShortcut
                  className="md:hidden"
                  icon={MapPin}
                  title="Ubicaciones"
                  hint="Locales cerca tuyo"
                  onClick={() => setMainView('stores')}
                />
              </div>
            </section>

            {/* Locales Destacados */}
            <section>
              <SectionTitle icon={Star} title="Locales destacados" onSeeAll={() => setMainView('all-promos')} />
              <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                {featuredPromos.length === 0 ? (
                  <div className="text-muted-foreground text-sm py-4">Sin promociones disponibles aún.</div>
                ) : featuredPromos.map(p => (
                  <FeaturedBusinessCard key={p.id} promotion={p} isSaved={savedCoupons.includes(p.id)} isUsed={usedCoupons.includes(p.id)} onSaveToggle={toggleSave} onWantCoupon={handleWantCoupon} />
                ))}
              </div>
            </section>

            {/* Más canjeados */}
            {mostRedeemed.some(p => p.usageCount > 0) && (
              <section>
                <SectionTitle icon={Flame} title="Más canjeados hoy" onSeeAll={() => setMainView('all-promos')} />
                <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                  {mostRedeemed.filter(p => p.usageCount > 0).map(p => (
                    <HotCouponCard key={p.id} promotion={p} isSaved={savedCoupons.includes(p.id)} isUsed={usedCoupons.includes(p.id)} onSaveToggle={toggleSave} onWantCoupon={handleWantCoupon} />
                  ))}
                </div>
              </section>
            )}

            {/* Exclusivos del consorcio */}
            {buildingPromos.length > 0 && (
              <section>
                <SectionTitle icon={Sparkles} title={`Exclusivos de ${buildingName}`} onSeeAll={() => setMainView('building-promos')} />
                <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1" style={{ scrollbarWidth: 'none' }}>
                  {buildingPromos.map(p => (
                    <ExclusiveCard key={p.id} promotion={p} isSaved={savedCoupons.includes(p.id)} isUsed={usedCoupons.includes(p.id)} onSaveToggle={toggleSave} onWantCoupon={handleWantCoupon} />
                  ))}
                </div>
              </section>
            )}

            {/* Quick stats */}
            <section>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Activos', value: allPromos.length, icon: Tag },
                  { label: 'Guardados', value: savedCoupons.length, icon: Gift },
                  { label: 'Canjeados', value: usedCoupons.length, icon: Ticket },
                ].map(s => (
                  <div key={s.label} className="glass-card rounded-2xl p-4 text-center">
                    <s.icon className="w-5 h-5 text-primary mx-auto mb-1" />
                    <div className="text-xl font-bold text-foreground">{s.value}</div>
                    <div className="text-xs text-muted-foreground">{s.label}</div>
                  </div>
                ))}
              </div>
            </section>

          </div>
        )}

        {/* ALL PROMOTIONS */}
        {mainView === 'all-promos' && (
          <FullPromotionsView
            promotions={allPromos}
            savedCoupons={savedCoupons}
            usedCoupons={usedCoupons}
            onSaveToggle={toggleSave}
            onWantCoupon={handleWantCoupon}
            onBack={() => setMainView('home')}
            title="Todos los beneficios"
          />
        )}

        {/* BUILDING PROMOS */}
        {mainView === 'building-promos' && (
          <FullPromotionsView
            promotions={buildingPromos}
            savedCoupons={savedCoupons}
            usedCoupons={usedCoupons}
            onSaveToggle={toggleSave}
            onWantCoupon={handleWantCoupon}
            onBack={() => setMainView('home')}
            title={`Exclusivos de ${buildingName}`}
          />
        )}

        {/* MY COUPONS */}
        {mainView === 'my-coupons' && (
          <div>
            <div className="flex items-center gap-3 mb-6">
              <button onClick={() => setMainView('home')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors">
                <ArrowLeft className="w-4 h-4" /> Volver
              </button>
              <h2 className="font-bold text-foreground text-lg">Mi billetera</h2>
            </div>

            {(() => {
              const disponiblesCount = allPromos.filter(p => savedCoupons.includes(p.id) && !usedCoupons.includes(p.id)).length;
              const usadosCount = allPromos.filter(p => savedCoupons.includes(p.id) && usedCoupons.includes(p.id)).length;
              
              return (
                <div className="flex gap-2 mb-6">
                  <button
                    onClick={() => setCouponFilter('disponibles')}
                    className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                      couponFilter === 'disponibles' ? 'text-white shadow-lg' : 'text-muted-foreground border border-border/50 bg-input/20'
                    }`}
                    style={couponFilter === 'disponibles' ? { background: 'linear-gradient(135deg,#F04E23,#C73E15)' } : {}}
                  >
                    Disponibles
                    {disponiblesCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-xs ${couponFilter === 'disponibles' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground border border-border/50'}`}>
                        {disponiblesCount}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => setCouponFilter('usados')}
                    className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                      couponFilter === 'usados' ? 'text-white shadow-lg' : 'text-muted-foreground border border-border/50 bg-input/20'
                    }`}
                    style={couponFilter === 'usados' ? { background: 'linear-gradient(135deg,#F04E23,#C73E15)' } : {}}
                  >
                    Usados
                    {usadosCount > 0 && (
                      <span className={`px-1.5 py-0.5 rounded-full text-xs ${couponFilter === 'usados' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground border border-border/50'}`}>
                        {usadosCount}
                      </span>
                    )}
                  </button>
                </div>
              );
            })()}

            {allPromos.filter(p => savedCoupons.includes(p.id) && (couponFilter === 'disponibles' ? !usedCoupons.includes(p.id) : usedCoupons.includes(p.id))).length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {allPromos.filter(p => savedCoupons.includes(p.id) && (couponFilter === 'disponibles' ? !usedCoupons.includes(p.id) : usedCoupons.includes(p.id))).map(p => {
                  const isUsed = usedCoupons.includes(p.id)
                  const isExpired = p.expirationDate < todayAR()
                  return (
                    <div key={p.id} className={`glass-card rounded-2xl overflow-hidden border ${isUsed ? 'opacity-70 grayscale-[0.5]' : ''}`}>
                      <div className="relative h-28 bg-gradient-to-br from-secondary to-muted">
                        {p.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imageUrl} alt={p.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center"><Tag className="w-8 h-8 text-muted-foreground opacity-30" /></div>
                        )}
                        <div className="absolute top-2 left-2"><DiscountBadge discount={p.discount} /></div>
                        {isUsed && (
                          <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.45)' }}>
                            <div className="px-3 py-1 bg-white/10 backdrop-blur-md rounded-lg border border-white/20">
                              <span className="text-white font-bold text-xs tracking-widest uppercase">Utilizado</span>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="p-4">
                        <div className="flex items-center gap-1.5">
                          <BusinessAvatar url={p.businessLogoUrl} name={p.businessName} size="sm" />
                          <h3 className="font-semibold text-foreground text-sm line-clamp-1">{p.businessName}</h3>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 mb-3 line-clamp-2">{p.title}</p>
                        <div className="flex gap-2">
                          {!isUsed && !isExpired ? (
                            <button onClick={() => handleUse(p)} className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white btn-premium flex items-center justify-center gap-1.5 shadow-md">
                              <QrCode className="w-3.5 h-3.5" /> Ver QR
                            </button>
                          ) : isUsed ? (
                            <button onClick={() => toggleSave(p)} className="w-full py-2 rounded-xl text-xs font-medium border border-border/60 text-muted-foreground hover:text-destructive transition-colors">
                              Quitar de la billetera
                            </button>
                          ) : (
                            <div className="w-full py-2 bg-muted rounded-xl text-center text-xs font-medium text-muted-foreground">Expirado</div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="text-center py-20 glass-card rounded-2xl">
                <Gift className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <p className="text-foreground font-medium mb-1">
                  {couponFilter === 'disponibles' ? 'No tenés cupones disponibles' : 'Aún no usaste ningún cupón'}
                </p>
                <p className="text-muted-foreground text-sm mb-5">
                  {couponFilter === 'disponibles' ? 'Explorá los beneficios para guardar tus favoritos.' : 'Cuando uses un cupón, aparecerá en esta sección.'}
                </p>
                {couponFilter === 'disponibles' && (
                  <button onClick={() => setMainView('all-promos')} className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white btn-premium">
                    Explorar beneficios
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {mainView === 'household' && (
          <div>
            <div className="flex items-center gap-3 mb-6">
              <button onClick={() => setMainView('home')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors">
                <ArrowLeft className="w-4 h-4" /> Volver
              </button>
              <h2 className="font-bold text-foreground text-lg">Mi unidad</h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_0.9fr] gap-5">
              <section className="glass-card rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-4">
                  <Users className="w-4 h-4 text-primary" />
                  <h3 className="font-serif text-lg font-semibold text-foreground">Grupo familiar</h3>
                </div>
                {householdMembers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Todavia no hay usuarios asociados a tu unidad.</p>
                ) : (
                  <div className="space-y-2">
                    {householdMembers.map((member) => (
                      <div key={member.id} className="rounded-xl border border-border/40 bg-background px-4 py-3">
                        <div className="font-medium text-foreground">{member.profile?.fullName ?? 'Usuario'}</div>
                        <div className="text-xs text-muted-foreground">
                          {member.profile?.email ?? 'sin email'} · {member.relationshipType.replace('_', ' ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="glass-card rounded-2xl p-5">
                <h3 className="font-serif text-lg font-semibold text-foreground">Agregar familiar o conviviente</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  El vecino principal puede crear hasta 4 usuarios vecinos adicionales para la misma unidad.
                </p>
                {!principalMembership ? (
                  <div className="mt-4 rounded-xl border border-dashed border-border/50 p-4 text-sm text-muted-foreground">
                    Tu usuario no esta marcado como vecino principal de una unidad.
                  </div>
                ) : !canAddHousehold ? (
                  <div className="mt-4 rounded-xl border border-dashed border-border/50 p-4 text-sm text-muted-foreground">
                    Ya alcanzaste el limite de 4 vecinos adicionales.
                  </div>
                ) : (
                  <form onSubmit={submitHouseholdNeighbor} className="mt-4 space-y-3">
                    <div className="space-y-1.5">
                      <Label>Nombre completo</Label>
                      <Input value={householdDraft.fullName} onChange={(e) => setHouseholdDraft({ ...householdDraft, fullName: e.target.value })} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Email</Label>
                      <Input type="email" value={householdDraft.email} onChange={(e) => setHouseholdDraft({ ...householdDraft, email: e.target.value })} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Telefono</Label>
                      <Input value={householdDraft.phone} onChange={(e) => setHouseholdDraft({ ...householdDraft, phone: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Password temporal</Label>
                      <Input value={householdDraft.password} onChange={(e) => setHouseholdDraft({ ...householdDraft, password: e.target.value })} required />
                    </div>
                    <Button type="submit" className="w-full btn-premium" disabled={isAddingHousehold}>
                      {isAddingHousehold ? 'Creando...' : 'Crear usuario vecino'}
                    </Button>
                  </form>
                )}
              </section>
            </div>

            {initialData.buildingInformation.length > 0 ? (
              <section className="glass-card rounded-2xl p-5 mt-5">
                <div className="flex items-center gap-2 mb-4">
                  <Info className="w-4 h-4 text-primary" />
                  <h3 className="font-serif text-lg font-semibold text-foreground">Informacion del edificio</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {initialData.buildingInformation.map((item) => (
                    <article key={item.id} className="rounded-xl border border-border/40 bg-background p-4">
                      <div className="text-[11px] uppercase tracking-wide text-primary">{item.category}</div>
                      <h4 className="mt-1 font-medium text-foreground">{item.title}</h4>
                      <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{item.content}</p>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}

        {/* MARKETPLACE */}
        {mainView === 'marketplace' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <button onClick={() => setMainView('home')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors">
                  <ArrowLeft className="w-4 h-4" /> Volver
                </button>
                <h2 className="font-bold text-foreground text-lg">Mercado vecinal</h2>
              </div>
              <button onClick={() => setShowCreateModal(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white btn-premium">
                <Plus className="w-3.5 h-3.5" /> Publicar
              </button>
            </div>

            {filteredMarketplace.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredMarketplace.map(item => {
                  const totalPhotos = item.imageUrls?.length ?? (item.imageUrl ? 1 : 0)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMarketplaceDetailItem(item)}
                      className="glass-card glass-card-hover rounded-2xl overflow-hidden text-left"
                    >
                      <div className="h-36 bg-gradient-to-br from-secondary to-muted relative">
                        {item.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center"><Package className="w-10 h-10 text-muted-foreground opacity-30" /></div>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-xs font-medium bg-white/90 text-foreground">{item.condition}</span>
                        {totalPhotos > 1 && (
                          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                            +{totalPhotos - 1} fotos
                          </span>
                        )}
                      </div>
                      <div className="p-4">
                        <h3 className="font-semibold text-foreground text-sm">{item.title}</h3>
                        <p className="text-xl font-bold text-primary mt-0.5">${item.price.toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{item.description}</p>
                        <div className="flex items-center gap-2 mt-3">
                          <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold" style={{ background: 'linear-gradient(135deg,#F04E23,#C73E15)' }}>{item.sellerAvatar}</div>
                          <span className="text-xs text-muted-foreground">{item.sellerName}</span>
                          {item.sellerId === profileId && (
                            <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Tuya</span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="text-center py-20 glass-card rounded-2xl">
                <Package className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-30" />
                <p className="text-foreground font-medium mb-1">Aún no hay publicaciones</p>
                <p className="text-muted-foreground text-sm mb-5">Sé el primero en publicar en tu edificio.</p>
                <button onClick={() => setShowCreateModal(true)} className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white btn-premium">
                  Crear publicación
                </button>
              </div>
            )}
          </div>
        )}

        {/* COMPLAINTS */}
        {VECINO_RECLAMOS && mainView === 'complaints' && (
          <NeighborCasesPanel
            building={initialData.building}
            initialReasons={initialData.complaintReasons}
            initialMentionableUsers={initialData.complaintMentionableUsers}
            initialCases={initialData.complaintCases}
            initialCaseDetails={initialData.complaintCaseDetails}
          />
        )}

        {mainView === 'board' && (
          <NeighborBoardPanel
            posts={boardPosts}
            buildingName={buildingName}
            onBack={() => setMainView('home')}
            focusedId={searchParams.get('id')}
          />
        )}

        {mainView === 'announcements' && (
          <NeighborAnnouncementsPanel
            announcements={initialData.announcements}
            onBack={() => setMainView('home')}
            focusedId={searchParams.get('id')}
          />
        )}

        {/* STORES / UBICACIONES */}
        {mainView === 'stores' && (
          <div className="flex flex-col h-[calc(100vh-140px)]">
            <div className="flex items-center gap-3 mb-4 shrink-0">
              <button onClick={() => setMainView('home')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors">
                <ArrowLeft className="w-4 h-4" /> Volver
              </button>
              <h2 className="font-bold text-foreground text-lg">Mapa de Locales</h2>
            </div>
            
            <div className="flex-1 rounded-2xl overflow-hidden glass-card border flex flex-col md:flex-row relative">
              <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-border/50 bg-card overflow-y-auto z-10 relative">
                <div className="p-4 pt-5 pb-2 sticky top-0 bg-card/95 backdrop-blur-md border-b border-border/50 z-20">
                  <h3 className="font-bold text-sm text-foreground mb-1">Locales por la zona</h3>
                  <p className="text-xs text-muted-foreground">Listados por cercanía a tu edificio.</p>
                </div>
                <div className="p-2 space-y-2">
                  {sortedMapBusinesses.length > 0 ? sortedMapBusinesses.map(b => (
                    <div key={b.id} className="p-3 rounded-xl bg-muted/30 hover:bg-muted/50 transition-colors border border-transparent hover:border-primary/20 group">
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-start gap-3">
                          {b.logoUrl ? (
                            <div className="h-10 w-10 overflow-hidden rounded-full border border-border/40 bg-secondary/30">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={b.logoUrl} alt={b.name} className="h-full w-full object-cover" />
                            </div>
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border/40 bg-secondary/40 text-[11px] font-semibold text-muted-foreground">
                              {b.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                          <h4 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">{b.name}</h4>
                          <p className="text-xs text-muted-foreground mt-0.5">{b.address || 'Sin dirección específica'}</p>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between mt-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary/10 text-primary">
                          {b.category}
                        </span>
                        {(b as any).distanceToBuilding !== undefined ? (
                          <span className="text-xs font-medium text-muted-foreground">
                            {((b as any).distanceToBuilding / 1000).toFixed(1)} km
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )) : (
                    <div className="p-8 text-center text-muted-foreground text-sm">
                      Aún no hay locales con ubicación en el mapa.
                    </div>
                  )}
                </div>
              </div>
              <div className="flex-1 relative min-h-[300px] bg-muted/10 h-full z-0">
                <DynamicMap
                  center={initialData.building?.latitude && initialData.building?.longitude ? [initialData.building.latitude, initialData.building.longitude] : [-26.8306, -65.2038]}
                  zoom={initialData.building?.latitude && initialData.building?.longitude ? 14 : 12}
                  markers={mapMarkers}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── BOTTOM NAVIGATION ────────────────────────────────────────────── */}
      <nav className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-3">
        <div className="pointer-events-auto mx-auto flex w-full max-w-md items-stretch gap-1.5 rounded-[1.75rem] border border-border/60 bg-background/92 px-2 py-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.16)] backdrop-blur-xl sm:max-w-2xl sm:px-3">
          {primaryNav.map(item => {
            const isActive = mainView === item.key
            return (
              <button
                key={item.key}
                data-tour={`neighbor-nav-${item.key}`}
                onClick={() => setMainView(item.key as MainView)}
                className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-2 py-2 transition-all sm:px-3 ${
                  isActive ? 'bg-primary/10 shadow-sm' : 'hover:bg-muted/50'
                }`}
              >
                <item.icon className="h-5 w-5" style={{ color: isActive ? 'var(--primary)' : 'var(--muted-foreground)' }} />
                <span
                  className="text-center text-[10px] font-medium leading-tight"
                  style={{ color: isActive ? 'var(--primary)' : 'var(--muted-foreground)' }}
                >
                  {item.label}
                </span>
                {item.key === 'my-coupons' && unseenCouponsCount > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white" style={{ background: 'var(--primary)' }}>
                    {unseenCouponsCount}
                  </span>
                )}
              </button>
            )
          })}
          {desktopExtraNav.map(item => {
            const isActive = mainView === item.key
            return (
              <button
                key={item.key}
                data-tour={`neighbor-nav-${item.key}`}
                onClick={() => setMainView(item.key as MainView)}
                className={`relative hidden min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-2 py-2 transition-all md:flex md:px-3 ${
                  isActive ? 'bg-primary/10 shadow-sm' : 'hover:bg-muted/50'
                }`}
              >
                <item.icon className="h-5 w-5" style={{ color: isActive ? 'var(--primary)' : 'var(--muted-foreground)' }} />
                <span
                  className="text-center text-[10px] font-medium leading-tight"
                  style={{ color: isActive ? 'var(--primary)' : 'var(--muted-foreground)' }}
                >
                  {item.label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* ── MODALS ───────────────────────────────────────────────────────── */}
      {qrPromotion && <PromotionQrModal promotion={qrPromotion} token={qrToken} loading={isLoadingQr} onClose={closePromotionQr} />}
      {showCreateModal && <CreateMarketplaceModal onClose={() => setShowCreateModal(false)} onSave={createMarketplaceItem} />}
      {marketplaceDetailItem && (
        <MarketplaceDetailModal
          item={marketplaceDetailItem}
          isOwner={marketplaceDetailItem.sellerId === profileId}
          onClose={() => setMarketplaceDetailItem(null)}
          onContact={(item) => {
            if (item.sellerPhone) {
              window.open(`tel:${item.sellerPhone}`, '_self')
            } else {
              toast.error('El vecino no dejó teléfono de contacto.')
            }
          }}
          onUpdated={(updated) => {
            setMarketplaceItems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
            setMarketplaceDetailItem(updated)
          }}
          onDeleted={(id) => {
            setMarketplaceItems((prev) => prev.filter((p) => p.id !== id))
          }}
        />
      )}
      {tourOpen ? (
        <div className="fixed inset-0 z-[90]">
          <div className="absolute inset-0 bg-black/60" />
          {tourRect ? (
            <div
              className="pointer-events-none absolute rounded-2xl border-2 border-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
              style={{
                top: `${Math.max(tourRect.top - 6, 0)}px`,
                left: `${Math.max(tourRect.left - 6, 0)}px`,
                width: `${tourRect.width + 12}px`,
                height: `${tourRect.height + 12}px`,
              }}
            />
          ) : null}

          <div className="absolute inset-x-4 bottom-24 mx-auto w-full max-w-sm rounded-2xl border border-border/60 bg-background p-4 shadow-2xl sm:bottom-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
              Tour del rol vecino · Paso {tourStep + 1}/{tourSteps.length}
            </p>
            <h3 className="mt-2 text-base font-semibold text-foreground">{tourSteps[tourStep]?.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{tourSteps[tourStep]?.description}</p>
            <div className="mt-4 flex items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={() => closeTour(true)}>
                Omitir
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setTourStep((prev) => Math.max(prev - 1, 0))} disabled={tourStep === 0}>
                  Anterior
                </Button>
                <Button size="sm" className="btn-premium" onClick={goToNextTourStep}>
                  {tourStep === tourSteps.length - 1 ? 'Finalizar' : 'Siguiente'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── AI ASSISTANT ─────────────────────────────────────────────────── */}
      <ChatWidget panel="beneficios" />
    </div>
  )
}
