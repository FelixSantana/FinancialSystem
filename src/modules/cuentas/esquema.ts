import { z } from 'zod'
import { fecha, obligatorio, saldo, textoOpcional } from '../../lib/formulario.ts'

export const TIPOS_CUENTA = { cash: 'Efectivo', checking: 'Cuenta corriente', savings: 'Cuenta de ahorro', bank: 'Banco', wallet: 'Billetera digital', other: 'Otra' } as const
export const MONEDAS = { DOP: 'Peso dominicano (RD$)', USD: 'Dólar (US$)', EUR: 'Euro (€)' } as const
const claves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]

const datos = {
  name: obligatorio(80, 'Escribe un nombre.'),
  institution: textoOpcional(80),
  description: textoOpcional(300),
  allowNegative: z.literal('on').optional().transform((v) => v === 'on'),
}
export const nuevaCuenta = z.object({
  ...datos,
  type: z.enum(claves(TIPOS_CUENTA), 'Elige un tipo de cuenta.'),
  currency: z.enum(claves(MONEDAS), 'Elige una moneda.'),
  openingBalance: saldo,
  openedOn: fecha,
})
export type NuevaCuenta = z.output<typeof nuevaCuenta>
export const cambiosCuenta = z.object({ ...datos, status: z.enum(['active', 'inactive', 'closed']) })
export const ESTADOS_CUENTA = { active: 'Activa', inactive: 'Inactiva', closed: 'Cerrada' } as const
/** En tarjetas y préstamos se escribe lo que se debe, en positivo. */
export const ajuste = z.object({ real: saldo, motivo: obligatorio(300, 'Explica el motivo del ajuste.').min(5, 'Explica el motivo con al menos 5 caracteres.') })
