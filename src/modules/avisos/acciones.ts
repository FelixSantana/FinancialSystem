'use server'
import { z } from 'zod'
import type { Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { marcarLeido } from './servicio'

export async function accionLeer(id?: string): Promise<Estado> {
  if (id !== undefined && !z.uuid().safeParse(id).success) return { error: 'La solicitud no es válida.' }
  return escribir(async (tx) => { await marcarLeido(tx, id); return { ok: id ? 'Marcada como leída.' : 'Todas marcadas como leídas.' } })
}
