import { randomUUID } from 'node:crypto'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, transactions } from '../../db/schema.ts'
import type { NuevaCuenta } from './esquema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'

/** Crea la cuenta y su saldo inicial como movimiento de apertura, en la misma transacción. */
export async function crearCuenta(tx: Tx, userId: string, { openingBalance, ...datos }: NuevaCuenta) {
  const [cuenta] = await tx.insert(accounts).values({ ...datos, userId }).returning({ id: accounts.id })
  if (!cuenta) throw new Error('La cuenta no se creó')
  if (Number(openingBalance) !== 0) {
    await tx.insert(transactions).values({
      userId, accountId: cuenta.id, currency: datos.currency, kind: 'opening',
      direction: openingBalance.startsWith('-') ? -1 : 1, amount: openingBalance.replace('-', ''),
      status: 'completed', occurredOn: datos.openedOn, description: 'Saldo inicial', idempotencyKey: randomUUID(),
    })
  }
  return cuenta.id
}

const columnas = {
  id: accounts.id, name: accounts.name, institution: accounts.institution, type: accounts.type, currency: accounts.currency, description: accounts.description,
  currentBalance: accounts.currentBalance, openedOn: accounts.openedOn, status: accounts.status, allowNegative: accounts.allowNegative, isDemo: accounts.isDemo,
}
export const listarCuentas = (tx: Tx) =>
  tx.select(columnas).from(accounts).where(eq(accounts.isLiability, false)).orderBy(asc(accounts.status), asc(accounts.name))
export const verCuenta = async (tx: Tx, id: string) =>
  (await tx.select(columnas).from(accounts).where(and(eq(accounts.id, id), eq(accounts.isLiability, false))))[0] ?? null

export async function editarCuenta(tx: Tx, id: string, v: { name: string; institution: string | null; description: string | null; allowNegative: boolean; status: 'active' | 'inactive' | 'closed' }) {
  const filas = await tx.update(accounts).set(v).where(eq(accounts.id, id)).returning({ id: accounts.id })
  if (!filas.length) throw new ErrorDeUso('Esa cuenta ya no existe.')
}

/** Lleva el saldo al valor real con un movimiento de ajuste documentado. Devuelve false si ya coincidía. */
export async function ajustarSaldo(tx: Tx, userId: string, id: string, clave: string, real: string, motivo: string, hoy: string) {
  const [c] = await tx.select({ currency: accounts.currency, dif: sql<string>`(case when ${accounts.isLiability} then -(${real}::numeric) else ${real}::numeric end - ${accounts.currentBalance})::numeric(18,2)` }).from(accounts).where(eq(accounts.id, id)).for('update')
  if (!c) throw new ErrorDeUso('Esa cuenta ya no existe.')
  const [previo] = await tx.select({ id: transactions.id }).from(transactions).where(eq(transactions.idempotencyKey, clave))
  if (previo) return true
  if (Number(c.dif) === 0) return false
  await tx.insert(transactions).values({
    userId, accountId: id, currency: c.currency, kind: 'adjustment', direction: c.dif.startsWith('-') ? -1 : 1, amount: c.dif.replace('-', ''),
    status: 'completed', occurredOn: hoy, description: 'Ajuste de saldo', notes: motivo, idempotencyKey: clave,
  })
  return true
}

/** Tarjeta o préstamo. `debe` va en positivo; la deuda inicial es el movimiento de apertura. */
export async function crearPasivo(tx: Tx, userId: string, datos: { name: string; institution: string | null; currency: string; openedOn: string; type: 'credit_card' | 'loan'; isDemo?: boolean }, debe: string) {
  const [cuenta] = await tx.insert(accounts).values({ ...datos, userId }).returning({ id: accounts.id })
  if (Number(debe) > 0) await tx.insert(transactions).values({
    userId, accountId: cuenta!.id, currency: datos.currency, kind: 'opening', direction: -1, amount: debe, status: 'completed', occurredOn: datos.openedOn, description: 'Deuda inicial', idempotencyKey: randomUUID(),
  })
  return cuenta!.id
}
