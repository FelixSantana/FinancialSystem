import { notFound } from 'next/navigation'
import { z } from 'zod'
import { FormularioMovimiento } from '@/components/formulario-movimiento'
import { verMovimiento } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Duplicar movimiento' }

/** Copia de un movimiento, con fecha de hoy, para revisar antes de guardar. */
export default async function Duplicar({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const { usuario, catalogo, hoy } = await contexto(), id = z.uuid().safeParse((await searchParams).de)
  const m = id.success ? await conUsuario(usuario.id, (tx) => verMovimiento(tx, id.data)) : null
  if (!m || (m.kind !== 'income' && m.kind !== 'expense')) notFound()
  return <section className="panel max-w-3xl p-6"><h1 className="mb-5 text-2xl font-bold">Duplicar {m.kind === 'income' ? 'ingreso' : 'gasto'}</h1><FormularioMovimiento clase={m.kind} catalogo={catalogo} hoy={hoy} inicial={{ ...m, id: undefined, occurredOn: hoy, status: m.status === 'cancelled' ? 'pending' : m.status }} /></section>
}
