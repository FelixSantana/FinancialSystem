import { LogOut } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Navegacion } from '@/components/navegacion'
import { accionSalir } from '@/modules/acceso/acciones'
import { exigirUsuario } from '@/server/auth'

export default async function Aplicacion({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario()
  return (
    <div className="md:grid md:grid-cols-[250px_minmax(0,1fr)]">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-10 focus:rounded-lg focus:bg-white focus:p-3">Saltar al contenido</a>
      <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-marino p-4 text-white md:sticky md:top-0 md:h-dvh md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-8 md:p-5">
        <Logo />
        <div className="order-last w-full md:order-none md:flex-1"><Navegacion /></div>
        <div className="flex items-center justify-between gap-2"><span className="hidden min-w-0 truncate text-sm md:block" title={usuario.email}>{usuario.name}</span>
          <form action={accionSalir}><button aria-label="Cerrar sesión" title="Cerrar sesión" className="grid size-11 place-items-center rounded-lg hover:bg-marino-claro focus-visible:outline-white"><LogOut size={20} aria-hidden /></button></form></div>
      </aside>
      <main id="contenido" className="mx-auto w-full max-w-6xl px-4 py-7 md:px-10 md:py-10">{children}</main>
    </div>
  )
}
