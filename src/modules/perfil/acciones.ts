'use server'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { users } from '@/db/schema'
import { camposInvalidos, leerFormulario, obligatorio, type Estado } from '@/lib/formulario'
import { cargarDemo, eliminarDemo } from '@/modules/demo/servicio'
import { ZONAS } from './zonas'
import { avisos } from '@/modules/programaciones/esquema'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'

export async function accionPerfil(d: FormData): Promise<Estado> {
  const r = z.object({ displayName: obligatorio(80, 'Escribe tu nombre.'), theme: z.enum(['light', 'dark', 'system']), baseCurrency: z.enum(['DOP', 'USD', 'EUR']), timeZone: z.enum(ZONAS), reminderDays: avisos }).safeParse({ ...leerFormulario(d), reminderDays: d.getAll('reminderDays') })
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => { await tx.update(users).set(r.data).where(eq(users.id, uid)); return { ok: 'Preferencias guardadas.' } })
}
export async function accionCargarDemo(): Promise<Estado> {
  const { hoy } = await contexto()
  return escribir(async (tx, uid) => { await cargarDemo(tx, uid, hoy); return { ok: 'Datos de demostración cargados.' } })
}
export async function accionEliminarDemo(): Promise<Estado> {
  return escribir(async (tx) => { await eliminarDemo(tx); return { ok: 'Datos de demostración eliminados.' } })
}
