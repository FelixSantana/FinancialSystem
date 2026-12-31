import { notFound } from 'next/navigation'
import { z } from 'zod'
import { AjustarSaldo, EditarCuenta } from '@/components/cuentas'
import { Listado } from '@/components/movimientos'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { TIPOS_CUENTA } from '@/modules/cuentas/esquema'
import { verCuenta } from '@/modules/cuentas/servicio'
import { leerFiltros } from '@/modules/movimientos/esquema'
import { listarMovimientos } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle de la cuenta' }

export default async function Cuenta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy } = await contexto(), id = z.uuid().safeParse((await params).id)
  if (!id.success) notFound()
  const f = { ...leerFiltros(await searchParams), cuenta: id.data }
  const r = await conUsuario(usuario.id, async (tx) => { const c = await verCuenta(tx, id.data); return c && { c, datos: await listarMovimientos(tx, f) } })
  if (!r) notFound()
  const { c, datos } = r
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]"><div className="min-w-0"><div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div className="min-w-0"><h1 className="text-2xl font-bold break-words">{c.name}</h1><p className="text-tenue">{[TIPOS_CUENTA[c.type as keyof typeof TIPOS_CUENTA], c.institution, `abierta el ${formatoFecha(c.openedOn)}`].filter(Boolean).join(', ')}</p></div><p className="text-3xl font-bold tabular-nums">{formatoDinero(c.currentBalance, c.currency)}</p></div>
      <Listado ruta={`/cuentas/${c.id}`} fijo="cuenta" f={f} datos={datos} catalogo={catalogo} hoy={hoy} /></div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">{c.status === 'active' && <section className="panel p-5"><h2 className="mb-3 text-lg font-bold">Ajustar saldo</h2><AjustarSaldo id={c.id} /></section>}<section className="panel p-5"><h2 className="mb-3 text-lg font-bold">Datos de la cuenta</h2><EditarCuenta c={c} /></section></div></div>
  )
}
