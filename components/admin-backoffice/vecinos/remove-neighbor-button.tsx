'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { removeNeighborAction } from '@/app/iadmin/vecinos/actions'

/** "Dar de baja" en la lista de Vecinos: para cuando alguien se muda. */
export function RemoveNeighborButton({
  profileId,
  buildingId,
  name,
  buildingName,
  isTitular,
}: {
  profileId: string
  buildingId: string
  name: string
  buildingName: string
  /** El titular se lleva a los familiares que agrego. */
  isTitular: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  function confirm() {
    startTransition(async () => {
      const res = await removeNeighborAction({ profileId, buildingId })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setOpen(false)
      toast.success(
        res.removed.length > 1
          ? `Dados de baja: ${res.removed.join(', ')}.`
          : `${res.removed[0] ?? name} ya no forma parte de ${buildingName}.`,
      )
      router.refresh()
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
      >
        <UserMinus className="h-3.5 w-3.5" />
        Dar de baja
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Dar de baja a {name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  Deja de ver la pizarra, los comunicados y los beneficios exclusivos de {buildingName}, y no puede
                  publicar quejas.
                </p>
                {isTitular ? (
                  <p className="font-medium text-foreground">
                    Como es el titular, también se dan de baja los familiares que agregó a su unidad.
                  </p>
                ) : null}
                <p>Sus quejas y canjes anteriores quedan registrados. Si vuelve, lo podés agregar de nuevo.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                confirm()
              }}
              disabled={isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isPending ? 'Dando de baja…' : 'Dar de baja'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
