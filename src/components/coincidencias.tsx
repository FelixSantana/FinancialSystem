import { CreditCard, HandCoins, Repeat, Wallet } from 'lucide-react'
import Link from 'next/link'
import type { Coincidencia } from '@/modules/movimientos/servicio'

const TIPOS = { cuenta: ['Cuenta', Wallet, '/cuentas'], tarjeta: ['Tarjeta de crédito', CreditCard, '/tarjetas'], deuda: ['Deuda', HandCoins, '/deudas'], programacion: ['Programación', Repeat, '/programaciones'] } as const
export function Coincidencias({ lista }: { lista: Coincidencia[] }) {
  return <section className="panel mb-6 p-5"><h2 className="mb-2 text-lg font-bold">Cuentas, tarjetas, deudas y programaciones</h2><ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">{lista.map((c) => { const [t, Icono, ruta] = TIPOS[c.tipo]; return <li key={c.id}><Link href={`${ruta}/${c.id}`} className="flex min-h-11 items-center gap-3 rounded-lg p-2 hover:bg-suave"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-suave text-tenue"><Icono size={20} aria-hidden /></span><span className="min-w-0"><span className="block break-words font-semibold">{c.nombre}</span><span className="block text-sm text-tenue">{t}{c.detalle && `, ${c.detalle}`}</span></span></Link></li> })}</ul></section>
}
