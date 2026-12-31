// Las fechas financieras son días de calendario ("2027-01-31"), no instantes.
export const ZONA = 'America/Santo_Domingo'

export const hoyEn = (zona = ZONA, ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)

export const formatoFecha = (iso: string) => iso.split('-').reverse().join('/')

export function finDeMes(iso: string) {
  const [a = 0, m = 0] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}

export function esFecha(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const d = new Date(iso + 'T00:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

export function sumarDias(iso: string, dias: number) {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Suma meses sin saltarse ninguno: 31 de enero más un mes es el último día de febrero. */
export function sumarMeses(iso: string, meses: number) {
  const [a = 0, m = 1, d = 1] = iso.split('-').map(Number)
  const fin = new Date(Date.UTC(a, m + meses, 0))
  fin.setUTCDate(Math.min(d, fin.getUTCDate()))
  return fin.toISOString().slice(0, 10)
}

export const inicioDeMes = (iso: string) => iso.slice(0, 8) + '01'
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const fechaCorta = (iso: string) => `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1]}`
export const mesCorto = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
