import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm'
import Decimal from 'decimal.js'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, debtPayments as p, debts as d, transactions as t } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { olvidarAvisos } from '../avisos/servicio.ts'
import { crearPasivo } from '../cuentas/servicio.ts'
import type { CambiosDeuda, FrecuenciaPago, NuevaDeuda, PagoDeuda } from './esquema.ts'

const dia = (f: string | null) => (f ? Number(f.slice(8)) : null)

/** `depositTo`: el dinero prestado entra a una cuenta como transferencia, no como ingreso. */
export async function crearDeuda(tx: Tx, userId: string, { name, currency, owed, startsOn, depositTo, ...v }: NuevaDeuda) {
  if (depositTo) await exigirCuenta(tx, depositTo, currency)
  if (v.payFromAccountId) await exigirCuenta(tx, v.payFromAccountId, currency)
  const accountId = await crearPasivo(tx, userId, { name, institution: v.creditor, currency, openedOn: startsOn, type: 'loan' }, depositTo ? '0' : owed)
  if (depositTo) await tx.execute(sql`select create_transfer(gen_random_uuid(), ${accountId}, ${depositTo}, ${owed}, ${owed}, ${startsOn}::date)`)
  await tx.insert(d).values({ ...v, accountId, userId, startsOn, anchorDay: dia(v.nextPaymentOn) })
  return accountId
}

async function exigirCuenta(tx: Tx, id: string, moneda: string) {
  const [c] = await tx.select({ currency: accounts.currency, status: accounts.status, isLiability: accounts.isLiability }).from(accounts).where(eq(accounts.id, id))
  if (c?.status !== 'active' || c.isLiability) throw new ErrorDeUso('Elige una cuenta activa de efectivo o banco.')
  if (c.currency !== moneda) throw new ErrorDeUso(`La deuda está en ${moneda}. Elige una cuenta en esa moneda.`)
}
async function bloquear(tx: Tx, id: string) {
  const [x] = await tx.select().from(d).where(eq(d.accountId, id)).for('update')
  if (!x) throw new ErrorDeUso('Esa deuda ya no existe.')
  const [a] = await tx.select({ currency: accounts.currency }).from(accounts).where(eq(accounts.id, id))
  return { ...x, currency: a!.currency }
}

export async function editarDeuda(tx: Tx, id: string, { name, ...v }: CambiosDeuda) {
  const antes = await bloquear(tx, id)
  if (v.payFromAccountId && v.payFromAccountId !== antes.payFromAccountId) await exigirCuenta(tx, v.payFromAccountId, antes.currency)
  if (v.dueOn && v.dueOn < antes.startsOn) throw new ErrorDeUso('El vencimiento no puede ser anterior a la fecha inicial.')
  await tx.update(d).set({ ...v, anchorDay: v.nextPaymentOn === antes.nextPaymentOn ? antes.anchorDay : dia(v.nextPaymentOn) }).where(eq(d.accountId, id))
  await tx.update(accounts).set({ name, institution: v.creditor }).where(eq(accounts.id, id))
}

/** El capital baja la deuda (transferencia) y solo el interés es gasto. Repetir la misma clave no paga dos veces. */
export async function registrarPago(tx: Tx, userId: string, clave: string, v: PagoDeuda) {
  const deuda = await bloquear(tx, v.debtId)
  if ((await tx.select({ id: p.id }).from(p).where(eq(p.id, clave))).length) return clave
  await exigirCuenta(tx, v.accountId, deuda.currency)
  const capital = new Decimal(v.total).minus(v.interest), hayInteres = Number(v.interest) > 0
  const [nombre] = await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, v.debtId))
  const principalTransferId = capital.gt(0)
    ? (await tx.execute<{ id: string }>(sql`select create_transfer(${clave}, ${v.accountId}, ${v.debtId}, ${capital.toFixed(2)}, ${capital.toFixed(2)}, ${v.paidOn}::date, 'debt_payment', ${v.notes}) as id`)).rows[0]!.id : null
  const [interes] = hayInteres ? await tx.insert(t).values({
    userId, accountId: v.accountId, currency: deuda.currency, kind: 'expense', direction: -1, amount: v.interest, status: 'completed', occurredOn: v.paidOn, description: `Interés de ${nombre!.name}`,
    categoryId: v.categoryId, expenseType: 'fixed', notes: v.notes, idempotencyKey: clave,
  }).returning({ id: t.id }) : []
  const cubre = !v.isExtra && deuda.installmentAmount ? deuda.nextPaymentOn : null
  await tx.insert(p).values({ id: clave, userId, debtId: v.debtId, principalTransferId, interestTransactionId: interes?.id ?? null, paidOn: v.paidOn, dueOn: cubre, isExtra: v.isExtra, notes: v.notes })
  if (cubre) await tx.update(d).set({ nextPaymentOn: sql`add_period(${cubre}::date, ${deuda.paymentFrequency}, 1, ${deuda.anchorDay}::int)` }).where(eq(d.accountId, v.debtId))
  return clave
}

/** Pago de deuda vigente al que pertenece un movimiento, sea su capital o su interés. */
export async function pagoDeDeuda(tx: Tx, movimientoId: string) {
  const [x] = await tx.select({ id: p.id, debtId: p.debtId }).from(p).innerJoin(t, eq(t.id, movimientoId)).where(and(isNull(p.deletedAt), or(eq(p.principalTransferId, t.transferId), eq(p.interestTransactionId, t.id))))
  return x ?? null
}

/** Anula capital e interés juntos. La última cuota cubierta vuelve a quedar por pagar. */
export async function eliminarPago(tx: Tx, id: string) {
  const [pago] = await tx.select().from(p).where(and(eq(p.id, id), isNull(p.deletedAt)))
  if (!pago) throw new ErrorDeUso('Ese pago ya no existe.')
  await bloquear(tx, pago.debtId)
  if (pago.principalTransferId) await tx.execute(sql`select delete_transfer(${pago.principalTransferId})`)
  if (pago.interestTransactionId) await tx.update(t).set({ deletedAt: new Date() }).where(and(eq(t.id, pago.interestTransactionId), isNull(t.deletedAt)))
  await tx.update(p).set({ deletedAt: new Date() }).where(eq(p.id, id))
  if (pago.dueOn) {
    // Las cuotas se cubren en orden: si se anula una vieja, las posteriores se corren y la que queda debiendo es la última.
    const [ultimo] = await tx.select({ id: p.id, dueOn: p.dueOn }).from(p).where(and(eq(p.debtId, pago.debtId), isNull(p.deletedAt), isNotNull(p.dueOn))).orderBy(desc(p.dueOn)).limit(1)
    const corre = ultimo?.dueOn && ultimo.dueOn > pago.dueOn ? ultimo : null
    if (corre) await tx.update(p).set({ dueOn: pago.dueOn }).where(eq(p.id, corre.id))
    await tx.update(d).set({ nextPaymentOn: corre?.dueOn ?? pago.dueOn }).where(eq(d.accountId, pago.debtId))
  }
  await olvidarAvisos(tx, pago.debtId)
}

export type Deuda = {
  id: string; name: string; creditor: string; currency: string; original: string; pendiente: string; capitalPagado: string; interesPagado: string; avance: string; tasa: string | null; cuota: string | null; frecuencia: FrecuenciaPago
  inicio: string; vence: string | null; proxima: string | null; proximaCuota: string | null; proximoInteres: string | null; proximoPago: string | null; cuenta: string | null; status: 'active' | 'paid' | 'cancelled'
}
const consulta = (id?: string) => sql`
  select a.id, a.name, d.creditor, a.currency, d.original_amount::text as original, greatest(-a.current_balance, 0)::text as pendiente, greatest(d.original_amount + a.current_balance, 0)::numeric(18,2)::text as "capitalPagado",
    (select coalesce(sum(x.amount), 0)::numeric(18,2)::text from debt_payments p join transactions x on x.id = p.interest_transaction_id and x.deleted_at is null where p.debt_id = d.account_id and p.deleted_at is null) as "interesPagado",
    round(least(greatest(d.original_amount + a.current_balance, 0) * 100 / d.original_amount, 100), 1)::text as avance, trim_scale(d.annual_rate)::text as tasa, d.installment_amount::text as cuota, d.payment_frequency as frecuencia,
    d.starts_on::text as inicio, d.due_on::text as vence, d.next_payment_on::text as proxima, i.amount::text as "proximaCuota", i.interest::text as "proximoInteres", i.due_on::text as "proximoPago", d.pay_from_account_id as cuenta, d.status
  from debts d join accounts a on a.id = d.account_id left join debt_installments i on i.account_id = d.account_id and i.n = 0
  ${id ? sql`where a.id = ${id}` : sql``} order by d.status, i.due_on nulls last, a.name`
export const listarDeudas = async (tx: Tx) => (await tx.execute<Deuda>(consulta())).rows

export type Pago = { id: string; fecha: string; vencia: string | null; extra: boolean; capital: string; interes: string; total: string; cuenta: string | null; movimiento: string; notas: string | null }
export async function verDeuda(tx: Tx, id: string) {
  const deuda = (await tx.execute<Deuda>(consulta(id))).rows[0]
  if (!deuda) return null
  const pagos = (await tx.execute<Pago>(sql`
    select p.id, p.paid_on::text as fecha, p.due_on::text as vencia, p.is_extra as extra, p.notes as notas, coalesce(k.amount, 0)::numeric(18,2)::text as capital, coalesce(i.amount, 0)::numeric(18,2)::text as interes,
      (coalesce(k.amount, 0) + coalesce(i.amount, 0))::numeric(18,2)::text as total, a.name as cuenta, coalesce(k.id, i.id) as movimiento
    from debt_payments p left join transactions k on k.transfer_id = p.principal_transfer_id and k.kind = 'transfer_out' left join transactions i on i.id = p.interest_transaction_id
    left join accounts a on a.id = coalesce(k.account_id, i.account_id) where p.debt_id = ${id} and p.deleted_at is null order by p.paid_on desc, p.created_at desc limit 200`)).rows
  const cuotas = (await tx.execute<{ vence: string; importe: string; interes: string }>(sql`select due_on::text as vence, amount::text as importe, interest::text as interes from debt_installments where account_id = ${id} order by n limit 12`)).rows
  return { deuda, pagos, cuotas }
}
