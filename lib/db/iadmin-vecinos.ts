import { pgQuery, withPgClient } from '@/lib/db/postgres'

// Lista de vecinos de un edificio para la seccion Vecinos del administrador.

export interface BuildingNeighbor {
  id: string
  fullName: string
  email: string
  phone: string | null
  unitCode: string | null
  relationship: 'propietario' | 'vecino_principal' | 'vecino_adicional' | null
  /** Todavia tiene la contraseña temporal: nunca entro. */
  pendingFirstLogin: boolean
}

export async function listBuildingNeighbors(buildingId: string): Promise<BuildingNeighbor[]> {
  const res = await pgQuery<{
    id: string
    full_name: string | null
    email: string
    phone: string | null
    unit_code: string | null
    relationship_type: BuildingNeighbor['relationship']
    password_must_change: boolean | null
  }>(
    `select p.id, p.full_name, p.email, p.phone, u.code as unit_code, m.relationship_type,
            p.password_must_change
       from citify.profiles p
       left join lateral (
         select um.relationship_type, um.unit_id
           from citify.unit_profile_memberships um
          where um.profile_id = p.id and um.building_id = $1 and um.active
          order by um.is_primary desc, um.created_at
          limit 1
       ) m on true
       left join citify.iadmin_units u on u.id = m.unit_id
      where p.role = 'vecino'
        and (p.building_id = $1 or m.unit_id is not null)
      order by u.code nulls last, p.full_name`,
    [buildingId],
  )
  return res.rows.map((r) => ({
    id: r.id,
    fullName: r.full_name?.trim() || r.email,
    email: r.email,
    phone: r.phone,
    unitCode: r.unit_code,
    relationship: r.relationship_type,
    pendingFirstLogin: Boolean(r.password_must_change),
  }))
}

/** Vecinos registrados en un conjunto de edificios (para el inicio). */
export async function countBuildingNeighbors(buildingIds: string[]): Promise<number> {
  if (buildingIds.length === 0) return 0
  const res = await pgQuery<{ n: number }>(
    `select count(distinct p.id)::int as n
       from citify.profiles p
      where p.role = 'vecino'
        and (p.building_id = any($1::uuid[])
             or exists (select 1 from citify.unit_profile_memberships um
                         where um.profile_id = p.id and um.active and um.building_id = any($1::uuid[])))`,
    [buildingIds],
  )
  return res.rows[0]?.n ?? 0
}

/**
 * Da de baja a un vecino que se mudo: lo saca de sus unidades y del edificio.
 * Si era el titular de una unidad, se van con el los familiares que el mismo
 * agrego desde "Mi unidad". La cuenta sigue existiendo (y su historial: quejas
 * y canjes), pero deja de ver la pizarra, los comunicados y las promos de ese
 * edificio. Devuelve los nombres de quienes quedaron afuera, o null si la
 * persona no era vecina de ese edificio.
 */
export async function removeNeighborFromBuilding(profileId: string, buildingId: string): Promise<string[] | null> {
  return withPgClient(async (client) => {
    await client.query('begin')
    try {
      const target = await client.query<{ id: string }>(
        `select p.id
           from citify.profiles p
          where p.id = $1
            and p.role = 'vecino'
            and (p.building_id = $2
                 or exists (select 1 from citify.unit_profile_memberships um
                             where um.profile_id = p.id and um.building_id = $2 and um.active))
          for update`,
        [profileId, buildingId],
      )
      if (target.rowCount === 0) {
        await client.query('rollback')
        return null
      }

      // Familiares que agrego como titular, en las unidades donde es titular.
      const family = await client.query<{ profile_id: string }>(
        `select distinct fam.profile_id
           from citify.unit_profile_memberships tit
           join citify.unit_profile_memberships fam
             on fam.unit_id = tit.unit_id
            and fam.active
            and fam.relationship_type = 'vecino_adicional'
            and fam.created_by_profile_id = tit.profile_id
          where tit.profile_id = $1
            and tit.building_id = $2
            and tit.active
            and tit.relationship_type = 'vecino_principal'`,
        [profileId, buildingId],
      )
      const ids = [profileId, ...family.rows.map((r) => r.profile_id).filter((id) => id !== profileId)]

      const people = await client.query<{ full_name: string | null; email: string }>(
        `select full_name, email from citify.profiles where id = any($1::uuid[])
          order by (id = $2) desc, full_name`,
        [ids, profileId],
      )
      await client.query(
        `update citify.unit_profile_memberships
            set active = false
          where profile_id = any($1::uuid[]) and building_id = $2 and active`,
        [ids, buildingId],
      )
      await client.query(
        `update citify.profiles
            set building_id = null
          where id = any($1::uuid[]) and building_id = $2`,
        [ids, buildingId],
      )
      await client.query('commit')
      return people.rows.map((r) => r.full_name?.trim() || r.email)
    } catch (err) {
      await client.query('rollback')
      throw err
    }
  })
}
