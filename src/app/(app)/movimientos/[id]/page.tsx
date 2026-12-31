import { Copy, Repeat } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { Adjuntos } from '@/components/adjuntos'
import { Confirmar } from '@/components/confirmar'
import { EliminarMovimiento } from '@/components/eliminar-movimiento'
import { FormularioMovimiento } from '@/components/formulario-movimiento'
import { Etiqueta, Importe } from '@/components/movimientos'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { CLASES, nombreEstado } from '@/modules/movimientos/esquema'
import { verMovimiento } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Detalle del movimiento' }
type Json = Record<string, unknown>

export default async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  const { usuario, catalogo, hoy, perfil } = await contexto(), id = z.uuid().safeParse((await params).id)
  const m = id.success ? await conUsuario(usuario.id, (tx) => verMovimiento(tx, id.data)) : null
  if (!m) notFound()
  const editable = !m.deuda && (m.kind === 'income' || m.kind === 'expense'), cuenta = catalogo.cuentas.find((c) => c.id === m.accountId)
  const nombre = (l: { id: string; name: string }[], v: unknown) => l.find((x) => x.id === v)?.name ?? 'ninguna'
  const cambios = (a: Json, b: Json) => ([
    ['amount', 'importe', (v: unknown) => formatoDinero(String(v), '').trim()], ['occurred_on', 'fecha', (v: unknown) => formatoFecha(String(v))], ['status', 'estado', (v: unknown) => nombreEstado(m.kind, v as typeof m.status, m.pasivo).toLowerCase()],
    ['description', 'descripción', String], ['account_id', 'cuenta', (v: unknown) => nombre(catalogo.cuentas, v)], ['category_id', 'categoría', (v: unknown) => nombre(catalogo.categorias, v)],
  ] as const).filter(([k]) => a[k] !== b[k]).map(([k, t, f]) => `${t}: de ${f(a[k])} a ${f(b[k])}`)
  const otra = m.transferencia && catalogo.cuentas.find((c) => c.id === (m.kind === 'transfer_out' ? m.transferencia!.toAccountId : m.transferencia!.fromAccountId))
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="panel p-6">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-borde pb-5"><div className="min-w-0"><p className="text-tenue">{CLASES[m.kind]}, {formatoFecha(m.occurredOn)}</p><h1 className="text-2xl font-bold break-words">{m.description}</h1><p className="mt-2"><Etiqueta m={m} hoy={hoy} /></p></div><p className="text-2xl"><Importe m={m} /></p></div>
        {editable ? cuenta?.status === 'active' ? <FormularioMovimiento key={JSON.stringify([m.amount, m.status, m.occurredOn, m.accountId])} clase={m.kind as 'income' | 'expense'} catalogo={catalogo} hoy={hoy} inicial={m} /> : <p className="text-tenue">La cuenta {m.cuenta} no está activa. Reactívala para modificar este movimiento.</p>
          : <dl className="grid gap-4 sm:grid-cols-2"><div><dt className="text-tenue">Cuenta</dt><dd className="font-semibold">{m.cuenta}</dd></div>{otra && <div><dt className="text-tenue">{m.kind === 'transfer_out' ? 'Enviado a' : 'Recibido desde'}</dt><dd className="font-semibold">{otra.name}</dd></div>}{m.notes && <div className="sm:col-span-2"><dt className="text-tenue">Notas</dt><dd className="break-words">{m.notes}</dd></div>}
            <p className="text-tenue sm:col-span-2">{m.deuda ? <>Es parte de un <Link href={`/deudas/${m.deuda}`} className="enlace">pago de deuda</Link>. Para corregirlo, elimínalo y regístralo de nuevo: se revierten juntos el capital y el interés.</> : m.kind === 'opening' ? 'El saldo inicial no se edita. Para corregirlo, ajusta el saldo desde la cuenta.' : m.transferId ? 'Para corregir una transferencia, elimínala y regístrala de nuevo. Se revierten las dos cuentas a la vez.' : 'Un ajuste no se edita. Puedes eliminarlo y hacer otro.'}</p></dl>}
      </section>
      <div className="grid gap-6">
        {m.kind !== 'opening' && <section className="panel grid gap-3 p-5"><h2 className="font-bold">Acciones</h2>{m.status === 'pending' && cuenta?.status === 'active' && <Confirmar movimiento={m.id} ingreso={m.kind === 'income'} importe={m.variable ? m.amount : null} hoy={hoy} grande />}{editable && <Link href={`/movimientos/nuevo?de=${m.id}`} className="boton-2"><Copy size={18} aria-hidden />Duplicar</Link>}{editable && (m.regla ? <Link href={`/programaciones/${m.regla}`} className="boton-2"><Repeat size={18} aria-hidden />Ver programación</Link> : <Link href={`/programaciones/nueva?de=${m.id}`} className="boton-2"><Repeat size={18} aria-hidden />Convertir en recurrente</Link>)}<EliminarMovimiento id={m.id} transferencia={!!m.transferId || !!m.deuda} volver={m.kind === 'income' ? '/ingresos' : m.kind === 'expense' ? '/gastos' : '/movimientos'} /></section>}
        <Adjuntos movimiento={m.id} lista={m.adjuntos} />
        <section className="panel p-5"><h2 className="font-bold">Historial</h2><ol className="mt-3 grid gap-3">{m.historial.map((h) => { const c = h.action === 'update' ? cambios(h.before as Json, h.after as Json) : []; return <li key={h.id}><time dateTime={h.createdAt.toISOString()} className="text-sm text-tenue">{new Intl.DateTimeFormat('es-DO', { timeZone: perfil.timeZone, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(h.createdAt)}</time><p className="break-words">{h.action === 'insert' ? 'Registrado' : c.length ? `Cambió ${c.join('; ')}` : 'Cambió otros detalles'}</p></li> })}</ol></section>
      </div>
    </div>
  )
}
