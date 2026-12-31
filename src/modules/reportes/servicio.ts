import Decimal from 'decimal.js'
import { sql, type SQL } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { finDeMes, formatoFecha, mesCorto } from '../../lib/fechas.ts'
import { listarDeudas } from '../deudas/servicio.ts'
import { CLASES, nombreEstado, type Clase, type EstadoMovimiento, type Filtros } from '../movimientos/esquema.ts'
import { movimientosParaExportar } from '../movimientos/servicio.ts'
import { finDe, ESCENARIOS, HORIZONTES, proyectar, type ConsultaProyeccion } from '../proyeccion/calculo.ts'
import { datosDeProyeccion } from '../proyeccion/servicio.ts'
import { describir, type Frecuencia, type Unidad } from '../programaciones/recurrencia.ts'
import { gastosPorCategoria } from '../resumen/servicio.ts'
import { listarTarjetas } from '../tarjetas/servicio.ts'
import { convertir } from '../tasas/servicio.ts'
import { REPORTES, type Columna, type Consulta, type Fila, type Informe, type Tipo } from './tipos.ts'

const col = (clave: string, titulo: string, tipo: Tipo = 'dinero'): Columna => ({ clave, titulo, tipo })
const sumar = (filas: Fila[], k: string) => filas.reduce((s, f) => s.plus(String(f[k] ?? 0)), new Decimal(0)).toFixed(2)
const variacion = (antes: string, ahora: string) => (new Decimal(antes).isZero() ? null : new Decimal(ahora).minus(antes).times(100).div(new Decimal(antes).abs()).toFixed(1))
const dividir = (v: string, n: number) => (n ? new Decimal(v).div(n).toFixed(2) : '0.00')
const COLOR = { ingreso: 'var(--color-ingreso)', gasto: 'var(--color-gasto)', uno: 'var(--color-serie-1)', dos: 'var(--color-serie-2)', gris: 'var(--color-serie-6)' }
const rango = (c: { desde: string; hasta: string }) => `Del ${formatoFecha(c.desde)} al ${formatoFecha(c.hasta)}`

type Mes = { inicio: string; ingresos: string; gastos: string; nIngresos: number; nGastos: number }
/** Cada mes del período, también los que no tuvieron nada. Lo pendiente nunca suma. */
const porMes = async (tx: Tx, moneda: string, desde: string, hasta: string) => (await tx.execute<Mes>(sql`
  with m as (select generate_series(date_trunc('month', ${desde}::timestamp), ${hasta}::timestamp, interval '1 month')::date as mes)
  select m.mes::text as inicio, coalesce(sum(t.amount) filter (where t.kind = 'income'), 0)::numeric(18,2)::text as ingresos, coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0)::numeric(18,2)::text as gastos,
    (count(*) filter (where t.kind = 'income'))::int as "nIngresos", (count(*) filter (where t.kind = 'expense'))::int as "nGastos"
  from m left join transactions t on t.occurred_on >= greatest(m.mes, ${desde}::date) and t.occurred_on < least((m.mes + interval '1 month')::date, ${hasta}::date + 1) and t.deleted_at is null and t.status = 'completed'
    and t.kind in ('income', 'expense') and t.currency = ${moneda}
  group by 1 order by 1`)).rows

/** Saldo al cierre de cada mes de las cuentas que cumplen `cuales`. */
const cierres = async (tx: Tx, moneda: string, desde: string, hasta: string, columnas: SQL) => (await tx.execute<Record<string, string>>(sql`
  with m as (select mes, least((mes + interval '1 month - 1 day')::date, ${hasta}::date) as fin from (select generate_series(date_trunc('month', ${desde}::timestamp), ${hasta}::timestamp, interval '1 month')::date as mes) g)
  select m.mes::text as inicio, ${columnas} from m left join (select t.occurred_on, t.signed_amount as s, a.type, a.is_liability as pasivo from transactions t join accounts a on a.id = t.account_id
    where t.deleted_at is null and t.status = 'completed' and a.currency = ${moneda}) x on x.occurred_on <= m.fin group by m.mes, m.fin order by m.mes`)).rows

async function mensual(tx: Tx, c: Consulta, clase: 'ingresos' | 'gastos'): Promise<Partial<Informe>> {
  const n = clase === 'ingresos' ? 'nIngresos' : 'nGastos', meses = await porMes(tx, c.moneda, c.desde, c.hasta)
  const filas = meses.map((m, i) => ({ mes: mesCorto(m.inicio), total: m[clase], n: m[n], cambio: i ? variacion(meses[i - 1]![clase], m[clase]) : null })), total = sumar(filas, 'total')
  return {
    ayuda: clase === 'ingresos' ? 'Solo lo que ya recibiste. Lo pendiente no suma.' : 'Lo que ya gastaste, también con tarjeta. Pagar la tarjeta o el capital de un préstamo no es otro gasto.',
    columnas: [col('mes', 'Mes', 'texto'), col('total', clase === 'ingresos' ? 'Recibido' : 'Gastado'), col('n', 'Movimientos', 'entero'), col('cambio', 'Cambio contra el mes anterior', 'porcentaje')], filas,
    total: { mes: 'Total', total, n: filas.reduce((s, f) => s + f.n, 0), cambio: null }, resumen: [{ t: 'Total', v: total, tipo: 'dinero' }, { t: 'Promedio mensual', v: dividir(total, filas.length), tipo: 'dinero' }],
    grafico: { x: 'mes', forma: 'columnas', series: [{ clave: 'total', nombre: clase === 'ingresos' ? 'Ingresos' : 'Gastos', color: clase === 'ingresos' ? COLOR.ingreso : COLOR.gasto }] },
  }
}

async function balance(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const tasa = (i: string, b: string) => (new Decimal(i).isZero() ? null : new Decimal(b).times(100).div(i).toFixed(1))
  const filas = (await porMes(tx, c.moneda, c.desde, c.hasta)).map((m) => { const balance = new Decimal(m.ingresos).minus(m.gastos).toFixed(2); return { mes: mesCorto(m.inicio), ingresos: m.ingresos, gastos: m.gastos, balance, tasa: tasa(m.ingresos, balance) } })
  const t = { ingresos: sumar(filas, 'ingresos'), gastos: sumar(filas, 'gastos'), balance: sumar(filas, 'balance') }
  return {
    ayuda: 'Lo recibido menos lo gastado en cada mes.', columnas: [col('mes', 'Mes', 'texto'), col('ingresos', 'Ingresos'), col('gastos', 'Gastos'), col('balance', 'Balance'), col('tasa', 'Parte del ingreso que quedó', 'porcentaje')], filas,
    total: { mes: 'Total', ...t, tasa: tasa(t.ingresos, t.balance) }, resumen: [{ t: 'Ingresos', v: t.ingresos, tipo: 'dinero' }, { t: 'Gastos', v: t.gastos, tipo: 'dinero' }, { t: 'Balance', v: t.balance, tipo: 'dinero' }],
    grafico: { x: 'mes', forma: 'columnas', series: [{ clave: 'ingresos', nombre: 'Ingresos', color: COLOR.ingreso }, { clave: 'gastos', nombre: 'Gastos', color: COLOR.gasto }] },
  }
}

async function categorias(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const l = await gastosPorCategoria(tx, c.moneda, c.desde, c.hasta), meses = (Number(c.hasta.slice(0, 4)) - Number(c.desde.slice(0, 4))) * 12 + Number(c.hasta.slice(5, 7)) - Number(c.desde.slice(5, 7)) + 1
  const filas = l.map((g) => ({ categoria: g.nombre, total: g.total, parte: g.porcentaje, promedio: dividir(g.total, meses), _enlace: g.id ? `/gastos?categoria=${g.id}&estado=completed&desde=${c.desde}&hasta=${c.hasta}` : null })), total = sumar(filas, 'total')
  return {
    columnas: [col('categoria', 'Categoría', 'texto'), col('total', 'Gastado'), col('parte', 'Parte del total', 'porcentaje'), col('promedio', 'Promedio mensual')], filas, total: { categoria: 'Total', total, parte: filas.length ? '100.0' : null, promedio: dividir(total, meses) },
    resumen: [{ t: 'Total gastado', v: total, tipo: 'dinero' }, ...(filas[0] ? [{ t: 'Categoría mayor', v: filas[0].categoria, tipo: 'texto' as const }] : [])], grafico: { x: 'categoria', forma: 'barras', series: [{ clave: 'total', nombre: 'Gastado', color: COLOR.uno }] },
  }
}

async function recurrentes(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const l = (await tx.execute<{ id: string; description: string; amount: string; intervalCount: number; intervalUnit: Unidad; anchorDay: number | null; frequency: Frecuencia; activa: boolean; mensual: string; pagado: string; proxima: string | null }>(sql`
    select r.id, r.description, r.amount::text, r.interval_count as "intervalCount", r.interval_unit as "intervalUnit", r.anchor_day as "anchorDay", r.frequency, r.is_active as activa,
      round(r.amount * case when r.interval_unit in ('day', 'week') then 36525 else 1 end / (r.interval_count * case r.interval_unit when 'day' then 1200 when 'week' then 8400 when 'month' then 1 else 12 end), 2)::text as mensual,
      (select coalesce(sum(t.amount), 0)::numeric(18,2)::text from transactions t join scheduled_occurrences o on o.id = t.occurrence_id where o.rule_id = r.id and t.deleted_at is null and t.status = 'completed' and t.occurred_on between ${c.desde}::date and ${c.hasta}::date) as pagado,
      (select min(k.due_on)::text from commitments k where k.rule_id = r.id) as proxima
    from recurring_rules r where r.kind = 'expense' and r.deleted_at is null and r.currency = ${c.moneda} order by r.description`)).rows
  const filas = l.map((r) => ({ gasto: r.description, frecuencia: describir(r), importe: r.amount, mensual: r.activa ? r.mensual : null, pagado: r.pagado, proxima: r.proxima, estado: r.activa ? 'Activa' : 'En pausa', _enlace: `/programaciones/${r.id}` }))
    .sort((a, b) => Number(b.mensual ?? -1) - Number(a.mensual ?? -1))
  const mes = sumar(filas, 'mensual')
  return {
    ayuda: 'Tus programaciones de gasto. Las cuotas de préstamos y los pagos de tarjetas están en Deudas pendientes.',
    columnas: [col('gasto', 'Gasto', 'texto'), col('frecuencia', 'Frecuencia', 'texto'), col('importe', 'Importe'), col('mensual', 'Equivale al mes'), col('pagado', 'Pagado en el período'), col('proxima', 'Próxima fecha', 'fecha'), col('estado', 'Estado', 'texto')], filas,
    total: { gasto: 'Total', frecuencia: null, importe: null, mensual: mes, pagado: sumar(filas, 'pagado'), proxima: null, estado: null }, resumen: [{ t: 'Al mes', v: mes, tipo: 'dinero' }, { t: 'Al año', v: new Decimal(mes).times(12).toFixed(2), tipo: 'dinero' }],
    grafico: { x: 'gasto', forma: 'barras', series: [{ clave: 'mensual', nombre: 'Equivale al mes', color: COLOR.uno }] },
  }
}

/** Dinero de verdad: entra o sale de efectivo y bancos. Un consumo con tarjeta no aparece; su pago sí. */
async function flujoDeCaja(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const l = (await tx.execute<Record<'inicio' | 'inicial' | 'ingresos' | 'gastos' | 'tarjetas' | 'prestamos' | 'otros' | 'final', string>>(sql`
    with m as (select mes, greatest(mes, ${c.desde}::date) as ini, least((mes + interval '1 month - 1 day')::date, ${c.hasta}::date) as fin from (select generate_series(date_trunc('month', ${c.desde}::timestamp), ${c.hasta}::timestamp, interval '1 month')::date as mes) g),
    x as (select t.occurred_on as d, t.signed_amount as s, case when t.kind = 'income' then 'i' when t.kind = 'expense' then 'g' when o.type = 'credit_card' then 't' when o.type = 'loan' then 'p' else 'o' end as clase
      from transactions t join accounts a on a.id = t.account_id left join transfers tr on tr.id = t.transfer_id left join accounts o on o.id = case t.kind when 'transfer_out' then tr.to_account_id else tr.from_account_id end
      where t.deleted_at is null and t.status = 'completed' and not a.is_liability and a.currency = ${c.moneda} and t.occurred_on <= ${c.hasta}::date)
    select m.mes::text as inicio, coalesce(sum(s) filter (where d < m.ini), 0)::numeric(18,2)::text as inicial, coalesce(sum(s) filter (where d >= m.ini and clase = 'i'), 0)::numeric(18,2)::text as ingresos, coalesce(sum(s) filter (where d >= m.ini and clase = 'g'), 0)::numeric(18,2)::text as gastos,
      coalesce(sum(s) filter (where d >= m.ini and clase = 't'), 0)::numeric(18,2)::text as tarjetas, coalesce(sum(s) filter (where d >= m.ini and clase = 'p'), 0)::numeric(18,2)::text as prestamos, coalesce(sum(s) filter (where d >= m.ini and clase = 'o'), 0)::numeric(18,2)::text as otros,
      coalesce(sum(s), 0)::numeric(18,2)::text as final
    from m left join x on x.d <= m.fin group by m.mes, m.ini order by m.mes`)).rows
  const filas = l.map(({ inicio, ...r }) => ({ mes: mesCorto(inicio), ...r })), s = (k: string) => sumar(filas, k), inicial = filas[0]?.inicial ?? '0.00', final = filas.at(-1)?.final ?? '0.00'
  return {
    ayuda: 'Lo que entró y salió de tu efectivo y tus bancos. Un consumo con tarjeta no aparece aquí hasta que la pagas.',
    columnas: [col('mes', 'Mes', 'texto'), col('inicial', 'Saldo inicial'), col('ingresos', 'Ingresos'), col('gastos', 'Gastos pagados'), col('tarjetas', 'Pagos de tarjetas'), col('prestamos', 'Capital de préstamos'), col('otros', 'Saldos iniciales, ajustes y cambio de moneda'), col('final', 'Saldo final')], filas,
    total: { mes: 'Período', inicial, ingresos: s('ingresos'), gastos: s('gastos'), tarjetas: s('tarjetas'), prestamos: s('prestamos'), otros: s('otros'), final },
    resumen: [{ t: 'Saldo inicial', v: inicial, tipo: 'dinero' }, { t: 'Cambio en el período', v: new Decimal(final).minus(inicial).toFixed(2), tipo: 'dinero' }, { t: 'Saldo final', v: final, tipo: 'dinero' }],
    grafico: { x: 'mes', forma: 'linea', series: [{ clave: 'final', nombre: 'Saldo final', color: COLOR.uno }] },
  }
}

async function ahorro(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const l = await cierres(tx, c.moneda, c.desde, c.hasta, sql`coalesce(sum(x.s) filter (where x.type = 'savings'), 0)::numeric(18,2)::text as saldo, coalesce(sum(x.s) filter (where x.type = 'savings' and x.occurred_on >= greatest(m.mes, ${c.desde}::date)), 0)::numeric(18,2)::text as cambio,
    (select coalesce(sum(k.amount), 0)::numeric(18,2)::text from savings_contributions k join savings_goals g on g.id = k.goal_id and g.status <> 'cancelled' join accounts a on a.id = g.account_id and a.currency = ${c.moneda} where k.deleted_at is null and k.contributed_on <= m.fin) as metas`)
  const filas = l.map((r) => ({ mes: mesCorto(r.inicio!), cambio: r.cambio!, saldo: r.saldo!, metas: r.metas! })), ultimo = filas.at(-1)
  return {
    ayuda: 'El saldo de tus cuentas de ahorro al cierre de cada mes. Lo apartado en metas puede estar en esas cuentas o en otras.',
    columnas: [col('mes', 'Mes', 'texto'), col('cambio', 'Cambio en el mes'), col('saldo', 'Saldo de ahorro'), col('metas', 'Apartado en metas')], filas, total: { mes: 'Período', cambio: sumar(filas, 'cambio'), saldo: ultimo?.saldo ?? null, metas: ultimo?.metas ?? null },
    resumen: [{ t: 'Saldo de ahorro', v: ultimo?.saldo ?? '0', tipo: 'dinero' }, { t: 'Cambio en el período', v: sumar(filas, 'cambio'), tipo: 'dinero' }, { t: 'Apartado en metas', v: ultimo?.metas ?? '0', tipo: 'dinero' }],
    grafico: { x: 'mes', forma: 'linea', series: [{ clave: 'saldo', nombre: 'Saldo de ahorro', color: COLOR.ingreso }, { clave: 'metas', nombre: 'Apartado en metas', color: COLOR.uno }] },
  }
}

async function deudas(tx: Tx, c: Consulta): Promise<Partial<Informe>> {
  const abonos = new Map((await tx.execute<{ id: string; v: string }>(sql`select account_id as id, sum(amount)::text as v from transactions where kind = 'transfer_in' and deleted_at is null and status = 'completed' and occurred_on between ${c.desde}::date and ${c.hasta}::date group by 1`)).rows.map((r) => [r.id, r.v]))
  const prestamos = (await listarDeudas(tx)).filter((d) => d.currency === c.moneda), tarjetas = (await listarTarjetas(tx)).filter((t) => t.currency === c.moneda && t.status !== 'closed')
  const filas = [
    ...prestamos.map((d) => ({ deuda: d.name, tipo: 'Préstamo', pendiente: d.pendiente, tasa: d.tasa, abonado: abonos.get(d.id) ?? '0.00', fecha: d.proximoPago, proximo: d.proximaCuota, _enlace: `/deudas/${d.id}` })),
    ...tarjetas.map((t) => ({ deuda: t.name, tipo: 'Tarjeta de crédito', pendiente: t.usado, tasa: t.tasa, abonado: abonos.get(t.id) ?? '0.00', fecha: Number(t.porPagar) > 0 ? t.vence : null, proximo: Number(t.porPagar) > 0 ? t.porPagar : null, _enlace: `/tarjetas/${t.id}` })),
  ].filter((f) => Number(f.pendiente) > 0 || Number(f.abonado) > 0).sort((a, b) => Number(b.pendiente) - Number(a.pendiente))
  const suma = (l: { pendiente?: string; usado?: string }[]) => l.reduce((s, x) => s.plus(x.pendiente ?? x.usado ?? 0), new Decimal(0)).toFixed(2), total = sumar(filas, 'pendiente')
  return {
    ayuda: 'Lo pendiente es lo que debes hoy. El período solo cambia lo abonado a la deuda, sin contar intereses.',
    columnas: [col('deuda', 'Deuda', 'texto'), col('tipo', 'Tipo', 'texto'), col('pendiente', 'Pendiente hoy'), col('tasa', 'Tasa anual', 'porcentaje'), col('abonado', 'Abonado en el período'), col('fecha', 'Próximo pago', 'fecha'), col('proximo', 'Importe del próximo pago')], filas,
    total: { deuda: 'Total', tipo: null, pendiente: total, tasa: null, abonado: sumar(filas, 'abonado'), fecha: null, proximo: null },
    resumen: [{ t: 'Total adeudado', v: total, tipo: 'dinero' }, { t: 'En préstamos', v: suma(prestamos), tipo: 'dinero' }, { t: 'En tarjetas', v: suma(tarjetas), tipo: 'dinero' }], grafico: { x: 'deuda', forma: 'barras', series: [{ clave: 'pendiente', nombre: 'Pendiente hoy', color: COLOR.uno }] },
  }
}

async function patrimonio(tx: Tx, c: Consulta, base: string): Promise<Partial<Informe>> {
  const l = await cierres(tx, c.moneda, c.desde, c.hasta, sql`coalesce(sum(x.s) filter (where not x.pasivo), 0)::numeric(18,2)::text as activos, coalesce(-sum(x.s) filter (where x.pasivo), 0)::numeric(18,2)::text as deudas, coalesce(sum(x.s), 0)::numeric(18,2)::text as neto`)
  const filas = l.map((r) => ({ mes: mesCorto(r.inicio!), activos: r.activos!, deudas: r.deudas!, neto: r.neto! })), u = filas.at(-1), notas: string[] = []
  const resumen: Informe['resumen'] = [{ t: 'Tienes', v: u?.activos ?? '0', tipo: 'dinero' }, { t: 'Debes', v: u?.deudas ?? '0', tipo: 'dinero' }, { t: 'Patrimonio neto', v: u?.neto ?? '0', tipo: 'dinero' }]
  const todas = (await tx.execute<{ currency: string; valor: string }>(sql`select a.currency, sum(t.signed_amount)::text as valor from transactions t join accounts a on a.id = t.account_id where t.deleted_at is null and t.status = 'completed' and t.occurred_on <= ${c.hasta}::date group by 1 order by 1`)).rows
  if (todas.length > 1) {
    const k = await convertir(tx, base, c.hasta, todas)
    if (k.total) notas.push(`Sumando todas tus monedas, tu patrimonio neto es ${base} ${new Decimal(k.total).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}. Tasas: ${k.usadas.map((t) => `1 ${t.de} = ${t.tasa} ${base} (${formatoFecha(t.fecha)})`).join(', ')}.`)
    else notas.push(`Para sumar todas tus monedas falta la tasa de ${k.faltan.join(' y ')}. Agrégala en Configuración.`)
  }
  return {
    ayuda: 'Lo que tienes en tus cuentas menos lo que debes, al cierre de cada mes.', columnas: [col('mes', 'Mes', 'texto'), col('activos', 'Tienes'), col('deudas', 'Debes'), col('neto', 'Patrimonio neto')], filas, resumen, notas,
    grafico: { x: 'mes', forma: 'linea', series: [{ clave: 'activos', nombre: 'Tienes', color: COLOR.ingreso }, { clave: 'deudas', nombre: 'Debes', color: COLOR.gasto }, { clave: 'neto', nombre: 'Patrimonio neto', color: COLOR.uno }] },
  }
}

const fila = (concepto: string, antes: string, ahora: string, extra: Fila = {}): Fila => ({ concepto, antes, ahora, diferencia: new Decimal(ahora).minus(antes).toFixed(2), cambio: variacion(antes, ahora), ...extra })

async function entreMeses(tx: Tx, c: Consulta, hoy: string): Promise<Partial<Informe>> {
  const [a, b] = [`${c.a}-01`, `${c.b}-01`], [ma, mb] = await Promise.all([a, b].map(async (m) => (await porMes(tx, c.moneda, m, finDeMes(m)))[0]!)) as [Mes, Mes]
  const ca = await gastosPorCategoria(tx, c.moneda, a, finDeMes(a)), cb = await gastosPorCategoria(tx, c.moneda, b, finDeMes(b)), neto = (m: Mes) => new Decimal(m.ingresos).minus(m.gastos).toFixed(2)
  const nombres = [...new Set([...cb, ...ca].map((x) => x.nombre))], de = (l: typeof ca, n: string) => l.find((x) => x.nombre === n)?.total ?? '0.00'
  const cats = nombres.map((n) => fila(n, de(ca, n), de(cb, n))), enCurso = [c.a, c.b].includes(hoy.slice(0, 7))
  return {
    alcance: `${mesCorto(a)} contra ${mesCorto(b)}`, ayuda: 'Ingresos, gastos y balance, y debajo el gasto de cada categoría.', notas: enCurso ? ['El mes en curso todavía no termina: compara hasta hoy.'] : [],
    columnas: [col('concepto', 'Concepto', 'texto'), col('antes', mesCorto(a)), col('ahora', mesCorto(b)), col('diferencia', 'Diferencia'), col('cambio', 'Cambio', 'porcentaje')],
    filas: [fila('Ingresos', ma.ingresos, mb.ingresos, { _fuerte: true }), fila('Gastos', ma.gastos, mb.gastos, { _fuerte: true }), fila('Balance', neto(ma), neto(mb), { _fuerte: true }), ...cats],
    resumen: [{ t: 'Diferencia en ingresos', v: new Decimal(mb.ingresos).minus(ma.ingresos).toFixed(2), tipo: 'dinero' }, { t: 'Diferencia en gastos', v: new Decimal(mb.gastos).minus(ma.gastos).toFixed(2), tipo: 'dinero' }],
    grafico: { x: 'concepto', forma: 'barras', series: [{ clave: 'antes', nombre: mesCorto(a), color: COLOR.gris }, { clave: 'ahora', nombre: mesCorto(b), color: COLOR.uno }] },
  }
}

async function anual(tx: Tx, c: Consulta, hoy: string): Promise<Partial<Informe>> {
  const leer = (y: string) => porMes(tx, c.moneda, `${y}-01-01`, `${y}-12-31`), a = await leer(c.a), b = await leer(c.b), neto = (m: Mes) => new Decimal(m.ingresos).minus(m.gastos).toFixed(2)
  const filas = a.map((m, i) => ({ mes: mesCorto(m.inicio).slice(0, 3), ia: m.ingresos, ib: b[i]!.ingresos, ga: m.gastos, gb: b[i]!.gastos, na: neto(m), nb: neto(b[i]!) })), t = Object.fromEntries(['ia', 'ib', 'ga', 'gb', 'na', 'nb'].map((k) => [k, sumar(filas, k)]))
  return {
    alcance: `${c.a} contra ${c.b}`, notas: [c.a, c.b].includes(hoy.slice(0, 4)) ? ['El año en curso todavía no termina: compara hasta hoy.'] : [],
    columnas: [col('mes', 'Mes', 'texto'), col('ia', `Ingresos ${c.a}`), col('ib', `Ingresos ${c.b}`), col('ga', `Gastos ${c.a}`), col('gb', `Gastos ${c.b}`), col('na', `Balance ${c.a}`), col('nb', `Balance ${c.b}`)], filas, total: { mes: 'Total', ...t },
    resumen: [{ t: `Balance ${c.a}`, v: t.na!, tipo: 'dinero' }, { t: `Balance ${c.b}`, v: t.nb!, tipo: 'dinero' }],
    grafico: { x: 'mes', forma: 'columnas', series: [{ clave: 'ga', nombre: `Gastos ${c.a}`, color: COLOR.gris }, { clave: 'gb', nombre: `Gastos ${c.b}`, color: COLOR.gasto }] },
  }
}

export async function generarInforme(tx: Tx, c: Consulta, hoy: string, base: string): Promise<Informe> {
  const f = { ingresos: () => mensual(tx, c, 'ingresos'), gastos: () => mensual(tx, c, 'gastos'), balance: () => balance(tx, c), categorias: () => categorias(tx, c), recurrentes: () => recurrentes(tx, c), flujo: () => flujoDeCaja(tx, c),
    ahorro: () => ahorro(tx, c), deudas: () => deudas(tx, c), patrimonio: () => patrimonio(tx, c, base), meses: () => entreMeses(tx, c, hoy), anual: () => anual(tx, c, hoy) }[c.r]
  return { titulo: REPORTES[c.r], alcance: rango(c), moneda: c.moneda, columnas: [], filas: [], resumen: [], notas: [], ...(await f()) }
}

export async function informeProyeccion(tx: Tx, c: ConsultaProyeccion, hoy: string): Promise<Informe> {
  const hasta = finDe(c.horizonte, hoy), d = await datosDeProyeccion(tx, c.moneda, hoy, hasta), p = proyectar({ ...d, ...c, hoy, hasta, habitual: c.habitual ? d.habitual?.diario ?? null : null })
  return {
    titulo: 'Proyección financiera', alcance: `${rango({ desde: hoy, hasta })}. Escenario ${ESCENARIOS[c.escenario].nombre.toLowerCase()}, próximos ${HORIZONTES[c.horizonte]}`, moneda: c.moneda,
    columnas: [col('fecha', 'Fecha', 'fecha'), col('descripcion', 'Compromiso', 'texto'), col('importe', 'Importe'), col('saldo', 'Saldo proyectado')], filas: p.lineas.map((l) => ({ fecha: l.fecha, descripcion: l.descripcion + (l.atrasado ? ' (atrasado)' : '') + (l.incierto ? ' (incierto)' : ''), importe: l.importe, saldo: l.saldo })),
    resumen: [{ t: 'Saldo real hoy', v: d.saldo, tipo: 'dinero' }, { t: 'Entradas esperadas', v: p.entradas, tipo: 'dinero' }, { t: 'Salidas previstas', v: p.salidas, tipo: 'dinero' }, ...(c.habitual && d.habitual ? [{ t: 'Gasto habitual estimado', v: p.habitual, tipo: 'dinero' as const }] : []), { t: 'Saldo proyectado', v: p.final, tipo: 'dinero' }],
    notas: ['Es una estimación con lo registrado hoy, no dinero disponible.', ...(c.habitual && d.habitual ? ['El saldo de cada línea ya descuenta el gasto habitual de los días anteriores.'] : []), ...p.faltantes.map((f) => `Faltaría dinero del ${formatoFecha(f.desde)} al ${formatoFecha(f.hasta)}.`)],
  }
}

export const TOPE_EXPORTACION = 10000
export async function informeMovimientos(tx: Tx, f: Filtros): Promise<Informe> {
  const l = await movimientosParaExportar(tx, f, TOPE_EXPORTACION + 1), filas = l.slice(0, TOPE_EXPORTACION).map((m) => ({
    fecha: m.occurredOn, descripcion: m.description, tipo: CLASES[m.kind as Clase], categoria: m.categoria, subcategoria: m.subcategoria, cuenta: m.cuenta, metodo: m.metodo, estado: nombreEstado(m.kind as Clase, m.status as EstadoMovimiento, m.pasivo), moneda: m.currency, importe: m.signedAmount, notas: m.notes }))
  return {
    titulo: 'Movimientos', alcance: f.desde || f.hasta ? `${f.desde ? `Desde el ${formatoFecha(f.desde)}` : ''}${f.desde && f.hasta ? ', hasta' : f.hasta ? 'Hasta' : ''}${f.hasta ? ` el ${formatoFecha(f.hasta)}` : ''}` : 'Todas las fechas', moneda: '', filas, resumen: [{ t: 'Movimientos', v: String(filas.length), tipo: 'entero' }],
    notas: l.length > TOPE_EXPORTACION ? [`Solo se incluyen los primeros ${TOPE_EXPORTACION}. Usa los filtros de fecha para exportar el resto.`] : [],
    columnas: [col('fecha', 'Fecha', 'fecha'), col('descripcion', 'Descripción', 'texto'), col('tipo', 'Tipo', 'texto'), col('categoria', 'Categoría', 'texto'), col('subcategoria', 'Subcategoría', 'texto'), col('cuenta', 'Cuenta', 'texto'), col('metodo', 'Método', 'texto'), col('estado', 'Estado', 'texto'), col('moneda', 'Moneda', 'texto'), col('importe', 'Importe'), col('notas', 'Notas', 'texto')],
  }
}
