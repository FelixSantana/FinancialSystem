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
