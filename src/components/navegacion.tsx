'use client'
import { LayoutDashboard, Wallet } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

// Cada módulo se agrega aquí cuando funciona de verdad; no hay enlaces a secciones vacías.
const SECCIONES = [
  { href: '/inicio', texto: 'Inicio', Icono: LayoutDashboard },
  { href: '/cuentas', texto: 'Cuentas', Icono: Wallet },
]

export function Navegacion() {
  const ruta = usePathname()
  return (
    <nav aria-label="Principal" className="flex gap-1 md:flex-col">
      {SECCIONES.map(({ href, texto, Icono }) => {
        const activa = ruta.startsWith(href)
        return <Link key={href} href={href} aria-current={activa ? 'page' : undefined} className={`flex h-11 items-center gap-3 rounded-lg px-3 font-medium text-white focus-visible:outline-white ${activa ? 'bg-azul' : 'hover:bg-marino-claro'}`}><Icono size={20} aria-hidden />{texto}</Link>
      })}
    </nav>
  )
}
