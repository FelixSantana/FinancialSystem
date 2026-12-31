'use server'
import { z } from 'zod'
import { camposInvalidos, leerFormulario, obligatorio, type Estado } from '@/lib/formulario'
import { escribir } from '@/server/accion'
import { agregarAlCatalogo, archivarEnCatalogo, renombrarEnCatalogo } from './servicio'

const tipo = z.enum(['categoria', 'subcategoria', 'metodo']), name = obligatorio(60, 'Escribe un nombre.')
const nuevo = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('categoria'), name, kind: z.enum(['income', 'expense']) }),
  z.object({ tipo: z.literal('subcategoria'), name, categoryId: z.uuid() }),
  z.object({ tipo: z.literal('metodo'), name }),
])

export async function accionAgregar(d: FormData): Promise<Estado> {
  const r = nuevo.safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx, uid) => { await agregarAlCatalogo(tx, uid, r.data.tipo, r.data.name, { ...r.data }); return { ok: `Se agregó ${r.data.name}.` } })
}
export async function accionRenombrar(d: FormData): Promise<Estado> {
  const r = z.object({ tipo, id: z.uuid(), name }).safeParse(leerFormulario(d))
  if (!r.success) return camposInvalidos(r.error)
  return escribir(async (tx) => { await renombrarEnCatalogo(tx, r.data.tipo, r.data.id, r.data.name); return { ok: 'Nombre actualizado.' } })
}
export async function accionArchivar(t: string, id: string): Promise<Estado> {
  const r = z.object({ tipo, id: z.uuid() }).safeParse({ tipo: t, id })
  if (!r.success) return { error: 'La solicitud no es válida.' }
  return escribir(async (tx) => { await archivarEnCatalogo(tx, r.data.tipo, r.data.id); return { ok: 'Eliminado de las listas. Los movimientos anteriores lo conservan.' } })
}
