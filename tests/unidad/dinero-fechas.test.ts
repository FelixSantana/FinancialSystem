import { describe, expect, test } from 'vitest'
import { formatoDinero, leerDinero } from '../../src/lib/dinero.ts'
import { esFecha, finDeMes, formatoFecha, hoyEn } from '../../src/lib/fechas.ts'

describe('dinero', () => {
  test.each([['15250', 'RD$ 15,250.00'], ['0', 'RD$ 0.00'], ['-0.00', 'RD$ 0.00'], ['-1200.5', '-RD$ 1,200.50'], ['9999999999999999.99', 'RD$ 9,999,999,999,999,999.99']])('formatea %s', (v, e) => expect(formatoDinero(v)).toBe(e))
  test('otras monedas', () => expect(formatoDinero('10', 'USD')).toBe('US$ 10.00'))
  test.each([['RD$ 15,250.5', '15250.50'], ['35000', '35000.00'], ['-20', '-20.00']])('lee %s', (v, e) => expect(leerDinero(v)).toBe(e))
  test.each(['', 'abc', '1,2,3', '1.234', '15.250,00', '1e5', '10000000000000000'])('rechaza %j', (v) => expect(leerDinero(v)).toBeNull())
})
describe('fechas', () => {
  test('el día es el de Santo Domingo, no el de UTC', () => expect(hoyEn('America/Santo_Domingo', new Date('2027-01-01T02:30:00Z'))).toBe('2026-12-31'))
  test.each([['2027-02-10', '2027-02-28'], ['2028-02-01', '2028-02-29'], ['2027-04-30', '2027-04-30'], ['2027-12-05', '2027-12-31']])('fin de mes de %s', (v, e) => expect(finDeMes(v)).toBe(e))
  test('valida', () => { expect(esFecha('2028-02-29')).toBe(true); expect(esFecha('2027-02-29')).toBe(false); expect(formatoFecha('2027-01-31')).toBe('31/01/2027') })
})
