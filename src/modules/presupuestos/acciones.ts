'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'
import { cambiosPresupuesto, presupuesto } from './esquema'
import { crearPresupuesto, editarPresupuesto, eliminarPresupuesto, pausarPresupuesto } from './servicio'

const uuid = z.uuid(), invalido: Estado = { error: 'La solicitud no es válida. Recarga la página.' }
const leer = (d: FormData) => ({ ...leerFormulario(d), alertThresholds: d.getAll('alertThresholds') })

export async function accionCrearPresupuesto(d: FormData): Promise<Estado> {
  const r = presupuesto.safeParse(leer(d)), id = uuid.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  const { hoy } = await contexto()
  return escribir(async (tx, uid) => { await crearPresupuesto(tx, uid, id.data, r.data, hoy); return { ok: 'Presupuesto creado.' } })
}
export async function accionEditarPresupuesto(d: FormData): Promise<Estado> {
  const r = cambiosPresupuesto.safeParse(leer(d)), id = uuid.safeParse(d.get('id'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  return escribir(async (tx) => { await editarPresupuesto(tx, id.data, r.data); return { ok: 'Presupuesto actualizado.' } })
}
export async function accionPausarPresupuesto(id: string, activo: boolean): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await pausarPresupuesto(tx, id, activo === true); return { ok: activo ? 'Presupuesto reanudado.' : 'Presupuesto en pausa: no enviará avisos.' } })
}
export async function accionEliminarPresupuesto(id: string): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await eliminarPresupuesto(tx, id); return { ok: 'Presupuesto eliminado. Tus gastos no cambiaron.' } })
}
