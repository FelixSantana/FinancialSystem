import Decimal from 'decimal.js'
import { desc, eq, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { exchangeRates as x } from '../../db/schema.ts'
import type { Tasa } from './esquema.ts'

export const listarTasas = (tx: Tx) => tx.select({ id: x.id, de: x.fromCurrency, a: x.toCurrency, tasa: sql<string>`trim_scale(${x.rate})::text`, fecha: x.validOn }).from(x).orderBy(desc(x.validOn), x.fromCurrency).limit(100)
/** Una tasa por moneda y día: repetir el día la corrige. */
export const guardarTasa = (tx: Tx, userId: string, base: string, v: Tasa) => tx.insert(x).values({ userId, fromCurrency: v.fromCurrency, toCurrency: base, rate: v.rate, validOn: v.validOn })
  .onConflictDoUpdate({ target: [x.userId, x.fromCurrency, x.toCurrency, x.validOn], set: { rate: v.rate } })
export const eliminarTasa = (tx: Tx, id: string) => tx.delete(x).where(eq(x.id, id))

/** Suma importes de varias monedas con la última tasa conocida en `fecha`. Si falta alguna, lo dice en vez de inventarla. */
export async function convertir(tx: Tx, base: string, fecha: string, importes: { currency: string; valor: string }[]) {
  const tasas = await listarTasas(tx), faltan: string[] = [], usadas: { de: string; tasa: string; fecha: string }[] = []
  let total = new Decimal(0)
  for (const i of importes) {
    if (i.currency === base) { total = total.plus(i.valor); continue }
    const t = tasas.find((y) => y.de === i.currency && y.a === base && y.fecha <= fecha)
    if (!t) { faltan.push(i.currency); continue }
    usadas.push({ de: t.de, tasa: t.tasa, fecha: t.fecha }); total = total.plus(new Decimal(i.valor).times(t.tasa))
  }
  return { total: faltan.length ? null : total.toFixed(2), faltan, usadas }
}
