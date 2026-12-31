import { eq, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, creditCards } from '../../db/schema.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'
import { crearPasivo } from '../cuentas/servicio.ts'
import { crearTransferencia } from '../movimientos/servicio.ts'
import type { cambiosTarjeta, nuevaTarjeta, pagoTarjeta } from './esquema.ts'

export async function crearTarjeta(tx: Tx, userId: string, v: z.output<typeof nuevaTarjeta>) {
  const { creditLimit, closingDay, dueDay, annualRate, owed, ...cuenta } = v
  const accountId = await crearPasivo(tx, userId, { ...cuenta, type: 'credit_card' }, owed)
  await tx.insert(creditCards).values({ accountId, userId, creditLimit, closingDay, dueDay, annualRate })
  return accountId
}

export async function editarTarjeta(tx: Tx, id: string, { name, institution, status, ...v }: z.output<typeof cambiosTarjeta>) {
  const filas = await tx.update(creditCards).set(v).where(eq(creditCards.accountId, id)).returning({ id: creditCards.accountId })
  if (!filas.length) throw new ErrorDeUso('Esa tarjeta ya no existe.')
  await tx.update(accounts).set({ name, institution, status }).where(eq(accounts.id, id))
}

/** Baja la deuda y el saldo de la cuenta. Es una transferencia: el gasto ya se contó al consumir. */
export const pagarTarjeta = (tx: Tx, clave: string, { cardId, ...v }: z.output<typeof pagoTarjeta>) => crearTransferencia(tx, clave, { ...v, toAccountId: cardId }, 'card_payment')

export type Tarjeta = {
  id: string; name: string; institution: string | null; currency: string; status: 'active' | 'inactive' | 'closed'; limite: string; usado: string; disponible: string; uso: string; corteDia: number; pagoDia: number; tasa: string | null
  ultimoCorte: string; proximoCorte: string; vence: string; facturado: string; porPagar: string
}
const consulta = (id?: string) => sql`
  select a.id, a.name, a.institution, a.currency, a.status, c.credit_limit::text as limite, greatest(-a.current_balance, 0)::text as usado, (c.credit_limit + a.current_balance)::numeric(18,2)::text as disponible,
    coalesce(s.usage, 0)::text as uso, c.closing_day as "corteDia", c.due_day as "pagoDia", trim_scale(c.annual_rate)::text as tasa, s.last_close::text as "ultimoCorte", s.next_close::text as "proximoCorte", s.due_on::text as vence,
    coalesce(s.billed, 0)::text as facturado, coalesce(s.to_pay, 0)::text as "porPagar"
  from credit_cards c join accounts a on a.id = c.account_id left join card_statements s on s.account_id = c.account_id
  ${id ? sql`where a.id = ${id}` : sql``} order by a.status, a.name`
export const listarTarjetas = async (tx: Tx) => (await tx.execute<Tarjeta>(consulta())).rows
export const verTarjeta = async (tx: Tx, id: string) => (await tx.execute<Tarjeta>(consulta(id))).rows[0] ?? null
