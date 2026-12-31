import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import * as s from '../../src/db/schema.ts'
import { hoyEn, sumarDias, sumarMeses } from '../../src/lib/fechas.ts'
import { borrarAdjunto, guardarAdjunto, leerAdjunto } from '../../src/modules/adjuntos/servicio.ts'
import { agregarAlCatalogo, archivarEnCatalogo, leerCatalogo } from '../../src/modules/catalogos/servicio.ts'
import { ajustarSaldo, verCuenta } from '../../src/modules/cuentas/servicio.ts'
import { cargarDemo, eliminarDemo } from '../../src/modules/demo/servicio.ts'
import { leerFiltros, movimiento, transferencia, type Movimiento } from '../../src/modules/movimientos/esquema.ts'
import { crearMovimiento, crearTransferencia, editarMovimiento, ejecutarMovimiento, eliminarMovimiento, listarMovimientos, verMovimiento } from '../../src/modules/movimientos/servicio.ts'
import { proximosCompromisos } from '../../src/modules/calendario/servicio.ts'
import { flujo, gastosPorCategoria, indicadores, rangoDe } from '../../src/modules/resumen/servicio.ts'
import { abrir, falla } from '../apoyo.ts'

const { como, cuenta, usuario, sinDeriva, cerrar } = abrir()
afterAll(cerrar)
const HOY = hoyEn()
let ana: string, beto: string, c: string, cat: Record<string, string>
beforeEach(async () => {
  ana = await usuario(); beto = await usuario(); c = await cuenta(ana, '10000')
  cat = Object.fromEntries((await como(ana, leerCatalogo)).categorias.map((x) => [`${x.kind}:${x.name}`, x.id]))
})
const datos = (v: Partial<Record<keyof Movimiento, string>> = {}) => {
  const kind = v.kind ?? 'expense'
  return movimiento.parse({ kind, description: 'Compra', amount: '100', occurredOn: '2026-06-15', accountId: c, categoryId: cat[kind === 'income' ? 'income:Salario' : 'expense:Otros'], status: 'completed', ...v })
}
const crear = (v: Partial<Record<keyof Movimiento, string>> = {}, clave = randomUUID() as string) => como(ana, (tx) => crearMovimiento(tx, ana, clave, datos(v)))
const saldo = async (id = c) => (await como(ana, (tx) => verCuenta(tx, id)))!.currentBalance
const lista = (f: Record<string, string> = {}) => como(ana, (tx) => listarMovimientos(tx, leerFiltros(f)))

describe('movimientos', () => {
  test('registrar, repetir la clave, editar, confirmar y eliminar', async () => {
    const k = randomUUID(), id = await crear({ amount: '1,250.50' }, k)
    expect(await crear({ amount: '1,250.50' }, k)).toBe(id); expect(await saldo()).toBe('8749.50')
    await como(ana, (tx) => editarMovimiento(tx, id, datos({ amount: '250.50', status: 'pending' }))); expect(await saldo()).toBe('10000.00')
    await como(ana, (tx) => ejecutarMovimiento(tx, id, HOY)); await como(ana, (tx) => ejecutarMovimiento(tx, id, HOY)); expect(await saldo()).toBe('9749.50')
    await como(ana, (tx) => eliminarMovimiento(tx, id)); expect(await saldo()).toBe('10000.00')
    expect(await como(ana, (tx) => verMovimiento(tx, id))).toBeNull(); expect(await sinDeriva()).toEqual([])
  })
  test('un cancelado no se puede confirmar y un gasto no se vuelve ingreso', async () => {
    const id = await crear({ status: 'cancelled' })
    expect(await falla(como(ana, (tx) => ejecutarMovimiento(tx, id, HOY)))).toMatch(/no se puede modificar/)
    expect(await falla(como(ana, (tx) => editarMovimiento(tx, id, datos({ kind: 'income' }))))).toMatch(/no se puede modificar/)
  })
  test('mover un gasto a una cuenta en dólares cambia su moneda', async () => {
    const u = await cuenta(ana, '500', { currency: 'USD' }), id = await crear()
    await como(ana, (tx) => editarMovimiento(tx, id, datos({ accountId: u })))
    expect([await saldo(), await saldo(u), (await como(ana, (tx) => verMovimiento(tx, id)))!.currency]).toEqual(['10000.00', '400.00', 'USD'])
  })
  test('otro usuario no puede verlo, editarlo, confirmarlo ni eliminarlo', async () => {
    const id = await crear({ status: 'pending' })
    expect(await como(beto, (tx) => verMovimiento(tx, id))).toBeNull()
    for (const f of [ejecutarMovimiento, eliminarMovimiento]) expect(await falla(como(beto, (tx) => f(tx, id, HOY)))).toMatch(/ya no existe/)
    expect(await falla(como(beto, (tx) => editarMovimiento(tx, id, datos())))).toMatch(/ya no existe/)
  })
  test('transferencia desde el formulario, con y sin cambio de moneda', async () => {
    const d = await cuenta(ana, '0'), u = await cuenta(ana, '0', { currency: 'USD' })
    const v = (a: string, extra = {}) => transferencia.parse({ fromAccountId: c, toAccountId: a, fromAmount: '6000', occurredOn: '2026-06-15', ...extra })
    expect(await falla(como(ana, (tx) => crearTransferencia(tx, randomUUID(), v(u))))).toMatch(/USD/)
    await como(ana, (tx) => crearTransferencia(tx, randomUUID(), v(u, { toAmount: '100' }))); await como(ana, (tx) => crearTransferencia(tx, randomUUID(), v(d, { fromAmount: '1000' })))
    expect([await saldo(), await saldo(d), await saldo(u)]).toEqual(['3000.00', '1000.00', '100.00'])
    const f = await lista({ clase: 'transfer', cuenta: d }); await como(ana, (tx) => eliminarMovimiento(tx, f.filas[0]!.id)); expect([await saldo(), await saldo(d)]).toEqual(['4000.00', '0.00'])
    expect(transferencia.safeParse({ fromAccountId: c, toAccountId: c, fromAmount: '1', occurredOn: HOY }).success).toBe(false)
  })
  test('validación', () => {
    for (const amount of ['0', '-5', 'x', '1.234']) expect(movimiento.safeParse({ ...datos(), amount, notes: '', incomeSource: '' }).success).toBe(false)
    expect(leerFiltros({ desde: '2026-02-30', min: 'x', pagina: '-1', cuenta: "' or 1=1", orden: 'zzz' })).toMatchObject({ orden: 'reciente', pagina: 1, desde: undefined, min: undefined, cuenta: undefined })
  })
})

describe('listas', () => {
  test('filtros, orden, búsqueda sin acentos y comodines literales', async () => {
    await crear({ description: 'Café Jarabacoa', amount: '80', occurredOn: '2026-03-01' }); await crear({ description: '100% algodón', amount: '900', occurredOn: '2026-04-01' })
    await crear({ kind: 'income', description: 'Sueldo', amount: '5000', occurredOn: '2026-05-01', status: 'pending' })
    const n = async (f: Record<string, string>) => (await lista(f)).filas.map((x) => x.description)
    expect(await n({ q: 'cafe' })).toEqual(['Café Jarabacoa']); expect(await n({ q: '%' })).toEqual(['100% algodón'])
    expect(await n({ clase: 'expense', orden: 'mayor' })).toEqual(['100% algodón', 'Café Jarabacoa']); expect(await n({ estado: 'pending' })).toEqual(['Sueldo'])
    expect(await n({ min: '80.01', max: '4,999' })).toEqual(['100% algodón']); expect(await n({ desde: '2026-03-01', hasta: '2026-03-31' })).toEqual(['Café Jarabacoa'])
    expect((await lista()).totales).toEqual([{ currency: 'DOP', n: 4, ingresos: '0.00', gastos: '980.00', abonos: '0.00', pendiente: '5000.00' }])
  })
  test('pagina sin repetir ni perder aunque coincida la fecha', async () => {
    for (let i = 0; i < 29; i++) await crear({ amount: String(i + 1) })
    const a = await lista(), b = await lista({ pagina: '2' }), z = await lista({ pagina: '99' })
    expect([a.total, a.paginas, a.filas.length, b.filas.length, z.pagina]).toEqual([30, 2, 25, 5, 2]); expect(new Set([...a.filas, ...b.filas].map((x) => x.id)).size).toBe(30)
  })
  test('los compromisos incluyen atrasados y respetan el límite de fecha', async () => {
    for (const [description, d] of [['atrasado', -3], ['pronto', 2], ['lejano', 90]] as const) await crear({ description, occurredOn: sumarDias(HOY, d), status: 'pending' })
    expect((await como(ana, (tx) => proximosCompromisos(tx, 'DOP', sumarDias(HOY, 30)))).map((x) => x.description)).toEqual(['atrasado', 'pronto'])
  })
})

describe('dashboard', () => {
  const dia = '2026-07-10'
  test('compara los mismos días del mes anterior y no inventa porcentajes', async () => {
    await crear({ amount: '200', occurredOn: '2026-06-05' }); await crear({ amount: '999', occurredOn: '2026-06-20' }); await crear({ amount: '300', occurredOn: '2026-07-05' })
    await crear({ kind: 'income', amount: '1000', occurredOn: '2026-07-02' }); await crear({ amount: '50', occurredOn: '2026-07-03', status: 'pending' })
    const r = await como(ana, (tx) => indicadores(tx, 'DOP', dia))
    expect(r.gastos).toEqual({ valor: '300.00', anterior: '200.00', variacion: 50 }); expect(r.ingresos).toEqual({ valor: '1000.00', anterior: null, variacion: null })
    expect(r.neto).toEqual({ valor: '700.00', anterior: '-200.00', variacion: 450 }); expect(r.saldo).toMatchObject({ valor: '9501.00', anterior: '8801.00', variacion: 8 }); expect(r.deuda.variacion).toBeNull()
  })
  test('las transferencias no aparecen como ingreso ni gasto', async () => {
    const d = await cuenta(ana, '0'); await como(ana, (tx) => crearTransferencia(tx, randomUUID(), transferencia.parse({ fromAccountId: c, toAccountId: d, fromAmount: '500', occurredOn: '2026-07-01' })))
    const r = await como(ana, async (tx) => [await indicadores(tx, 'DOP', dia), await flujo(tx, 'DOP', '2026-07-01', dia), await gastosPorCategoria(tx, 'DOP', '2026-07-01', dia)] as const)
    expect([r[0].ingresos.valor, r[0].gastos.valor]).toEqual(['0.00', '0.00']); expect(r[1]).toHaveLength(10); expect(r[1].every((p) => p.neto === '0.00')).toBe(true); expect(r[2]).toEqual([])
  })
  test('la suma del gráfico coincide con el libro en cualquier granularidad', async () => {
    for (const [o, amount] of [['2026-02-28', '10.10'], ['2026-03-31', '20.20'], ['2026-06-30', '30.30']] as const) await crear({ amount, occurredOn: o })
    for (const [d, h, n] of [['2026-02-15', '2026-07-10', 6], ['2026-05-01', '2026-07-10', 11], ['2026-06-29', '2026-07-05', 7]] as const) {
      const p = await como(ana, (tx) => flujo(tx, 'DOP', d, h)), g = await como(ana, (tx) => gastosPorCategoria(tx, 'DOP', d, h))
      expect(p).toHaveLength(n); expect(p.reduce((x, y) => x + Number(y.gastos), 0)).toBeCloseTo(Number(g[0]!.total), 5); expect(p[0]!.inicio >= d).toBe(true)
    }
  })
  test('períodos', () => { expect(rangoDe('7d', '2026-03-03').desde).toBe('2026-02-25'); expect(rangoDe('3m', '2026-05-31').desde).toBe('2026-03-01'); expect(sumarMeses('2028-01-31', 1)).toBe('2028-02-29'); expect(sumarMeses('2027-01-15', -1)).toBe('2026-12-15') })
})

describe('ajustes, catálogos, adjuntos y demostración', () => {
  test('ajustar el saldo crea un movimiento documentado y no se repite', async () => {
    const k = randomUUID(), f = (real: string, clave: string = k) => como(ana, (tx) => ajustarSaldo(tx, ana, c, clave, real, 'Conté el efectivo', HOY))
    expect([await f('9,950.25'.replace(',', '')), await f('9950.25')]).toEqual([true, true]); expect(await saldo()).toBe('9950.25'); expect(await f('9950.25', randomUUID())).toBe(false)
    expect((await lista({ clase: 'adjustment' })).filas.map((x) => x.signedAmount)).toContain('-49.75')
  })
  test('archivar una categoría conserva el historial y volver a crearla la recupera', async () => {
    const id = await crear(), otros = cat['expense:Otros']!
    await como(ana, (tx) => archivarEnCatalogo(tx, 'categoria', otros)); expect((await como(ana, (tx) => verMovimiento(tx, id)))!.categoria).toBe('Otros')
    await como(ana, (tx) => agregarAlCatalogo(tx, ana, 'categoria', 'otros', { kind: 'expense' }))
    const x = (await como(ana, leerCatalogo)).categorias.filter((q) => q.kind === 'expense' && q.name.toLowerCase() === 'otros'); expect(x).toEqual([expect.objectContaining({ id: otros, archivada: false })])
  })
  test('comprobantes: tipo real, dueño y borrado', async () => {
    const id = await crear(), pdf = Buffer.from('%PDF-1.7 prueba')
    expect(await falla(como(ana, (tx) => guardarAdjunto(tx, ana, id, 'x.pdf', Buffer.from('<html>'))))).toMatch(/PDF/)
    await como(ana, (tx) => guardarAdjunto(tx, ana, id, '../../recibo.pdf', pdf)); const [a] = (await como(ana, (tx) => verMovimiento(tx, id)))!.adjuntos
    expect(a!.fileName).toBe('.._.._recibo.pdf'); expect((await como(ana, (tx) => leerAdjunto(tx, a!.id)))!.content.equals(pdf)).toBe(true)
    expect(await como(beto, (tx) => leerAdjunto(tx, a!.id))).toBeNull(); await como(beto, (tx) => borrarAdjunto(tx, a!.id)); expect(await como(ana, (tx) => leerAdjunto(tx, a!.id))).not.toBeNull()
    expect(await falla(como(beto, (tx) => guardarAdjunto(tx, beto, id, 'x.pdf', pdf)))).toMatch(/ya no existe/)
  })
  test.each(['2026-12-31', '2026-12-01', '2026-08-15'])('la demostración carga el %s y se borra sin tocar lo real', async (hoy) => {
    const u = await usuario(), real = await cuenta(u, '100')
    await como(u, (tx) => cargarDemo(tx, u, hoy)); expect(await falla(como(u, (tx) => cargarDemo(tx, u, hoy)))).toMatch(/ya están/); expect(await sinDeriva()).toEqual([])
    const demo = (await como(u, (tx) => tx.select().from(s.accounts).where(eq(s.accounts.isDemo, true)))); expect(demo).toHaveLength(5)
    await como(u, (tx) => tx.execute(sql`select create_transfer(${randomUUID()}, ${demo[0]!.id}, ${real}, 50, 50, ${hoy}::date)`))
    await como(u, eliminarDemo)
    const r = await como(u, async (tx) => ({ c: await tx.select().from(s.accounts), t: await tx.select().from(s.transactions), x: await tx.select().from(s.transfers) }))
    expect(r.c.map((x) => [x.id, x.currentBalance])).toEqual([[real, '100.00']]); expect([r.t.length, r.x.length]).toEqual([1, 0]); expect(await sinDeriva()).toEqual([])
  })
})
