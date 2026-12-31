import 'server-only'
import { revalidatePath } from 'next/cache'
import type { Tx } from '@/db/con-usuario'
import type { Estado } from '@/lib/formulario'
import { exigirUsuario } from './auth'
import { conUsuario } from './db'
import { mensajeDeError } from './errores'

/** Marco común de toda acción que escribe: exige sesión, abre la transacción del usuario, traduce errores y refresca. */
export async function escribir(fn: (tx: Tx, userId: string) => Promise<Estado>): Promise<Estado> {
  const usuario = await exigirUsuario()
  let r: Estado
  try { r = await conUsuario(usuario.id, (tx) => fn(tx, usuario.id)) } catch (e) { return { error: mensajeDeError(e) } }
  revalidatePath('/', 'layout')
  return r
}
