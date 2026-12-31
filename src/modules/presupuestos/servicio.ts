import { eq, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { Tx } from '../../db/con-usuario.ts'
import { budgets as b } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { inicioDeMes } from '../../lib/fechas.ts'
import { olvidarAvisos } from '../avisos/servicio.ts'
import type { cambiosPresupuesto, Presupuesto } from './esquema.ts'

const exigir = (filas: unknown[]) => { if (!filas.length) throw new ErrorDeUso('Ese presupuesto ya no existe.') }
/** Los mensuales y trimestrales se renuevan solos; el personalizado tiene fechas fijas. */
export async function crearPresupuesto(tx: Tx, userId: string, id: string, v: Presupuesto, hoy: string) {
  const fechas = v.period === 'custom' ? {} : { startsOn: inicioDeMes(hoy), endsOn: null }
  await tx.insert(b).values({ ...v, ...fechas, startsOn: v.period === 'custom' ? v.startsOn! : inicioDeMes(hoy), id, userId }).onConflictDoNothing({ target: b.id })
  return id
}
export async function editarPresupuesto(tx: Tx, id: string, v: z.output<typeof cambiosPresupuesto>) {
  const [antes] = await tx.select({ period: b.period }).from(b).where(eq(b.id, id))
  if (antes && antes.period !== v.period) throw new ErrorDeUso('El período no se cambia. Crea otro presupuesto.')
  exigir(await tx.update(b).set({ amount: v.amount, alertThresholds: v.alertThresholds, ...(v.period === 'custom' && { startsOn: v.startsOn!, endsOn: v.endsOn! }) }).where(eq(b.id, id)).returning({ id: b.id }))
}
export const pausarPresupuesto = async (tx: Tx, id: string, activo: boolean) => exigir(await tx.update(b).set({ isActive: activo }).where(eq(b.id, id)).returning({ id: b.id }))
export async function eliminarPresupuesto(tx: Tx, id: string) { exigir(await tx.delete(b).where(eq(b.id, id)).returning({ id: b.id })); await olvidarAvisos(tx, id) }

export type EstadoPresupuesto = {
  id: string; categoryId: string; categoria: string; importe: string; currency: string; period: 'monthly' | 'quarterly' | 'custom'; umbrales: number[]; activo: boolean
  desde: string; hasta: string; vigente: boolean; gastado: string; porPagar: string; restante: string; uso: string
}
export const listarPresupuestos = async (tx: Tx) => (await tx.execute<EstadoPresupuesto>(sql`
  select id, category_id as "categoryId", category as categoria, amount::text as importe, currency, period, alert_thresholds as umbrales, is_active as activo, from_on::text as desde, to_on::text as hasta, is_current as vigente,
    spent::text as gastado, pending::text as "porPagar", remaining::text as restante, usage::text as uso
  from budget_status order by is_active desc, is_current desc, usage desc, category`)).rows
