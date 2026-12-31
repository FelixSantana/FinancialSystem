import { describe, expect, test } from 'vitest'
import { programacion } from '../../src/modules/programaciones/esquema.ts'
import { ancla, describir, fechasDe, type Calendario } from '../../src/modules/programaciones/recurrencia.ts'

const c = (startsOn: string, intervalUnit: Calendario['intervalUnit'] = 'month', intervalCount = 1, extra: Partial<Calendario> = {}): Calendario => ({ startsOn, intervalUnit, intervalCount, anchorDay: ancla(intervalUnit, startsOn, false), endsOn: null, ...extra })

describe('recurrencias', () => {
  test('el día 31 se ajusta a cada mes y vuelve al 31', () =>
    expect(fechasDe(c('2027-01-31'), '2027-01-01', '2027-06-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']))
  test('el día 30 en año bisiesto', () => expect(fechasDe(c('2028-01-30'), '2028-01-01', '2028-03-31')).toEqual(['2028-01-30', '2028-02-29', '2028-03-30']))
  test('29 de febrero anual', () => expect(fechasDe(c('2028-02-29', 'year'), '2028-01-01', '2032-12-31')).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']))
  test('último día del mes empezando en febrero', () => expect(fechasDe(c('2027-02-28', 'month', 1, { anchorDay: 31 }), '2027-02-01', '2027-04-30')).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']))
  test('cada 15 días son 15 días, también al cambiar de año', () => expect(fechasDe(c('2026-12-20', 'day', 15), '2026-12-01', '2027-01-31')).toEqual(['2026-12-20', '2027-01-04', '2027-01-19']))
  test('semanal, trimestral y semestral', () => {
    expect(fechasDe(c('2027-01-06', 'week', 2), '2027-01-10', '2027-02-10')).toEqual(['2027-01-20', '2027-02-03'])
    expect(fechasDe(c('2026-11-30', 'month', 3), '2027-01-01', '2027-12-31')).toEqual(['2027-02-28', '2027-05-30', '2027-08-30', '2027-11-30'])
    expect(fechasDe(c('2026-08-31', 'month', 6), '2026-08-01', '2027-08-31')).toEqual(['2026-08-31', '2027-02-28', '2027-08-31'])
  })
  test('fin incluido y rangos vacíos', () => {
    expect(fechasDe(c('2027-01-10', 'month', 1, { endsOn: '2027-03-10' }), '2027-01-01', '2028-01-01')).toHaveLength(3)
    expect(fechasDe(c('2027-01-10'), '2027-01-11', '2027-02-09')).toEqual([]); expect(fechasDe(c('2027-01-10'), '2026-01-01', '2026-12-31')).toEqual([])
  })
  test('pedir el rango en partes da lo mismo que pedirlo entero', () => {
    for (const x of [c('2027-01-31'), c('2027-01-29', 'month', 2), c('2028-02-29', 'year'), c('2027-01-01', 'day', 10), c('2027-01-05', 'week', 3)])
      for (const corte of ['2027-02-28', '2027-07-31', '2028-02-29', '2029-02-28']) {
        const sig = new Date(Date.parse(corte) + 864e5).toISOString().slice(0, 10)
        expect([...fechasDe(x, '2027-01-01', corte), ...fechasDe(x, sig, '2031-01-01')]).toEqual(fechasDe(x, '2027-01-01', '2031-01-01'))
      }
  })
  test('texto', () => { expect(describir({ frequency: 'monthly', intervalCount: 1, intervalUnit: 'month', anchorDay: 15 })).toBe('Mensualmente, día 15'); expect(describir({ frequency: 'custom', intervalCount: 10, intervalUnit: 'day', anchorDay: null })).toBe('Cada 10 días') })
  test('el formulario ignora un intervalo que no corresponde a la frecuencia', () => {
    const base = { kind: 'expense', description: 'x', amount: '1', accountId: crypto.randomUUID(), categoryId: crypto.randomUUID(), startsOn: '2027-02-28' }
    expect(programacion.parse({ ...base, frequency: 'quarterly', intervalCount: '9', intervalUnit: 'day', ultimoDia: 'on' })).toMatchObject({ intervalCount: 3, intervalUnit: 'month', anchorDay: 31, reminderDays: null })
    expect(programacion.safeParse({ ...base, frequency: 'custom', intervalCount: '0' }).success).toBe(false); expect(programacion.safeParse({ ...base, frequency: 'monthly', endsOn: '2027-02-27' }).success).toBe(false)
  })
})
