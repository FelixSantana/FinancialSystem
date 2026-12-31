import { z } from 'zod'
import { esFecha } from '../../lib/fechas.ts'
import { leerDinero } from '../../lib/dinero.ts'

export const TIPOS_CUENTA = { cash: 'Efectivo', checking: 'Cuenta corriente', savings: 'Cuenta de ahorro', bank: 'Banco', wallet: 'Billetera digital', other: 'Otra' } as const
export const MONEDAS = { DOP: 'Peso dominicano (RD$)', USD: 'Dólar (US$)', EUR: 'Euro (€)' } as const
const claves = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]

export const nuevaCuenta = z.object({
  name: z.string().trim().min(1, 'Escribe un nombre.').max(80, 'Usa 80 caracteres o menos.'),
  institution: z.string().trim().max(80, 'Usa 80 caracteres o menos.').transform((v) => v || null),
  type: z.enum(claves(TIPOS_CUENTA), 'Elige un tipo de cuenta.'),
  currency: z.enum(claves(MONEDAS), 'Elige una moneda.'),
  openingBalance: z.string().transform((v, ctx) => {
    const m = leerDinero(v.trim() || '0')
    if (m === null) { ctx.addIssue({ code: 'custom', message: 'Escribe un monto como 15,250.00.' }); return z.NEVER }
    return m
  }),
  openedOn: z.string().refine(esFecha, 'Elige una fecha válida.'),
  allowNegative: z.boolean(),
})
export type NuevaCuenta = z.output<typeof nuevaCuenta>
