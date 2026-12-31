import { z } from 'zod'
import { fecha, importe, obligatorio, saldo, tasaOpcional, textoOpcional } from '../../lib/formulario.ts'

const dia = z.coerce.number('Escribe un día del 1 al 31.').int('Escribe un día del 1 al 31.').min(1, 'Escribe un día del 1 al 31.').max(31, 'Escribe un día del 1 al 31.')
const datos = { name: obligatorio(80, 'Escribe un nombre.'), institution: textoOpcional(80), creditLimit: importe, closingDay: dia, dueDay: dia, annualRate: tasaOpcional }
/** Lo que se debe, escrito en positivo. */
export const deuda = saldo.refine((v) => !v.startsWith('-'), 'Escribe lo que debes, sin signo negativo.')

export const nuevaTarjeta = z.object({ ...datos, currency: z.enum(['DOP', 'USD', 'EUR'], 'Elige una moneda.'), owed: deuda, openedOn: fecha })
export const cambiosTarjeta = z.object({ ...datos, status: z.enum(['active', 'inactive', 'closed']) })
export const pagoTarjeta = z.object({ cardId: z.uuid(), fromAccountId: z.uuid('Elige la cuenta con la que pagas.'), fromAmount: importe, toAmount: z.string().optional(), occurredOn: fecha, notes: textoOpcional(1000) })
