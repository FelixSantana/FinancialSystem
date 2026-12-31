import { esFecha, finDeMes, inicioDeMes, sumarDias, sumarMeses } from '../../lib/fechas.ts'

export const REPORTES = {
  ingresos: 'Ingresos mensuales', gastos: 'Gastos mensuales', balance: 'Balance mensual', categorias: 'Gastos por categoría', recurrentes: 'Gastos recurrentes', flujo: 'Flujo de caja',
  ahorro: 'Evolución del ahorro', deudas: 'Deudas pendientes', patrimonio: 'Patrimonio neto', meses: 'Comparación entre meses', anual: 'Comparación anual',
} as const
export type Reporte = keyof typeof REPORTES
export const PERIODOS_REPORTE = { mes: 'Este mes', anterior: 'Mes pasado', '3m': 'Últimos 3 meses', '6m': 'Últimos 6 meses', '12m': 'Últimos 12 meses', anio: 'Este año', propio: 'Personalizado' } as const
export type PeriodoReporte = keyof typeof PERIODOS_REPORTE

export type Tipo = 'texto' | 'dinero' | 'porcentaje' | 'fecha' | 'entero'
export type Columna = { clave: string; titulo: string; tipo: Tipo }
/** `_fuerte` destaca la fila; `_enlace` lleva a su detalle. No se exportan. */
export type Fila = Record<string, string | number | boolean | null>
/** Un reporte es siempre esto: la pantalla, el Excel, el CSV y el PDF salen de los mismos datos. */
export type Informe = {
  titulo: string; alcance: string; moneda: string; ayuda?: string; columnas: Columna[]; filas: Fila[]; total?: Fila
  resumen: { t: string; v: string; tipo: Tipo }[]; notas: string[]
  grafico?: { x: string; forma: 'columnas' | 'linea' | 'barras'; series: { clave: string; nombre: string; color: string }[] }
}

export type Consulta = { r: Reporte; periodo: PeriodoReporte; desde: string; hasta: string; moneda: string; a: string; b: string }
type Params = Record<string, string | string[] | undefined>
const uno = (sp: Params, k: string) => { const v = sp[k]; return typeof v === 'string' ? v : '' }
const esMes = (v: string) => esFecha(`${v}-01`), esAnio = (v: string) => /^(19|20)\d{2}$/.test(v)

/** Lee la dirección de la página. Lo que no se entiende se ignora y se usa lo habitual. */
export function leerConsulta(sp: Params, hoy: string, monedas: string[], base: string): Consulta {
  const pide = uno(sp, 'r'), r: Reporte = Object.hasOwn(REPORTES, pide) ? (pide as Reporte) : 'balance', m = uno(sp, 'moneda'), moneda = monedas.includes(m) ? m : monedas.includes(base) ? base : monedas[0] ?? base
  const mes = inicioDeMes(hoy), d = uno(sp, 'desde'), h = uno(sp, 'hasta'), valido = esFecha(d) && esFecha(h) && d <= h && d >= '1990-01-01' && h <= finDeMes(sumarMeses(hoy, 0)) && d >= sumarMeses(h, -120)
  const p = uno(sp, 'periodo'), periodo: PeriodoReporte = (p === 'propio' || !p) && valido ? 'propio' : Object.hasOwn(PERIODOS_REPORTE, p) && p !== 'propio' ? (p as PeriodoReporte) : '6m'
  const rango = periodo === 'propio' ? { desde: d, hasta: h > hoy ? hoy : h } : periodo === 'mes' ? { desde: mes, hasta: hoy } : periodo === 'anterior' ? { desde: sumarMeses(mes, -1), hasta: sumarDias(mes, -1) }
    : periodo === 'anio' ? { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy } : { desde: sumarMeses(mes, 1 - parseInt(periodo)), hasta: hoy }
  if (rango.desde > rango.hasta) rango.desde = rango.hasta
  const [a, b] = [uno(sp, 'a'), uno(sp, 'b')], anio = hoy.slice(0, 4)
  const comparar = r === 'anual' ? { a: esAnio(a) ? a : String(Number(anio) - 1), b: esAnio(b) ? b : anio } : { a: esMes(a) ? a : sumarMeses(mes, -1).slice(0, 7), b: esMes(b) ? b : hoy.slice(0, 7) }
  return { r, periodo, ...rango, moneda, ...comparar }
}
export const sinPeriodo = (r: Reporte) => r === 'meses' || r === 'anual'
/** La misma consulta como dirección, para enlaces y descargas. */
export const comoUrl = (c: Consulta) => new URLSearchParams({ r: c.r, moneda: c.moneda, ...(sinPeriodo(c.r) ? { a: c.a, b: c.b } : { periodo: c.periodo, ...(c.periodo === 'propio' && { desde: c.desde, hasta: c.hasta }) }) }).toString()
