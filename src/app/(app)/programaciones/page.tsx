import { Plus } from 'lucide-react'
import Link from 'next/link'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { describir } from '@/modules/programaciones/recurrencia'
import { listarProgramaciones } from '@/modules/programaciones/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Programaciones' }

export default async function Programaciones() {
  const { usuario, hoy } = await contexto(), todas = await conUsuario(usuario.id, listarProgramaciones)
  const grupo = (kind: 'income' | 'expense', titulo: string, vacio: string) => {
    const l = todas.filter((r) => r.kind === kind)
    return <section><h2 className="mb-3 text-lg font-bold">{titulo}</h2>{l.length ? <ul className="panel divide-y divide-borde">{l.map((r) => <li key={r.id}><Link href={`/programaciones/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 p-4 hover:bg-suave sm:px-5">
      <span className="font-semibold break-words">{r.description}</span><span className={`text-right font-semibold tabular-nums ${kind === 'income' ? 'text-ingreso-texto' : 'text-gasto-texto'}`}>{r.isVariableAmount && <span className="font-normal text-tenue">aprox. </span>}{formatoDinero(r.amount, r.currency)}</span>
      <span className="text-sm text-tenue">{describir(r)}. {r.cuenta}</span>
      <span className="text-right text-sm">{!r.isActive ? <span className="text-tenue">En pausa</span> : !r.cuentaActiva ? <span className="text-gasto-texto">La cuenta no está activa</span> : r.proxima ? r.proxima < hoy ? <span className="text-pendiente-texto">Atrasado desde {formatoFecha(r.proxima)}</span> : `Próxima: ${formatoFecha(r.proxima)}` : <span className="text-tenue">Finalizada</span>}</span></Link></li>)}</ul> : <p className="panel p-5 text-tenue">{vacio}</p>}</section>
  }
  return <div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Programaciones</h1><Link href="/programaciones/nueva" className="boton"><Plus size={20} aria-hidden />Nueva programación</Link></div>
    <div className="grid items-start gap-6 xl:grid-cols-2">{grupo('expense', 'Gastos', 'Programa tus pagos fijos, como el alquiler o el internet.')}{grupo('income', 'Ingresos', 'Programa tus cobros, como el salario.')}</div></div>
}
