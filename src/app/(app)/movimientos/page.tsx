import { Coincidencias } from '@/components/coincidencias'
import { Listado } from '@/components/movimientos'
import { leerFiltros } from '@/modules/movimientos/esquema'
import { buscar, listarMovimientos } from '@/modules/movimientos/servicio'
import { contexto } from '@/server/contexto'
import { conUsuario } from '@/server/db'

export const metadata = { title: 'Movimientos' }

export default async function Movimientos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { usuario, catalogo, hoy } = await contexto()
  const f = leerFiltros(await searchParams)
  const { datos, otras } = await conUsuario(usuario.id, async (tx) => ({ datos: await listarMovimientos(tx, f), otras: f.q ? await buscar(tx, f.q) : [] }))
  return <><h1 className="mb-5 text-2xl font-bold">Movimientos</h1>{otras.length > 0 && <Coincidencias lista={otras} />}<Listado ruta="/movimientos" f={f} datos={datos} catalogo={catalogo} hoy={hoy} /></>
}
