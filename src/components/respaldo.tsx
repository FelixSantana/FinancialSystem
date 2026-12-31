'use client'
import { gzipSync, strFromU8, unzipSync } from 'fflate'
import { DatabaseBackup, Download } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useAviso } from './aviso'
import { Dialogo } from './dialogo'

type Comprobante = { id: string; movimiento: string; nombre: string }
const enviar = async (ruta: string, d: FormData) => (await fetch(ruta, { method: 'POST', body: d })).json() as Promise<{ ok?: string; error?: string }>

function Restaurar({ cerrar }: { cerrar: () => void }) {
  const router = useRouter(), avisar = useAviso(), [error, setError] = useState(''), [paso, setPaso] = useState('')
  async function restaurar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget), zip = f.get('copia'), clave = String(f.get('password') ?? '')
    if (!(zip instanceof File) || !zip.size) return setError('Elige el archivo .zip de la copia.')
    if (!clave) return setError('Escribe tu contraseña.')
    setError(''); setPaso('Leyendo la copia…')
    let partes: Record<string, Uint8Array>, datos: Uint8Array, lista: Comprobante[]
    try {
      partes = unzipSync(new Uint8Array(await zip.arrayBuffer())); datos = partes['datos.json']!
      lista = (JSON.parse(strFromU8(datos)) as { comprobantes: Comprobante[] }).comprobantes; if (!Array.isArray(lista)) throw new Error()
    } catch { setPaso(''); return setError('El archivo no es una copia de seguridad de Finanzas Pro.') }
    try {
      setPaso('Restaurando tus datos…')
      const d = new FormData(); d.set('password', clave); d.set('datos', new File([gzipSync(datos) as BlobPart], 'datos.json.gz'))
      const r = await enviar('/api/respaldo', d)
      if (!r.ok) { setPaso(''); return setError(r.error ?? 'No se pudo restaurar.') }
      let fallos = 0
      for (const [i, c] of lista.entries()) {
        setPaso(`Subiendo comprobantes: ${i + 1} de ${lista.length}`)
        const b = partes[`comprobantes/${c.id}`], a = new FormData()
        if (!b) { fallos++; continue }
        a.set('id', c.id); a.set('movimiento', c.movimiento); a.set('archivo', new File([b as BlobPart], c.nombre))
        if (!(await enviar('/api/adjuntos', a).catch(() => ({ ok: undefined }))).ok) fallos++
      }
      cerrar(); avisar(fallos ? `${r.ok} Faltaron ${fallos} comprobantes: repite la restauración para completarlos.` : r.ok, fallos ? 'error' : 'ok'); router.refresh()
    } catch { setPaso(''); setError('Se perdió la conexión. Revisa tus datos y repite la restauración si hace falta.') }
  }
  return <form onSubmit={restaurar} noValidate className="grid gap-4">
    <p className="rounded-lg bg-pendiente-suave p-3 text-pendiente-texto">Todo lo que tienes ahora se reemplaza por lo que hay en la copia. Lo registrado después de esa copia se pierde. Si dudas, descarga primero una copia de hoy.</p>
    <label className="block font-medium">Archivo de la copia (.zip)<input name="copia" type="file" accept=".zip,application/zip" className="mt-1.5 block w-full rounded-lg border border-control p-2 font-normal file:mr-3 file:rounded-md file:border-0 file:bg-suave file:px-3 file:py-1.5 file:font-semibold file:text-tinta" /></label>
    <label className="block font-medium">Tu contraseña<input name="password" type="password" autoComplete="current-password" maxLength={128} className="campo font-normal" /></label>
    <p role="alert" className="text-gasto-texto empty:hidden">{error}</p><p role="status" className="text-tenue empty:hidden">{paso}</p>
    <div className="flex flex-wrap justify-end gap-3"><button type="button" className="boton-2" onClick={cerrar} disabled={!!paso}>Volver</button><button className="boton bg-[#c02d33] hover:bg-[#9f2026]" disabled={!!paso}>Reemplazar mis datos</button></div>
  </form>
}

export function Respaldo() {
  return <section className="panel p-6"><h2 className="text-lg font-bold">Copia de seguridad</h2><p className="mb-4 mt-1 text-tenue">Descarga todos tus datos y comprobantes en un archivo. No está cifrado: guárdalo en un lugar seguro.</p>
    <div className="flex flex-wrap gap-3"><a href="/api/respaldo" download className="boton-2"><Download size={18} aria-hidden />Descargar copia</a><Dialogo titulo="Restaurar una copia" boton={<><DatabaseBackup size={18} aria-hidden />Restaurar una copia</>}>{(cerrar) => <Restaurar cerrar={cerrar} />}</Dialogo></div></section>
}
