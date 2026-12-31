import { describe, expect, test } from 'vitest'
import { finDe, proyectar, type EventoCaja } from '../../src/modules/proyeccion/calculo.ts'

const HOY = '2027-02-20'
const e = (fecha: string, importe: string, extra: Partial<EventoCaja> = {}): EventoCaja => ({ fecha, importe, descripcion: `E${importe}`, origen: 'rule', entidad: fecha + importe, regla: null, movimiento: null, variable: false, incierto: false, ...extra })
const con = (eventos: EventoCaja[], extra: Partial<Parameters<typeof proyectar>[0]> = {}) => proyectar({ saldo: '1000.00', reservado: '0', hoy: HOY, hasta: '2027-03-02', eventos, escenario: 'normal', inciertos: true, margen: 10, habitual: null, ...extra })

describe('proyección', () => {
  test('un punto por día, incluido hoy, y los meses no se desplazan', () => {
    expect(con([]).puntos.map((p) => p.fecha.slice(5))).toEqual(['02-20', '02-21', '02-22', '02-23', '02-24', '02-25', '02-26', '02-27', '02-28', '03-01', '03-02'])
    expect([finDe('7d', HOY), finDe('90d', HOY), finDe('6m', '2027-08-31'), finDe('12m', '2028-02-29')]).toEqual(['2027-02-27', '2027-05-21', '2028-02-29', '2029-02-28'])
  })
  test('suma y resta sin errores de coma flotante; el día de corte cuenta y el siguiente no', () => {
    const p = con([e('2027-02-21', '0.10'), e('2027-02-21', '0.20'), e('2027-03-02', '-100.30'), e('2027-03-03', '-999')])
    expect([p.final, p.entradas, p.salidas]).toEqual(['900.00', '0.30', '100.30'])
  })
  test('detecta cuándo no alcanza, por cuánto y con qué pago; un cobro del mismo día lo evita', () => {
    const p = con([e('2027-02-22', '-700'), e('2027-02-22', '-900', { descripcion: 'Alquiler' }), e('2027-02-24', '-50'), e('2027-02-25', '2000'), e('2027-03-01', '-1500')])
    expect(p.faltantes).toEqual([{ desde: '2027-02-22', hasta: '2027-02-24', peor: '-650.00', causa: 'Alquiler' }, { desde: '2027-03-01', hasta: '2027-03-02', peor: '-150.00', causa: 'E-1500' }]); expect(p.minimo).toEqual({ fecha: '2027-02-24', saldo: '-650.00' })
    expect(con([e('2027-02-22', '-1500'), e('2027-02-22', '800')]).faltantes).toEqual([]); expect(con([e('2027-02-22', '-1000')]).faltantes).toEqual([])
  })
  test('avisa si haría falta el dinero de las metas', () => { expect(con([e('2027-02-23', '-300')], { reservado: '800' }).usaMetas).toBe('2027-02-23'); expect(con([e('2027-02-23', '-300')]).usaMetas).toBeNull() })
  test('lo atrasado se cuenta hoy', () => expect(con([e('2027-01-05', '-200')])).toMatchObject({ puntos: [{ fecha: HOY, saldo: '800.00' }, ...Array(10).fill({ saldo: '800.00' })], lineas: [{ atrasado: true, fecha: '2027-01-05' }] }))
  test('escenarios: solo varía lo variable, y el conservador no cuenta lo incierto ni lo atrasado', () => {
    const l = [e('2027-02-21', '1000', { variable: true }), e('2027-02-21', '-500', { variable: true }), e('2027-02-21', '-100'), e('2027-02-22', '400', { incierto: true }), e('2027-02-01', '50')]
    expect(['optimista', 'normal', 'conservador'].map((escenario) => con(l, { escenario: escenario as 'normal' }).final)).toEqual(['2000.00', '1850.00', '1250.00'])
    expect(con(l, { inciertos: false }).final).toBe('1450.00'); expect(con(l, { escenario: 'optimista', inciertos: false, margen: 20 }).final).toBe('1750.00')
  })
  test('el gasto habitual empieza mañana y también varía', () => { expect(con([], { habitual: '10.55' })).toMatchObject({ final: '894.50', habitual: '105.50' }); expect(con([], { habitual: '10', escenario: 'conservador' }).final).toBe('890.00') })
})
