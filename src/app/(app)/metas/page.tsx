import Link from 'next/link'
import { Barra } from '@/components/barra'
import { NuevaMeta } from '@/components/metas'
import { formatoDinero } from '@/lib/dinero'
import { formatoFecha } from '@/lib/fechas'
import { ESTADOS_META, PRIORIDADES } from '@/modules/metas/esquema'
import { listarMetas } from '@/modules/metas/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Metas de ahorro' }

export default async function Metas() {
  const { usuario, catalogo } = await contexto(), lista = await conUsuario(usuario.id, listarMetas)
  return <div className="grid gap-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">Metas de ahorro</h1><NuevaMeta catalogo={catalogo} /></div>
    {lista.length ? <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{lista.map((g) => { const m = (v: string) => formatoDinero(v, g.currency); return <li key={g.id}><Link href={`/metas/${g.id}`} className="panel block h-full p-5 hover:border-control">
      <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 text-lg font-bold break-words">{g.name}</h2><span className="text-xl font-bold tabular-nums">{g.avance}%</span></div><p className="mb-3 text-sm text-tenue">{g.status === 'active' ? `Prioridad ${PRIORIDADES[g.priority].toLowerCase()}` : ESTADOS_META[g.status]}{g.fecha && `, para el ${formatoFecha(g.fecha)}`}</p><Barra valor={g.avance} etiqueta={`Avance de ${g.name}`} tono="ingreso" />
      <p className="mt-3 font-semibold tabular-nums">{m(g.ahorrado)} <span className="font-normal text-tenue">de {m(g.objetivo)}</span></p><p className="text-sm text-tenue">{Number(g.restante) > 0 ? `Faltan ${m(g.restante)}` : 'Objetivo alcanzado'}{g.status === 'active' && g.porMes && `. Con ${m(g.porMes)} al mes llegas a tiempo`}</p></Link></li> })}</ul>
      : <p className="panel p-6 text-tenue">Crea una meta, como un fondo de emergencia, y aparta dinero para ella. Lo apartado deja de contarse como disponible.</p>}</div>
}
