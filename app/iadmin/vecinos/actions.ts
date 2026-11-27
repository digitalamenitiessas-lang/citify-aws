'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireIAdmin } from '@/lib/auth'
import { adminCanManageBuilding } from '@/lib/board-access'
import { removeNeighborFromBuilding } from '@/lib/db/iadmin-vecinos'

// Devuelve { ok, error } en lugar de tirar: en produccion Next reemplaza el
// mensaje de un error tirado por uno generico.

const removeSchema = z.object({
  profileId: z.string().uuid(),
  buildingId: z.string().uuid(),
})

/** Dar de baja a un vecino que se mudo (y a los familiares que el agrego). */
export async function removeNeighborAction(
  input: z.input<typeof removeSchema>,
): Promise<{ ok: true; removed: string[] } | { ok: false; error: string }> {
  const parsed = removeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Pedido inválido.' }

  const { context } = await requireIAdmin({ capability: 'holders.manage' })
  if (!(await adminCanManageBuilding(context, parsed.data.buildingId))) {
    return { ok: false, error: 'Ese edificio no es de tu administración.' }
  }

  const removed = await removeNeighborFromBuilding(parsed.data.profileId, parsed.data.buildingId)
  if (!removed) return { ok: false, error: 'Esa persona ya no figura como vecina de este edificio.' }

  revalidatePath('/iadmin/vecinos')
  revalidatePath('/iadmin')
  return { ok: true, removed }
}
