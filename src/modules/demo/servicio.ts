import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { Tx } from '../../db/con-usuario.ts'
import { accounts, budgets, categories, creditCards, debts, transactions } from '../../db/schema.ts'
import { finDeMes, inicioDeMes, sumarDias, sumarMeses } from '../../lib/fechas.ts'
import { crearPasivo } from '../cuentas/servicio.ts'
import { registrarPago } from '../deudas/servicio.ts'
import { crearMeta, mover as moverMeta } from '../metas/servicio.ts'
import { pagarTarjeta } from '../tarjetas/servicio.ts'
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

// Consumos de la tarjeta de ejemplo: [día, descripción, categoría, importes por mes].
const CONSUMOS: [number, string, string, number[]][] = [[7, 'Combustible', 'Combustible', [1800, 1650]], [12, 'Música y video', 'Suscripciones', [650]], [17, 'Ropa', 'Compras personales', [2200, 0, 1900]]]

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
  const cuenta = { banco: await abrir('Banco principal', 'bank', '52000', 'Banco de ejemplo'), efectivo: await abrir('Efectivo', 'cash', '3000', null) }
  const ahorro = await abrir('Ahorros', 'savings', '10000', 'Banco de ejemplo')
  const cats = new Map((await tx.select().from(categories)).map((c) => [`${c.kind}:${c.name}`, c.id]))

  const abrirPasivo = (name: string, type: 'credit_card' | 'loan', debe: string) => crearPasivo(tx, userId, { name: `${name} (demo)`, institution: 'Banco de ejemplo', currency: 'DOP', openedOn: inicio, type, isDemo: true }, debe)
  const tarjeta = await abrirPasivo('Tarjeta', 'credit_card', '0'), prestamo = await abrirPasivo('Préstamo personal', 'loan', '60000'), dia5 = inicio.slice(0, 8) + '05'
  await tx.insert(creditCards).values({ accountId: tarjeta, userId, creditLimit: '30000', closingDay: 20, dueDay: 10, annualRate: '60' })
  await tx.insert(debts).values({ accountId: prestamo, userId, creditor: 'Banco de ejemplo', originalAmount: '60000', startsOn: inicio, annualRate: '18', installmentAmount: '3000', nextPaymentOn: dia5, anchorDay: 5, payFromAccountId: cuenta.banco })

  for (let m = 0; m < 6; m++) {
    const mes = sumarMeses(inicio, m), dia = (d: number) => { const x = mes.slice(0, 8) + String(d).padStart(2, '0'); return x > finDeMes(mes) ? finDeMes(mes) : x }
    const filas = PLANTILLA.map(([d, kind, description, cat, importes, expenseType, donde]) => ({
      userId, accountId: cuenta[donde], currency: 'DOP', kind, direction: kind === 'income' ? 1 : -1, amount: String(importes[m % importes.length]),
      status: dia(d) <= hoy ? 'completed' as const : 'pending' as const, occurredOn: dia(d), description, categoryId: cats.get(`${kind}:${cat}`) ?? null, expenseType, idempotencyKey: randomUUID(),
      isUncertain: description === 'Proyecto independiente' && dia(d) > hoy,
    })).filter((x, i) => x.amount !== '0' && (x.status === 'completed' || !esFija(PLANTILLA[i]!)))
    const mover = (a: string, monto: string, d: number) => dia(d) <= hoy ? tx.execute(sql`select create_transfer(${randomUUID()}, ${cuenta.banco}, ${a}, ${monto}, ${monto}, ${dia(d)}::date)`) : null
    await mover(cuenta.efectivo, '7000', 2)
    await tx.insert(transactions).values(filas)
    await mover(ahorro, '3000', 16)
    const compras = CONSUMOS.map(([d, description, cat, importes]) => ({ userId, accountId: tarjeta, currency: 'DOP', kind: 'expense' as const, direction: -1, amount: String(importes[m % importes.length]), status: 'completed' as const, occurredOn: dia(d), description, categoryId: cats.get(`expense:${cat}`) ?? null, idempotencyKey: randomUUID() }))
      .filter((x) => x.amount !== '0' && x.occurredOn <= hoy)
    // Cada mes paga lo consumido el mes anterior: el corte es el 20 y vence el 10.
    if (m > 0 && dia(8) <= hoy) { const antes = CONSUMOS.reduce((s, [, , , l]) => s + l[(m - 1) % l.length]!, 0); await pagarTarjeta(tx, randomUUID(), { cardId: tarjeta, fromAccountId: cuenta.banco, fromAmount: String(antes), occurredOn: dia(8), notes: null }) }
    if (compras.length) await tx.insert(transactions).values(compras)
    if (dia(5) <= hoy) {
      const [i] = (await tx.execute<{ importe: string; interes: string }>(sql`select amount::text as importe, interest::text as interes from debt_installments where account_id = ${prestamo} and n = 0`)).rows
      if (i) await registrarPago(tx, userId, randomUUID(), { debtId: prestamo, accountId: cuenta.banco, total: i.importe, interest: i.interes, categoryId: cats.get('expense:Deudas') ?? null, isExtra: false, paidOn: dia(5), notes: null })
    }
  }
  for (const [d, kind, description, cat, importes] of PLANTILLA.filter(esFija)) {
    const calendario = { startsOn: inicioDeMes(hoy), intervalCount: 1, intervalUnit: 'month' as const, anchorDay: d, endsOn: null }
    const startsOn = fechasDe(calendario, sumarDias(hoy, 1), sumarMeses(hoy, 2))[0]!
    await crearProgramacion(tx, userId, randomUUID(), { ...calendario, startsOn, kind, description, amount: String(importes[0]), isVariableAmount: false, isUncertain: false, accountId: cuenta.banco, categoryId: cats.get(`${kind}:${cat}`)!, frequency: 'monthly', createsPending: true, reminderDays: null }, hoy)
  }

  // Si ya tienes un presupuesto real de esa categoría, no se toca.
  await tx.insert(budgets).values(([['Supermercado', '6000'], ['Transporte', '4000'], ['Entretenimiento', '2000'], ['Servicios', '3000'], ['Alimentación', '8000']] as const)
    .flatMap(([cat, amount]) => { const categoryId = cats.get(`expense:${cat}`); return categoryId ? [{ userId, categoryId, amount, currency: 'DOP', period: 'monthly' as const, startsOn: inicioDeMes(hoy), isDemo: true }] : [] })).onConflictDoNothing()
  const meta = async (name: string, targetAmount: string, meses: number, priority: number, monto: string) => {
    const id = await crearMeta(tx, userId, randomUUID(), { name: `${name} (demo)`, description: null, targetAmount, targetOn: finDeMes(sumarMeses(hoy, meses)), accountId: ahorro, priority })
    await moverMeta(tx, userId, randomUUID(), { goalId: id, tipo: 'aportar', otherAccountId: ahorro, amount: monto, occurredOn: hoy, notes: null })
  }
  await meta('Fondo de emergencia', '60000', 12, 1, '15000')
  await meta('Computadora', '45000', 8, 2, '8000')
}
