'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { cambiosDeuda, nuevaDeuda, pagoDeuda } from './esquema'
import { crearDeuda, editarDeuda, eliminarPago, registrarPago } from './servicio'

const uuid = z.uuid(), invalido: Estado = { error: 'La solicitud no es válida. Recarga la página.' }

export async function accionCrearDeuda(d: FormData): Promise<Estado> {
  const r = nuevaDeuda.safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => ({ ok: `La deuda ${r.data.name} quedó registrada.`, id: await crearDeuda(tx, uid, r.data) }))
}
export async function accionEditarDeuda(d: FormData): Promise<Estado> {
  const r = cambiosDeuda.safeParse(leerFormulario(d)), id = uuid.safeParse(d.get('id'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  return escribir(async (tx) => { await editarDeuda(tx, id.data, r.data); return { ok: 'Deuda actualizada.' } })
}
export async function accionPagarDeuda(d: FormData): Promise<Estado> {
  const r = pagoDeuda.safeParse(leerFormulario(d)), clave = uuid.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!clave.success) return invalido
  return escribir(async (tx, uid) => { await registrarPago(tx, uid, clave.data, r.data); return { ok: r.data.isExtra ? 'Abono registrado.' : 'Pago registrado.' } })
}
export async function accionEliminarPago(id: string): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await eliminarPago(tx, id); return { ok: 'Pago eliminado. La deuda y la cuenta ya están corregidas.' } })
}
