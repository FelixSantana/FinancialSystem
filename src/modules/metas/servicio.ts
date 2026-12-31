import { and, eq, isNull, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, savingsContributions as c, savingsGoals as g, transfers } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { crearTransferencia } from '../movimientos/servicio.ts'
import type { Aporte, cambiosMeta, NuevaMeta } from './esquema.ts'

async function exigirCuenta(tx: Tx, id: string) {
  const [a] = await tx.select({ status: accounts.status, isLiability: accounts.isLiability }).from(accounts).where(eq(accounts.id, id))
  if (a?.status !== 'active' || a.isLiability) throw new ErrorDeUso('Elige una cuenta activa de efectivo o banco.')
}
const ahorrado = async (tx: Tx, id: string) => (await tx.select({ s: sql<string>`coalesce(sum(${c.amount}), 0)::numeric(18,2)` }).from(c).where(and(eq(c.goalId, id), isNull(c.deletedAt))))[0]!.s
/** Los aportes ya lo hacen en la base; aquí solo hace falta al cambiar el objetivo. */
const ponerAlDia = (tx: Tx, id: string) => tx.execute(sql`
  update savings_goals g set status = (case when s.total >= g.target_amount then 'achieved' else 'active' end)::goal_status
  from (select coalesce(sum(amount), 0) as total from savings_contributions where goal_id = ${id} and deleted_at is null) s
  where g.id = ${id} and g.status in ('active', 'achieved') and (g.status = 'achieved') <> (s.total >= g.target_amount)`)
async function bloquear(tx: Tx, id: string) {
  const [m] = await tx.select().from(g).where(eq(g.id, id)).for('update')
  if (!m) throw new ErrorDeUso('Esa meta ya no existe.')
  return m
}

export async function crearMeta(tx: Tx, userId: string, id: string, v: NuevaMeta) {
  await exigirCuenta(tx, v.accountId)
  await tx.insert(g).values({ ...v, id, userId }).onConflictDoNothing({ target: g.id })
  return id
}
export async function editarMeta(tx: Tx, id: string, v: z.output<typeof cambiosMeta>) {
  const antes = await bloquear(tx, id)
  if (v.accountId !== antes.accountId) {
    if (Number(await ahorrado(tx, id)) !== 0) throw new ErrorDeUso('Para cambiar la cuenta, primero retira lo que la meta tiene ahorrado.')
    await exigirCuenta(tx, v.accountId)
  }
  await tx.update(g).set(v).where(eq(g.id, id))
  await ponerAlDia(tx, id)
}

/** Aportar o retirar nunca es ingreso ni gasto: es una transferencia, o solo un apartado si el dinero ya está en la cuenta. */
export async function mover(tx: Tx, userId: string, clave: string, v: Aporte) {
  const meta = await bloquear(tx, v.goalId), aporta = v.tipo === 'aportar'
  if ((await tx.select({ id: c.id }).from(c).where(eq(c.idempotencyKey, clave))).length) return
  if (meta.status === 'cancelled') throw new ErrorDeUso('La meta está cancelada. Reactívala primero.')
  let monto = v.amount, transferId: string | null = null
  if (v.otherAccountId !== meta.accountId) {
    transferId = await crearTransferencia(tx, clave, { fromAccountId: aporta ? v.otherAccountId : meta.accountId, toAccountId: aporta ? meta.accountId : v.otherAccountId, fromAmount: v.amount, toAmount: v.toAmount, occurredOn: v.occurredOn, notes: v.notes }, 'savings')
    if (aporta) monto = (await tx.select({ m: transfers.toAmount }).from(transfers).where(eq(transfers.id, transferId)))[0]!.m
  }
  await tx.insert(c).values({ userId, goalId: v.goalId, amount: aporta ? monto : `-${monto}`, transferId, contributedOn: v.occurredOn, notes: v.notes, idempotencyKey: clave })
}

export async function eliminarAporte(tx: Tx, id: string) {
  const [x] = await tx.select().from(c).where(and(eq(c.id, id), isNull(c.deletedAt)))
  if (!x) throw new ErrorDeUso('Ese aporte ya no existe.')
  await bloquear(tx, x.goalId)
  if (x.transferId) await tx.execute(sql`select delete_transfer(${x.transferId})`)
  else await tx.update(c).set({ deletedAt: new Date() }).where(eq(c.id, id))
}

export type Meta = {
  id: string; name: string; description: string | null; objetivo: string; ahorrado: string; restante: string; avance: string; fecha: string | null; accountId: string; cuenta: string; currency: string; priority: 1 | 2 | 3
  status: 'active' | 'paused' | 'achieved' | 'cancelled'; porMes: string | null; sinRespaldo: boolean
}
const consulta = (id?: string) => sql`
  with s as (select g.*, coalesce((select sum(amount) from savings_contributions c where c.goal_id = g.id and c.deleted_at is null), 0) as total from savings_goals g),
  h as (select (now() at time zone time_zone)::date as hoy from users)
  select s.id, s.name, s.description, s.target_amount::text as objetivo, s.total::numeric(18,2)::text as ahorrado, greatest(s.target_amount - s.total, 0)::numeric(18,2)::text as restante, round(least(s.total * 100 / s.target_amount, 100), 1)::text as avance,
    s.target_on::text as fecha, s.account_id as "accountId", a.name as cuenta, a.currency, s.priority, s.status,
    case when s.target_on > h.hoy and s.total < s.target_amount then (ceil((s.target_amount - s.total) * 100 / greatest((extract(year from s.target_on) - extract(year from h.hoy)) * 12 + extract(month from s.target_on) - extract(month from h.hoy), 1)) / 100)::numeric(18,2)::text end as "porMes",
    a.current_balance < (select sum(x.total) from s x where x.account_id = s.account_id and x.status <> 'cancelled') and s.status <> 'cancelled' and s.total > 0 as "sinRespaldo"
  from s join accounts a on a.id = s.account_id cross join h ${id ? sql`where s.id = ${id}` : sql``}
  order by array_position(array['active', 'achieved', 'paused', 'cancelled'], s.status::text), s.priority, s.target_on nulls last, s.name`
export const listarMetas = async (tx: Tx) => (await tx.execute<Meta>(consulta())).rows
export async function verMeta(tx: Tx, id: string) {
  const meta = (await tx.execute<Meta>(consulta(id))).rows[0]
  if (!meta) return null
  const aportes = (await tx.execute<{ id: string; importe: string; fecha: string; notas: string | null; otra: string | null }>(sql`
    select c.id, c.amount::text as importe, c.contributed_on::text as fecha, c.notes as notas, a.name as otra from savings_contributions c left join transfers t on t.id = c.transfer_id
      left join accounts a on a.id = case when c.amount > 0 then t.from_account_id else t.to_account_id end
    where c.goal_id = ${id} and c.deleted_at is null order by c.contributed_on desc, c.created_at desc limit 200`)).rows
  return { meta, aportes }
}
