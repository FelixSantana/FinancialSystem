'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { aporte, cambiosMeta, nuevaMeta } from './esquema'
import { crearMeta, editarMeta, eliminarAporte, mover } from './servicio'

const uuid = z.uuid(), invalido: Estado = { error: 'La solicitud no es válida. Recarga la página.' }

export async function accionCrearMeta(d: FormData): Promise<Estado> {
  const r = nuevaMeta.safeParse(leerFormulario(d)), id = uuid.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  return escribir(async (tx, uid) => ({ ok: `La meta ${r.data.name} quedó creada.`, id: await crearMeta(tx, uid, id.data, r.data) }))
}
export async function accionEditarMeta(d: FormData): Promise<Estado> {
  const r = cambiosMeta.safeParse(leerFormulario(d)), id = uuid.safeParse(d.get('id'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  return escribir(async (tx) => { await editarMeta(tx, id.data, r.data); return { ok: 'Meta actualizada.' } })
}
export async function accionMover(d: FormData): Promise<Estado> {
  const r = aporte.safeParse(leerFormulario(d)), clave = uuid.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!clave.success) return invalido
  return escribir(async (tx, uid) => { await mover(tx, uid, clave.data, r.data); return { ok: r.data.tipo === 'aportar' ? 'Aporte registrado.' : 'Retiro registrado.' } })
}
export async function accionEliminarAporte(id: string): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await eliminarAporte(tx, id); return { ok: 'Movimiento de la meta eliminado.' } })
}
