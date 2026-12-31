import { Trash2 } from 'lucide-react'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Barra, Dato } from '@/components/barra'
import { BotonAccion } from '@/components/formulario'
import { AccionesMeta } from '@/components/metas'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { accionEliminarAporte } from '@/modules/metas/acciones'
import { ESTADOS_META, PRIORIDADES } from '@/modules/metas/esquema'
import { verMeta } from '@/modules/metas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle de la meta' }

export default async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const { usuario, catalogo, hoy } = await contexto(), id = z.uuid().safeParse((await params).id)
  const r = id.success ? await conUsuario(usuario.id, (tx) => verMeta(tx, id.data)) : null
  if (!r) notFound()
  const { meta: g, aportes } = r, m = (v: string) => formatoDinero(v, g.currency)
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="grid min-w-0 gap-6">
    <section className="panel p-6"><h1 className="text-2xl font-bold break-words">{g.name}</h1><p className="text-tenue">{ESTADOS_META[g.status]}, prioridad {PRIORIDADES[g.priority].toLowerCase()}</p>{g.description && <p className="mt-2 break-words">{g.description}</p>}
      <dl className="mt-5 mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3"><Dato t="Ahorrado" fuerte>{m(g.ahorrado)}</Dato><Dato t="Objetivo" fuerte>{m(g.objetivo)}</Dato><Dato t="Falta" fuerte>{m(g.restante)}</Dato></dl><Barra valor={g.avance} etiqueta="Avance de la meta" tono="ingreso" /><p className="mt-1.5 text-sm text-tenue">{g.avance}% completado</p>
      {g.sinRespaldo && <p role="status" className="mt-4 rounded-lg bg-pendiente-suave px-4 py-3 text-pendiente-texto">La cuenta {g.cuenta} tiene menos dinero del que tus metas dicen haber apartado. Repón el dinero o registra un retiro.</p>}
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-borde pt-5 sm:grid-cols-3"><Dato t="Cuenta">{g.cuenta}</Dato><Dato t="Fecha objetivo">{g.fecha ? formatoFecha(g.fecha) : 'Sin fecha'}</Dato>{g.porMes && g.status === 'active' && <Dato t="Para llegar a tiempo">{m(g.porMes)} al mes</Dato>}</dl></section>
    <section className="panel p-5"><h2 className="text-lg font-bold">Aportes y retiros</h2>{aportes.length ? <ul className="divide-y divide-borde">{aportes.map((a) => { const sale = a.importe.startsWith('-'); return <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-x-3 py-3"><div><p className="font-medium">{formatoFecha(a.fecha)}</p><p className="text-sm text-tenue">{a.otra ? `${sale ? 'Retiro a' : 'Aporte desde'} ${a.otra}` : sale ? 'Dejó de estar apartado' : 'Apartado en la misma cuenta'}</p>{a.notas && <p className="text-sm text-tenue break-words">{a.notas}</p>}</div><p className="font-semibold tabular-nums">{sale ? '' : '+'}{m(a.importe)}</p>
      <BotonAccion etiqueta={`Eliminar el movimiento del ${formatoFecha(a.fecha)}`} className="grid size-11 place-items-center rounded-lg text-tenue hover:bg-suave" accion={accionEliminarAporte.bind(null, a.id)} pregunta={sale ? '¿Eliminar este retiro?' : '¿Eliminar este aporte?'} detalle={a.otra ? 'También se revierte la transferencia entre las dos cuentas.' : 'El dinero no se mueve; solo cambia lo apartado.'} confirmar="Eliminar"><Trash2 size={18} aria-hidden /></BotonAccion></li> })}</ul> : <p className="mt-2 text-tenue">Todavía no hay aportes.</p>}</section></div>
    <section className="panel grid gap-3 p-5 max-lg:order-first"><h2 className="font-bold">Acciones</h2><AccionesMeta m={g} catalogo={catalogo} hoy={hoy} /></section></div>
}
