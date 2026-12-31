import Decimal from 'decimal.js'

const SIMBOLOS: Record<string, string> = { DOP: 'RD$', USD: 'US$', EUR: '€' }

/** RD$ 15,250.00. Trabaja sobre texto decimal: nunca pasa por float. */
export function formatoDinero(valor: string, moneda = 'DOP') {
  const d = new Decimal(valor)
  const [ent = '0', dec] = d.abs().toFixed(2, Decimal.ROUND_HALF_UP).split('.')
  const signo = d.isNegative() && !d.isZero() ? '-' : ''
  return `${signo}${SIMBOLOS[moneda] ?? moneda} ${ent.replace(/\B(?=(\d{3})+$)/g, ',')}.${dec}`
}

/** Convierte lo que escribe la persona ("RD$ 15,250.5") en texto decimal, o null si no es válido. */
export function leerDinero(texto: string): string | null {
  const t = texto.replace(/RD\$|US\$|€|\s/g, '')
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(t)) return null
  const d = new Decimal(t.replace(/,/g, ''))
  return d.abs().lt('10000000000000000') ? d.toFixed(2) : null
}
