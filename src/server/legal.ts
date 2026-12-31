import 'server-only'
import { entorno } from './entorno'

/** Al cambiar el fondo de los textos, cambia también esta fecha. */
export const VIGENCIA = '31/12/2026'
/** Quién responde por la aplicación. Sin estos datos los textos no se publican: estarían incompletos. */
export function responsable() {
  const { LEGAL_NAME: nombre, LEGAL_EMAIL: correo } = entorno()
  return nombre && correo ? { nombre, correo } : null
}
