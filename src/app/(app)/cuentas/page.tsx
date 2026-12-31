import Link from 'next/link'
import { NuevaCuenta } from '@/components/cuentas'
import { formatoDinero } from '@/lib/dinero'
import { ESTADOS_CUENTA, TIPOS_CUENTA } from '@/modules/cuentas/esquema'
import { listarCuentas } from '@/modules/cuentas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Cuentas' }

export default async function Cuentas() {
  const { usuario, hoy } = await contexto(), cuentas = await conUsuario(usuario.id, listarCuentas)
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"><section><h1 className="mb-5 text-2xl font-bold">Cuentas</h1>
      {cuentas.length ? <ul className="panel divide-y divide-borde">{cuentas.map((c) => <li key={c.id}><Link href={`/cuentas/${c.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 p-5 hover:bg-suave"><span className="min-w-0"><b className="block font-semibold break-words">{c.name}</b><span className="text-sm text-tenue">{[TIPOS_CUENTA[c.type as keyof typeof TIPOS_CUENTA], c.institution, c.status !== 'active' && ESTADOS_CUENTA[c.status]].filter(Boolean).join(', ')}</span></span><span className={`text-xl font-bold tabular-nums ${c.currentBalance.startsWith('-') ? 'text-gasto-texto' : ''}`}>{formatoDinero(c.currentBalance, c.currency)}</span></Link></li>)}</ul>
        : <p className="panel p-6 text-tenue">Todavía no hay cuentas. Registra la primera con el formulario.</p>}</section><NuevaCuenta hoy={hoy} /></div>
  )
}
