'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { cambiosTarjeta, nuevaTarjeta, pagoTarjeta } from './esquema'
import { crearTarjeta, editarTarjeta, pagarTarjeta } from './servicio'

export async function accionCrearTarjeta(d: FormData): Promise<Estado> {
  const r = nuevaTarjeta.safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => ({ ok: `La tarjeta ${r.data.name} quedó registrada.`, id: await crearTarjeta(tx, uid, r.data) }))
}
export async function accionEditarTarjeta(d: FormData): Promise<Estado> {
  const r = cambiosTarjeta.extend({ id: z.uuid() }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  const { id, ...v } = r.data
  return escribir(async (tx) => { await editarTarjeta(tx, id, v); return { ok: 'Tarjeta actualizada.' } })
}
export async function accionPagarTarjeta(d: FormData): Promise<Estado> {
  const r = pagoTarjeta.extend({ clave: z.uuid() }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  const { clave, ...v } = r.data
  return escribir(async (tx) => { await pagarTarjeta(tx, clave, v); return { ok: 'Pago registrado. Bajó la deuda y el saldo de la cuenta.' } })
}
