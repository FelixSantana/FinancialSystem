import { z } from 'zod'
import { fecha, fechaOpcional, importe, obligatorio, textoOpcional } from '../../lib/formulario.ts'

export const PRIORIDADES = { 1: 'Alta', 2: 'Media', 3: 'Baja' } as const
export const ESTADOS_META = { active: 'Activa', paused: 'En pausa', achieved: 'Cumplida', cancelled: 'Cancelada' } as const

const campos = {
  name: obligatorio(80, 'Escribe un nombre.'), description: textoOpcional(300), targetAmount: importe, targetOn: fechaOpcional, accountId: z.uuid('Elige la cuenta donde guardas el dinero.'),
  priority: z.coerce.number().int().min(1).max(3).default(2),
}
export const nuevaMeta = z.object(campos)
export type NuevaMeta = z.output<typeof nuevaMeta>
export const cambiosMeta = z.object({ ...campos, status: z.enum(['active', 'paused', 'cancelled']) })
/** `otherAccountId` igual a la cuenta de la meta significa apartar o liberar sin mover dinero. */
export const aporte = z.object({ goalId: z.uuid(), tipo: z.enum(['aportar', 'retirar']), otherAccountId: z.uuid('Elige una cuenta.'), amount: importe, toAmount: z.string().optional(), occurredOn: fecha, notes: textoOpcional(300) })
export type Aporte = z.output<typeof aporte>
