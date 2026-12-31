import { SkipForward } from 'lucide-react'
import Link from 'next/link'
import { formatoFecha } from '@/lib/fechas'
import type { Compromiso, Evento } from '@/modules/calendario/servicio'
import { accionOmitir } from '@/modules/programaciones/acciones'
import { Confirmar } from './confirmar'
import { BotonAccion } from './formulario'
import { Importe } from './movimientos'

export const estadoEvento = (m: Pick<Evento, 'kind' | 'status' | 'occurredOn'>, hoy: string) =>
  m.status === 'completed' ? (m.kind === 'income' ? 'Recibido' : m.kind === 'expense' ? 'Pagado' : 'Informativo') : m.occurredOn < hoy ? 'Atrasado' : m.status === 'pending' ? 'Pendiente' : 'Programado'
export const enlaceEvento = (m: Pick<Evento, 'movimiento' | 'regla' | 'origen' | 'entidad'>) => (m.origen === 'card' ? `/tarjetas/${m.entidad}` : m.origen === 'debt' ? `/deudas/${m.entidad}` : m.movimiento ? `/movimientos/${m.movimiento}` : `/programaciones/${m.regla}`)

export const claveEvento = (m: Evento) => `${m.origen}:${m.entidad}:${m.occurredOn}:${m.description}`

export function EstadoEvento({ m, hoy }: { m: Pick<Evento, 'kind' | 'status' | 'occurredOn'>; hoy: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-sm font-medium ${m.status === 'pending' ? 'bg-pendiente-suave text-pendiente-texto' : m.status === 'scheduled' ? 'border border-dashed border-control text-tenue' : 'bg-suave text-tenue'}`}>{estadoEvento(m, hoy)}</span>
}
const importeDe = (m: Evento) => ({ kind: m.kind === 'info' ? ('adjustment' as const) : m.kind, status: m.status === 'completed' ? ('completed' as const) : ('pending' as const), signedAmount: m.signedAmount, currency: m.currency })

export const FilaCompromiso = ({ m, hoy }: { m: Compromiso; hoy: string }) => (
  <Link href={enlaceEvento(m)} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-3 hover:underline"><span className="font-medium break-words">{m.description}</span><Importe m={importeDe(m)} /><span className="text-sm text-tenue">{formatoFecha(m.occurredOn)}</span><span className="justify-self-end"><EstadoEvento m={m} hoy={hoy} /></span></Link>
)

/** Un evento con las acciones que admite. */
export function DetalleEvento({ m, hoy }: { m: Evento; hoy: string }) {
  return <div className="py-3"><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3"><Link href={enlaceEvento(m)} className="font-medium break-words hover:underline">{m.description}</Link>{m.signedAmount ? <Importe m={importeDe(m)} /> : <span />}<span className="text-sm text-tenue">{m.cuenta}</span><span className="justify-self-end"><EstadoEvento m={m} hoy={hoy} /></span></div>
    {m.status !== 'completed' && (m.origen === 'card' || m.origen === 'debt') ? <Link href={enlaceEvento(m)} className="-ml-2 inline-flex min-h-9 items-center rounded-md px-2 text-sm font-semibold text-enlace hover:bg-suave">Ir a pagar</Link> : m.status !== 'completed' && <div className="-ml-2 mt-1 flex flex-wrap gap-1"><Confirmar movimiento={m.movimiento} ocurrencia={m.ocurrencia} ingreso={m.kind === 'income'} importe={m.variable ? m.signedAmount.replace('-', '') : null} hoy={hoy} />{m.ocurrencia && <Omitir id={m.ocurrencia} />}</div>}</div>
}
export const Omitir = ({ id }: { id: string }) => <BotonAccion accion={accionOmitir.bind(null, id)} pregunta="¿Omitir solo esta vez?" detalle="No se registrará ningún pago ni cobro en esta fecha. La programación sigue igual y puedes reactivarla desde su historial." confirmar="Omitir" className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-tenue hover:bg-suave"><SkipForward size={16} aria-hidden />Omitir</BotonAccion>
