'use server'
import { z } from 'zod'
import { formatoFecha } from '@/lib/fechas'
import { camposInvalidos, leerFormulario, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { contexto } from '@/server/contexto'
import { tasa } from './esquema'
import { eliminarTasa, guardarTasa } from './servicio'

export async function accionGuardarTasa(d: FormData): Promise<Estado> {
  const { hoy, perfil } = await contexto()
  const r = tasa.refine((v) => v.validOn <= hoy, { path: ['validOn'], message: 'No puede ser una fecha futura.' }).refine((v) => v.fromCurrency !== perfil.baseCurrency, { path: ['fromCurrency'], message: 'Elige otra moneda.' }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => { await guardarTasa(tx, uid, perfil.baseCurrency, r.data); return { ok: `Tasa guardada para el ${formatoFecha(r.data.validOn)}.` } })
}
export async function accionEliminarTasa(id: string): Promise<Estado> {
  if (!z.uuid().safeParse(id).success) return { error: 'La solicitud no es válida. Recarga la página.' }
  return escribir(async (tx) => { await eliminarTasa(tx, id); return { ok: 'Tasa eliminada.' } })
}
