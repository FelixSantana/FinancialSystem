import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'

export type Compromiso = {
  movimiento: string | null; ocurrencia: string | null; regla: string | null; kind: 'income' | 'expense'; status: 'scheduled' | 'pending'
  description: string; signedAmount: string; currency: string; occurredOn: string; cuenta: string; variable: boolean
}
/** Lo que falta por cobrar o pagar, atrasados incluidos, del más urgente al más lejano. */
export async function proximosCompromisos(tx: Tx, moneda: string, hasta: string, limite = 6) {
  return (await tx.execute<Compromiso>(sql`
    select c.transaction_id as movimiento, c.occurrence_id as ocurrencia, c.rule_id as regla, c.kind, c.status, c.description, c.currency, c.due_on::text as "occurredOn", a.name as cuenta, c.is_variable as variable,
      (case c.kind when 'income' then c.amount else -c.amount end)::text as "signedAmount"
    from commitments c join accounts a on a.id = c.account_id where c.currency = ${moneda} and c.due_on <= ${hasta}::date
    order by c.due_on, c.description, coalesce(c.occurrence_id, c.transaction_id) limit ${limite}`)).rows
}

export type Evento = Omit<Compromiso, 'kind' | 'status'> & { kind: 'income' | 'expense' | 'info'; status: 'scheduled' | 'pending' | 'completed' }
/** Todo lo que pasa entre dos fechas. Una transferencia aparece una sola vez. */
export async function eventos(tx: Tx, desde: string, hasta: string) {
  return (await tx.execute<Evento>(sql`
    select * from (
      select c.transaction_id as movimiento, c.occurrence_id as ocurrencia, c.rule_id as regla, c.kind, c.status, c.description, c.currency, c.due_on::text as "occurredOn", a.name as cuenta, c.is_variable as variable,
        (case c.kind when 'income' then c.amount else -c.amount end)::text as "signedAmount"
      from commitments c join accounts a on a.id = c.account_id where c.due_on between ${desde}::date and ${hasta}::date
      union all
      select t.id, null, null, case when t.kind in ('income', 'expense') then t.kind::text else 'info' end, 'completed', t.description, t.currency, t.occurred_on::text, a.name, false, t.signed_amount::text
      from transactions t join accounts a on a.id = t.account_id
      where t.status = 'completed' and t.deleted_at is null and t.kind <> 'transfer_in' and t.occurred_on between ${desde}::date and ${hasta}::date
    ) x order by "occurredOn", (status = 'completed'), kind, description, coalesce(movimiento, ocurrencia)`)).rows
}
