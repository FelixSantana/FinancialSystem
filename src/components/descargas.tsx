import { Download } from 'lucide-react'

/** Descargas de lo que está en pantalla, con los mismos filtros. */
export function Descargas({ url }: { url: string }) {
  const p = url.replace(/^\?/, '')
  return <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Descargar"><Download size={18} aria-hidden className="text-tenue" />{([['xlsx', 'Excel'], ['csv', 'CSV'], ['pdf', 'PDF']] as const).map(([f, t]) => <a key={f} href={`/api/reportes?formato=${f}&${p}`} download className="boton-2 px-3" aria-label={`Descargar en ${t}`}>{t}</a>)}</div>
}
