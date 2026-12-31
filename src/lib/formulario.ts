import { z } from 'zod'
import { leerDinero } from './dinero.ts'
import { esFecha } from './fechas.ts'

export type Estado = { ok?: string; error?: string; campos?: Record<string, string[] | undefined>; id?: string }

export const texto = (max: number) => z.string().trim().max(max, `Usa ${max} caracteres o menos.`)
export const textoOpcional = (max: number) => texto(max).default('').transform((v) => v || null)
export const obligatorio = (max: number, mensaje: string) => texto(max).min(1, mensaje)
export const idOpcional = z.union([z.literal('').transform(() => null), z.uuid()]).nullish().transform((v) => v ?? null)
export const fecha = z.string('Elige una fecha.').refine(esFecha, 'Elige una fecha válida.')
export const importe = z.string('Escribe el importe.').transform((v, ctx) => {
  const m = leerDinero(v)
  if (m === null || Number(m) <= 0) { ctx.addIssue({ code: 'custom', message: 'Escribe un importe mayor que cero, como 1,500.00.' }); return z.NEVER }
  return m
})
/** Tasa anual opcional: "18", "18.5" o "18.5%". */
export const tasaOpcional = z.string().trim().default('').transform((v, ctx) => {
  const t = v.replace(/\s*%$/, '')
  if (t === '') return null
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(t)) { ctx.addIssue({ code: 'custom', message: 'Escribe un porcentaje como 18.5.' }); return z.NEVER }
  return t
})
export const fechaOpcional = z.union([z.literal('').transform(() => null), fecha]).nullish().transform((v) => v ?? null)
export const casilla = z.literal('on').optional().transform((v) => v === 'on')
/** Importe que admite cero y negativo, para saldos. */
export const saldo = z.string().transform((v, ctx) => {
  const m = leerDinero(v.trim() || '0')
  if (m === null) { ctx.addIssue({ code: 'custom', message: 'Escribe un monto como 15,250.00.' }); return z.NEVER }
  return m
})

export const leerFormulario = (d: FormData) => Object.fromEntries([...d].filter((e): e is [string, string] => typeof e[1] === 'string'))
export const camposInvalidos = (e: z.ZodError): Estado => ({ error: 'Revisa los campos marcados.', campos: z.flattenError(e).fieldErrors as Estado['campos'] })
