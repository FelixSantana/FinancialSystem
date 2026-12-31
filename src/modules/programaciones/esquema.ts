import { z } from 'zod'
import { fecha, importe, obligatorio } from '../../lib/formulario.ts'
import { ancla, FRECUENCIAS, type Frecuencia, type Unidad } from './recurrencia.ts'

export const DIAS_AVISO = [7, 3, 1, 0] as const
export const textoAviso = (d: number) => (d === 0 ? 'El mismo día' : d === 1 ? '1 día antes' : `${d} días antes`)
export const ESTADOS_OCURRENCIA = { scheduled: 'Programado', pending: 'Pendiente', executed: 'Ejecutado', skipped: 'Omitido', cancelled: 'Cancelado' } as const
export type EstadoOcurrencia = keyof typeof ESTADOS_OCURRENCIA

const casilla = z.literal('on').optional().transform((v) => v === 'on')
export const avisos = z.array(z.coerce.number().refine((d) => (DIAS_AVISO as readonly number[]).includes(d))).max(4).transform((l) => [...new Set(l)].sort((a, b) => b - a))

export const programacion = z.object({
  kind: z.enum(['income', 'expense']),
  description: obligatorio(160, 'Escribe una descripción.'),
  amount: importe,
  isVariableAmount: casilla,
  accountId: z.uuid('Elige una cuenta.'),
  categoryId: z.uuid('Elige una categoría.'),
  frequency: z.enum(Object.keys(FRECUENCIAS) as [Frecuencia, ...Frecuencia[]], 'Elige una frecuencia.'),
  intervalCount: z.coerce.number('Escribe un número.').int('Escribe un número entero.').min(1, 'Escribe 1 o más.').max(366, 'Escribe 366 o menos.').default(1),
  intervalUnit: z.enum(['day', 'week', 'month', 'year']).default('month'),
  startsOn: fecha,
  ultimoDia: casilla,
  endsOn: z.union([z.literal('').transform(() => null), fecha]).nullish().transform((v) => v ?? null),
  createsPending: z.enum(['si', 'no']).default('si').transform((v) => v === 'si'),
  avisosPropios: casilla,
  reminderDays: avisos.default([]),
}).refine((p) => !p.endsOn || p.endsOn >= p.startsOn, { path: ['endsOn'], message: 'Debe ser igual o posterior a la primera fecha.' })
  .transform(({ ultimoDia, avisosPropios, ...p }) => {
    const f = FRECUENCIAS[p.frequency], intervalUnit: Unidad = p.frequency === 'custom' ? p.intervalUnit : f.u
    return { ...p, intervalUnit, intervalCount: p.frequency === 'custom' ? p.intervalCount : f.n, anchorDay: ancla(intervalUnit, p.startsOn, ultimoDia), reminderDays: avisosPropios ? p.reminderDays : null }
  })
export type Programacion = z.output<typeof programacion>
