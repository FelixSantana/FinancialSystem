import Decimal from 'decimal.js'
import { sumarDias, sumarMeses } from '../../lib/fechas.ts'
import type { Origen } from '../calendario/servicio.ts'

export const HORIZONTES = { '7d': '7 días', '15d': '15 días', '30d': '30 días', '60d': '60 días', '90d': '90 días', '6m': '6 meses', '12m': '12 meses' } as const
export type Horizonte = keyof typeof HORIZONTES
export const finDe = (h: Horizonte, hoy: string) => (h.endsWith('m') ? sumarMeses(hoy, parseInt(h)) : sumarDias(hoy, parseInt(h)))

export const ESCENARIOS = {
  optimista: { nombre: 'Optimista', ayuda: 'Los importes variables salen a tu favor.' },
  normal: { nombre: 'Normal', ayuda: 'Todo ocurre como está registrado.' },
  conservador: { nombre: 'Conservador', ayuda: 'Sin ingresos inciertos ni atrasados, y los importes variables en tu contra.' },
} as const
export type Escenario = keyof typeof ESCENARIOS
export const MARGENES = [5, 10, 20, 30] as const

export type ConsultaProyeccion = { horizonte: Horizonte; escenario: Escenario; inciertos: boolean; margen: number; habitual: boolean; moneda: string }
export function leerProyeccion(sp: Record<string, string | string[] | undefined>, monedas: string[], base: string): ConsultaProyeccion {
  const uno = (k: string) => { const v = sp[k]; return typeof v === 'string' ? v : '' }, h = uno('horizonte'), e = uno('escenario'), m = Number(uno('margen'))
  return {
    horizonte: Object.hasOwn(HORIZONTES, h) ? (h as Horizonte) : '30d', escenario: Object.hasOwn(ESCENARIOS, e) ? (e as Escenario) : 'normal', inciertos: uno('inciertos') !== 'no', habitual: uno('habitual') === 'si',
    margen: (MARGENES as readonly number[]).includes(m) ? m : 10, moneda: monedas.includes(uno('moneda')) ? uno('moneda') : monedas.includes(base) ? base : monedas[0] ?? base,
  }
}
export const urlProyeccion = (c: ConsultaProyeccion) => new URLSearchParams({ horizonte: c.horizonte, escenario: c.escenario, margen: String(c.margen), inciertos: c.inciertos ? 'si' : 'no', habitual: c.habitual ? 'si' : 'no', moneda: c.moneda }).toString()

/** `importe` lleva signo. Un compromiso de tarjeta o préstamo nunca es variable ni incierto. */
export type EventoCaja = { fecha: string; importe: string; descripcion: string; origen: Origen; entidad: string; regla: string | null; movimiento: string | null; variable: boolean; incierto: boolean }
export type Linea = EventoCaja & { atrasado: boolean; saldo: string }
/** Días seguidos en que el saldo no alcanza. `causa` es el pago mayor del primer día, si lo hay. */
export type Faltante = { desde: string; hasta: string; peor: string; causa: string | null }
export type Proyeccion = { final: string; entradas: string; salidas: string; habitual: string; minimo: { fecha: string; saldo: string }; puntos: { fecha: string; saldo: string }[]; lineas: Linea[]; faltantes: Faltante[]; usaMetas: string | null }

/**
 * Saldo de cierre de cada día, desde hoy hasta `hasta`.
 * Lo atrasado se cuenta hoy. El gasto habitual empieza mañana: el de hoy ya está o no está en el saldo.
 */
export function proyectar(p: { saldo: string; reservado: string; hoy: string; hasta: string; eventos: EventoCaja[]; escenario: Escenario; inciertos: boolean; margen: number; habitual: string | null }): Proyeccion {
  const signo = p.escenario === 'optimista' ? 1 : p.escenario === 'conservador' ? -1 : 0
  // A favor: entra más y sale menos. En contra: al revés.
  const ajustar = (v: Decimal) => v.plus(v.abs().times(signo * p.margen).div(100)).toDecimalPlaces(2)
  const diario = p.habitual ? ajustar(new Decimal(p.habitual).negated()) : null
  const porDia = new Map<string, EventoCaja[]>()
  for (const e of p.eventos) {
    const entra = !e.importe.startsWith('-')
    if (e.fecha > p.hasta || (e.incierto && !p.inciertos) || (signo < 0 && entra && (e.incierto || e.fecha < p.hoy))) continue
    const dia = e.fecha < p.hoy ? p.hoy : e.fecha
    porDia.set(dia, [...(porDia.get(dia) ?? []), e])
  }
  let saldo = new Decimal(p.saldo), entradas = new Decimal(0), salidas = new Decimal(0), habitual = new Decimal(0), minimo: { fecha: string; saldo: Decimal } | null = null, usaMetas: string | null = null
  const puntos: Proyeccion['puntos'] = [], lineas: Linea[] = [], faltantes: (Omit<Faltante, 'peor'> & { peor: Decimal })[] = []
  for (let d = p.hoy; d <= p.hasta; d = sumarDias(d, 1)) {
    let causa: { importe: Decimal; descripcion: string } | null = null
    // Las entradas del día van primero en la lista; lo que decide si alcanza es el cierre.
    for (const e of (porDia.get(d) ?? []).sort((a, b) => Number(a.importe.startsWith('-')) - Number(b.importe.startsWith('-')))) {
      const v = e.variable ? ajustar(new Decimal(e.importe)) : new Decimal(e.importe)
      saldo = saldo.plus(v)
      if (v.isNegative()) { salidas = salidas.minus(v); if (!causa || v.lt(causa.importe)) causa = { importe: v, descripcion: e.descripcion } } else entradas = entradas.plus(v)
      lineas.push({ ...e, importe: v.toFixed(2), atrasado: e.fecha < p.hoy, saldo: saldo.toFixed(2) })
    }
    if (diario && d > p.hoy) { saldo = saldo.plus(diario); habitual = habitual.minus(diario) }
    puntos.push({ fecha: d, saldo: saldo.toFixed(2) })
    if (!minimo || saldo.lt(minimo.saldo)) minimo = { fecha: d, saldo }
    if (!usaMetas && saldo.lt(p.reservado)) usaMetas = d
    const ultimo = faltantes.at(-1)
    if (saldo.isNegative()) {
      if (ultimo && ultimo.hasta === sumarDias(d, -1)) { ultimo.hasta = d; ultimo.peor = Decimal.min(ultimo.peor, saldo) }
      else faltantes.push({ desde: d, hasta: d, peor: saldo, causa: causa?.descripcion ?? null })
    }
  }
  return {
    final: saldo.toFixed(2), entradas: entradas.toFixed(2), salidas: salidas.toFixed(2), habitual: habitual.toFixed(2), minimo: { fecha: minimo!.fecha, saldo: minimo!.saldo.toFixed(2) }, puntos, lineas,
    faltantes: faltantes.map((f) => ({ ...f, peor: f.peor.toFixed(2) })), usaMetas: new Decimal(p.reservado).gt(0) ? usaMetas : null,
  }
}
