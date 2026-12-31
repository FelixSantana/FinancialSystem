import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import { accounts, categories, debts, savingsContributions, savingsGoals } from '../../src/db/schema.ts'
import { finDeMes, hoyEn, inicioDeMes, sumarDias, sumarMeses } from '../../src/lib/fechas.ts'
import { listarAvisos, refrescarAvisos } from '../../src/modules/avisos/servicio.ts'
import { eventos, proximosCompromisos } from '../../src/modules/calendario/servicio.ts'
import { ajustarSaldo } from '../../src/modules/cuentas/servicio.ts'
import { cambiosDeuda, nuevaDeuda, pagoDeuda } from '../../src/modules/deudas/esquema.ts'
import { crearDeuda, editarDeuda, eliminarPago, listarDeudas, registrarPago, verDeuda } from '../../src/modules/deudas/servicio.ts'
import { cargarDemo, eliminarDemo } from '../../src/modules/demo/servicio.ts'
import { crearMeta, editarMeta, eliminarAporte, listarMetas, mover, verMeta } from '../../src/modules/metas/servicio.ts'
import { crearMovimiento, editarMovimiento, eliminarMovimiento, verMovimiento } from '../../src/modules/movimientos/servicio.ts'
import { presupuesto } from '../../src/modules/presupuestos/esquema.ts'
import { crearPresupuesto, editarPresupuesto, eliminarPresupuesto, listarPresupuestos, pausarPresupuesto } from '../../src/modules/presupuestos/servicio.ts'
import { indicadores, resumenFinanciero } from '../../src/modules/resumen/servicio.ts'
import { nuevaTarjeta } from '../../src/modules/tarjetas/esquema.ts'
import { crearTarjeta, listarTarjetas, pagarTarjeta, verTarjeta } from '../../src/modules/tarjetas/servicio.ts'
import { abrir, falla } from '../apoyo.ts'

const { como, cuenta, usuario, sinDeriva, cerrar } = abrir()
const HOY = hoyEn(), D = (n: number) => sumarDias(HOY, n), diaDe = (f: string) => Number(f.slice(8)), INICIO = '2026-01-01'
let ana: string, beto: string, banco: string, cats: Map<string, string>
beforeEach(async () => { ana = await usuario(); beto = await usuario(); banco = await cuenta(ana, '50000'); cats = new Map((await como(ana, (tx) => tx.select().from(categories))).filter((c) => c.kind === 'expense').map((c) => [c.name, c.id])) })
afterAll(cerrar)

const saldo = async (id: string, u = ana) => (await como(u, (tx) => tx.select({ b: accounts.currentBalance }).from(accounts).where(eq(accounts.id, id))))[0]?.b
const gastar = (accountId: string, amount: string, occurredOn: string, cat = 'Supermercado', extra = {}) => como(ana, (tx) => crearMovimiento(tx, ana, randomUUID(), { kind: 'expense', description: 'Compra', amount, occurredOn, accountId, categoryId: cats.get(cat)!, subcategoryId: null, paymentMethodId: null, status: 'completed', expenseType: 'variable', chargeType: null, incomeSource: null, isUncertain: false, notes: null, ...extra }))
const tarjeta = (extra = {}, u = ana) => como(u, (tx) => crearTarjeta(tx, u, nuevaTarjeta.parse({ name: randomUUID(), creditLimit: '10000', closingDay: diaDe(D(-5)), dueDay: diaDe(D(3)), currency: 'DOP', owed: '0', openedOn: INICIO, ...extra })))
const pagarT = (cardId: string, fromAmount: string, occurredOn = HOY, clave: string = randomUUID()) => como(ana, (tx) => pagarTarjeta(tx, clave, { cardId, fromAccountId: banco, fromAmount, occurredOn, notes: null }))
const ver = async (id: string) => (await como(ana, (tx) => verTarjeta(tx, id)))!
const resumen = async (hasta = D(400)) => (await como(ana, (tx) => resumenFinanciero(tx, hasta))).find((x) => x.currency === 'DOP')!
const avisosDe = async (id: string) => { await como(ana, refrescarAvisos); return (await como(ana, listarAvisos)).filter((x) => x.entityId === id && !x.readAt) }

describe('tarjetas', () => {
  test('consumir es gasto y deuda; pagar baja la deuda y el banco sin otro gasto', async () => {
    const t = await tarjeta()
    await gastar(t, '3000', HOY); await gastar(t, '200', HOY, 'Otros', { chargeType: 'interest' })
    expect([await saldo(banco), await saldo(t)]).toEqual(['50000.00', '-3200.00'])
    const clave = randomUUID(); await pagarT(t, '1200', HOY, clave); await pagarT(t, '1200', HOY, clave)
    expect([await saldo(banco), await saldo(t)]).toEqual(['48800.00', '-2000.00'])
    expect(await ver(t)).toMatchObject({ limite: '10000.00', usado: '2000.00', disponible: '8000.00', uso: '20.0' })
    expect((await como(ana, (tx) => indicadores(tx, 'DOP', HOY))).gastos.valor).toBe('3200.00')
    expect(await sinDeriva()).toEqual([])
  })
  test('al corte se debe lo consumido hasta ese día; los pagos posteriores lo bajan y lo nuevo espera', async () => {
    const t = await tarjeta()
    const { ultimoCorte } = await ver(t)
    expect(ultimoCorte).toBe(D(-5))
    await gastar(t, '1000', sumarDias(ultimoCorte, -3)); await gastar(t, '500', ultimoCorte); await gastar(t, '700', sumarDias(ultimoCorte, 1))
    expect(await ver(t)).toMatchObject({ usado: '2200.00', facturado: '1500.00', porPagar: '1500.00', vence: D(3), proximoCorte: sumarMeses(ultimoCorte, 1).slice(0, 7) + D(-5).slice(7) })
    expect((await como(ana, (tx) => proximosCompromisos(tx, 'DOP', D(30)))).map((c) => [c.origen, c.entidad, c.signedAmount, c.occurredOn])).toEqual([['card', t, '-1500.00', D(3)]])
    expect(await resumen()).toMatchObject({ committed: '1500.00', available: '48500.00', owed: '2200.00' })
    expect((await avisosDe(t)).map((a) => a.type)).toEqual(['card_due'])
    await pagarT(t, '1500'); expect(await ver(t)).toMatchObject({ porPagar: '0.00', usado: '700.00' })
    expect(await avisosDe(t)).toEqual([]); expect((await resumen()).committed).toBe('0')
  })
  test('anular el pago devuelve la deuda, el saldo y el aviso', async () => {
    const t = await tarjeta(); await gastar(t, '1000', D(-6)); expect(await avisosDe(t)).toHaveLength(1)
    const id = await pagarT(t, '1000'); expect(await avisosDe(t)).toHaveLength(0)
    const mov = (await como(ana, (tx) => tx.execute<{ id: string }>(sql`select id from transactions where transfer_id = ${id} and kind = 'transfer_out'`))).rows[0]!.id
    await como(ana, (tx) => eliminarMovimiento(tx, mov)); expect([await saldo(banco), await saldo(t)]).toEqual(['50000.00', '-1000.00']); expect(await avisosDe(t)).toHaveLength(1)
  })
  test('avisa del uso del límite por tramos y retira el aviso si baja', async () => {
    const t = await tarjeta({ closingDay: diaDe(D(5)), dueDay: diaDe(D(20)) }), uso = async () => (await avisosDe(t)).filter((a) => a.type === 'card_usage').map((a) => a.body)
    await gastar(t, '7400', HOY); expect(await uso()).toEqual([])
    await gastar(t, '200', HOY); expect(await uso()).toEqual(['Usaste el 76.0% del límite. Te quedan RD$ 2,400.00.'])
    await gastar(t, '1500', HOY); expect(await uso()).toEqual(['Usaste el 91.0% del límite. Te quedan RD$ 900.00.'])
    await pagarT(t, '5000'); expect(await uso()).toEqual([])
    await gastar(t, '5000', HOY); expect(await uso()).toHaveLength(1)
  })
  test('corte y límite del 31 caen en el último día de los meses cortos', async () => {
    const t = await tarjeta({ closingDay: 31, dueDay: 31 })
    const f = async (m: string) => (await como(ana, (tx) => eventos(tx, `${m}-01`, finDeMes(`${m}-01`)))).filter((e) => e.origen === 'card' && e.entidad === t).map((e) => e.occurredOn)
    expect(await f('2027-02')).toEqual(['2027-02-28', '2027-02-28']); expect(await f('2028-02')).toEqual(['2028-02-29', '2028-02-29']); expect(await f('2027-04')).toEqual(['2027-04-30', '2027-04-30'])
  })
  test('el ajuste se escribe como deuda; el crédito nunca es dinero disponible', async () => {
    const t = await tarjeta({ owed: '2500' }); expect(await saldo(t)).toBe('-2500.00')
    await como(ana, (tx) => ajustarSaldo(tx, ana, t, randomUUID(), '3000', 'Cargo no registrado', HOY)); expect(await saldo(t)).toBe('-3000.00'); expect((await resumen(HOY)).book).toBe('50000.00')
  })
})

const cats2 = () => cats.get('Deudas')!
const deuda = (extra = {}) => como(ana, (tx) => crearDeuda(tx, ana, nuevaDeuda.parse({ name: randomUUID(), creditor: 'Banco', originalAmount: '12000', owed: '12000', currency: 'DOP', startsOn: INICIO, installmentAmount: '2000', nextPaymentOn: D(3), annualRate: '12', ...extra })))
const pagar = (debtId: string, extra: Record<string, unknown> = {}, clave: string = randomUUID()) => como(ana, (tx) => registrarPago(tx, ana, clave, pagoDeuda.parse({ debtId, accountId: banco, total: '2000', interest: '120', categoryId: cats2(), paidOn: HOY, ...extra })))
const leer = async (id: string) => (await como(ana, (tx) => verDeuda(tx, id)))!

describe('deudas', () => {
  test('una cuota separa capital e interés, avanza la fecha y no se duplica', async () => {
    const x = await deuda(), clave = randomUUID()
    expect((await leer(x)).deuda).toMatchObject({ pendiente: '12000.00', proximaCuota: '2000.00', proximoInteres: '120.00', proximoPago: D(3) })
    await pagar(x, {}, clave); await pagar(x, {}, clave)
    expect([await saldo(banco), await saldo(x)]).toEqual(['48000.00', '-10120.00'])
    const r = await leer(x); expect(r.deuda).toMatchObject({ capitalPagado: '1880.00', interesPagado: '120.00', proximoPago: sumarMeses(D(3), 1) }); expect(r.pagos).toMatchObject([{ total: '2000.00', capital: '1880.00', interes: '120.00', vencia: D(3) }])
    expect((await como(ana, (tx) => indicadores(tx, 'DOP', HOY))).gastos.valor).toBe('120.00'); expect(await sinDeriva()).toEqual([])
  })
  test('un abono extraordinario baja la deuda sin mover la próxima cuota', async () => {
    const x = await deuda(); await pagar(x, { total: '5000', interest: '0', isExtra: 'on' })
    expect((await leer(x)).deuda).toMatchObject({ pendiente: '7000.00', proximoPago: D(3) })
  })
  test('saldar la marca pagada; anular el pago la reactiva; no se paga de más', async () => {
    const x = await deuda({ annualRate: '' })
    expect(await falla(pagar(x, { total: '12000.01', interest: '0' }))).toBe('FP006'); expect(await saldo(banco)).toBe('50000.00')
    const id = await pagar(x, { total: '12000', interest: '0' }); expect((await leer(x)).deuda).toMatchObject({ status: 'paid', pendiente: '0.00', avance: '100.0', proximoPago: null })
    expect((await como(ana, (tx) => proximosCompromisos(tx, 'DOP', D(400))))).toEqual([])
    await como(ana, (tx) => eliminarPago(tx, id)); expect((await leer(x)).deuda).toMatchObject({ status: 'active', proximoPago: D(3) }); expect(await saldo(banco)).toBe('50000.00')
  })
  test('eliminar el interés desde Movimientos anula el pago completo; no se edita suelto', async () => {
    const x = await deuda(); await pagar(x)
    const mov = (await como(ana, (tx) => tx.execute<{ id: string }>(sql`select id from transactions where kind = 'expense'`))).rows[0]!.id
    expect((await como(ana, (tx) => verMovimiento(tx, mov)))!.deuda).toBe(x)
    expect(await falla(como(ana, (tx) => editarMovimiento(tx, mov, { kind: 'expense', amount: '1', accountId: banco } as never)))).toMatch(/pago de deuda/)
    await como(ana, (tx) => eliminarMovimiento(tx, mov)); expect([await saldo(banco), await saldo(x), (await leer(x)).pagos.length]).toEqual(['50000.00', '-12000.00', 0])
  })
  test('anular una cuota vieja deja por pagar la última, no dos', async () => {
    const x = await deuda({ annualRate: '' }), uno = await pagar(x, { interest: '0' }); await pagar(x, { interest: '0' })
    await como(ana, (tx) => eliminarPago(tx, uno)); const r = await leer(x)
    expect(r.deuda.proximoPago).toBe(sumarMeses(D(3), 1)); expect(r.pagos.map((p) => p.vencia)).toEqual([D(3)])
  })
  test('las cuotas del año suman la deuda más su interés, y una del 31 no se desplaza', async () => {
    const x = await deuda({ annualRate: '', nextPaymentOn: '2027-01-31' }); expect((await leer(x)).cuotas.slice(0, 3).map((c) => c.vence)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
    await pagar(x, { interest: '0' }); expect((await leer(x)).deuda.proxima).toBe('2027-02-28'); await como(ana, (tx) => editarDeuda(tx, x, cambiosDeuda.parse({ name: 'Otra', creditor: 'B', originalAmount: '12000', installmentAmount: '2000', nextPaymentOn: '2027-02-28' })))
    await pagar(x, { interest: '0' }); expect((await leer(x)).deuda.proxima).toBe('2027-03-31')
    const y = await deuda({ originalAmount: '3000', owed: '3000' }), c = (await leer(y)).cuotas; expect(c.map((k) => [k.importe, k.interes])).toEqual([['2000.00', '30.00'], ['1040.30', '10.30']])
  })
  test('el dinero prestado entra a la cuenta sin contar como ingreso', async () => {
    const x = await deuda({ depositTo: banco, startsOn: HOY }); expect([await saldo(banco), await saldo(x)]).toEqual(['62000.00', '-12000.00'])
    expect((await como(ana, (tx) => indicadores(tx, 'DOP', HOY))).ingresos.valor).toBe('0.00')
  })
  test('tarjeta y préstamo se comprometen una sola vez cada uno', async () => {
    const t = await tarjeta(); await gastar(t, '1000', D(-6)); await deuda({ annualRate: '', originalAmount: '2000', owed: '2000' })
    expect(await resumen(D(3))).toMatchObject({ owed: '3000.00', committed: '3000.00', available: '47000.00' })
  })
  test('sin cuota ni vencimiento no se acepta, ni gastos sueltos en un préstamo', async () => {
    expect(nuevaDeuda.safeParse({ name: 'x', creditor: 'y', originalAmount: '1', owed: '1', currency: 'DOP', startsOn: INICIO, installmentAmount: '' }).success).toBe(false)
    const x = await deuda({ installmentAmount: '', nextPaymentOn: '', dueOn: D(5) }); expect((await leer(x)).deuda).toMatchObject({ proximoPago: D(5), proximaCuota: '12000.00' })
    expect(await falla(gastar(x, '10', HOY))).toMatch(/Registrar pago/)
  })
})

describe('presupuestos', () => {
  const crear = (extra = {}, id: string = randomUUID()) => como(ana, (tx) => crearPresupuesto(tx, ana, id, presupuesto.parse({ categoryId: cats.get('Supermercado'), amount: '1000', period: 'monthly', alertThresholds: ['50', '75', '90', '100'], ...extra }), HOY))
  const uno = async (id: string) => (await como(ana, listarPresupuestos)).find((b) => b.id === id)!
  test('cuenta lo gastado en banco y tarjeta, no lo pendiente ni los pagos ni el mes pasado', async () => {
    const id = await crear(), t = await tarjeta()
    await gastar(banco, '300', HOY); await gastar(t, '200', HOY); await gastar(banco, '50', HOY, 'Supermercado', { status: 'pending' }); await gastar(banco, '999', sumarDias(inicioDeMes(HOY), -1)); await gastar(banco, '999', HOY, 'Transporte'); await pagarT(t, '200')
    expect(await uno(id)).toMatchObject({ gastado: '500.00', porPagar: '50.00', restante: '500.00', uso: '50.0', desde: inicioDeMes(HOY), hasta: finDeMes(HOY) })
  })
  test('avisa en cada umbral elegido, una vez, y al pasarse dice por cuánto', async () => {
    const id = await crear({ alertThresholds: ['75', '100'] }), textos = async () => (await avisosDe(id)).map((a) => a.body)
    await gastar(banco, '600', HOY); expect(await textos()).toEqual([])
    await gastar(banco, '200', HOY); expect(await textos()).toEqual(['Usaste el 80.0%. Te quedan RD$ 200.00.']); expect(await textos()).toHaveLength(1)
    await gastar(banco, '350', HOY); expect(await textos()).toEqual(['Te pasaste por RD$ 150.00 de RD$ 1,000.00.'])
    await como(ana, (tx) => editarPresupuesto(tx, id, { amount: '9000.00', alertThresholds: [75, 100], period: 'monthly', startsOn: null, endsOn: null })); expect(await textos()).toEqual([])
    await como(ana, (tx) => editarPresupuesto(tx, id, { amount: '1000.00', alertThresholds: [75, 100], period: 'monthly', startsOn: null, endsOn: null })); expect(await textos()).toHaveLength(1)
    await como(ana, (tx) => pausarPresupuesto(tx, id, false)); expect(await textos()).toEqual([])
  })
  test('trimestral y personalizado usan sus fechas; no se repite el mensual', async () => {
    const q = await uno(await crear({ period: 'quarterly' })); expect([Number(q.desde.slice(5, 7)) % 3, diaDe(q.desde), q.hasta]).toEqual([1, 1, finDeMes(sumarMeses(q.desde, 2))])
    const p = await crear({ period: 'custom', startsOn: D(-3), endsOn: D(-1) }); await gastar(banco, '40', D(-2)); await gastar(banco, '60', HOY); expect(await uno(p)).toMatchObject({ gastado: '40.00', vigente: false })
    const id = randomUUID(); await crear({}, id); await crear({}, id); expect(await falla(crear())).toBe('23505')
    await como(ana, (tx) => eliminarPresupuesto(tx, id)); await crear()
    expect(presupuesto.safeParse({ categoryId: cats.get('Otros'), amount: '1', period: 'custom', alertThresholds: [] }).success).toBe(false)
  })
})

describe('metas', () => {
  const crear = (accountId: string, targetAmount = '1000') => como(ana, (tx) => crearMeta(tx, ana, randomUUID(), { name: 'Meta', description: null, targetAmount, targetOn: sumarMeses(HOY, 4), accountId, priority: 1 }))
  const mueve = (goalId: string, tipo: 'aportar' | 'retirar', otherAccountId: string, amount: string, clave: string = randomUUID()) => como(ana, (tx) => mover(tx, ana, clave, { goalId, tipo, otherAccountId, amount, occurredOn: HOY, notes: null }))
  const leerMeta = async (id: string) => (await como(ana, (tx) => verMeta(tx, id)))!
  test('aportar desde otra cuenta es transferencia; desde la misma, solo aparta', async () => {
    const ahorro = await cuenta(ana, '500'), g = await crear(ahorro), clave = randomUUID()
    await mueve(g, 'aportar', banco, '300', clave); await mueve(g, 'aportar', banco, '300', clave); await mueve(g, 'aportar', ahorro, '100')
    expect([await saldo(banco), await saldo(ahorro)]).toEqual(['49700.00', '800.00'])
    expect((await leerMeta(g)).meta).toMatchObject({ ahorrado: '400.00', restante: '600.00', avance: '40.0', porMes: '150.00', status: 'active', sinRespaldo: false })
    expect(await resumen()).toMatchObject({ book: '50500.00', reserved: '400.00', available: '50100.00' })
    const k = await como(ana, (tx) => indicadores(tx, 'DOP', HOY)); expect([k.ingresos.valor, k.gastos.valor]).toEqual(['0.00', '0.00'])
  })
  test('no se aparta dos veces el mismo dinero ni se retira más de lo ahorrado', async () => {
    const ahorro = await cuenta(ana, '500'), a = await crear(ahorro), b = await crear(ahorro)
    await mueve(a, 'aportar', ahorro, '400'); expect(await falla(mueve(b, 'aportar', ahorro, '100.01'))).toBe('FP013'); await mueve(b, 'aportar', ahorro, '100')
    expect(await falla(mueve(b, 'retirar', ahorro, '100.01'))).toBe('FP014'); await mueve(b, 'retirar', banco, '100'); expect(await saldo(ahorro)).toBe('400.00')
  })
  test('aportes simultáneos no se saltan el límite de la cuenta', async () => {
    const ahorro = await cuenta(ana, '500'), g = await Promise.all([1, 2, 3].map(() => crear(ahorro))), r = await Promise.all(g.map((x) => falla(mueve(x, 'aportar', ahorro, '300'))))
    expect(r.sort()).toEqual(['FP013', 'FP013', 'sin-error'])
  })
  test('se cumple al llegar y vuelve a activa al deshacer, incluso desde Movimientos', async () => {
    const ahorro = await cuenta(ana, '0'), g = await crear(ahorro); await mueve(g, 'aportar', banco, '1000'); expect((await leerMeta(g)).meta.status).toBe('achieved'); expect((await resumen()).reserved).toBe('1000.00')
    const mov = (await como(ana, (tx) => tx.execute<{ id: string }>(sql`select id from transactions where kind = 'transfer_in'`))).rows[0]!.id
    await como(ana, (tx) => eliminarMovimiento(tx, mov)); const m = await leerMeta(g); expect([m.meta.status, m.meta.ahorrado, m.aportes.length, await saldo(banco)]).toEqual(['active', '0.00', 0, '50000.00'])
    await mueve(g, 'aportar', banco, '10'); await como(ana, async (tx) => eliminarAporte(tx, (await verMeta(tx, g))!.aportes[0]!.id)); expect(await saldo(banco)).toBe('50000.00')
  })
  test('cancelar libera lo apartado; no se cambia de cuenta con dinero dentro', async () => {
    const ahorro = await cuenta(ana, '500'), g = await crear(ahorro); await mueve(g, 'aportar', ahorro, '200')
    const v = { name: 'M', description: null, targetAmount: '150', targetOn: null, accountId: ahorro, priority: 1 }
    expect(await falla(como(ana, (tx) => editarMeta(tx, g, { ...v, accountId: banco, status: 'active' })))).toMatch(/retira/)
    await como(ana, (tx) => editarMeta(tx, g, { ...v, status: 'active' })); expect((await leerMeta(g)).meta.status).toBe('achieved')
    await como(ana, (tx) => editarMeta(tx, g, { ...v, status: 'cancelled' })); expect((await resumen()).reserved).toBe('0')
  })
})

test('otro usuario no ve ni toca nada de esto', async () => {
  const t = await tarjeta({ owed: '100' }), x = await deuda(), g = await como(ana, (tx) => crearMeta(tx, ana, randomUUID(), { name: 'M', description: null, targetAmount: '10', targetOn: null, accountId: banco, priority: 1 })), bancoB = await cuenta(beto)
  const p = await pagar(x)
  await como(ana, (tx) => crearPresupuesto(tx, ana, randomUUID(), presupuesto.parse({ categoryId: cats.get('Otros'), amount: '10', period: 'monthly', alertThresholds: [] }), HOY))
  expect(await como(beto, async (tx) => [await listarTarjetas(tx), await listarDeudas(tx), await listarPresupuestos(tx), await listarMetas(tx), await verTarjeta(tx, t), await verDeuda(tx, x), await verMeta(tx, g), await tx.select().from(savingsContributions)])).toEqual([[], [], [], [], null, null, null, []])
  expect(await falla(como(beto, (tx) => registrarPago(tx, beto, randomUUID(), pagoDeuda.parse({ debtId: x, accountId: bancoB, total: '1', interest: '0', paidOn: HOY }))))).toMatch(/no existe/)
  expect(await falla(como(beto, (tx) => pagarTarjeta(tx, randomUUID(), { cardId: t, fromAccountId: bancoB, fromAmount: '1', occurredOn: HOY, notes: null })))).toMatch(/no existe/)
  expect(await falla(como(beto, (tx) => eliminarPago(tx, p)))).toMatch(/no existe/)
  expect(await falla(como(beto, (tx) => mover(tx, beto, randomUUID(), { goalId: g, tipo: 'aportar', otherAccountId: bancoB, amount: '1', occurredOn: HOY, notes: null })))).toMatch(/no existe/)
})

test('la demostración incluye los cuatro módulos y se va por completo sin tocar lo real', async () => {
  const t = await tarjeta({ owed: '100' }); await como(ana, (tx) => cargarDemo(tx, ana, HOY))
  const n = () => como(ana, async (tx) => [(await listarTarjetas(tx)).length, (await listarDeudas(tx)).length, (await listarPresupuestos(tx)).length, (await listarMetas(tx)).length])
  expect(await n()).toEqual([2, 1, 5, 2]); expect(await sinDeriva()).toEqual([])
  const [d] = await como(ana, listarDeudas); expect(Number(d!.interesPagado)).toBeGreaterThan(0)
  await como(ana, async (tx) => registrarPago(tx, ana, randomUUID(), pagoDeuda.parse({ debtId: d!.id, accountId: banco, total: '500', interest: '100', categoryId: cats2(), paidOn: HOY }))); expect(await saldo(banco)).toBe('49500.00')
  await como(ana, eliminarDemo); expect(await n()).toEqual([1, 0, 0, 0]); expect([await saldo(banco), await saldo(t)]).toEqual(['50000.00', '-100.00']); expect(await sinDeriva()).toEqual([])
  expect(await como(ana, async (tx) => [(await tx.select().from(debts)).length, (await tx.select().from(savingsGoals)).length])).toEqual([0, 0])
})
