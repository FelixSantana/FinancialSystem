import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import pg from 'pg'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import { conUsuario, crearDb, type Tx } from '../../src/db/con-usuario.ts'
import * as s from '../../src/db/schema.ts'
import { codigoPg } from '../../src/server/errores.ts'
import { crearCuenta, listarCuentas } from '../../src/modules/cuentas/servicio.ts'
import { resumenFinanciero } from '../../src/modules/resumen/servicio.ts'
import { hoyEn } from '../../src/lib/fechas.ts'
import { BASE, urlDe } from '../preparar.ts'

const pool = new pg.Pool({ connectionString: urlDe('finanzas_app_test'), max: 10 })
const acceso = new pg.Pool({ connectionString: urlDe('finanzas_auth_test'), max: 2 })
const dueno = new pg.Pool({ connectionString: BASE, max: 1 })
const db = crearDb(pool)
afterAll(() => Promise.all([pool.end(), acceso.end(), dueno.end()]))

const HOY = hoyEn(), INICIO = '2026-01-01'
let ana: string, beto: string
async function usuario() {
  const id = randomUUID()
  await acceso.query('insert into auth."user" (id, name, email) values ($1, $2, $3)', [id, 'Prueba', `${id}@ejemplo.test`])
  return id
}
beforeEach(async () => { ana = await usuario(); beto = await usuario() })

const como = <T>(u: string, fn: (tx: Tx) => Promise<T>) => conUsuario(db, u, fn)
const falla = async (p: Promise<unknown>) => { try { await p } catch (e) { return codigoPg(e).code ?? 'sin-codigo' } return 'sin-error' }
const cuenta = (u: string, saldo = '1000.00', extra: Partial<{ currency: 'DOP' | 'USD' | 'EUR'; allowNegative: boolean; name: string }> = {}) =>
  como(u, (tx) => crearCuenta(tx, u, { name: randomUUID(), institution: null, description: null, type: 'bank', currency: 'DOP', openedOn: INICIO, allowNegative: false, openingBalance: saldo, ...extra }))
const pasivo = (u: string, type: 'credit_card' | 'loan', debe?: string) => como(u, async (tx) => {
  const [c] = await tx.insert(s.accounts).values({ userId: u, name: randomUUID(), type, openedOn: INICIO }).returning()
  if (debe) await tx.insert(s.transactions).values({ ...base(u, c!.id, 'opening', debe), direction: -1 })
  return c!.id
})
const base = (u: string, accountId: string, kind: 'income' | 'expense' | 'opening' | 'adjustment', amount: string) =>
  ({ userId: u, accountId, currency: 'DOP', kind, direction: kind === 'expense' ? -1 : 1, amount, status: 'completed' as const, occurredOn: '2026-06-15', description: 'Prueba', idempotencyKey: randomUUID() })
const mover = (u: string, v: ReturnType<typeof base> & Partial<typeof s.transactions.$inferInsert>) =>
  como(u, async (tx) => (await tx.insert(s.transactions).values(v).returning())[0]!)
const saldo = (u: string, id: string) => como(u, async (tx) => (await tx.select({ b: s.accounts.currentBalance }).from(s.accounts).where(eq(s.accounts.id, id)))[0]?.b)
const editar = (u: string, id: string, v: Partial<typeof s.transactions.$inferInsert>) => como(u, (tx) => tx.update(s.transactions).set(v).where(eq(s.transactions.id, id)))
const transferir = (u: string, de: string, a: string, monto: string, { clave = randomUUID() as string, recibe = monto, fin = 'internal' } = {}) =>
  como(u, async (tx) => (await tx.execute<{ id: string }>(sql`select create_transfer(${clave}, ${de}, ${a}, ${monto}, ${recibe}, '2026-06-15', ${fin}::transfer_purpose) as id`)).rows[0]!.id)
const cuadra = async () => expect((await dueno.query('select * from account_balance_drift')).rows).toEqual([])

describe('saldos', () => {
  test('el saldo inicial es un movimiento de apertura', async () => { const c = await cuenta(ana, '1500.25'); expect(await saldo(ana, c)).toBe('1500.25'); await cuadra() })
  test('pendiente no mueve el saldo; ejecutar sí; cancelar no', async () => {
    const c = await cuenta(ana)
    const i = await mover(ana, { ...base(ana, c, 'income', '500.00'), status: 'pending' as never })
    const g = await mover(ana, { ...base(ana, c, 'expense', '300.00'), status: 'pending' as never })
    expect(await saldo(ana, c)).toBe('1000.00')
    await editar(ana, i.id, { status: 'completed' }); expect(await saldo(ana, c)).toBe('1500.00')
    await editar(ana, g.id, { status: 'cancelled' }); expect(await saldo(ana, c)).toBe('1500.00')
    await editar(ana, i.id, { status: 'pending' }); expect(await saldo(ana, c)).toBe('1000.00')
    await cuadra()
  })
  test('corregir importe, cambiar de cuenta y eliminar ajustan los saldos', async () => {
    const a = await cuenta(ana), b = await cuenta(ana)
    const g = await mover(ana, base(ana, a, 'expense', '100.10'))
    await editar(ana, g.id, { amount: '200.20' }); expect(await saldo(ana, a)).toBe('799.80')
    await editar(ana, g.id, { accountId: b }); expect([await saldo(ana, a), await saldo(ana, b)]).toEqual(['1000.00', '799.80'])
    await editar(ana, g.id, { deletedAt: new Date() }); expect(await saldo(ana, b)).toBe('1000.00')
    expect(await falla(editar(ana, g.id, { amount: '1' }))).toBe('FP007')
    const log = await como(ana, (tx) => tx.select().from(s.auditLogs).where(eq(s.auditLogs.recordId, g.id)).orderBy(s.auditLogs.createdAt))
    expect(log.map((l) => l.action)).toEqual(['insert', 'update', 'update', 'soft_delete'])
    await cuadra()
  })
  test('sin errores de punto flotante', async () => {
    const c = await cuenta(ana, '0')
    for (let i = 0; i < 10; i++) await mover(ana, base(ana, c, 'income', '0.10'))
    expect(await saldo(ana, c)).toBe('1.00')
  })
  test('veinte gastos simultáneos no pierden ninguno', async () => {
    const c = await cuenta(ana)
    await Promise.all(Array.from({ length: 20 }, () => mover(ana, base(ana, c, 'expense', '10.00'))))
    expect(await saldo(ana, c)).toBe('800.00'); await cuadra()
  })
  test('saldo insuficiente se rechaza, salvo que la cuenta permita sobregiro', async () => {
    const c = await cuenta(ana), d = await cuenta(ana, '10', { allowNegative: true })
    expect(await falla(mover(ana, base(ana, c, 'expense', '1000.01')))).toBe('FP001'); expect(await saldo(ana, c)).toBe('1000.00')
    await mover(ana, base(ana, d, 'expense', '15')); expect(await saldo(ana, d)).toBe('-5.00')
  })
  test('el saldo no se puede editar ni sembrar a mano, ni borrar historial', async () => {
    const c = await cuenta(ana)
    expect(await falla(como(ana, (tx) => tx.update(s.accounts).set({ currentBalance: '9' }).where(eq(s.accounts.id, c))))).toBe('42501')
    const [x] = await como(ana, (tx) => tx.insert(s.accounts).values({ userId: ana, name: 'x', type: 'cash', openedOn: INICIO, currentBalance: '999' }).returning())
    expect(x!.currentBalance).toBe('0.00')
    expect(await falla(como(ana, (tx) => tx.delete(s.transactions)))).toBe('42501')
    expect(await falla(como(ana, (tx) => tx.delete(s.auditLogs)))).toBe('42501')
  })
  test('un ajuste exige motivo', async () => {
    const c = await cuenta(ana)
    expect(await falla(mover(ana, base(ana, c, 'adjustment', '5')))).toBe('23514')
    await mover(ana, { ...base(ana, c, 'adjustment', '5'), notes: 'Diferencia con el estado de cuenta' }); expect(await saldo(ana, c)).toBe('1005.00')
  })
  test('fechas, estados de cuenta y repetición de clave', async () => {
    const c = await cuenta(ana), v = base(ana, c, 'income', '5')
    expect(await falla(mover(ana, { ...base(ana, c, 'income', '5'), occurredOn: '2999-01-01' }))).toBe('FP003')
    expect(await falla(mover(ana, { ...base(ana, c, 'income', '5'), occurredOn: '2025-12-31' }))).toBe('FP004')
    await mover(ana, v); expect(await falla(mover(ana, v))).toBe('23505'); expect(await saldo(ana, c)).toBe('1005.00')
    expect(await falla(como(ana, (tx) => tx.update(s.accounts).set({ status: 'closed' }).where(eq(s.accounts.id, c))))).toBe('FP010')
    await como(ana, (tx) => tx.update(s.accounts).set({ status: 'inactive' }).where(eq(s.accounts.id, c)))
    expect(await falla(mover(ana, base(ana, c, 'income', '5')))).toBe('FP002')
  })
  test('categoría del mismo tipo', async () => {
    const c = await cuenta(ana)
    const [cat] = await como(ana, (tx) => tx.select().from(s.categories).where(eq(s.categories.kind, 'income')))
    expect(await falla(mover(ana, { ...base(ana, c, 'expense', '5'), categoryId: cat!.id }))).toBe('FP005')
  })
})

describe('transferencias', () => {
  test('mueve el dinero en dos patas y no es ingreso ni gasto', async () => {
    const a = await cuenta(ana), b = await cuenta(ana, '0'), id = await transferir(ana, a, b, '250.00')
    expect([await saldo(ana, a), await saldo(ana, b)]).toEqual(['750.00', '250.00'])
    const patas = await como(ana, (tx) => tx.select().from(s.transactions).where(eq(s.transactions.transferId, id)))
    expect(patas.map((p) => p.kind).sort()).toEqual(['transfer_in', 'transfer_out'])
    await como(ana, (tx) => tx.execute(sql`select delete_transfer(${id})`))
    expect([await saldo(ana, a), await saldo(ana, b)]).toEqual(['1000.00', '0.00']); await cuadra()
  })
  test('si falla una pata no queda nada', async () => {
    const a = await cuenta(ana, '10'), b = await cuenta(ana, '0')
    expect(await falla(transferir(ana, a, b, '11'))).toBe('FP001')
    expect((await como(ana, (tx) => tx.select().from(s.transfers)))).toHaveLength(0)
  })
  test('repetir la misma clave, incluso a la vez, no duplica', async () => {
    const a = await cuenta(ana), b = await cuenta(ana, '0'), clave = randomUUID()
    const ids = await Promise.all([1, 2, 3, 4].map(() => transferir(ana, a, b, '100', { clave })))
    expect(new Set(ids).size).toBe(1); expect(await saldo(ana, a)).toBe('900.00')
    expect(await falla(transferir(ana, a, b, '200', { clave }))).toBe('FP008')
  })
  test('cruzadas y simultáneas no se bloquean', async () => {
    const a = await cuenta(ana), b = await cuenta(ana)
    await Promise.all(Array.from({ length: 16 }, (_, i) => (i % 2 ? transferir(ana, a, b, '10') : transferir(ana, b, a, '10'))))
    expect([await saldo(ana, a), await saldo(ana, b)]).toEqual(['1000.00', '1000.00']); await cuadra()
  })
  test('entre monedas guarda ambos importes; en la misma deben ser iguales', async () => {
    const a = await cuenta(ana, '6000'), u = await cuenta(ana, '0', { currency: 'USD' }), b = await cuenta(ana, '0')
    await transferir(ana, a, u, '6000', { recibe: '100' }); expect([await saldo(ana, a), await saldo(ana, u)]).toEqual(['0.00', '100.00'])
    expect(await falla(transferir(ana, await cuenta(ana), b, '100', { recibe: '99' }))).toBe('FP009')
  })
  test('no se puede alterar una sola pata', async () => {
    const a = await cuenta(ana), b = await cuenta(ana, '0'), id = await transferir(ana, a, b, '50')
    const [p] = await como(ana, (tx) => tx.select().from(s.transactions).where(eq(s.transactions.transferId, id)))
    expect(await falla(editar(ana, p!.id, { amount: '40' }))).toBe('FP009')
    expect(await falla(editar(ana, p!.id, { deletedAt: new Date() }))).toBe('FP009')
  })
})

describe('tarjetas y deudas', () => {
  test('el consumo es gasto y deuda; el pago baja la deuda y no es otro gasto', async () => {
    const banco = await cuenta(ana, '5000'), t = await pasivo(ana, 'credit_card')
    await mover(ana, base(ana, t, 'expense', '1200')); expect([await saldo(ana, banco), await saldo(ana, t)]).toEqual(['5000.00', '-1200.00'])
    await mover(ana, { ...base(ana, t, 'expense', '30'), chargeType: 'interest' })
    await transferir(ana, banco, t, '1230', { fin: 'card_payment' }); expect([await saldo(ana, banco), await saldo(ana, t)]).toEqual(['3770.00', '0.00'])
    const r = await como(ana, async (tx) => ({
      gasto: (await tx.execute(sql`select sum(amount) as total from transactions where kind = 'expense'`)).rows[0]!.total,
      tipos: (await tx.execute(sql`select movement from credit_card_transactions order by movement`)).rows.map((x) => x.movement),
    }))
    expect(r).toEqual({ gasto: '1230.00', tipos: ['interest', 'payment', 'purchase'] })
  })
  test('no se paga más de lo que se debe en un préstamo', async () => {
    const banco = await cuenta(ana, '5000'), d = await pasivo(ana, 'loan', '2000')
    await transferir(ana, banco, d, '1500', { fin: 'debt_payment' }); expect(await saldo(ana, d)).toBe('-500.00')
    expect(await falla(transferir(ana, banco, d, '500.01', { fin: 'debt_payment' }))).toBe('FP006')
  })
  test('una tarjeta no acepta una cuenta de banco', async () => {
    const c = await cuenta(ana)
    expect(await falla(como(ana, (tx) => tx.insert(s.creditCards).values({ userId: ana, accountId: c, creditLimit: '1', closingDay: 5, dueDay: 25 })))).toBe('FP011')
  })
})

describe('resumen', () => {
  test('separa contable, comprometido, disponible y proyectado, por moneda', async () => {
    const c = await cuenta(ana, '1000'), t = await pasivo(ana, 'credit_card'); await cuenta(ana, '50', { currency: 'USD' })
    await mover(ana, base(ana, t, 'expense', '80'))
    await mover(ana, { ...base(ana, c, 'income', '500'), status: 'pending' as never }); await mover(ana, { ...base(ana, c, 'expense', '200'), status: 'pending' as never })
    const [g] = await como(ana, (tx) => tx.insert(s.savingsGoals).values({ userId: ana, name: 'Fondo', targetAmount: '900', accountId: c }).returning())
    await como(ana, (tx) => tx.insert(s.savingsContributions).values({ userId: ana, goalId: g!.id, amount: '100', contributedOn: HOY, idempotencyKey: randomUUID() }))
    const r = await como(ana, (tx) => resumenFinanciero(tx, HOY))
    expect(r[0]).toEqual({ currency: 'DOP', book: '1000.00', reserved: '100.00', committed: '200.00', available: '700.00', expected_income: '500.00', projected: '1300.00', owed: '80.00' })
    expect(r[1]).toMatchObject({ currency: 'USD', book: '50.00', available: '50.00' })
  })
})

describe('aislamiento y permisos', () => {
  test('alta de usuario crea perfil y catálogos', async () => {
    const r = await como(ana, async (tx) => ({ u: await tx.select().from(s.users), c: await tx.select().from(s.categories) }))
    expect(r.u).toHaveLength(1); expect(r.u[0]).toMatchObject({ id: ana, baseCurrency: 'DOP', timeZone: 'America/Santo_Domingo', reminderDays: [7, 3, 1] }); expect(r.c).toHaveLength(23)
  })
  test('un usuario no ve, cambia ni suplanta a otro', async () => {
    const a = await cuenta(ana), m = await mover(ana, base(ana, a, 'income', '5')), b = await cuenta(beto)
    expect((await como(beto, listarCuentas)).map((c) => c.id)).toEqual([b])
    await editar(beto, m.id, { amount: '1' }); expect(await saldo(ana, a)).toBe('1005.00')
    expect(await falla(mover(beto, base(ana, a, 'income', '5')))).toBe('42501')
    expect(await falla(mover(beto, base(beto, a, 'income', '5')))).toBe('23503')
    expect(await falla(transferir(beto, b, a, '5'))).not.toBe('sin-error'); expect(await saldo(beto, b)).toBe('1000.00')
  })
  test('sin usuario en la sesión no se ve nada', async () => {
    await cuenta(ana)
    expect((await db.select().from(s.accounts))).toHaveLength(0); expect((await db.select().from(s.users))).toHaveLength(0)
  })
  test('la identidad no queda pegada a la conexión', async () => {
    const uno = new pg.Pool({ connectionString: urlDe('finanzas_app_test'), max: 1 }), d1 = crearDb(uno)
    await conUsuario(d1, ana, (tx) => tx.select().from(s.users)); expect(await d1.select().from(s.users)).toHaveLength(0); await uno.end()
  })
  test('cada rol ve solo su esquema', async () => {
    expect(await falla(pool.query('select * from auth.session'))).toBe('42501')
    expect(await falla(acceso.query('select * from public.accounts'))).toBe('42501')
  })
  test('toda tabla tiene RLS con política', async () => {
    const r = await dueno.query(`select tablename from pg_tables t where schemaname = 'public' and (not rowsecurity or not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename))`)
    expect(r.rows).toEqual([])
  })
})
