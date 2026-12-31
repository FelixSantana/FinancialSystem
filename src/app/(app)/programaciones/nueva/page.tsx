import Link from 'next/link'
import { z } from 'zod'
import { FormularioProgramacion } from '@/components/formulario-programacion'
import { esFecha, sumarMeses } from '@/lib/fechas'
import { verMovimiento } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Nueva programación' }

/** Vacía, desde un día del calendario (`fecha`) o a partir de un movimiento (`de`). */
export default async function Nueva({ searchParams }: { searchParams: Promise<{ de?: string; fecha?: string }> }) {
  const { usuario, catalogo, hoy, perfil } = await contexto(), sp = await searchParams, id = z.uuid().safeParse(sp.de)
  const m = id.success ? await conUsuario(usuario.id, (tx) => verMovimiento(tx, id.data)) : null
  const de = m && (m.kind === 'income' || m.kind === 'expense') ? m : null, cuenta = catalogo.cuentas.find((c) => c.status === 'active' && !c.isLiability)
  if (!cuenta) return <p className="panel max-w-xl p-6">Primero necesitas una cuenta activa. <Link href="/cuentas" className="enlace">Ir a Cuentas</Link></p>
  return <section className="panel max-w-3xl p-6"><h1 className="mb-5 text-2xl font-bold">{de ? 'Convertir en recurrente' : 'Nueva programación'}</h1>{de && <p className="-mt-3 mb-5 text-tenue">El movimiento original no cambia. La programación empieza en la fecha siguiente.</p>}
    <FormularioProgramacion catalogo={catalogo} avisosGenerales={perfil.reminderDays} inicial={{
      kind: de?.kind === 'income' ? 'income' : 'expense', description: de?.description ?? '', amount: de?.amount ?? '', isVariableAmount: false, isUncertain: false, accountId: catalogo.cuentas.find((c) => c.id === de?.accountId && c.status === 'active' && (!c.isLiability || (c.type === 'credit_card' && de.kind === 'expense')))?.id ?? cuenta.id, categoryId: de?.categoryId ?? null,
      frequency: 'monthly', intervalCount: 1, intervalUnit: 'month', startsOn: de ? sumarMeses(de.occurredOn, 1) : esFecha(sp.fecha ?? '') ? sp.fecha! : hoy, ultimoDia: false, endsOn: null, createsPending: true, reminderDays: null,
    }} /></section>
}
