import 'server-only'
import { isAPIError } from 'better-auth/api'
import { intentosAgotados, registrarSuceso } from '@/modules/seguridad/servicio'
import { auth } from './auth'
import { conUsuario } from './db'
import { mensajeDeError } from './errores'

/** Lo irreversible pide la contraseña otra vez: una sesión olvidada abierta no debe bastar. Devuelve el fallo, o null si es correcta. */
export async function fallaClave(userId: string, clave: string, headers: Headers, suceso: 'restore_denied' | 'delete_denied'): Promise<{ error: string; status: number } | null> {
  if (await conUsuario(userId, intentosAgotados)) return { error: 'Demasiados intentos. Espera 15 minutos.', status: 429 }
  try { await auth().api.verifyPassword({ body: { password: clave }, headers }); return null } catch (e) {
    if (!isAPIError(e)) return { error: mensajeDeError(e), status: 500 }
    await conUsuario(userId, (tx) => registrarSuceso(tx, suceso))
    return { error: 'La contraseña no es correcta.', status: 403 }
  }
}
