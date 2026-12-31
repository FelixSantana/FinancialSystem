import { randomUUID } from 'node:crypto'
import { unzipSync, strFromU8 } from 'fflate'
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import { categories } from '../../src/db/schema.ts'
import { finDeMes, hoyEn, inicioDeMes, mesCorto, sumarDias, sumarMeses } from '../../src/lib/fechas.ts'
import { listarAvisos, refrescarAvisos } from '../../src/modules/avisos/servicio.ts'
import { crearDeuda, registrarPago } from '../../src/modules/deudas/servicio.ts'
import { nuevaDeuda, pagoDeuda } from '../../src/modules/deudas/esquema.ts'
import { cargarDemo } from '../../src/modules/demo/servicio.ts'
import { leerFiltros, movimiento } from '../../src/modules/movimientos/esquema.ts'
import { buscar, crearMovimiento, crearTransferencia } from '../../src/modules/movimientos/servicio.ts'
import { programacion } from '../../src/modules/programaciones/esquema.ts'
import { crearProgramacion } from '../../src/modules/programaciones/servicio.ts'
import { finDe, proyectar } from '../../src/modules/proyeccion/calculo.ts'
import { datosDeProyeccion, eventosDeCaja, gastoHabitual, saldoDiario } from '../../src/modules/proyeccion/servicio.ts'
import { aCsv, aPdf, aXlsx } from '../../src/modules/reportes/exportar.ts'
import { generarInforme, informeMovimientos, informeProyeccion } from '../../src/modules/reportes/servicio.ts'
import { leerConsulta, REPORTES, type Informe, type Reporte } from '../../src/modules/reportes/tipos.ts'
import { resumenFinanciero } from '../../src/modules/resumen/servicio.ts'
import { nuevaTarjeta } from '../../src/modules/tarjetas/esquema.ts'
import { crearTarjeta, pagarTarjeta } from '../../src/modules/tarjetas/servicio.ts'
import { guardarTasa } from '../../src/modules/tasas/servicio.ts'
import { abrir } from '../apoyo.ts'

const { como, cuenta, usuario, cerrar } = abrir()
const HOY = hoyEn(), D = (n: number) => sumarDias(HOY, n), MES = inicioDeMes(HOY), M = (n: number, d = '10') => sumarMeses(MES, n).slice(0, 8) + d, INICIO = '2024-01-01'
let ana: string, banco: string, cats: Map<string, string>
beforeEach(async () => { ana = await usuario(); banco = await cuenta(ana, '50000', { openedOn: INICIO }); cats = new Map((await como(ana, (tx) => tx.select().from(categories))).map((c) => [`${c.kind}:${c.name}`, c.id])) })
afterAll(cerrar)
const mov = (kind: 'income' | 'expense', amount: string, occurredOn: string, extra: Record<string, unknown> = {}, cat = kind === 'income' ? 'Salario' : 'Supermercado') => como(ana, (tx) => crearMovimiento(tx, ana, randomUUID(), movimiento.parse({ kind, description: 'Mov', amount, occurredOn, accountId: banco, categoryId: cats.get(`${kind}:${cat}`), status: 'completed', ...extra })))
const programar = (extra: Record<string, unknown>) => como(ana, (tx) => crearProgramacion(tx, ana, randomUUID(), programacion.parse({ kind: 'expense', description: 'Regla', amount: '100', accountId: banco, categoryId: cats.get(`${extra.kind ?? 'expense'}:${extra.kind === 'income' ? 'Salario' : 'Otros'}`), frequency: 'monthly', startsOn: D(10), ...extra }), HOY))
const informe = (r: Reporte, sp: Record<string, string> = {}, u = ana) => como(u, (tx) => generarInforme(tx, leerConsulta({ r, ...sp }, HOY, ['DOP', 'USD'], 'DOP'), HOY, 'DOP'))
const tarjeta = (extra = {}) => como(ana, (tx) => crearTarjeta(tx, ana, nuevaTarjeta.parse({ name: randomUUID(), creditLimit: '90000', closingDay: Number(D(4).slice(8)), dueDay: Number(D(14).slice(8)), currency: 'DOP', owed: '0', openedOn: INICIO, ...extra })))
const fila = (i: Informe, k: string, v: string) => i.filas.find((f) => f[k] === v)!

describe('reportes', () => {
  test('ingresos, gastos y balance por mes: solo lo realizado, con meses vacíos', async () => {
    await mov('income', '1000', M(-2)); await mov('income', '1500', M(-1)); await mov('expense', '300.10', M(-1)); await mov('expense', '99', M(-1), { status: 'pending' })
    const b = await informe('balance'); expect(b.filas).toHaveLength(6); expect(fila(b, 'mes', mesCorto(M(-1)))).toMatchObject({ ingresos: '1500.00', gastos: '300.10', balance: '1199.90', tasa: '80.0' }); expect(fila(b, 'mes', mesCorto(M(-4)))).toMatchObject({ ingresos: '0.00', tasa: null }); expect(b.total).toMatchObject({ ingresos: '2500.00', gastos: '300.10', balance: '2199.90' })
    expect(fila(await informe('ingresos'), 'mes', mesCorto(M(-1)))).toMatchObject({ total: '1500.00', n: 1, cambio: '50.0' })
    expect((await informe('gastos', { desde: M(-1, '11'), hasta: finDeMes(M(-1)) })).total).toMatchObject({ total: '0.00' })
  })
  test('flujo de caja: cuadra con el libro; el consumo con tarjeta no sale hasta pagarla', async () => {
    const t = await tarjeta(), otra = await cuenta(ana, '500', { openedOn: INICIO }); await mov('expense', '800', M(-1), { accountId: t })
    expect((await informe('flujo')).total).toMatchObject({ gastos: '0.00', tarjetas: '0.00', final: '50500.00' }); expect((await informe('gastos')).total).toMatchObject({ total: '800.00' })
    await como(ana, (tx) => pagarTarjeta(tx, randomUUID(), { cardId: t, fromAccountId: banco, fromAmount: '500', occurredOn: HOY, notes: null }))
    const x = await como(ana, (tx) => crearDeuda(tx, ana, nuevaDeuda.parse({ name: 'P', creditor: 'B', originalAmount: '9000', owed: '9000', currency: 'DOP', startsOn: HOY, installmentAmount: '1000', nextPaymentOn: D(5), depositTo: banco })))
    await como(ana, (tx) => registrarPago(tx, ana, randomUUID(), pagoDeuda.parse({ debtId: x, accountId: banco, total: '1000', interest: '100', categoryId: cats.get('expense:Deudas'), paidOn: HOY })))
    await como(ana, (tx) => crearTransferencia(tx, randomUUID(), { fromAccountId: banco, toAccountId: otra, fromAmount: '70', occurredOn: HOY, notes: null })); await mov('income', '10', M(-1))
    const f = await informe('flujo'); expect(f.total).toEqual({ mes: 'Período', inicial: '50500.00', ingresos: '10.00', gastos: '-100.00', tarjetas: '-500.00', prestamos: '8100.00', otros: '0.00', final: '58010.00' })
    f.filas.forEach((r, i) => { expect(['inicial', 'ingresos', 'gastos', 'tarjetas', 'prestamos', 'otros'].reduce((s, k) => s + Math.round(Number(r[k]) * 100), 0)).toBe(Math.round(Number(r.final) * 100)); if (i) expect(r.inicial).toBe(f.filas[i - 1]!.final) })
    expect((await como(ana, (tx) => resumenFinanciero(tx, HOY)))[0]!.book).toBe('58010.00')
    const d = await informe('deudas'); expect(d.total).toMatchObject({ pendiente: '8400.00', abonado: '1400.00' }); const p = await informe('patrimonio'); expect(p.filas.at(-1)).toMatchObject({ activos: '58010.00', deudas: '8400.00', neto: '49610.00' })
  })
  test('categorías, recurrentes y ahorro', async () => {
    await mov('expense', '300', HOY); await mov('expense', '100', HOY, {}, 'Transporte'); const c = await informe('categorias'); expect(c.filas).toMatchObject([{ categoria: 'Supermercado', total: '300.00', parte: '75.0', promedio: '50.00' }, { categoria: 'Transporte', parte: '25.0' }])
    await programar({ description: 'Anual', amount: '1200', frequency: 'annual' }); await programar({ description: 'Semana', amount: '70', frequency: 'weekly' }); await programar({ kind: 'income', description: 'No es gasto' })
    expect((await informe('recurrentes')).filas).toMatchObject([{ gasto: 'Semana', mensual: '304.38', proxima: D(10) }, { gasto: 'Anual', mensual: '100.00', pagado: '0.00' }])
    const s = await cuenta(ana, '1000', { type: 'savings', openedOn: M(-3) }); await como(ana, (tx) => crearTransferencia(tx, randomUUID(), { fromAccountId: banco, toAccountId: s, fromAmount: '250', occurredOn: M(-1), notes: null }))
    const a = await informe('ahorro'); expect(a.filas.map((f) => f.saldo)).toEqual(['0.00', '0.00', '1000.00', '1000.00', '1250.00', '1250.00']); expect(a.total).toMatchObject({ cambio: '1250.00' })
  })
  test('comparaciones entre meses y años', async () => {
    await mov('expense', '200', M(-1)); await mov('expense', '300', M(-2)); await mov('expense', '50', M(-1), {}, 'Transporte'); await mov('income', '10', '2024-02-29'); await mov('income', '30', '2025-02-28')
    const m = await informe('meses', { a: M(-2).slice(0, 7), b: M(-1).slice(0, 7) }); expect(fila(m, 'concepto', 'Gastos')).toMatchObject({ antes: '300.00', ahora: '250.00', diferencia: '-50.00', cambio: '-16.7' }); expect(fila(m, 'concepto', 'Transporte')).toMatchObject({ antes: '0.00', ahora: '50.00', cambio: null })
    const y = await informe('anual', { a: '2024', b: '2025' }); expect(y.filas).toHaveLength(12); expect(y.filas[1]).toMatchObject({ mes: 'feb', ia: '10.00', ib: '30.00', nb: '30.00' })
  })
  test('monedas: no se mezclan; el patrimonio se suma solo si hay tasa', async () => {
    await cuenta(ana, '100', { currency: 'USD', openedOn: INICIO }); expect((await informe('patrimonio')).filas.at(-1)).toMatchObject({ neto: '50000.00' }); expect((await informe('patrimonio')).notas[0]).toMatch(/falta la tasa de USD/)
    await como(ana, (tx) => guardarTasa(tx, ana, 'DOP', { fromCurrency: 'USD', rate: '60', validOn: D(-9) })); await como(ana, (tx) => guardarTasa(tx, ana, 'DOP', { fromCurrency: 'USD', rate: '62.5', validOn: D(-9) }))
    expect((await informe('patrimonio')).notas[0]).toMatch(/DOP 56,250\.00.*1 USD = 62\.5 DOP/); expect((await informe('patrimonio', { moneda: 'USD' })).filas.at(-1)).toMatchObject({ neto: '100.00' })
  })
  test('una dirección manipulada vuelve a lo habitual', () => {
    const c = (sp: Record<string, string>) => leerConsulta(sp, '2027-03-31', ['DOP'], 'DOP')
    expect(c({ r: 'x', periodo: 'constructor', moneda: "'; drop", desde: '2027-02-31', hasta: '2027-03-01', a: '9999-99' })).toMatchObject({ r: 'balance', periodo: '6m', desde: '2026-10-01', hasta: '2027-03-31', moneda: 'DOP', a: '2027-02' }); expect(c({ periodo: 'anterior' })).toMatchObject({ desde: '2027-02-01', hasta: '2027-02-28' }); expect(c({ desde: '1900-01-01', hasta: '2027-01-01' }).periodo).toBe('6m')
  })
})

describe('proyección', () => {
  const normal = async (hasta: string) => { const d = await como(ana, (tx) => datosDeProyeccion(tx, 'DOP', HOY, hasta)); return proyectar({ ...d, habitual: null, hoy: HOY, hasta, escenario: 'normal', inciertos: true, margen: 10 }) }
  test('coincide con el resumen financiero y termina el año sin repetir ni perder ocurrencias', async () => {
    await programar({ amount: '1000', startsOn: D(1) }); await programar({ kind: 'income', amount: '3000', startsOn: D(2) }); await mov('expense', '40', D(3), { status: 'pending' }); await mov('expense', '60', D(-3), { status: 'pending' })
    const p = await normal(D(30)), r = (await como(ana, (tx) => resumenFinanciero(tx, D(30))))[0]!; expect(p.final).toBe(Number(r.projected).toFixed(2)); expect(r.available).not.toBe(r.projected)
    expect((await normal(finDe('12m', HOY))).entradas).toBe('36000.00')
  })
  test('un gasto con tarjeta sale al vencer su corte, una sola vez', async () => {
    const t = await tarjeta(), ev = async () => (await como(ana, (tx) => eventosDeCaja(tx, 'DOP', D(400)))).map((e) => [e.fecha, e.importe])
    await mov('expense', '500', HOY, { accountId: t }); const vence = D(14) > D(4) && D(14).slice(8) > D(4).slice(8) ? D(14) : null
    const [a] = await ev(); expect(await ev()).toHaveLength(1); expect(a![1]).toBe('-500.00'); if (vence) expect(a![0]).toBe(vence); expect(a![0]! > D(4)).toBe(true)
    await programar({ accountId: t, amount: '100', startsOn: D(2), endsOn: D(40) }); const dos = await ev(); expect(dos).toHaveLength(2); expect(dos[0]).toEqual([a![0], '-600.00']); expect(dos[1]![1]).toBe('-100.00')
    await como(ana, (tx) => pagarTarjeta(tx, randomUUID(), { cardId: t, fromAccountId: banco, fromAmount: '650', occurredOn: HOY, notes: null })); expect((await ev()).map((x) => x[1])).toEqual(['-50.00'])
  })
  test('el saldo real pasado sale del libro y enlaza con hoy', async () => {
    await mov('expense', '100', D(-2)); expect((await como(ana, (tx) => saldoDiario(tx, 'DOP', D(-3), HOY))).map((x) => x.saldo)).toEqual(['50000.00', '49900.00', '49900.00', '49900.00'])
  })
  test('gasto habitual: solo lo variable y sin programar, con historia suficiente', async () => {
    const h = () => como(ana, (tx) => gastoHabitual(tx, 'DOP', HOY)); await mov('expense', '900', D(-5)); await mov('expense', '5000', D(-6), { expenseType: 'fixed' }); await mov('expense', '5000', D(-6), { expenseType: 'extraordinary' }); await mov('expense', '77', HOY); await mov('expense', '5000', D(-200))
    expect(await h()).toEqual({ diario: '10.00', dias: 90 }); const nuevo = await usuario(); await como(nuevo, async () => 0); expect(await como(nuevo, (tx) => gastoHabitual(tx, 'DOP', HOY))).toBeNull()
  })
  test('avisa una vez si faltará dinero, sin contar lo incierto, y retira el aviso al resolverse', async () => {
    const avisos = async () => { await como(ana, refrescarAvisos); return (await como(ana, listarAvisos)).filter((a) => a.type === 'shortfall' && !a.readAt) }
    await mov('expense', '50000', D(9), { status: 'pending' }); expect(await avisos()).toEqual([]); await mov('expense', '10', D(12), { status: 'pending' }); await mov('income', '9000', D(1), { status: 'pending', isUncertain: 'on' })
    const a = await avisos(); await avisos(); expect(a).toMatchObject([{ title: `Podría faltarte dinero el ${D(12).split('-').reverse().join('/')}`, body: 'Con lo que tienes registrado, tus cuentas quedarían en -RD$ 10.00.' }]); expect(await avisos()).toHaveLength(1)
    await mov('income', '10', HOY); expect(await avisos()).toEqual([])
  })
})

describe('exportar', () => {
  test('todos los reportes salen en los tres formatos con datos y sin ellos', async () => {
    const demo = await usuario(); await como(demo, (tx) => cargarDemo(tx, demo, HOY))
    for (const u of [ana, demo]) for (const r of Object.keys(REPORTES) as Reporte[]) {
      const i = await informe(r, {}, u); expect(aCsv(i).split('\r\n')).toHaveLength(i.filas.length + 2)
      const z = unzipSync(aXlsx(i)); expect(strFromU8(z['xl/worksheets/sheet1.xml']!)).not.toMatch(/NaN|undefined|null/); expect(Buffer.from(await aPdf(i, HOY)).subarray(0, 5).toString()).toBe('%PDF-')
      for (const f of i.filas) for (const c of i.columnas) expect(f, `${r}.${c.clave}`).toHaveProperty(c.clave)
    }
    const p = await como(demo, (tx) => informeProyeccion(tx, { horizonte: '12m', escenario: 'conservador', inciertos: true, margen: 10, habitual: true, moneda: 'DOP' }, HOY)); expect(p.filas.length).toBeGreaterThan(50); expect((await aPdf(p, HOY)).length).toBeGreaterThan(2000)
  })
  test('movimientos: respeta filtros, comillas y no deja pasar fórmulas', async () => {
    await mov('expense', '12.50', HOY, { description: '=HYPERLINK("http://x")', notes: 'uno, "dos"\ntres & <b>' }); await mov('expense', '1', D(-60))
    const i = await como(ana, (tx) => informeMovimientos(tx, leerFiltros({ clase: 'expense', desde: D(-30) }))), csv = aCsv(i); expect(i.filas).toHaveLength(1); expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`); expect(csv).toContain('"uno, ""dos""\ntres & <b>"'); expect(csv).toContain(',DOP,-12.50,')
    const x = strFromU8(unzipSync(aXlsx(i))['xl/worksheets/sheet1.xml']!); expect(x).toContain('tres &amp; &lt;b&gt;'); expect(x).toContain('<v>-12.50</v>'); expect(x).not.toContain('<f>')
  })
  test('otro usuario no obtiene nada', async () => {
    const beto = await usuario(); await mov('expense', '10', HOY); await programar({ description: 'Secreta' }); expect(await como(beto, (tx) => eventosDeCaja(tx, 'DOP', D(400)))).toEqual([]); expect((await informe('gastos', {}, beto)).total).toMatchObject({ total: '0.00' }); expect((await informe('recurrentes', {}, beto)).filas).toEqual([])
    expect((await como(beto, (tx) => informeMovimientos(tx, leerFiltros({})))).filas).toEqual([]); expect(await como(beto, (tx) => buscar(tx, 'secreta'))).toEqual([]); expect(await como(ana, (tx) => buscar(tx, 'SECRÉTA'))).toMatchObject([{ tipo: 'programacion', nombre: 'Secreta' }]); expect(await como(ana, (tx) => buscar(tx, '%'))).toEqual([])
    expect((await como(beto, (tx) => tx.execute(sql`select * from projected_shortfalls`))).rows).toEqual([])
  })
})
