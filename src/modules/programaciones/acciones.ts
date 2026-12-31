'use server'
import { z } from 'zod'
import { camposInvalidos, fecha, importe, leerFormulario, type Estado } from '@/lib/formulario'
import { formatoFecha } from '@/lib/fechas'
import { ejecutarMovimiento } from '@/modules/movimientos/servicio'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'
import { programacion } from './esquema'
import { confirmarOcurrencia, crearProgramacion, editarProgramacion, eliminarProgramacion, omitirOcurrencia, pausarProgramacion, reactivarOcurrencia } from './servicio'

const uuid = z.uuid(), invalido: Estado = { error: 'La solicitud no es válida. Recarga la página.' }
const leer = (d: FormData) => programacion.safeParse({ ...leerFormulario(d), reminderDays: d.getAll('reminderDays') })

export async function accionCrearProgramacion(d: FormData): Promise<Estado> {
  const r = leer(d), id = uuid.safeParse(d.get('clave'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  const { hoy } = await contexto()
  return escribir(async (tx, uid) => ({ ok: `${r.data.description} quedó programado.`, id: await crearProgramacion(tx, uid, id.data, r.data, hoy) }))
}

export async function accionEditarProgramacion(d: FormData): Promise<Estado> {
  const r = leer(d), id = uuid.safeParse(d.get('id')), alcance = z.enum(['proximas', 'pendientes']).safeParse(d.get('alcance'))
  if (!r.success) return camposInvalidos(r.error)
  if (!id.success) return invalido
  if (!alcance.success) return { error: 'Revisa los campos marcados.', campos: { alcance: ['Elige a qué se aplica el cambio.'] } }
  const { hoy } = await contexto()
  return escribir(async (tx) => { await editarProgramacion(tx, id.data, r.data, alcance.data === 'pendientes', hoy); return { ok: 'Programación actualizada. Lo ya ejecutado no cambió.' } })
}

export async function accionPausar(id: string, activa: boolean): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  const { hoy } = await contexto()
  return escribir(async (tx) => { await pausarProgramacion(tx, id, activa === true, hoy); return { ok: activa ? 'Programación reanudada.' : 'Programación en pausa.' } })
}
export async function accionEliminarProgramacion(id: string, conPendientes: boolean): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await eliminarProgramacion(tx, id, conPendientes === true); return { ok: 'Programación eliminada. Tus movimientos registrados se conservan.' } })
}

/** Confirma un pago o cobro, venga de una programación o de un movimiento pendiente suelto. */
export async function accionConfirmar(d: FormData): Promise<Estado> {
  const { hoy } = await contexto()
  const r = z.object({ movimiento: uuid.optional(), ocurrencia: uuid.optional(), fecha: fecha.refine((f) => f <= hoy, 'No puede ser una fecha futura.').default(hoy), importe: importe.optional() })
    .refine((x) => x.movimiento || x.ocurrencia).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  const v = r.data
  return escribir(async (tx) => {
    if (v.ocurrencia) await confirmarOcurrencia(tx, v.ocurrencia, v.fecha, v.importe ?? null)
    else await ejecutarMovimiento(tx, v.movimiento!, v.fecha, v.importe ?? null)
    return { ok: `Movimiento confirmado con fecha ${formatoFecha(v.fecha)}.` }
  })
}
export async function accionOmitir(id: string): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  return escribir(async (tx) => { await omitirOcurrencia(tx, id); return { ok: 'Omitido solo por esta vez.' } })
}
export async function accionReactivar(id: string): Promise<Estado> {
  if (!uuid.safeParse(id).success) return invalido
  const { hoy } = await contexto()
  return escribir(async (tx) => { await reactivarOcurrencia(tx, id, hoy); return { ok: 'Compromiso reactivado.' } })
}
