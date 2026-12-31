'use server'
import { isAPIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { eliminarCuenta } from '@/modules/seguridad/servicio'
import { auth, exigirUsuario } from '@/server/auth'
import { fallaClave } from '@/server/clave'
import { conUsuario } from '@/server/db'
import { mensajeDeError } from '@/server/errores'

export async function accionSalir() {
  await auth().api.signOut({ headers: await headers() }).catch((e) => { if (!isAPIError(e)) throw e })
  redirect('/entrar')
}

export async function accionEliminarCuenta(clave: string): Promise<{ error: string }> {
  const u = await exigirUsuario(), h = await headers()
  if (typeof clave !== 'string' || !clave || clave.length > 128) return { error: 'Escribe tu contraseña.' }
  try {
    const falla = await fallaClave(u.id, clave, h, 'delete_denied')
    if (falla) return { error: falla.error }
    await conUsuario(u.id, eliminarCuenta)
  } catch (e) { return { error: mensajeDeError(e) } }
  // La sesión ya no existe; esto solo limpia la cookie del navegador.
  await auth().api.signOut({ headers: h }).catch(() => null)
  redirect('/entrar?eliminada=1')
}
