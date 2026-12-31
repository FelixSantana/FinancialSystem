import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, categories, transactions } from '../../db/schema.ts'
import { finDeMes, inicioDeMes, sumarDias, sumarMeses } from '../../lib/fechas.ts'
import { crearProgramacion } from '../programaciones/servicio.ts'
import { fechasDe } from '../programaciones/recurrencia.ts'
import { ErrorDeUso } from '../../lib/error-de-uso.ts'

// [día, tipo, descripción, categoría, importes por mes (se repiten), forma]
type Plantilla = [number, 'income' | 'expense', string, string, number[], 'fixed' | 'variable' | 'extraordinary' | null, 'banco' | 'efectivo']
const PLANTILLA: Plantilla[] = [
  [1, 'expense', 'Alquiler', 'Vivienda', [12000], 'fixed', 'banco'],
  [3, 'expense', 'Supermercado', 'Supermercado', [4500, 4180, 4920], 'variable', 'banco'],
  [6, 'expense', 'Transporte', 'Transporte', [2000, 1850], 'variable', 'efectivo'],
  [9, 'expense', 'Almuerzos', 'Alimentación', [1650, 2100, 1400], 'variable', 'efectivo'],
  [10, 'expense', 'Internet', 'Internet', [1500], 'fixed', 'banco'],
  [13, 'expense', 'Electricidad', 'Electricidad', [2350, 2780, 2540], 'variable', 'banco'],
  [15, 'income', 'Salario', 'Salario', [35000], null, 'banco'],
  [18, 'expense', 'Farmacia', 'Salud', [850, 1200], 'variable', 'efectivo'],
  [20, 'expense', 'Gimnasio', 'Salud', [1200], 'fixed', 'banco'],
  [22, 'income', 'Proyecto independiente', 'Trabajos independientes', [6500, 4000, 0], null, 'banco'],
  [25, 'expense', 'Seguro', 'Servicios', [2500], 'fixed', 'banco'],
  [27, 'expense', 'Cine y salida', 'Entretenimiento', [1300, 900, 1750], 'variable', 'efectivo'],
]

export const tieneDemo = async (tx: Tx) => (await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.isDemo, true)).limit(1)).length > 0
export const eliminarDemo = (tx: Tx) => tx.execute(sql`select delete_demo_data()`)

const esFija = (p: Plantilla) => p[5] === 'fixed' || p[2] === 'Salario'

/** Seis meses de historia hasta hoy. Lo fijo sigue como programación; el resto del mes queda pendiente. */
export async function cargarDemo(tx: Tx, userId: string, hoy: string) {
  await tx.execute(sql`select 1 from users where id = ${userId} for update`)
  if (await tieneDemo(tx)) throw new ErrorDeUso('Los datos de demostración ya están cargados.')
  const inicio = sumarMeses(inicioDeMes(hoy), -5)
  const abrir = async (name: string, type: 'bank' | 'cash' | 'savings', monto: string, institution: string | null) => {
    const [c] = await tx.insert(accounts).values({ userId, name: `${name} (demo)`, type, institution, openedOn: inicio, isDemo: true }).returning({ id: accounts.id })
    await tx.insert(transactions).values({ userId, accountId: c!.id, currency: 'DOP', kind: 'opening', direction: 1, amount: monto, status: 'completed', occurredOn: inicio, description: 'Saldo inicial', idempotencyKey: randomUUID() })
    return c!.id
  }
  const cuenta = { banco: await abrir('Banco principal', 'bank', '28000', 'Banco de ejemplo'), efectivo: await abrir('Efectivo', 'cash', '3000', null) }
  const ahorro = await abrir('Ahorros', 'savings', '10000', 'Banco de ejemplo')
  const cats = new Map((await tx.select().from(categories)).map((c) => [`${c.kind}:${c.name}`, c.id]))

  for (let m = 0; m < 6; m++) {
    const mes = sumarMeses(inicio, m), dia = (d: number) => { const x = mes.slice(0, 8) + String(d).padStart(2, '0'); return x > finDeMes(mes) ? finDeMes(mes) : x }
    const filas = PLANTILLA.map(([d, kind, description, cat, importes, expenseType, donde]) => ({
      userId, accountId: cuenta[donde], currency: 'DOP', kind, direction: kind === 'income' ? 1 : -1, amount: String(importes[m % importes.length]),
      status: dia(d) <= hoy ? 'completed' as const : 'pending' as const, occurredOn: dia(d), description, categoryId: cats.get(`${kind}:${cat}`) ?? null, expenseType, idempotencyKey: randomUUID(),
    })).filter((x, i) => x.amount !== '0' && (x.status === 'completed' || !esFija(PLANTILLA[i]!)))
    const mover = (a: string, monto: string, d: number) => dia(d) <= hoy ? tx.execute(sql`select create_transfer(${randomUUID()}, ${cuenta.banco}, ${a}, ${monto}, ${monto}, ${dia(d)}::date)`) : null
    await mover(cuenta.efectivo, '7000', 2)
    await tx.insert(transactions).values(filas)
    await mover(ahorro, '3000', 16)
  }
  for (const [d, kind, description, cat, importes] of PLANTILLA.filter(esFija)) {
    const calendario = { startsOn: inicioDeMes(hoy), intervalCount: 1, intervalUnit: 'month' as const, anchorDay: d, endsOn: null }
    const startsOn = fechasDe(calendario, sumarDias(hoy, 1), sumarMeses(hoy, 2))[0]!
    await crearProgramacion(tx, userId, randomUUID(), { ...calendario, startsOn, kind, description, amount: String(importes[0]), isVariableAmount: false, accountId: cuenta.banco, categoryId: cats.get(`${kind}:${cat}`)!, frequency: 'monthly', createsPending: true, reminderDays: null }, hoy)
  }
}
