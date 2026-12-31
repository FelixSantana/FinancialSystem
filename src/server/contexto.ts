import 'server-only'
import { cache } from 'react'
import { users } from '@/db/schema'
import { hoyEn } from '@/lib/fechas'
import { sinLeer } from '@/modules/avisos/servicio'
import { leerCatalogo } from '@/modules/catalogos/servicio'
import { sincronizar } from '@/modules/programaciones/servicio'
import { exigirUsuario } from './auth'
import { conUsuario } from './db'
import { mensajeDeError } from './errores'

/** Usuario, preferencias y catálogos: una sola lectura por petición, compartida entre layout y página. */
export const contexto = cache(async () => {
  const usuario = await exigirUsuario()
  const leer = () => conUsuario(usuario.id, async (tx) => ({ perfil: (await tx.select().from(users))[0]!, catalogo: await leerCatalogo(tx), avisos: await sinLeer(tx) }))
  let datos = await leer()
  const hoy = hoyEn(datos.perfil.timeZone)
  if (datos.perfil.syncedOn !== hoy) try {
    // Primera visita del día: se completan ocurrencias y avisos. Si falla, la aplicación sigue disponible.
    await conUsuario(usuario.id, (tx) => sincronizar(tx, usuario.id, hoy))
    datos = await leer()
  } catch (e) { mensajeDeError(e) }
  return { usuario, ...datos, hoy }
})
