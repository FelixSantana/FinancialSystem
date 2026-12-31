import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'

export type Origen = 'transaction' | 'rule' | 'card' | 'debt'
export type Compromiso = {
  origen: Origen; entidad: string // con qué se abre: movimiento, ocurrencia, tarjeta o préstamo
  movimiento: string | null; ocurrencia: string | null; regla: string | null; kind: 'income' | 'expense'; status: 'scheduled' | 'pending'
  description: string; signedAmount: string; currency: string; occurredOn: string; cuenta: string; variable: boolean
}
/** Lo que falta por cobrar o pagar, atrasados incluidos, del más urgente al más lejano. */
export async function proximosCompromisos(tx: Tx, moneda: string, hasta: string, limite = 6) {
  return (await tx.execute<Compromiso>(sql`
    select c.transaction_id as movimiento, c.occurrence_id as ocurrencia, c.rule_id as regla, c.kind, c.status, c.description, c.currency, c.due_on::text as "occurredOn", a.name as cuenta, c.is_variable as variable, c.source as origen, c.entity_id as entidad,
      (case c.kind when 'income' then c.amount else -c.amount end)::text as "signedAmount"
    from commitments c join accounts a on a.id = c.account_id where c.currency = ${moneda} and c.due_on <= ${hasta}::date
    order by c.due_on, c.description, c.entity_id limit ${limite}`)).rows
}

export type Evento = Omit<Compromiso, 'kind' | 'status'> & { kind: 'income' | 'expense' | 'info'; status: 'scheduled' | 'pending' | 'completed' }
/** Todo lo que pasa entre dos fechas. Una transferencia aparece una sola vez. Sin importe (''), es solo una fecha: el corte o el límite de una tarjeta. */
export async function eventos(tx: Tx, desde: string, hasta: string) {
  return (await tx.execute<Evento>(sql`
    select * from (
      select c.transaction_id as movimiento, c.occurrence_id as ocurrencia, c.rule_id as regla, c.kind, c.status, c.description, c.currency, c.due_on::text as "occurredOn", a.name as cuenta, c.is_variable as variable, c.source as origen, c.entity_id as entidad,
        (case c.kind when 'income' then c.amount else -c.amount end)::text as "signedAmount"
      from commitments c join accounts a on a.id = c.account_id where c.due_on between ${desde}::date and ${hasta}::date
      union all
      select t.id, null, null, case when t.kind in ('income', 'expense') then t.kind::text else 'info' end, 'completed', t.description, t.currency, t.occurred_on::text, a.name, false, 'transaction', t.id, t.signed_amount::text
      from transactions t join accounts a on a.id = t.account_id
      where t.status = 'completed' and t.deleted_at is null and t.kind <> 'transfer_in' and t.occurred_on between ${desde}::date and ${hasta}::date
      union all
      select null, null, null, 'info', 'completed', f.titulo || s.name, s.currency, f.dia::text, s.name, false, 'card', s.account_id, ''
      from card_statements s join credit_cards k on k.account_id = s.account_id
      cross join lateral (select generate_series(date_trunc('month', ${desde}::timestamp), ${hasta}::timestamp, interval '1 month')::date as mes) m
      cross join lateral (values ('Corte de ', day_in_month(m.mes, k.closing_day)), ('Límite de pago de ', day_in_month(m.mes, k.due_day))) f (titulo, dia)
      where f.dia between ${desde}::date and ${hasta}::date and not (f.titulo like 'Límite%' and s.to_pay > 0 and f.dia = s.due_on)
    ) x order by "occurredOn", (status = 'completed'), kind, description, entidad`)).rows
}
