import { and, asc, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, auditLogs, categories, paymentMethods, recurringRules, scheduledOccurrences, subcategories, transactionAttachments, transactions as t, transfers } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { leerDinero } from '../../lib/dinero.ts'
import { olvidarAvisos } from '../avisos/servicio.ts'
import { eliminarPago, pagoDeDeuda } from '../deudas/servicio.ts'
import type { Filtros, Movimiento, Transferencia } from './esquema.ts'

export const POR_PAGINA = 25

async function monedaDe(tx: Tx, cuentaId: string, paraMovimiento = false) {
  const [c] = await tx.select({ currency: accounts.currency, type: accounts.type }).from(accounts).where(eq(accounts.id, cuentaId))
  if (!c) throw new ErrorDeUso('La cuenta elegida ya no existe.')
  if (paraMovimiento && c.type === 'loan') throw new ErrorDeUso('En un préstamo no se registran gastos ni ingresos. Usa «Registrar pago» en Deudas.')
  return c.currency
}

/** Con la misma clave devuelve el movimiento ya creado, sin duplicarlo. */
export async function crearMovimiento(tx: Tx, userId: string, clave: string, m: Movimiento) {
  const currency = await monedaDe(tx, m.accountId, true)
  const [nuevo] = await tx.insert(t).values({ ...m, userId, currency, direction: m.kind === 'income' ? 1 : -1, idempotencyKey: clave })
    .onConflictDoNothing({ target: [t.userId, t.idempotencyKey] }).returning({ id: t.id })
  if (nuevo) return nuevo.id
  const [previo] = await tx.select({ id: t.id }).from(t).where(eq(t.idempotencyKey, clave))
  return previo!.id
}

const editable = (id: string) => and(eq(t.id, id), inArray(t.kind, ['income', 'expense']), isNull(t.deletedAt))
const exigirUno = (filas: unknown[]) => { if (!filas.length) throw new ErrorDeUso('Ese movimiento ya no existe o no se puede modificar.') }

export async function editarMovimiento(tx: Tx, id: string, { kind, ...m }: Movimiento) {
  const currency = await monedaDe(tx, m.accountId, true)
  if (await pagoDeDeuda(tx, id)) throw new ErrorDeUso('Es parte de un pago de deuda. Elimínalo y regístralo de nuevo.')
  exigirUno(await tx.update(t).set({ ...m, currency }).where(and(editable(id), eq(t.kind, kind))).returning({ id: t.id }))
}

/** Marca como recibido o pagado en la fecha indicada. Si ya lo estaba, no hace nada. */
export async function ejecutarMovimiento(tx: Tx, id: string, fecha: string, importe: string | null = null) {
  const [m] = await tx.select({ status: t.status, variable: recurringRules.isVariableAmount }).from(t).leftJoin(scheduledOccurrences, eq(scheduledOccurrences.id, t.occurrenceId))
    .leftJoin(recurringRules, eq(recurringRules.id, scheduledOccurrences.ruleId)).where(editable(id))
  if (m?.status === 'completed') return
  if (m?.variable && !importe) throw new ErrorDeUso('Escribe el importe real.')
  exigirUno(await tx.update(t).set({ status: 'completed', occurredOn: fecha, ...(importe && { amount: importe }) }).where(and(editable(id), eq(t.status, 'pending'))).returning({ id: t.id }))
}

export async function eliminarMovimiento(tx: Tx, id: string) {
  const [m] = await tx.select({ kind: t.kind, transferId: t.transferId }).from(t).where(and(eq(t.id, id), isNull(t.deletedAt)))
  if (!m) throw new ErrorDeUso('Ese movimiento ya no existe.')
  if (m.kind === 'opening') throw new ErrorDeUso('El saldo inicial no se elimina. Usa «Ajustar saldo» en la cuenta.')
  const pago = await pagoDeDeuda(tx, id)
  if (pago) return eliminarPago(tx, pago.id)
  if (m.transferId) {
    const [tr] = await tx.select({ purpose: transfers.purpose, destino: transfers.toAccountId }).from(transfers).where(eq(transfers.id, m.transferId))
    await tx.execute(sql`select delete_transfer(${m.transferId})`)
    if (tr?.purpose === 'card_payment') await olvidarAvisos(tx, tr.destino)
  }
  else await tx.update(t).set({ deletedAt: new Date() }).where(eq(t.id, id))
}

export async function crearTransferencia(tx: Tx, clave: string, v: Transferencia, proposito: 'internal' | 'card_payment' | 'savings' = 'internal') {
  const [de, a] = [await monedaDe(tx, v.fromAccountId), await monedaDe(tx, v.toAccountId)]
  let recibe = v.fromAmount
  if (de !== a) {
    const m = leerDinero(v.toAmount ?? '')
    if (!m || Number(m) <= 0) throw new ErrorDeUso(`Escribe cuánto llega a la cuenta de destino en ${a}.`)
    recibe = m
  }
  return (await tx.execute<{ id: string }>(sql`select create_transfer(${clave}, ${v.fromAccountId}, ${v.toAccountId}, ${v.fromAmount}, ${recibe}, ${v.occurredOn}::date, ${proposito}::transfer_purpose, ${v.notes}) as id`)).rows[0]!.id
}

function condiciones(f: Filtros): SQL | undefined {
  const patron = f.q ? `%${f.q.replace(/[\\%_]/g, '\\$&')}%` : null
  return and(
    isNull(t.deletedAt),
    patron ? sql`plain_text(concat_ws(' ', ${t.description}, ${t.notes}, ${t.incomeSource}, ${categories.name}, ${accounts.name})) like plain_text(${patron})` : undefined,
    f.clase === 'transfer' ? inArray(t.kind, ['transfer_in', 'transfer_out']) : f.clase === 'adjustment' ? inArray(t.kind, ['adjustment', 'opening']) : f.clase ? eq(t.kind, f.clase) : undefined,
    f.estado ? eq(t.status, f.estado) : undefined, f.cuenta ? eq(t.accountId, f.cuenta) : undefined, f.categoria ? eq(t.categoryId, f.categoria) : undefined,
    f.desde ? gte(t.occurredOn, f.desde) : undefined, f.hasta ? lte(t.occurredOn, f.hasta) : undefined, f.min ? gte(t.amount, f.min) : undefined, f.max ? lte(t.amount, f.max) : undefined,
  )
}

const ordenar = (o: Filtros['orden']) => ({ reciente: [desc(t.occurredOn), desc(t.createdAt), desc(t.id)], antiguo: [asc(t.occurredOn), asc(t.createdAt), asc(t.id)], mayor: [desc(t.amount), desc(t.id)], menor: [asc(t.amount), asc(t.id)] })[o]

const columnas = {
  id: t.id, kind: t.kind, status: t.status, description: t.description, amount: t.amount, signedAmount: t.signedAmount, currency: t.currency,
  occurredOn: t.occurredOn, isDemo: t.isDemo, pasivo: accounts.isLiability, categoria: categories.name, cuenta: accounts.name,
  regla: scheduledOccurrences.ruleId, variable: sql<boolean>`coalesce(${recurringRules.isVariableAmount}, false)`,
}
const base = (tx: Tx) => tx.select(columnas).from(t).innerJoin(accounts, eq(accounts.id, t.accountId)).leftJoin(categories, eq(categories.id, t.categoryId))
  .leftJoin(scheduledOccurrences, eq(scheduledOccurrences.id, t.occurrenceId)).leftJoin(recurringRules, eq(recurringRules.id, scheduledOccurrences.ruleId)).$dynamic()
export type Fila = Awaited<ReturnType<typeof listarMovimientos>>['filas'][number]

export async function listarMovimientos(tx: Tx, f: Filtros, limite = POR_PAGINA) {
  const donde = condiciones(f)
  const orden = ordenar(f.orden)
  const totales = await tx.select({
    currency: t.currency, n: sql<number>`count(*)::int`,
    ingresos: sql<string>`coalesce(sum(${t.amount}) filter (where ${t.kind} = 'income' and ${t.status} = 'completed'), 0)::numeric(18,2)`,
    gastos: sql<string>`coalesce(sum(${t.amount}) filter (where ${t.kind} = 'expense' and ${t.status} = 'completed'), 0)::numeric(18,2)`,
    abonos: sql<string>`coalesce(sum(${t.amount}) filter (where ${t.kind} = 'transfer_in'), 0)::numeric(18,2)`,
    pendiente: sql<string>`coalesce(sum(${t.amount}) filter (where ${t.status} = 'pending'), 0)::numeric(18,2)`,
  }).from(t).innerJoin(accounts, eq(accounts.id, t.accountId)).leftJoin(categories, eq(categories.id, t.categoryId)).where(donde).groupBy(t.currency).orderBy(t.currency)
  const total = totales.reduce((s, x) => s + x.n, 0), paginas = Math.max(1, Math.ceil(total / limite)), pagina = Math.min(f.pagina, paginas)
  const filas = await base(tx).where(donde).orderBy(...orden).limit(limite).offset((pagina - 1) * limite)
  return { filas, totales, total, pagina, paginas }
}

/** Los mismos filtros y orden que la lista, sin páginas. */
export const movimientosParaExportar = (tx: Tx, f: Filtros, tope: number) => tx.select({ occurredOn: t.occurredOn, description: t.description, kind: t.kind, status: t.status, currency: t.currency, signedAmount: t.signedAmount, notes: t.notes, pasivo: accounts.isLiability, categoria: categories.name, subcategoria: subcategories.name, cuenta: accounts.name, metodo: paymentMethods.name })
  .from(t).innerJoin(accounts, eq(accounts.id, t.accountId)).leftJoin(categories, eq(categories.id, t.categoryId)).leftJoin(subcategories, eq(subcategories.id, t.subcategoryId)).leftJoin(paymentMethods, eq(paymentMethods.id, t.paymentMethodId))
  .where(condiciones(f)).orderBy(...ordenar(f.orden)).limit(tope)

export type Coincidencia = { tipo: 'cuenta' | 'tarjeta' | 'deuda' | 'programacion'; id: string; nombre: string; detalle: string | null }
/** Cuentas, tarjetas, deudas y programaciones cuyo nombre coincide. Los movimientos salen en la lista. */
export async function buscar(tx: Tx, q: string) {
  const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  return (await tx.execute<Coincidencia>(sql`
    select case a.type when 'credit_card' then 'tarjeta' when 'loan' then 'deuda' else 'cuenta' end as tipo, a.id, a.name as nombre, coalesce(d.creditor, a.institution) as detalle
    from accounts a left join debts d on d.account_id = a.id where plain_text(concat_ws(' ', a.name, a.institution, d.creditor)) like plain_text(${patron})
    union all select 'programacion', r.id, r.description, c.name from recurring_rules r left join categories c on c.id = r.category_id where r.deleted_at is null and plain_text(concat_ws(' ', r.description, c.name)) like plain_text(${patron})
    order by 1, 3 limit 20`)).rows
}

export async function verMovimiento(tx: Tx, id: string) {
  const [m] = await tx.select({
    ...columnas, accountId: t.accountId, categoryId: t.categoryId, subcategoryId: t.subcategoryId, paymentMethodId: t.paymentMethodId, expenseType: t.expenseType, chargeType: t.chargeType,
    incomeSource: t.incomeSource, isUncertain: t.isUncertain, notes: t.notes, transferId: t.transferId, subcategoria: subcategories.name, metodo: paymentMethods.name,
  }).from(t).innerJoin(accounts, eq(accounts.id, t.accountId)).leftJoin(categories, eq(categories.id, t.categoryId))
    .leftJoin(subcategories, eq(subcategories.id, t.subcategoryId)).leftJoin(paymentMethods, eq(paymentMethods.id, t.paymentMethodId))
    .leftJoin(scheduledOccurrences, eq(scheduledOccurrences.id, t.occurrenceId)).leftJoin(recurringRules, eq(recurringRules.id, scheduledOccurrences.ruleId))
    .where(and(eq(t.id, id), isNull(t.deletedAt)))
  if (!m) return null
  const adjuntos = await tx.select({ id: transactionAttachments.id, fileName: transactionAttachments.fileName, sizeBytes: transactionAttachments.sizeBytes })
    .from(transactionAttachments).where(eq(transactionAttachments.transactionId, id)).orderBy(asc(transactionAttachments.createdAt))
  const historial = await tx.select({ id: auditLogs.id, action: auditLogs.action, before: auditLogs.before, after: auditLogs.after, createdAt: auditLogs.createdAt })
    .from(auditLogs).where(and(eq(auditLogs.tableName, 'transactions'), eq(auditLogs.recordId, id))).orderBy(desc(auditLogs.createdAt)).limit(30)
  const [tr] = m.transferId ? await tx.select().from(transfers).where(eq(transfers.id, m.transferId)) : []
  return { ...m, adjuntos, historial, transferencia: tr ?? null, deuda: (await pagoDeDeuda(tx, id))?.debtId ?? null }
}
