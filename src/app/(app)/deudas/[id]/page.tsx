import { Trash2 } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Barra, Dato } from '@/components/barra'
import { AccionesDeuda } from '@/components/deudas'
import { BotonAccion } from '@/components/formulario'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { accionEliminarPago } from '@/modules/deudas/acciones'
import { FRECUENCIAS_PAGO } from '@/modules/deudas/esquema'
import { verDeuda } from '@/modules/deudas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle de la deuda' }

export default async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const { usuario, catalogo, hoy } = await contexto(), id = z.uuid().safeParse((await params).id)
  const r = id.success ? await conUsuario(usuario.id, (tx) => verDeuda(tx, id.data)) : null
  if (!r) notFound()
  const { deuda: d, pagos, cuotas } = r, m = (v: string) => formatoDinero(v, d.currency), atrasada = !!d.proximoPago && d.proximoPago < hoy
  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="grid min-w-0 gap-6">
    <section className="panel p-6"><h1 className="text-2xl font-bold break-words">{d.name}</h1><p className="text-tenue">{d.creditor}, {d.status === 'paid' ? 'pagada' : atrasada ? 'atrasada' : 'al día'}</p>
      <dl className="mt-5 mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3"><Dato t="Balance pendiente" fuerte>{m(d.pendiente)}</Dato><Dato t="Capital pagado" fuerte>{m(d.capitalPagado)}</Dato><Dato t="Interés pagado" fuerte>{m(d.interesPagado)}</Dato></dl><Barra valor={d.avance} etiqueta="Avance de pago" tono="ingreso" /><p className="mt-1.5 text-sm text-tenue">{d.avance}% pagado de {m(d.original)}</p>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-borde pt-5 sm:grid-cols-3"><Dato t={d.cuota ? 'Próxima cuota' : 'Próximo pago'}>{d.proximoPago ? <span className={atrasada ? 'text-gasto-texto' : ''}>{m(d.proximaCuota!)} el {formatoFecha(d.proximoPago)}</span> : 'Ninguna'}</Dato>{d.cuota && <Dato t="Frecuencia">{FRECUENCIAS_PAGO[d.frecuencia]}</Dato>}<Dato t="Tasa anual">{d.tasa ? `${d.tasa}%` : 'Sin interés'}</Dato><Dato t="Fecha inicial">{formatoFecha(d.inicio)}</Dato>{d.vence && <Dato t="Vencimiento">{formatoFecha(d.vence)}</Dato>}<Dato t="Se paga desde">{catalogo.cuentas.find((c) => c.id === d.cuenta)?.name ?? 'Sin definir'}</Dato></dl></section>
    <section className="panel p-5"><h2 className="text-lg font-bold">Historial de pagos</h2>{pagos.length ? <ul className="divide-y divide-borde">{pagos.map((p) => <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-x-3 py-3"><div><Link href={`/movimientos/${p.movimiento}`} className="font-medium hover:underline">{formatoFecha(p.fecha)}</Link><p className="text-sm text-tenue">{p.extra ? 'Abono extraordinario' : p.vencia ? `Cuota del ${formatoFecha(p.vencia)}` : 'Pago'}, desde {p.cuenta}</p>{p.notas && <p className="text-sm text-tenue break-words">{p.notas}</p>}</div><div className="text-right tabular-nums"><p className="font-semibold">{m(p.total)}</p>{Number(p.interes) > 0 && <p className="text-sm text-tenue">Interés {m(p.interes)}</p>}</div>
      <BotonAccion etiqueta={`Eliminar el pago del ${formatoFecha(p.fecha)}`} className="grid size-11 place-items-center rounded-lg text-tenue hover:bg-suave" accion={accionEliminarPago.bind(null, p.id)} pregunta="¿Eliminar este pago?" detalle="El dinero vuelve a la cuenta, la deuda sube y la cuota queda por pagar otra vez." confirmar="Eliminar"><Trash2 size={18} aria-hidden /></BotonAccion></li>)}</ul> : <p className="mt-2 text-tenue">Todavía no has registrado pagos.</p>}</section></div>
    <div className="grid gap-6 max-lg:order-first"><section className="panel grid gap-3 p-5"><h2 className="font-bold">Acciones</h2><AccionesDeuda d={d} catalogo={catalogo} hoy={hoy} /></section>
      {d.cuota && cuotas.length > 0 && <section className="panel p-5 max-lg:hidden"><h2 className="font-bold">Próximas cuotas</h2><ul className="divide-y divide-borde">{cuotas.map((c) => <li key={c.vence} className="flex justify-between gap-3 py-2.5 tabular-nums"><span className={c.vence < hoy ? 'text-gasto-texto' : ''}>{formatoFecha(c.vence)}</span><span className="font-medium">{m(c.importe)}</span></li>)}</ul>{d.tasa && <p className="mt-2 text-sm text-tenue">Calculadas con el interés estimado sobre el balance. Tu recibo puede variar.</p>}</section>}</div></div>
}
