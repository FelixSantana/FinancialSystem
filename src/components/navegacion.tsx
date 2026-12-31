'use client'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChartColumn, ChartPie, CreditCard, HandCoins, LayoutDashboard, List, LogOut, Menu, Repeat, Settings, Target, Wallet, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useRef } from 'react'
import { accionSalir } from '@/modules/acceso/acciones'
import { Logo } from './logo'

// Cada módulo se agrega aquí cuando funciona de verdad; no hay enlaces a secciones vacías.
const SECCIONES = [
  { href: '/inicio', texto: 'Inicio', Icono: LayoutDashboard }, { href: '/movimientos', texto: 'Movimientos', Icono: List },
  { href: '/ingresos', texto: 'Ingresos', Icono: ArrowDownLeft }, { href: '/gastos', texto: 'Gastos', Icono: ArrowUpRight },
  { href: '/calendario', texto: 'Calendario financiero', Icono: CalendarDays }, { href: '/programaciones', texto: 'Programaciones', Icono: Repeat },
  { href: '/cuentas', texto: 'Cuentas', Icono: Wallet }, { href: '/tarjetas', texto: 'Tarjetas de crédito', Icono: CreditCard },
  { href: '/deudas', texto: 'Deudas', Icono: HandCoins }, { href: '/presupuestos', texto: 'Presupuestos', Icono: ChartPie }, { href: '/metas', texto: 'Metas de ahorro', Icono: Target },
  { href: '/reportes', texto: 'Reportes', Icono: ChartColumn }, { href: '/configuracion', texto: 'Configuración', Icono: Settings },
]

function Contenido({ nombre, alElegir }: { nombre: string; alElegir?: () => void }) {
  const ruta = usePathname()
  return <>
    <nav aria-label="Principal" className="flex flex-1 flex-col gap-1">{SECCIONES.map(({ href, texto, Icono }) => {
      const activa = ruta.startsWith(href)
      return <Link key={href} href={href} onClick={alElegir} aria-current={activa ? 'page' : undefined} className={`flex h-11 items-center gap-3 rounded-lg px-3 font-medium text-white focus-visible:outline-white ${activa ? 'bg-azul' : 'hover:bg-marino-claro'}`}><Icono size={20} aria-hidden />{texto}</Link>
    })}</nav>
    <div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-sm">{nombre}</span><form action={accionSalir}><button aria-label="Cerrar sesión" title="Cerrar sesión" className="grid size-11 place-items-center rounded-lg hover:bg-marino-claro focus-visible:outline-white"><LogOut size={20} aria-hidden /></button></form></div>
  </>
}

export const BarraLateral = ({ nombre }: { nombre: string }) => <aside className="sticky top-0 hidden h-dvh flex-col gap-8 overflow-y-auto bg-marino px-4 py-5 text-white lg:flex"><Logo /><Contenido nombre={nombre} /></aside>

export function MenuMovil({ nombre }: { nombre: string }) {
  const d = useRef<HTMLDialogElement>(null), cerrar = () => d.current?.close()
  return <>
    <button aria-label="Abrir menú" onClick={() => d.current?.showModal()} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-suave lg:hidden"><Menu size={24} aria-hidden /></button>
    <dialog ref={d} aria-label="Menú" onClick={(e) => e.target === d.current && cerrar()} className="m-0 h-dvh max-h-none w-72 bg-marino text-white"><div className="flex h-full flex-col gap-8 p-5"><div className="flex items-center justify-between"><Logo /><button aria-label="Cerrar menú" onClick={cerrar} className="grid size-11 place-items-center rounded-lg hover:bg-marino-claro focus-visible:outline-white"><X size={22} aria-hidden /></button></div><Contenido nombre={nombre} alElegir={cerrar} /></div></dialog>
  </>
}
