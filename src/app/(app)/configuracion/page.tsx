import Link from 'next/link'
import { Catalogos, Demostracion, Preferencias } from '@/components/configuracion'
import { EliminarCuenta } from '@/components/eliminar-cuenta'
import { Respaldo } from '@/components/respaldo'
import { Seguridad } from '@/components/seguridad'
import { Tasas } from '@/components/tasas'
import { formatoFecha, hoyEn } from '@/lib/fechas'
import type { Zona } from '@/modules/perfil/zonas'
import { actividad } from '@/modules/seguridad/servicio'
import { listarTasas } from '@/modules/tasas/servicio'
import { responsable } from '@/server/legal'
import { sesion, sesionesDe } from '@/server/auth'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Configuración' }

export default async function Configuracion() {
  const { usuario, perfil, catalogo, hoy } = await contexto(), s = await sesion()
  const { tasas, sucesos } = await conUsuario(usuario.id, async (tx) => ({ tasas: await listarTasas(tx), sucesos: await actividad(tx, perfil.timeZone) }))
  const sesiones = (await sesionesDe(usuario.id, s!.session.token)).map((x) => ({ ...x, desde: formatoFecha(hoyEn(perfil.timeZone, x.desde)) }))
  return <div className="grid gap-6"><h1 className="text-2xl font-bold">Configuración</h1><div className="grid items-start gap-6 md:grid-cols-2">
    <div className="grid gap-6"><Preferencias nombre={perfil.displayName} tema={perfil.theme} avisos={perfil.reminderDays} moneda={perfil.baseCurrency} zona={perfil.timeZone as Zona} /><Tasas base={perfil.baseCurrency} tasas={tasas} hoy={hoy} /></div>
    <div className="grid gap-6"><Seguridad correo={usuario.email} sesiones={sesiones} sucesos={sucesos} /><Respaldo /><Demostracion cargada={catalogo.cuentas.some((c) => c.isDemo)} /></div>
  </div><Catalogos catalogo={catalogo} /><EliminarCuenta />{responsable() && <p className="flex gap-5 text-sm"><Link className="enlace" href="/terminos">Términos de uso</Link><Link className="enlace" href="/privacidad">Política de privacidad</Link></p>}</div>
}
