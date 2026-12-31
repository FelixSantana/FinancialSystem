'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'
import { movimiento, transferencia } from './esquema'
import { crearMovimiento, crearTransferencia, editarMovimiento, ejecutarMovimiento, eliminarMovimiento } from './servicio'

const clave = z.uuid()
const invalido: Estado = { error: 'La solicitud no es válida. Recarga la página.' }

export async function accionCrearMovimiento(d: FormData): Promise<Estado> {
  const r = movimiento.safeParse(leerFormulario(d)), k = clave.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!k.success) return invalido
  return escribir(async (tx, uid) => {
    const id = await crearMovimiento(tx, uid, k.data, r.data)
    return { ok: `${r.data.kind === 'income' ? 'Ingreso' : 'Gasto'} registrado: ${r.data.description}.`, id }
  })
}

export async function accionEditarMovimiento(d: FormData): Promise<Estado> {
  const r = movimiento.safeParse(leerFormulario(d)), id = clave.safeParse(d.get('id'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  return escribir(async (tx) => { await editarMovimiento(tx, id.data, r.data); return { ok: 'Cambios guardados.' } })
}

export async function accionEjecutar(id: string): Promise<Estado> {
  if (!clave.safeParse(id).success) return invalido
  const { hoy } = await contexto()
  return escribir(async (tx) => { await ejecutarMovimiento(tx, id, hoy); return { ok: 'Movimiento confirmado con fecha de hoy.' } })
}

export async function accionEliminar(id: string): Promise<Estado> {
  if (!clave.safeParse(id).success) return invalido
  return escribir(async (tx) => { await eliminarMovimiento(tx, id); return { ok: 'Movimiento eliminado. Los saldos ya están corregidos.' } })
}

export async function accionTransferir(d: FormData): Promise<Estado> {
  const r = transferencia.safeParse(leerFormulario(d)), k = clave.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!k.success) return invalido
  return escribir(async (tx) => { await crearTransferencia(tx, k.data, r.data); return { ok: 'Transferencia registrada.' } })
}
