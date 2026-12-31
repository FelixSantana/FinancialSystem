import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { sumarDias } from '../../lib/fechas.ts'
import { resumenFinanciero } from '../resumen/servicio.ts'
import type { EventoCaja } from './calculo.ts'

export const eventosDeCaja = async (tx: Tx, moneda: string, hasta: string) => (await tx.execute<EventoCaja>(sql`
  select due_on::text as fecha, amount::text as importe, description as descripcion, source as origen, entity_id as entidad, rule_id as regla, transaction_id as movimiento, is_variable as variable, is_uncertain as incierto
  from cash_events where currency = ${moneda} and due_on <= ${hasta}::date order by due_on, description, entity_id`)).rows

/** Saldo real al cierre de cada día, reconstruido desde el libro. */
export const saldoDiario = async (tx: Tx, moneda: string, desde: string, hasta: string) => (await tx.execute<{ fecha: string; saldo: string }>(sql`
  with x as (select t.occurred_on as d, sum(t.signed_amount) as s from transactions t join accounts a on a.id = t.account_id
    where t.status = 'completed' and t.deleted_at is null and not a.is_liability and a.currency = ${moneda} and t.occurred_on <= ${hasta}::date group by 1)
  select g.d::date::text as fecha, coalesce((select sum(s) from x where x.d <= g.d), 0)::numeric(18,2)::text as saldo
  from generate_series(${desde}::timestamp, ${hasta}::timestamp, interval '1 day') g (d) order by 1`)).rows

/** El mismo cálculo que genera el aviso: 30 días, sin ingresos inciertos. */
export const proximoFaltante = async (tx: Tx, moneda: string) => (await tx.execute<{ fecha: string; saldo: string }>(sql`select due_on::text as fecha, balance::text as saldo from projected_shortfalls where currency = ${moneda}`)).rows[0]

export const DIAS_HABITUAL = 90, DIAS_MINIMOS = 30
/**
 * Promedio diario de tus gastos variables sin programar en los últimos 90 días. Quedan fuera los fijos, los
 * extraordinarios y los intereses: o ya están en la proyección o no se repiten. Con menos de 30 días de historia no se estima.
 */
export async function gastoHabitual(tx: Tx, moneda: string, hoy: string) {
  const desde = sumarDias(hoy, -DIAS_HABITUAL)
  const [r] = (await tx.execute<{ diario: string | null; dias: number | null }>(sql`
    with h as (select greatest(min(occurred_on), ${desde}::date) as d from transactions where currency = ${moneda} and deleted_at is null and status = 'completed'),
    n as (select ${hoy}::date - d as dias, d from h)
    select n.dias, case when n.dias >= ${DIAS_MINIMOS} then round((select coalesce(sum(t.amount), 0) from transactions t
      where t.currency = ${moneda} and t.deleted_at is null and t.status = 'completed' and t.kind = 'expense' and t.occurrence_id is null and t.occurred_on >= n.d and t.occurred_on < ${hoy}::date
        and coalesce(t.expense_type, 'variable') not in ('fixed', 'extraordinary') and coalesce(t.charge_type, 'purchase') = 'purchase'
        and not exists (select 1 from debt_payments p where p.interest_transaction_id = t.id)) / n.dias, 2)::text end as diario from n`)).rows
  return r?.diario && Number(r.diario) > 0 ? { diario: r.diario, dias: r.dias! } : null
}

export async function datosDeProyeccion(tx: Tx, moneda: string, hoy: string, hasta: string) {
  const r = (await resumenFinanciero(tx, hoy)).find((x) => x.currency === moneda)
  return { saldo: r?.book ?? '0', reservado: r?.reserved ?? '0', eventos: await eventosDeCaja(tx, moneda, hasta), habitual: await gastoHabitual(tx, moneda, hoy) }
}
