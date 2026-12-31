import { z } from 'zod'
import { fechaOpcional, importe } from '../../lib/formulario.ts'

export const PERIODOS_PRESUPUESTO = { monthly: 'Mensual', quarterly: 'Trimestral', custom: 'Personalizado' } as const
export const UMBRALES = [50, 75, 90, 100] as const

const comunes = { amount: importe, startsOn: fechaOpcional, endsOn: fechaOpcional, alertThresholds: z.array(z.coerce.number().refine((n) => (UMBRALES as readonly number[]).includes(n))).max(4).transform((l) => [...new Set(l)].sort((a, b) => a - b)) }
const fechas = (v: { period: string; startsOn: string | null; endsOn: string | null }, ctx: z.RefinementCtx) => {
  if (v.period !== 'custom') return
  if (!v.startsOn) ctx.addIssue({ code: 'custom', path: ['startsOn'], message: 'Elige cuándo empieza.' })
  if (!v.endsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Elige cuándo termina.' })
  else if (v.startsOn && v.endsOn < v.startsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Debe ser igual o posterior al inicio.' })
}
export const presupuesto = z.object({ ...comunes, categoryId: z.uuid('Elige una categoría.'), currency: z.enum(['DOP', 'USD', 'EUR']).default('DOP'), period: z.enum(['monthly', 'quarterly', 'custom']) }).superRefine(fechas)
export type Presupuesto = z.output<typeof presupuesto>
export const cambiosPresupuesto = z.object({ ...comunes, period: z.enum(['monthly', 'quarterly', 'custom']) }).superRefine(fechas)
