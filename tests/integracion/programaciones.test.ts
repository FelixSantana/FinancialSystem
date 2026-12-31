import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vitest'
import * as s from '../../src/db/schema.ts'
import { hoyEn, sumarDias, sumarMeses } from '../../src/lib/fechas.ts'
import { listarAvisos, marcarLeido, sinLeer } from '../../src/modules/avisos/servicio.ts'
import { eventos, proximosCompromisos } from '../../src/modules/calendario/servicio.ts'
import { leerCatalogo } from '../../src/modules/catalogos/servicio.ts'
import { editarCuenta, verCuenta } from '../../src/modules/cuentas/servicio.ts'
import { cargarDemo, eliminarDemo } from '../../src/modules/demo/servicio.ts'
import { ejecutarMovimiento, eliminarMovimiento } from '../../src/modules/movimientos/servicio.ts'
import { programacion } from '../../src/modules/programaciones/esquema.ts'
import { confirmarOcurrencia, crearProgramacion, editarProgramacion, eliminarProgramacion, listarProgramaciones, omitirOcurrencia, pausarProgramacion, reactivarOcurrencia, sincronizar, verProgramacion } from '../../src/modules/programaciones/servicio.ts'
import { resumenFinanciero } from '../../src/modules/resumen/servicio.ts'
import { abrir, falla } from '../apoyo.ts'

const { como, cuenta, usuario, sinDeriva, cerrar, dueno } = abrir()
afterAll(cerrar)
const HOY = hoyEn(), D = (n: number) => sumarDias(HOY, n)
let ana: string, beto: string, c: string, gasto: string, ingreso: string
beforeEach(async () => {
  ana = await usuario(); beto = await usuario(); c = await cuenta(ana, '10000')
  const k = await como(ana, leerCatalogo); gasto = k.categorias.find((x) => x.kind === 'expense')!.id; ingreso = k.categorias.find((x) => x.kind === 'income')!.id
})
const datos = (v: Record<string, unknown> = {}) => programacion.parse({ kind: 'expense', description: 'Internet', amount: '1500', accountId: c, categoryId: v.kind === 'income' ? ingreso : gasto, frequency: 'custom', intervalCount: '10', intervalUnit: 'day', startsOn: D(2), ...v })
const crear = (v: Record<string, unknown> = {}, id: string = randomUUID()) => como(ana, (tx) => crearProgramacion(tx, ana, id, datos(v), HOY))
const ocs = (id: string) => como(ana, (tx) => tx.select().from(s.scheduledOccurrences).where(eq(s.scheduledOccurrences.ruleId, id)).orderBy(asc(s.scheduledOccurrences.dueOn)))
const movs = () => como(ana, (tx) => tx.select().from(s.transactions).where(and(isNull(s.transactions.deletedAt), sql`kind <> 'opening'`)).orderBy(asc(s.transactions.occurredOn)))
const saldo = async () => (await como(ana, (tx) => verCuenta(tx, c)))!.currentBalance
const sync = (hoy: string) => como(ana, (tx) => sincronizar(tx, ana, hoy))

describe('generación', () => {
  test('crea un año de ocurrencias; solo lo cercano queda pendiente y nada se paga solo', async () => {
    const id = await crear(), l = await ocs(id)
    expect(l[0]).toMatchObject({ dueOn: D(2), status: 'pending' }); expect(l[1]).toMatchObject({ dueOn: D(12), status: 'scheduled' }); expect(l.at(-1)!.dueOn <= sumarMeses(HOY, 12)).toBe(true); expect(l.length).toBeGreaterThan(35)
    expect((await movs()).map((x) => [x.status, x.occurredOn])).toEqual([['pending', D(2)]]); expect(await saldo()).toBe('10000.00')
  })
  test('repetir el alta o la sincronización, también a la vez, no duplica', async () => {
    const id = randomUUID(); await crear({}, id); await crear({}, id); const n = (await ocs(id)).length
    const r = await Promise.all(Array.from({ length: 6 }, () => sync(HOY))); expect(r.filter(Boolean)).toHaveLength(1)
    await dueno.query('update users set synced_on = null where id = $1', [ana]); await sync(HOY)
    expect(await ocs(id)).toHaveLength(n); expect(await movs()).toHaveLength(1)
  })
  test('tras semanas sin entrar aparece todo lo atrasado, sin pagarlo', async () => {
    await crear(); await sync(D(25)); expect((await movs()).map((x) => [x.occurredOn, x.status])).toEqual([[D(2), 'pending'], [D(12), 'pending'], [D(22), 'pending'], [D(32), 'pending']]); expect(await saldo()).toBe('10000.00')
  })
  test('un inicio pasado marca el ritmo, pero no crea deudas viejas', async () => { expect((await ocs(await crear({ startsOn: D(-25) })))[0]!.dueOn).toBe(D(5)) })
  test('con confirmación manual no crea movimiento hasta confirmar', async () => {
    const id = await crear({ createsPending: 'no', startsOn: HOY }), [o] = await ocs(id); expect(o!.status).toBe('pending'); expect(await movs()).toEqual([])
    await Promise.all([1, 2, 3].map(() => como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)))); expect(await saldo()).toBe('8500.00'); expect(await movs()).toHaveLength(1); expect((await ocs(id))[0]!.status).toBe('executed')
  })
  test('una cuenta inactiva no impide sincronizar lo demás', async () => {
    const otra = await cuenta(ana, '0'), a = await crear({ startsOn: D(9), accountId: otra }), b = await crear({ startsOn: D(9), description: 'Otra' })
    await como(ana, (tx) => editarCuenta(tx, otra, { name: 'x', institution: null, description: null, allowNegative: false, status: 'inactive' })); await sync(D(9))
    expect([(await ocs(a))[0]!.status, (await ocs(b))[0]!.status]).toEqual(['pending', 'pending']); expect((await movs()).map((x) => x.description)).toEqual(['Otra'])
    expect(await falla(crear({ accountId: otra }))).toMatch(/activa/)
  })
})

describe('resolver ocurrencias', () => {
  test('confirmar, eliminar el movimiento y reactivar', async () => {
    const id = await crear(), [o] = await ocs(id); await como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)); expect(await saldo()).toBe('8500.00')
    const [m] = await movs(); await como(ana, (tx) => eliminarMovimiento(tx, m!.id)); expect(await saldo()).toBe('10000.00'); expect((await ocs(id))[0]!.status).toBe('cancelled')
    await sync(HOY); expect(await movs()).toEqual([])
    await como(ana, (tx) => reactivarOcurrencia(tx, o!.id, HOY)); expect((await ocs(id))[0]!.status).toBe('pending'); expect(await movs()).toHaveLength(1); expect(await sinDeriva()).toEqual([])
  })
  test('omitir quita el pendiente y no vuelve a generarse', async () => {
    const id = await crear(), [o] = await ocs(id); await como(ana, (tx) => omitirOcurrencia(tx, o!.id)); await sync(D(1))
    expect((await ocs(id))[0]!.status).toBe('skipped'); expect(await movs()).toEqual([]); expect(await falla(como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)))).toMatch(/omitido/)
  })
  test('un importe variable exige el real, también desde la lista de movimientos', async () => {
    const [o] = await ocs(await crear({ isVariableAmount: 'on' })), [m] = await movs()
    expect(await falla(como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)))).toMatch(/importe real/); expect(await falla(como(ana, (tx) => ejecutarMovimiento(tx, m!.id, HOY)))).toMatch(/importe real/)
    await como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, '1734.25')); expect(await saldo()).toBe('8265.75')
  })
  test('la base rechaza marcar como ejecutado sin movimiento, cambiar lo ejecutado y borrar historial', async () => {
    const id = await crear(), [o, o2] = await ocs(id), T = s.scheduledOccurrences
    expect(await falla(como(ana, (tx) => tx.update(T).set({ status: 'executed' }).where(eq(T.id, o2!.id))))).toBe('FP012')
    await como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)); expect(await falla(como(ana, (tx) => tx.update(T).set({ amount: '1' }).where(eq(T.id, o!.id))))).toBe('FP012'); expect(await falla(como(ana, (tx) => omitirOcurrencia(tx, o!.id)))).toMatch(/Ya se ejecutó/)
    await como(ana, (tx) => tx.delete(T).where(eq(T.id, o!.id))); expect((await ocs(id))[0]!.id).toBe(o!.id)
  })
})

describe('editar, pausar y eliminar', () => {
  const preparar = async () => { const id = await crear({ startsOn: HOY, intervalCount: '3' }); await como(ana, async (tx) => confirmarOcurrencia(tx, (await tx.select().from(s.scheduledOccurrences).where(eq(s.scheduledOccurrences.dueOn, HOY)))[0]!.id, HOY, null)); return id }
  const editar = (id: string, v: Record<string, unknown>, p: boolean) => como(ana, async (tx) => editarProgramacion(tx, id, datos({ intervalCount: '3', startsOn: (await verProgramacion(tx, id, HOY))!.proxima!, ...v }), p, HOY))
  test('solo las próximas: pendientes y ejecutadas conservan sus datos', async () => {
    const id = await preparar(), n = (await ocs(id)).length; await editar(id, { amount: '2000', description: 'Internet fibra' }, false); const l = await ocs(id)
    expect(l.slice(0, 4).map((x) => [x.status, x.amount, x.description])).toEqual([['executed', '1500.00', 'Internet'], ['pending', '1500.00', 'Internet'], ['pending', '1500.00', 'Internet'], ['scheduled', '2000.00', 'Internet fibra']])
    expect(l).toHaveLength(n); expect((await movs()).map((x) => x.amount)).toEqual(['1500.00', '1500.00', '1500.00'])
  })
  test('también las pendientes: cambian sus movimientos, nunca el ejecutado', async () => {
    const id = await preparar(); await editar(id, { amount: '2000' }, true); expect((await movs()).map((x) => [x.status, x.amount])).toEqual([['completed', '1500.00'], ['pending', '2000.00'], ['pending', '2000.00']]); expect(await saldo()).toBe('8500.00')
  })
  test('cambiar el calendario reemplaza lo programado sin tocar lo demás', async () => {
    const id = await preparar(); await editar(id, { startsOn: D(20), intervalCount: '30' }, false); expect((await ocs(id)).slice(0, 5).map((x) => [x.dueOn, x.status])).toEqual([[HOY, 'executed'], [D(3), 'pending'], [D(6), 'pending'], [D(20), 'scheduled'], [D(50), 'scheduled']])
    expect(await falla(editar(id, { startsOn: D(-1) }, false))).toMatch(/hoy o posterior/)
  })
  test.each([['31', { ultimoDia: 'on' }, ['2027-03-31', '2027-04-30']], ['30', {}, ['2027-03-30', '2027-04-30']], ['31', {}, ['2027-03-28', '2027-04-28']]] as const)('editar el importe de un cobro del %s desde febrero, con %j', async (dia, extra, siguen) => {
    const id = await como(ana, (tx) => crearProgramacion(tx, ana, randomUUID(), datos({ frequency: 'monthly', startsOn: `2027-01-${dia}` }), '2027-01-01')), hoy = '2027-02-05'
    await sync(hoy); await como(ana, async (tx) => { const v = (await verProgramacion(tx, id, hoy))!; expect(v.proxima).toBe('2027-02-28'); await editarProgramacion(tx, id, datos({ frequency: 'monthly', startsOn: '2027-02-28', amount: '9', ...extra }), false, hoy) })
    expect((await ocs(id)).slice(1, 4).map((x) => [x.dueOn, x.amount])).toEqual([['2027-02-28', '9.00'], ...siguen.map((f) => [f, '9.00'])])
  })
  test('pausar detiene; reanudar no inventa lo que pasó durante la pausa', async () => {
    const id = await crear(); await como(ana, (tx) => pausarProgramacion(tx, id, false, HOY)); await sync(D(40)); expect((await ocs(id)).map((x) => x.dueOn)).toEqual([D(2)])
    await como(ana, (tx) => pausarProgramacion(tx, id, true, D(40))); expect((await ocs(id)).slice(0, 3).map((x) => x.dueOn)).toEqual([D(2), D(42), D(52)])
  })
  test.each([[false, ['completed', 'pending', 'pending']], [true, ['completed']]] as const)('eliminar (con pendientes: %s) conserva el historial', async (p, e) => {
    const id = await preparar(); await como(ana, (tx) => eliminarProgramacion(tx, id, p)); expect((await movs()).map((x) => x.status)).toEqual(e); expect(await saldo()).toBe('8500.00')
    expect(await como(ana, listarProgramaciones)).toEqual([]); expect((await ocs(id)).filter((x) => x.status === 'scheduled')).toEqual([]); expect((await como(ana, (tx) => verProgramacion(tx, id, HOY)))!.historial.length).toBe(p ? 3 : 1)
  })
  test('editar conserva una ocurrencia reactivada que ya tuvo movimiento', async () => {
    const id = await crear(), [, o2] = await ocs(id); await como(ana, (tx) => confirmarOcurrencia(tx, o2!.id, HOY, null)); await como(ana, async (tx) => eliminarMovimiento(tx, (await tx.select().from(s.transactions).where(eq(s.transactions.occurrenceId, o2!.id)))[0]!.id)); await como(ana, (tx) => reactivarOcurrencia(tx, o2!.id, HOY))
    await editar(id, { intervalCount: '10', amount: '77' }, false); expect((await ocs(id))[1]).toMatchObject({ id: o2!.id, status: 'scheduled', amount: '77.00' })
  })
})

describe('compromisos, calendario y avisos', () => {
  test('lo programado se descuenta del disponible una sola vez', async () => {
    await crear({ startsOn: D(1), intervalCount: '5', endsOn: D(11) }); await crear({ kind: 'income', description: 'Salario', amount: '35000', startsOn: D(12), endsOn: D(12) })
    const [r] = await como(ana, (tx) => resumenFinanciero(tx, D(30))); expect(r).toMatchObject({ book: '10000.00', committed: '4500.00', available: '5500.00', expected_income: '35000.00' })
    expect((await como(ana, (tx) => proximosCompromisos(tx, 'DOP', D(30)))).map((x) => [x.occurredOn, x.status])).toEqual([[D(1), 'pending'], [D(6), 'pending'], [D(11), 'scheduled'], [D(12), 'scheduled']])
  })
  test('el calendario no repite: transferencia una vez, ocurrencia o movimiento', async () => {
    const d = await cuenta(ana, '0'), [o] = await ocs(await crear({ startsOn: HOY })); await como(ana, (tx) => tx.execute(sql`select create_transfer(${randomUUID()}, ${c}, ${d}, 10, 10, ${HOY}::date)`)); await como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null))
    expect((await como(ana, (tx) => eventos(tx, HOY, D(10)))).map((x) => [x.occurredOn, x.kind, x.status, x.signedAmount])).toEqual([[HOY, 'expense', 'completed', '-1500.00'], [HOY, 'info', 'completed', '-10.00'], [D(10), 'expense', 'scheduled', '-1500.00']])
  })
  test('avisos: anticipación, sin repetir, propios, vencidos y cerrados al resolver', async () => {
    const avisos = () => como(ana, listarAvisos), n = () => como(ana, sinLeer)
    await cuenta(ana, '90000') // con dinero de sobra: aquí no se prueba el aviso de faltante
    const id = await crear({ startsOn: D(3) }); await crear({ startsOn: D(3), description: 'Sin avisos', avisosPropios: 'on' }); await crear({ startsOn: D(6), description: 'Muy pronto', avisosPropios: 'on', reminderDays: ['1'] })
    await sync(HOY); expect((await avisos()).map((x) => [x.type, x.title, x.body])).toEqual([['payment_due', 'Internet', `Pago de RD$ 1,500.00 para el ${D(3).split('-').reverse().join('/')}`]])
    await como(ana, (tx) => tx.execute(sql`select refresh_notifications()`)); expect(await n()).toBe(1); expect(await como(beto, listarAvisos)).toEqual([])
    await como(ana, async (tx) => omitirOcurrencia(tx, (await tx.select().from(s.scheduledOccurrences).where(eq(s.scheduledOccurrences.ruleId, id)).orderBy(asc(s.scheduledOccurrences.dueOn)))[0]!.id)); expect(await n()).toBe(0)
    await como(ana, (tx) => tx.insert(s.transactions).values({ userId: ana, accountId: c, currency: 'DOP', kind: 'expense', direction: -1, amount: '50', status: 'pending', occurredOn: D(-4), description: 'Vieja', idempotencyKey: randomUUID() }))
    await como(ana, (tx) => tx.execute(sql`select refresh_notifications()`)); expect((await avisos())[0]).toMatchObject({ type: 'overdue', title: 'Vieja', readAt: null }); await como(beto, (tx) => marcarLeido(tx)); expect(await n()).toBe(1); await como(ana, (tx) => marcarLeido(tx)); expect(await n()).toBe(0)
  })
  test('el aviso sigue al compromiso: se corrige al editar y vuelve al reactivar', async () => {
    const id = await crear({ startsOn: D(3) }), refrescar = () => como(ana, (tx) => tx.execute(sql`select refresh_notifications()`)), sinLeerlos = async () => (await como(ana, listarAvisos)).filter((x) => !x.readAt).map((x) => x.body!.slice(0, 20))
    await refrescar(); await como(ana, async (tx) => editarProgramacion(tx, id, datos({ startsOn: (await verProgramacion(tx, id, HOY))!.proxima!, amount: '1800' }), true, HOY)); await refrescar(); expect(await sinLeerlos()).toEqual(['Pago de RD$ 1,800.00'])
    const [o] = await ocs(id); await como(ana, (tx) => omitirOcurrencia(tx, o!.id)); await refrescar(); expect(await sinLeerlos()).toEqual([]); await como(ana, (tx) => reactivarOcurrencia(tx, o!.id, HOY)); await refrescar(); expect(await sinLeerlos()).toEqual(['Pago de RD$ 1,800.00'])
  })
  test('otro usuario no ve ni toca las programaciones', async () => {
    const id = await crear(), [o] = await ocs(id); expect(await como(beto, (tx) => verProgramacion(tx, id, HOY))).toBeNull(); expect(await como(beto, (tx) => eventos(tx, HOY, D(30)))).toEqual([])
    for (const f of [(tx: never) => pausarProgramacion(tx, id, false, HOY), (tx: never) => eliminarProgramacion(tx, id, true), (tx: never) => confirmarOcurrencia(tx, o!.id, HOY, null), (tx: never) => omitirOcurrencia(tx, o!.id)]) expect(await falla(como(beto, (tx) => f(tx as never)))).toMatch(/ya no existe/)
    expect(await falla(como(beto, (tx) => crearProgramacion(tx, beto, randomUUID(), datos(), HOY)))).toMatch(/activa/); expect((await ocs(id))[0]!.status).toBe('pending')
  })
  test('borrar la demostración quita sus programaciones y conserva un movimiento real nacido de ellas', async () => {
    await como(ana, (tx) => cargarDemo(tx, ana, HOY)); const reglas = await como(ana, listarProgramaciones); expect(reglas).toHaveLength(5)
    const [o] = (await ocs(reglas.find((x) => x.description === 'Internet')!.id)).filter((x) => x.status !== 'executed'); await como(ana, (tx) => confirmarOcurrencia(tx, o!.id, HOY, null)); await como(ana, (tx) => tx.update(s.transactions).set({ accountId: c }).where(eq(s.transactions.occurrenceId, o!.id)))
    await como(ana, eliminarDemo); expect(await como(ana, listarProgramaciones)).toEqual([]); expect((await movs()).map((x) => [x.description, x.occurrenceId])).toEqual([['Internet', null]]); expect(await saldo()).toBe('8500.00'); expect(await sinDeriva()).toEqual([])
  })
})
