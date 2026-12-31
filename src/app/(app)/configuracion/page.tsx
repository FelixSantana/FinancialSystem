import { Catalogos, Demostracion, Preferencias } from '@/components/configuracion'
import { contexto } from '@/server/contexto'

export const metadata = { title: 'Configuración' }

export default async function Configuracion() {
  const { perfil, catalogo } = await contexto()
  return <div className="grid gap-6"><h1 className="text-2xl font-bold">Configuración</h1><div className="grid items-start gap-6 md:grid-cols-2"><Preferencias nombre={perfil.displayName} tema={perfil.theme} avisos={perfil.reminderDays} /><Demostracion cargada={catalogo.cuentas.some((c) => c.isDemo)} /></div><Catalogos catalogo={catalogo} /></div>
}
