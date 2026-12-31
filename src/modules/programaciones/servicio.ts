import { and, asc, count, desc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, categories, notifications, recurringRules as r, scheduledOccurrences as o, transactions as t, users } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { sumarDias, sumarMeses } from '../../lib/fechas.ts'
import { ejecutarMovimiento } from '../movimientos/servicio.ts'
import type { EstadoOcurrencia, Programacion } from './esquema.ts'
import { fechasDe } from './recurrencia.ts'

/** Se guardan las ocurrencias de un año; cada día se completa lo que falte. */
export const horizonte = (hoy: string) => sumarMeses(hoy, 12)
/** Con cuánta anticipación una ocurrencia pasa a ser un movimiento pendiente. */
export const DIAS_PENDIENTE = 7

type Regla = typeof r.$inferSelect

async function generar(tx: Tx, regla: Regla, hoy: string) {
  const fechas = regla.isActive && !regla.deletedAt ? fechasDe(regla, regla.generateFrom, horizonte(hoy)) : []
  if (fechas.length) await tx.insert(o).values(fechas.map((dueOn) => ({
    userId: regla.userId, ruleId: regla.id, dueOn, amount: regla.amount, accountId: regla.accountId, currency: regla.currency, categoryId: regla.categoryId, description: regla.description,
  }))).onConflictDoNothing({ target: [o.ruleId, o.dueOn] })
  return fechas
}

/** Convierte en pendiente lo que ya toca. Nunca lo da por pagado ni por recibido. */
async function activar(tx: Tx, hoy: string) {
  await tx.execute(sql`
    insert into transactions (user_id, account_id, currency, kind, direction, amount, status, occurred_on, description, category_id, expense_type, occurrence_id, idempotency_key)
    select o.user_id, o.account_id, o.currency, r.kind::text::transaction_kind, case r.kind when 'income' then 1 else -1 end, o.amount, 'pending', o.due_on, o.description, o.category_id,
      case r.kind when 'expense' then 'fixed'::expense_type end, o.id, gen_random_uuid()
    from scheduled_occurrences o join recurring_rules r on r.id = o.rule_id join accounts a on a.id = o.account_id and a.status = 'active'
    where o.status = 'scheduled' and r.creates_pending and o.due_on <= ${sumarDias(hoy, DIAS_PENDIENTE)}::date
    order by o.due_on on conflict do nothing`)
  await tx.update(o).set({ status: 'pending' }).where(and(eq(o.status, 'scheduled'), sql`${o.dueOn} <= ${hoy}::date`))
}

const avisar = (tx: Tx) => tx.execute(sql`select refresh_notifications()`)

/** Puesta al día, una vez por día y usuario. Repetirla no duplica nada. */
export async function sincronizar(tx: Tx, userId: string, hoy: string) {
  const [u] = await tx.select({ syncedOn: users.syncedOn }).from(users).where(eq(users.id, userId)).for('update')
  if (!u || u.syncedOn === hoy) return false
  for (const regla of await tx.select().from(r).where(and(eq(r.isActive, true), isNull(r.deletedAt)))) await generar(tx, regla, hoy)
  await activar(tx, hoy)
  await avisar(tx)
  await tx.update(users).set({ syncedOn: hoy }).where(eq(users.id, userId))
  return true
}

async function cuentaActiva(tx: Tx, id: string, kind: 'income' | 'expense') {
  const [c] = await tx.select({ type: accounts.type, currency: accounts.currency, status: accounts.status }).from(accounts).where(eq(accounts.id, id))
  if (c?.status !== 'active') throw new ErrorDeUso('Elige una cuenta activa.')
  if (c.type === 'loan' || (c.type === 'credit_card' && kind === 'income')) throw new ErrorDeUso('Elige una cuenta de efectivo o banco, o una tarjeta si es un gasto.')
  return c.currency
}
async function bloquear(tx: Tx, id: string) {
  const [regla] = await tx.select().from(r).where(and(eq(r.id, id), isNull(r.deletedAt))).for('update')
  if (!regla) throw new ErrorDeUso('Esa programación ya no existe.')
  return regla
}
const mayor = (a: string, b: string) => (a > b ? a : b)

/** `id` lo propone el formulario: repetir el envío devuelve la misma programación. */
export async function crearProgramacion(tx: Tx, userId: string, id: string, v: Programacion, hoy: string) {
  const currency = await cuentaActiva(tx, v.accountId, v.kind)
  const [regla] = await tx.insert(r).values({ ...v, id, userId, currency, generateFrom: mayor(v.startsOn, hoy) }).onConflictDoNothing({ target: r.id }).returning()
  if (regla) { await generar(tx, regla, hoy); await activar(tx, hoy) }
  return id
}

/** Quita lo programado que aún no llega. Lo que alguna vez tuvo movimiento se cancela en vez de borrarse. */
async function quitarProgramadas(tx: Tx, ruleId: string, conservar: string[] = []) {
  const vivas = and(eq(o.ruleId, ruleId), eq(o.status, 'scheduled'))
  await tx.delete(o).where(and(vivas, sql`not exists (select 1 from transactions t where t.occurrence_id = ${o.id})`))
  return () => tx.update(o).set({ status: 'cancelled' }).where(conservar.length ? and(vivas, notInArray(o.dueOn, conservar)) : vivas)
}

export async function proximaFecha(tx: Tx, regla: Regla, hoy: string) {
  const [p] = await tx.select({ dueOn: o.dueOn }).from(o).where(and(eq(o.ruleId, regla.id), eq(o.status, 'scheduled'))).orderBy(asc(o.dueOn)).limit(1)
  if (p) return p.dueOn
  const usadas = new Set((await tx.select({ dueOn: o.dueOn }).from(o).where(and(eq(o.ruleId, regla.id), sql`${o.dueOn} >= ${hoy}::date`))).map((x) => x.dueOn))
  return fechasDe(regla, hoy, sumarMeses(hoy, 12 * 31)).find((f) => !usadas.has(f)) ?? null
}

/**
 * Cambia una programación. `v.startsOn` es la próxima fecha: si no se tocó el calendario,
 * se conserva el inicio original y su día. Lo ejecutado, omitido o cancelado nunca cambia.
 */
export async function editarProgramacion(tx: Tx, id: string, { kind, ...v }: Programacion, incluirPendientes: boolean, hoy: string) {
  const regla = await bloquear(tx, id), currency = await cuentaActiva(tx, v.accountId, kind), proxima = await proximaFecha(tx, regla, hoy)
  if (kind !== regla.kind) throw new ErrorDeUso('Una programación de gasto no puede pasar a ingreso, ni al revés. Crea otra.')
  const igual = v.startsOn === proxima && v.intervalCount === regla.intervalCount && v.intervalUnit === regla.intervalUnit && (v.anchorDay === 31) === (regla.anchorDay === 31)
  if (!igual && v.startsOn < hoy) throw new ErrorDeUso('La próxima fecha debe ser hoy o posterior.')
  const calendario = igual ? { startsOn: regla.startsOn, anchorDay: regla.anchorDay } : { startsOn: v.startsOn, anchorDay: v.anchorDay }
  const [nueva] = await tx.update(r).set({ ...v, ...calendario, currency, generateFrom: v.startsOn }).where(eq(r.id, id)).returning()
  const conservadas = regla.isActive ? fechasDe(nueva!, nueva!.generateFrom, horizonte(hoy)) : []
  const cancelarResto = await quitarProgramadas(tx, id, conservadas)
  await cancelarResto()
  const datos = { amount: v.amount, accountId: v.accountId, currency, categoryId: v.categoryId, description: v.description }
  await tx.update(o).set(datos).where(and(eq(o.ruleId, id), eq(o.status, 'scheduled')))
  if (incluirPendientes) {
    const pendientes = tx.select({ id: o.id }).from(o).where(and(eq(o.ruleId, id), eq(o.status, 'pending')))
    await tx.update(t).set(datos).where(and(inArray(t.occurrenceId, pendientes), eq(t.status, 'pending'), isNull(t.deletedAt)))
    await tx.update(o).set(datos).where(and(eq(o.ruleId, id), eq(o.status, 'pending')))
  }
  await generar(tx, nueva!, hoy)
  await activar(tx, hoy)
}

/** Al reanudar se genera desde hoy: lo que habría tocado durante la pausa no aparece como deuda. */
export async function pausarProgramacion(tx: Tx, id: string, activa: boolean, hoy: string) {
  const regla = await bloquear(tx, id)
  if (regla.isActive === activa) return
  if (activa) await cuentaActiva(tx, regla.accountId, regla.kind)
  const [nueva] = await tx.update(r).set({ isActive: activa, ...(activa && { generateFrom: mayor(regla.startsOn, hoy) }) }).where(eq(r.id, id)).returning()
  if (activa) { await generar(tx, nueva!, hoy); await activar(tx, hoy) } else await (await quitarProgramadas(tx, id))()
}

/** Los movimientos ya registrados se conservan siempre. Los pendientes, según se elija. */
export async function eliminarProgramacion(tx: Tx, id: string, conPendientes: boolean) {
  await bloquear(tx, id)
  await (await quitarProgramadas(tx, id))()
  if (conPendientes) {
    const pendientes = (await tx.select({ id: o.id }).from(o).where(and(eq(o.ruleId, id), eq(o.status, 'pending')))).map((x) => x.id)
    if (pendientes.length) {
      await tx.update(t).set({ deletedAt: new Date() }).where(and(inArray(t.occurrenceId, pendientes), isNull(t.deletedAt)))
      await tx.update(o).set({ status: 'cancelled' }).where(inArray(o.id, pendientes))
    }
  }
  await tx.update(r).set({ deletedAt: new Date(), isActive: false }).where(eq(r.id, id))
}

async function bloquearOcurrencia(tx: Tx, id: string) {
  const [x] = await tx.select().from(o).where(eq(o.id, id)).for('update')
  if (!x) throw new ErrorDeUso('Ese compromiso ya no existe. Recarga la página.')
  const [mov] = await tx.select({ id: t.id, status: t.status }).from(t).where(and(eq(t.occurrenceId, id), isNull(t.deletedAt)))
  const [regla] = await tx.select({ kind: r.kind, isVariableAmount: r.isVariableAmount }).from(r).where(eq(r.id, x.ruleId))
  return { ...x, mov, regla: regla! }
}

/** Registra que de verdad se pagó o se cobró. Repetirlo no crea otro movimiento. */
export async function confirmarOcurrencia(tx: Tx, id: string, fecha: string, importe: string | null) {
  const x = await bloquearOcurrencia(tx, id)
  if (x.status === 'executed') return
  if (x.status === 'skipped' || x.status === 'cancelled') throw new ErrorDeUso('Está omitido o cancelado. Reactívalo primero.')
  if (x.mov) return ejecutarMovimiento(tx, x.mov.id, fecha, importe)
  if (x.regla.isVariableAmount && !importe) throw new ErrorDeUso('Escribe el importe real.')
  await tx.insert(t).values({
    userId: x.userId, accountId: x.accountId, currency: x.currency, kind: x.regla.kind, direction: x.regla.kind === 'income' ? 1 : -1, amount: importe ?? x.amount, status: 'completed', occurredOn: fecha,
    description: x.description, categoryId: x.categoryId, expenseType: x.regla.kind === 'expense' ? 'fixed' : null, occurrenceId: x.id, idempotencyKey: crypto.randomUUID(),
  })
}

export async function omitirOcurrencia(tx: Tx, id: string) {
  const x = await bloquearOcurrencia(tx, id)
  if (x.status === 'executed') throw new ErrorDeUso('Ya se ejecutó. Si fue un error, elimina el movimiento.')
  if (x.mov) await tx.update(t).set({ deletedAt: new Date() }).where(eq(t.id, x.mov.id))
  await tx.update(o).set({ status: 'skipped' }).where(eq(o.id, id))
}

export async function reactivarOcurrencia(tx: Tx, id: string, hoy: string) {
  const x = await bloquearOcurrencia(tx, id)
  if (x.status !== 'skipped' && x.status !== 'cancelled') return
  // Vuelve a estar por resolver: su aviso puede salir otra vez.
  await tx.delete(notifications).where(eq(notifications.entityId, id))
  if (x.mov) await tx.update(t).set({ status: 'pending' }).where(eq(t.id, x.mov.id))
  else { await tx.update(o).set({ status: 'scheduled' }).where(eq(o.id, id)); await activar(tx, hoy) }
}

export async function listarProgramaciones(tx: Tx) {
  return tx.select({
    id: r.id, kind: r.kind, description: r.description, amount: r.amount, currency: r.currency, isVariableAmount: r.isVariableAmount, frequency: r.frequency, intervalCount: r.intervalCount, intervalUnit: r.intervalUnit,
    anchorDay: r.anchorDay, isActive: r.isActive, cuenta: accounts.name, cuentaActiva: sql<boolean>`${accounts.status} = 'active'`, categoria: categories.name,
    proxima: sql<string | null>`(select min(x.due_on)::text from scheduled_occurrences x where x.rule_id = ${r.id} and x.status in ('scheduled', 'pending'))`,
  }).from(r).innerJoin(accounts, eq(accounts.id, r.accountId)).leftJoin(categories, eq(categories.id, r.categoryId)).where(isNull(r.deletedAt))
    .orderBy(desc(r.isActive), sql`(select min(x.due_on) from scheduled_occurrences x where x.rule_id = ${r.id} and x.status in ('scheduled', 'pending')) nulls last`, asc(r.description))
}

export async function verProgramacion(tx: Tx, id: string, hoy: string) {
  const [regla] = await tx.select().from(r).where(eq(r.id, id))
  if (!regla) return null
  const ver = (estados: EstadoOcurrencia[], orden: 'asc' | 'desc', n: number) => tx.select({
    id: o.id, dueOn: o.dueOn, status: o.status, currency: o.currency, amount: sql<string>`coalesce(${t.amount}, ${o.amount})`, fecha: t.occurredOn, movimiento: t.id,
  }).from(o).leftJoin(t, and(eq(t.occurrenceId, o.id), isNull(t.deletedAt))).where(and(eq(o.ruleId, id), inArray(o.status, estados))).orderBy(orden === 'asc' ? asc(o.dueOn) : desc(o.dueOn)).limit(n)
  const [p] = await tx.select({ n: count() }).from(o).where(and(eq(o.ruleId, id), eq(o.status, 'pending')))
  return { regla, proxima: regla.deletedAt ? null : await proximaFecha(tx, regla, hoy), pendientes: p!.n, proximas: await ver(['pending', 'scheduled'], 'asc', 12), historial: await ver(['executed', 'skipped', 'cancelled'], 'desc', 50) }
}
