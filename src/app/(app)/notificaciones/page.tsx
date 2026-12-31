import { ArrowDownLeft, ArrowUpRight, ChartPie, Clock, CreditCard, HandCoins, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { BotonAccion } from '@/components/formulario'
import { accionLeer } from '@/modules/avisos/acciones'
import { listarAvisos } from '@/modules/avisos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Notificaciones' }
const TIPOS: Record<string, [string, typeof Clock]> = { payment_due: ['Pago próximo', ArrowUpRight], income_expected: ['Ingreso esperado', ArrowDownLeft], overdue: ['Atrasado', Clock], card_due: ['Pago de tarjeta', CreditCard], card_usage: ['Límite de tarjeta', CreditCard], debt_due: ['Cuota de préstamo', HandCoins], budget: ['Presupuesto', ChartPie], shortfall: ['Posible faltante', TriangleAlert] }
const RUTAS: Record<string, string> = { transaction: '/movimientos', card: '/tarjetas', debt: '/deudas' }

export default async function Notificaciones() {
  const { usuario } = await contexto(), todas = await conUsuario(usuario.id, listarAvisos), nuevas = todas.filter((n) => !n.readAt), leidas = todas.filter((n) => n.readAt)
  const lista = (l: typeof todas) => <ul className="panel divide-y divide-borde">{l.map((n) => { const [t, Icono] = TIPOS[n.type] ?? ['Aviso', Clock]; return <li key={n.id} className="flex items-start gap-3 p-4 sm:px-5"><span className={`grid size-10 shrink-0 place-items-center rounded-lg ${['overdue', 'budget', 'card_usage', 'shortfall'].includes(n.type) ? 'bg-pendiente-suave text-pendiente-texto' : 'bg-suave text-tenue'}`}><Icono size={20} aria-hidden /></span>
    <div className="min-w-0 flex-1"><p className="text-sm text-tenue">{t}</p><Link href={n.entityType === 'rule' && n.ruleId ? `/programaciones/${n.ruleId}` : n.entityType === 'budget' ? '/presupuestos' : n.entityType === 'projection' ? '/reportes/proyeccion?horizonte=30d&inciertos=no' : RUTAS[n.entityType ?? ''] ? `${RUTAS[n.entityType!]}/${n.entityId}` : '/programaciones'} className="font-semibold break-words hover:underline">{n.title}</Link><p className="text-tenue">{n.body}</p></div>
    {!n.readAt && <BotonAccion className="enlace min-h-9 shrink-0 text-sm" etiqueta={`Marcar como leída: ${n.title}`} accion={accionLeer.bind(null, n.id)}>Marcar leída</BotonAccion>}</li> })}</ul>
  return <div className="grid max-w-3xl gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Notificaciones</h1>{nuevas.length > 0 && <BotonAccion accion={accionLeer.bind(null, undefined)}>Marcar todas como leídas</BotonAccion>}</div>
    {nuevas.length ? lista(nuevas) : <p className="panel p-6 text-tenue">Estás al día. Aquí verás tus próximos pagos y cobros. Elige con cuánta anticipación en <Link href="/configuracion" className="enlace">Configuración</Link>.</p>}
    {leidas.length > 0 && <section><h2 className="mb-3 text-lg font-bold">Anteriores</h2>{lista(leidas)}</section>}</div>
}
