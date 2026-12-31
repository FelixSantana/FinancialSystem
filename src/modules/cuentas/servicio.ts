import { randomUUID } from 'node:crypto'
import { asc, eq, ne, and } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, transactions } from '../../db/schema.ts'
import type { NuevaCuenta } from './esquema.ts'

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

export const listarCuentas = (tx: Tx) =>
  tx.select({
    id: accounts.id, name: accounts.name, institution: accounts.institution, type: accounts.type, currency: accounts.currency,
    currentBalance: accounts.currentBalance, openedOn: accounts.openedOn, status: accounts.status,
  }).from(accounts).where(and(eq(accounts.isLiability, false), ne(accounts.status, 'closed'))).orderBy(asc(accounts.name))
