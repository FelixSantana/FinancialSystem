'use server'
import { z } from 'zod'
import type { Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { borrarAdjunto } from './servicio'

export async function accionBorrarAdjunto(id: string): Promise<Estado> {
  if (!z.uuid().safeParse(id).success) return { error: 'La solicitud no es válida.' }
  return escribir(async (tx) => { await borrarAdjunto(tx, id); return { ok: 'Comprobante eliminado.' } })
}
