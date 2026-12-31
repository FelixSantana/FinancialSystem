import { Bell, Search } from 'lucide-react'
import Form from 'next/form'
import Link from 'next/link'
import { ProveedorAviso } from '@/components/aviso'
import { BarraLateral, MenuMovil } from '@/components/navegacion'
import { Registrar } from '@/components/registrar'
import { contexto } from '@/server/contexto'

export default async function Aplicacion({ children }: { children: React.ReactNode }) {
  const { perfil, catalogo, hoy, avisos } = await contexto()
  return (
    <div data-tema={perfil.theme} className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]"><ProveedorAviso>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-20 focus:rounded-lg focus:bg-superficie focus:p-3">Saltar al contenido</a>
      <BarraLateral nombre={perfil.displayName} />
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-borde bg-superficie px-3 py-2.5 sm:gap-3 md:px-8">
          <MenuMovil nombre={perfil.displayName} />
          <Form action="/movimientos" role="search" className="relative max-w-lg flex-1"><Search size={18} aria-hidden className="absolute left-3 top-3.5 text-tenue" /><input id="busqueda-general" name="q" type="search" aria-label="Buscar movimientos" placeholder="Buscar movimientos" className="h-11 w-full rounded-lg bg-suave pl-10 pr-3 text-base placeholder:text-tenue" /></Form>
          <Link href="/notificaciones" aria-label={avisos ? `Notificaciones: ${avisos} sin leer` : 'Notificaciones'} className="relative ml-auto grid size-11 shrink-0 place-items-center rounded-lg hover:bg-suave"><Bell size={22} aria-hidden />{avisos > 0 && <span aria-hidden className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#c02d33] px-1 text-xs font-bold text-white">{avisos > 99 ? '99+' : avisos}</span>}</Link>
          <div><Registrar catalogo={catalogo} hoy={hoy} /></div>
        </header>
        {catalogo.cuentas.some((c) => c.isDemo) && <p className="bg-pendiente-suave px-4 py-2.5 text-pendiente-texto md:px-8">Hay datos de demostración cargados. No son tuyos. <Link href="/configuracion" className="font-semibold underline underline-offset-4">Eliminarlos</Link></p>}
        <main id="contenido" className="mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </ProveedorAviso></div>
  )
}
