import { z } from 'zod'
import { fecha } from '../../lib/formulario.ts'

export const tasa = z.object({
  fromCurrency: z.enum(['DOP', 'USD', 'EUR'], 'Elige una moneda.'),
  rate: z.string().trim().refine((v) => /^\d{1,8}(\.\d{1,8})?$/.test(v) && Number(v) > 0, 'Escribe una tasa como 62.50.'),
  validOn: fecha,
})
export type Tasa = z.output<typeof tasa>
