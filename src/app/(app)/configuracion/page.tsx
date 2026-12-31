import { Catalogos, Demostracion, Preferencias } from '@/components/configuracion'
import { Tasas } from '@/components/tasas'
import { listarTasas } from '@/modules/tasas/servicio'
import { conUsuario } from '@/server/db'
import { contexto } from '@/server/contexto'

export const metadata = { title: 'Configuración' }

export default async function Configuracion() {
  const { usuario, perfil, catalogo, hoy } = await contexto(), tasas = await conUsuario(usuario.id, listarTasas)
  return <div className="grid gap-6"><h1 className="text-2xl font-bold">Configuración</h1><div className="grid items-start gap-6 md:grid-cols-2"><Preferencias nombre={perfil.displayName} tema={perfil.theme} avisos={perfil.reminderDays} /><div className="grid gap-6"><Demostracion cargada={catalogo.cuentas.some((c) => c.isDemo)} /><Tasas base={perfil.baseCurrency} tasas={tasas} hoy={hoy} /></div></div><Catalogos catalogo={catalogo} /></div>
}
