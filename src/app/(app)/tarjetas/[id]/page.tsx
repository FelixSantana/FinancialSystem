import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Barra, Dato } from '@/components/barra'
import { Listado } from '@/components/movimientos'
import { AccionesTarjeta } from '@/components/tarjetas'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { ESTADOS_CUENTA } from '@/modules/cuentas/esquema'
import { leerFiltros } from '@/modules/movimientos/esquema'
import { listarMovimientos } from '@/modules/movimientos/servicio'
import { verTarjeta } from '@/modules/tarjetas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle de la tarjeta' }

export default async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy } = await contexto(), id = z.uuid().safeParse((await params).id)
  if (!id.success) notFound()
  const f = { ...leerFiltros(await searchParams), cuenta: id.data }
  const r = await conUsuario(usuario.id, async (tx) => { const t = await verTarjeta(tx, id.data); return t && { t, datos: await listarMovimientos(tx, f) } })
  if (!r) notFound()
  const { t, datos } = r, m = (v: string) => formatoDinero(v, t.currency), debe = Number(t.porPagar) > 0
  return <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]"><div className="grid min-w-0 gap-6">
    <section className="panel p-6"><h1 className="text-2xl font-bold break-words">{t.name}</h1><p className="text-tenue">{[t.institution, ESTADOS_CUENTA[t.status].toLowerCase(), t.tasa && `${t.tasa}% anual`].filter(Boolean).join(', ')}</p>
      <dl className="mt-5 mb-4 grid gap-4 sm:grid-cols-3"><Dato t="Balance utilizado" fuerte>{m(t.usado)}</Dato><Dato t="Crédito disponible" fuerte>{m(t.disponible)}</Dato><Dato t="Límite de crédito" fuerte>{m(t.limite)}</Dato></dl><Barra valor={t.uso} etiqueta="Uso del límite" tono="limite" /><p className="mt-1.5 text-sm text-tenue">{t.uso}% del límite en uso</p>
      {t.status !== 'closed' && <dl className="mt-5 grid gap-4 border-t border-borde pt-5 sm:grid-cols-3"><Dato t={`Estado de cuenta del ${formatoFecha(t.ultimoCorte)}`}>{m(t.facturado)}</Dato><Dato t="Falta por pagar"><span className={debe ? (t.vence < hoy ? 'text-gasto-texto' : 'text-pendiente-texto') : ''}>{debe ? `${m(t.porPagar)}, ${t.vence < hoy ? 'venció' : 'vence'} el ${formatoFecha(t.vence)}` : 'Nada por ahora'}</span></Dato><Dato t="Próximo corte">{formatoFecha(t.proximoCorte)}</Dato></dl>}</section>
    <Listado ruta={`/tarjetas/${t.id}`} fijo="cuenta" tarjeta f={f} datos={datos} catalogo={catalogo} hoy={hoy} /></div>
    <section className="panel grid gap-3 p-5 max-xl:order-first max-xl:sm:grid-cols-2"><h2 className="font-bold max-xl:sm:col-span-2">Acciones</h2><AccionesTarjeta t={t} catalogo={catalogo} hoy={hoy} /></section></div>
}
