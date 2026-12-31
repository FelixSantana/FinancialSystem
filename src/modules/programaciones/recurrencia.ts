import { sumarDias, sumarMeses } from '../../lib/fechas.ts'

export const FRECUENCIAS = {
  daily: { texto: 'Diariamente', n: 1, u: 'day' }, weekly: { texto: 'Semanalmente', n: 1, u: 'week' }, biweekly: { texto: 'Cada 15 días', n: 15, u: 'day' },
  monthly: { texto: 'Mensualmente', n: 1, u: 'month' }, bimonthly: { texto: 'Cada dos meses', n: 2, u: 'month' }, quarterly: { texto: 'Trimestralmente', n: 3, u: 'month' },
  semiannual: { texto: 'Semestralmente', n: 6, u: 'month' }, annual: { texto: 'Anualmente', n: 1, u: 'year' }, custom: { texto: 'Personalizado', n: 1, u: 'month' },
} as const
export type Frecuencia = keyof typeof FRECUENCIAS
export const UNIDADES = { day: ['día', 'días'], week: ['semana', 'semanas'], month: ['mes', 'meses'], year: ['año', 'años'] } as const
export type Unidad = keyof typeof UNIDADES
export type Calendario = { startsOn: string; intervalCount: number; intervalUnit: Unidad; anchorDay: number | null; endsOn: string | null }

const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
const mesDe = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1

/**
 * Fechas de una programación entre `desde` y `hasta`, ambas incluidas.
 * Cada una se calcula desde el inicio y no desde la anterior: así un cobro del 31
 * cae el 28 en febrero y vuelve al 31 en marzo.
 */
export function fechasDe(c: Calendario, desde: string, hasta: string): string[] {
  const porMes = c.intervalUnit === 'month' || c.intervalUnit === 'year'
  const paso = c.intervalCount * (c.intervalUnit === 'week' ? 7 : c.intervalUnit === 'year' ? 12 : 1)
  const primero = c.startsOn.slice(0, 8) + '01', ancla = c.anchorDay ?? Number(c.startsOn.slice(8))
  const fecha = (i: number) => {
    if (!porMes) return sumarDias(c.startsOn, i * paso)
    const mes = sumarMeses(primero, i * paso), ultimo = Number(sumarDias(sumarMeses(mes, 1), -1).slice(8))
    return mes.slice(0, 8) + String(Math.min(ancla, ultimo)).padStart(2, '0')
  }
  const min = desde > c.startsOn ? desde : c.startsOn, max = c.endsOn && c.endsOn < hasta ? c.endsOn : hasta
  const r: string[] = []
  for (let i = Math.max(0, Math.floor((porMes ? mesDe(min) - mesDe(c.startsOn) : dias(c.startsOn, min)) / paso)); ; i++) {
    const f = fecha(i)
    if (f > max) return r
    if (f >= min) r.push(f)
  }
}

export const ancla = (unidad: Unidad, inicio: string, ultimoDia: boolean) =>
  unidad === 'month' || unidad === 'year' ? (ultimoDia ? 31 : Number(inicio.slice(8))) : null

export function describir(c: Pick<Calendario, 'intervalCount' | 'intervalUnit' | 'anchorDay'> & { frequency: Frecuencia }) {
  const base = c.frequency === 'custom' ? `Cada ${c.intervalCount === 1 ? '' : `${c.intervalCount} `}${UNIDADES[c.intervalUnit][c.intervalCount === 1 ? 0 : 1]}` : FRECUENCIAS[c.frequency].texto
  return c.anchorDay && c.intervalUnit === 'month' ? `${base}, ${c.anchorDay === 31 ? 'último día del mes' : `día ${c.anchorDay}`}` : base
}
