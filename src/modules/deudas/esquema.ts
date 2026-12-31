import { z } from 'zod'
import { casilla, fecha, fechaOpcional, idOpcional, importe, obligatorio, saldo, tasaOpcional, textoOpcional } from '../../lib/formulario.ts'

export const FRECUENCIAS_PAGO = { weekly: 'Semanal', biweekly: 'Cada 15 días', monthly: 'Mensual', bimonthly: 'Cada dos meses', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual' } as const
export type FrecuenciaPago = keyof typeof FRECUENCIAS_PAGO

const opcional = z.string().optional().transform((v) => v?.trim() ? v : undefined).pipe(importe.optional()).transform((v) => v ?? null)
const campos = {
  name: obligatorio(80, 'Escribe un nombre.'),
  creditor: obligatorio(80, 'Escribe a quién le debes.'),
  originalAmount: importe,
  dueOn: fechaOpcional,
  annualRate: tasaOpcional,
  installmentAmount: opcional,
  paymentFrequency: z.enum(Object.keys(FRECUENCIAS_PAGO) as [FrecuenciaPago, ...FrecuenciaPago[]]).default('monthly'),
  nextPaymentOn: fechaOpcional,
  payFromAccountId: idOpcional,
}
const coherente = (v: { installmentAmount: string | null; nextPaymentOn: string | null; dueOn: string | null }, ctx: z.RefinementCtx) => {
  if (v.installmentAmount && !v.nextPaymentOn) ctx.addIssue({ code: 'custom', path: ['nextPaymentOn'], message: 'Elige la fecha de la próxima cuota.' })
  if (!v.installmentAmount && !v.dueOn) ctx.addIssue({ code: 'custom', path: ['installmentAmount'], message: 'Escribe la cuota, o una fecha de vencimiento si se paga de una vez.' })
}
export const nuevaDeuda = z.object({ ...campos, currency: z.enum(['DOP', 'USD', 'EUR']), owed: importe, startsOn: fecha, depositTo: idOpcional }).superRefine((v, ctx) => {
  coherente(v, ctx)
  if (v.dueOn && v.dueOn < v.startsOn) ctx.addIssue({ code: 'custom', path: ['dueOn'], message: 'Debe ser igual o posterior a la fecha inicial.' })
})
export type NuevaDeuda = z.output<typeof nuevaDeuda>
export const cambiosDeuda = z.object(campos).superRefine(coherente)
export type CambiosDeuda = z.output<typeof cambiosDeuda>

export const pagoDeuda = z.object({
  debtId: z.uuid(),
  accountId: z.uuid('Elige la cuenta con la que pagas.'),
  total: importe,
  interest: saldo.refine((v) => !v.startsWith('-'), 'El interés no puede ser negativo.'),
  categoryId: idOpcional,
  isExtra: casilla,
  paidOn: fecha,
  notes: textoOpcional(1000),
}).superRefine((v, ctx) => {
  if (Number(v.interest) > Number(v.total)) ctx.addIssue({ code: 'custom', path: ['interest'], message: 'El interés no puede superar el total pagado.' })
  if (Number(v.interest) > 0 && !v.categoryId) ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Elige la categoría del interés.' })
})
export type PagoDeuda = z.output<typeof pagoDeuda>
