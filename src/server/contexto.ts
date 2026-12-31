import 'server-only'
import { cache } from 'react'
import { users } from '@/db/schema'
import { hoyEn } from '@/lib/fechas'
import { leerCatalogo } from '@/modules/catalogos/servicio'
import { exigirUsuario } from './auth'
import { conUsuario } from './db'

/** Usuario, preferencias y catálogos: una sola lectura por petición, compartida entre layout y página. */
export const contexto = cache(async () => {
  const usuario = await exigirUsuario()
  const datos = await conUsuario(usuario.id, async (tx) => ({ perfil: (await tx.select().from(users))[0]!, catalogo: await leerCatalogo(tx) }))
  return { usuario, ...datos, hoy: hoyEn(datos.perfil.timeZone) }
})
