import { z } from 'zod'
import { esFecha } from '../../lib/fechas.ts'
import { leerDinero } from '../../lib/dinero.ts'
import { casilla, fecha, idOpcional, importe, obligatorio, textoOpcional } from '../../lib/formulario.ts'

export const TIPOS_GASTO = { variable: 'Variable', fixed: 'Fijo', extraordinary: 'Extraordinario', personal: 'Personal', professional: 'Profesional' } as const
export const CLASES = { income: 'Ingreso', expense: 'Gasto', transfer_out: 'Transferencia enviada', transfer_in: 'Transferencia recibida', adjustment: 'Ajuste', opening: 'Saldo inicial' } as const
export type Clase = keyof typeof CLASES
export type EstadoMovimiento = 'pending' | 'completed' | 'cancelled'
export const TIPOS_CARGO = { purchase: 'Consumo', interest: 'Interés', fee: 'Cargo o comisión' } as const
/** En una tarjeta el consumo no está pagado: está cargado a la deuda. */
export const nombreEstado = (clase: Clase, estado: EstadoMovimiento, pasivo = false) =>
  estado === 'pending' ? 'Pendiente' : estado === 'cancelled' ? 'Cancelado' : clase === 'expense' ? pasivo ? 'Cargado' : 'Pagado' : clase === 'income' ? 'Recibido' : 'Realizado'

export const movimiento = z.object({
  kind: z.enum(['income', 'expense']),
  description: obligatorio(160, 'Escribe una descripción.'),
  amount: importe,
  occurredOn: fecha,
  accountId: z.uuid('Elige una cuenta.'),
  categoryId: z.uuid('Elige una categoría.'),
  subcategoryId: idOpcional,
  paymentMethodId: idOpcional,
  status: z.enum(['pending', 'completed', 'cancelled']),
  expenseType: z.enum(['fixed', 'variable', 'extraordinary', 'personal', 'professional']).optional(),
  chargeType: z.enum(['purchase', 'interest', 'fee']).optional(),
  incomeSource: textoOpcional(120),
  isUncertain: casilla,
  notes: textoOpcional(1000),
}).transform((m) => ({ ...m, isUncertain: m.kind === 'income' && m.status === 'pending' && m.isUncertain, chargeType: m.kind === 'expense' ? m.chargeType ?? null : null, expenseType: m.kind === 'expense' ? m.expenseType ?? 'variable' as const : null, incomeSource: m.kind === 'income' ? m.incomeSource : null }))
export type Movimiento = z.output<typeof movimiento>

export const transferencia = z.object({
  fromAccountId: z.uuid('Elige la cuenta de origen.'),
  toAccountId: z.uuid('Elige la cuenta de destino.'),
  fromAmount: importe,
  toAmount: z.string().optional(),
  occurredOn: fecha,
  notes: textoOpcional(1000),
}).refine((t) => t.fromAccountId !== t.toAccountId, { path: ['toAccountId'], message: 'Elige una cuenta distinta a la de origen.' })
export type Transferencia = z.output<typeof transferencia>

// Los filtros viven en la dirección de la página: un valor inválido se ignora, no rompe.
const dia = z.string().refine(esFecha).optional().catch(undefined)
const monto = z.string().transform((v) => leerDinero(v)).optional().catch(undefined).transform((v) => v ?? undefined)
export const ORDENES = { reciente: 'Más recientes', antiguo: 'Más antiguos', mayor: 'Mayor importe', menor: 'Menor importe' } as const
export const filtros = z.object({
  q: z.string().trim().max(100).optional().catch(undefined).transform((v) => v || undefined),
  clase: z.enum(['income', 'expense', 'transfer', 'adjustment']).optional().catch(undefined),
  estado: z.enum(['pending', 'completed', 'cancelled']).optional().catch(undefined),
  cuenta: z.uuid().optional().catch(undefined),
  categoria: z.uuid().optional().catch(undefined),
  desde: dia, hasta: dia, min: monto, max: monto,
  orden: z.enum(['reciente', 'antiguo', 'mayor', 'menor']).catch('reciente'),
  pagina: z.coerce.number().int().min(1).max(100000).catch(1),
})
export type Filtros = z.output<typeof filtros>
export const leerFiltros = (sp: Record<string, string | string[] | undefined>) =>
  filtros.parse(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])))
