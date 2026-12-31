import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { AccionesProgramacion } from '@/components/acciones-programacion'
import { EstadoEvento, Omitir } from '@/components/compromisos'
import { Confirmar } from '@/components/confirmar'
import { BotonAccion } from '@/components/formulario'
import { FormularioProgramacion } from '@/components/formulario-programacion'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { accionReactivar } from '@/modules/programaciones/acciones'
import { ESTADOS_OCURRENCIA } from '@/modules/programaciones/esquema'
import { describir } from '@/modules/programaciones/recurrencia'
import { verProgramacion } from '@/modules/programaciones/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle de la programación' }

export default async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const { usuario, catalogo, hoy, perfil } = await contexto(), id = z.uuid().safeParse((await params).id)
  const d = id.success ? await conUsuario(usuario.id, (tx) => verProgramacion(tx, id.data, hoy)) : null
  if (!d) notFound()
  const { regla: r } = d, ingreso = r.kind === 'income'
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="panel p-6"><div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-borde pb-5"><div className="min-w-0"><p className="text-tenue">{ingreso ? 'Ingreso programado' : 'Gasto programado'}{r.deletedAt ? ', eliminado' : r.isActive ? '' : ', en pausa'}</p><h1 className="text-2xl font-bold break-words">{r.description}</h1><p className="text-tenue">{describir(r)}{r.endsOn && `, hasta el ${formatoFecha(r.endsOn)}`}</p></div><p className={`text-2xl font-semibold tabular-nums ${ingreso ? 'text-ingreso-texto' : 'text-gasto-texto'}`}>{formatoDinero(r.amount, r.currency)}</p></div>
        {r.deletedAt ? <p className="text-tenue">Esta programación fue eliminada. Aquí queda su historial.</p> : <FormularioProgramacion key={r.updatedAt.toISOString() + d.proxima} catalogo={catalogo} pendientes={d.pendientes} avisosGenerales={perfil.reminderDays} inicial={{ ...r, startsOn: d.proxima ?? hoy, ultimoDia: r.anchorDay === 31 }} />}</section>
      <div className="grid gap-6">
        {!r.deletedAt && <section className="panel grid gap-3 p-5"><h2 className="font-bold">Acciones</h2><AccionesProgramacion id={r.id} activa={r.isActive} pendientes={d.pendientes} /></section>}
        <section className="panel p-5"><h2 className="font-bold">Próximas fechas</h2>{d.proximas.length ? <ul className="divide-y divide-borde">{d.proximas.map((o) => <li key={o.id} className="py-2.5"><div className="flex items-center justify-between gap-2"><span className="tabular-nums">{formatoFecha(o.dueOn)}</span><EstadoEvento m={{ kind: r.kind, status: o.status as 'pending' | 'scheduled', occurredOn: o.dueOn }} hoy={hoy} /></div><div className="-ml-2 flex flex-wrap items-center gap-1"><Confirmar ocurrencia={o.id} ingreso={ingreso} importe={r.isVariableAmount ? o.amount : null} hoy={hoy} /><Omitir id={o.id} /></div></li>)}</ul> : <p className="mt-2 text-tenue">No hay fechas por venir.</p>}</section>
        <section className="panel p-5"><h2 className="font-bold">Historial</h2>{d.historial.length ? <ul className="divide-y divide-borde">{d.historial.map((o) => <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-3"><span className="tabular-nums">{formatoFecha(o.dueOn)}</span><span className="text-right font-medium tabular-nums">{o.status === 'executed' && formatoDinero(o.amount, o.currency)}</span>
          <span className="text-sm text-tenue">{ESTADOS_OCURRENCIA[o.status]}{o.status === 'executed' && o.fecha !== o.dueOn && ` el ${formatoFecha(o.fecha!)}`}</span><span className="text-right text-sm">{o.movimiento && o.status === 'executed' ? <Link href={`/movimientos/${o.movimiento}`} className="enlace">Ver movimiento</Link> : !r.deletedAt && <BotonAccion className="enlace" accion={accionReactivar.bind(null, o.id)}>Reactivar</BotonAccion>}</span></li>)}</ul> : <p className="mt-2 text-tenue">Todavía no se ha ejecutado ninguna vez.</p>}</section>
      </div>
    </div>
  )
}
