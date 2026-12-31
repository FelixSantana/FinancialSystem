import { Listado } from '@/components/movimientos'
import { leerFiltros } from '@/modules/movimientos/esquema'
import { listarMovimientos } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Ingresos' }

export default async function Ingresos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy } = await contexto()
  const f = { ...leerFiltros(await searchParams), clase: 'income' as const }
  const datos = await conUsuario(usuario.id, (tx) => listarMovimientos(tx, f))
  return <><h1 className="mb-5 text-2xl font-bold">Ingresos</h1><Listado ruta="/ingresos" fijo="income" f={f} datos={datos} catalogo={catalogo} hoy={hoy} /></>
}
