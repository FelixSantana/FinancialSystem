import { sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { inicioDeMes, sumarDias, sumarMeses } from '../../lib/fechas.ts'

export type Resumen = { currency: string; book: string; reserved: string; committed: string; available: string; expected_income: string; projected: string; owed: string }
export async function resumenFinanciero(tx: Tx, hasta: string) {
  return (await tx.execute<Resumen>(sql`select * from financial_summary(${hasta}::date)`)).rows
}

/** Variación porcentual con un decimal, o null cuando no hay con qué comparar. */
export type Indicador = { valor: string; anterior: string | null; variacion: number | null }
export type Indicadores = { ingresos: Indicador; gastos: Indicador; neto: Indicador; saldo: Indicador; ahorro: Indicador; deuda: Indicador; periodo: { desde: string; hasta: string; antesDesde: string; antesHasta: string } }

/**
 * Flujos: del día 1 a hoy contra los mismos días del mes anterior.
 * Saldos: hoy contra el cierre del mes anterior, reconstruido desde el libro.
 */
export async function indicadores(tx: Tx, moneda: string, hoy: string): Promise<Indicadores> {
  const desde = inicioDeMes(hoy), antesDesde = sumarMeses(desde, -1), antesHasta = sumarMeses(hoy, -1), cierre = sumarDias(desde, -1)
  const f = (await tx.execute<Record<string, string> & { hubo_flujo: boolean; hubo_saldo: boolean }>(sql`
    with x as (select t.kind, t.amount, t.signed_amount as s, t.occurred_on as d, a.type, a.is_liability as pasivo, a.currency
      from transactions t join accounts a on a.id = t.account_id
      where t.deleted_at is null and t.status = 'completed' and a.currency = ${moneda}),
    v as (select
      coalesce(sum(amount) filter (where kind = 'income' and d between ${desde}::date and ${hoy}::date), 0) as i1,
      coalesce(sum(amount) filter (where kind = 'income' and d between ${antesDesde}::date and ${antesHasta}::date), 0) as i0,
      coalesce(sum(amount) filter (where kind = 'expense' and d between ${desde}::date and ${hoy}::date), 0) as g1,
      coalesce(sum(amount) filter (where kind = 'expense' and d between ${antesDesde}::date and ${antesHasta}::date), 0) as g0,
      coalesce(sum(s) filter (where not pasivo), 0) as s1, coalesce(sum(s) filter (where not pasivo and d <= ${cierre}::date), 0) as s0,
      coalesce(sum(s) filter (where type = 'savings'), 0) as a1, coalesce(sum(s) filter (where type = 'savings' and d <= ${cierre}::date), 0) as a0,
      coalesce(-sum(s) filter (where pasivo), 0) as d1, coalesce(-sum(s) filter (where pasivo and d <= ${cierre}::date), 0) as d0 from x)
    select i1::numeric(18,2), i0::numeric(18,2), g1::numeric(18,2), g0::numeric(18,2), (i1 - g1)::numeric(18,2) as n1, (i0 - g0)::numeric(18,2) as n0,
      s1::numeric(18,2), s0::numeric(18,2), a1::numeric(18,2), a0::numeric(18,2), d1::numeric(18,2), d0::numeric(18,2),
      round((i1 - i0) * 100 / nullif(i0, 0), 1) as iv, round((g1 - g0) * 100 / nullif(g0, 0), 1) as gv,
      round(((i1 - g1) - (i0 - g0)) * 100 / nullif(abs(i0 - g0), 0), 1) as nv, round((s1 - s0) * 100 / nullif(abs(s0), 0), 1) as sv,
      round((a1 - a0) * 100 / nullif(abs(a0), 0), 1) as av, round((d1 - d0) * 100 / nullif(abs(d0), 0), 1) as dv from v`)).rows[0]!
  const ind = (k: string): Indicador => { const v = f[k + 'v'] ?? null; return { valor: f[k + '1']!, anterior: v === null ? null : f[k + '0']!, variacion: v === null ? null : Number(v) } }
  return { ingresos: ind('i'), gastos: ind('g'), neto: ind('n'), saldo: ind('s'), ahorro: ind('a'), deuda: ind('d'), periodo: { desde, hasta: hoy, antesDesde, antesHasta } }
}

export const PERIODOS = { '7d': '7 días', '30d': '30 días', '3m': '3 meses', '6m': '6 meses', '1a': '1 año' } as const
export type Periodo = keyof typeof PERIODOS
export function rangoDe(p: Periodo, hoy: string) {
  const desde = p === '7d' ? sumarDias(hoy, -6) : p === '30d' ? sumarDias(hoy, -29) : sumarDias(sumarMeses(hoy, p === '3m' ? -3 : p === '6m' ? -6 : -12), 1)
  return { desde, hasta: hoy }
}
export function granoDe(desde: string, hasta: string): 'day' | 'week' | 'month' {
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 864e5
  return dias <= 31 ? 'day' : dias <= 100 ? 'week' : 'month'
}

export type Punto = { inicio: string; ingresos: string; gastos: string; neto: string }
export async function flujo(tx: Tx, moneda: string, desde: string, hasta: string) {
  const g = granoDe(desde, hasta)
  return (await tx.execute<Punto>(sql`
    with b as (select generate_series(date_trunc(${g}, ${desde}::timestamp), ${hasta}::timestamp, ('1 ' || ${g})::interval)::date as inicio),
    m as (select date_trunc(${g}, occurred_on::timestamp)::date as inicio, sum(amount) filter (where kind = 'income') as i, sum(amount) filter (where kind = 'expense') as e
      from transactions where deleted_at is null and status = 'completed' and kind in ('income', 'expense') and currency = ${moneda}
        and occurred_on between ${desde}::date and ${hasta}::date group by 1)
    select greatest(b.inicio, ${desde}::date)::text as inicio, coalesce(i, 0)::numeric(18,2) as ingresos, coalesce(e, 0)::numeric(18,2) as gastos, (coalesce(i, 0) - coalesce(e, 0))::numeric(18,2) as neto
    from b left join m using (inicio) order by 1`)).rows
}

export type GastoCategoria = { id: string | null; nombre: string; total: string; porcentaje: string }
export async function gastosPorCategoria(tx: Tx, moneda: string, desde: string, hasta: string) {
  return (await tx.execute<GastoCategoria>(sql`
    select t.category_id as id, coalesce(c.name, 'Sin categoría') as nombre, sum(t.amount)::numeric(18,2) as total,
      round(sum(t.amount) * 100 / sum(sum(t.amount)) over (), 1) as porcentaje
    from transactions t left join categories c on c.id = t.category_id
    where t.deleted_at is null and t.status = 'completed' and t.kind = 'expense' and t.currency = ${moneda} and t.occurred_on between ${desde}::date and ${hasta}::date
    group by 1, 2 order by sum(t.amount) desc, 2`)).rows
}
