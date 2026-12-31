'use client'
import { Paperclip, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { accionBorrarAdjunto } from '@/modules/adjuntos/acciones'
import { useAviso } from './aviso'
import { BotonAccion } from './formulario'

export function Adjuntos({ movimiento, lista }: { movimiento: string; lista: { id: string; fileName: string; sizeBytes: number }[] }) {
  const router = useRouter(), avisar = useAviso(), [subiendo, setSubiendo] = useState(false)
  async function subir(e: React.ChangeEvent<HTMLInputElement>) {
    const campo = e.target, archivo = campo.files?.[0]
    if (!archivo) return
    if (archivo.size > 4 * 1024 * 1024) { avisar('El comprobante pesa más de 4 MB.', 'error'); campo.value = ''; return }
    const d = new FormData(); d.set('movimiento', movimiento); d.set('archivo', archivo); setSubiendo(true)
    try {
      const r = await fetch('/api/adjuntos', { method: 'POST', body: d }), j = await r.json() as { ok?: string; error?: string }
      avisar(j.ok ?? j.error ?? 'No se pudo adjuntar.', j.ok ? 'ok' : 'error'); if (j.ok) router.refresh()
    } catch { avisar('No se pudo adjuntar el archivo. Intenta de nuevo.', 'error') } finally { setSubiendo(false); campo.value = '' }
  }
  return (
    <section className="panel p-5"><h2 className="font-bold">Comprobantes</h2>
      <ul className="my-2">{lista.map((a) => <li key={a.id} className="flex items-center justify-between gap-2"><a href={`/api/adjuntos/${a.id}`} className="enlace min-w-0 break-words py-2">{a.fileName}</a><BotonAccion etiqueta={`Eliminar ${a.fileName}`} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-suave" accion={() => accionBorrarAdjunto(a.id)} pregunta="¿Eliminar este comprobante?" detalle="El archivo se borra definitivamente. El movimiento no cambia." confirmar="Eliminar"><X size={18} aria-hidden /></BotonAccion></li>)}</ul>
      {lista.length < 5 && <label className="boton-2 w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-azul"><Paperclip size={18} aria-hidden />{subiendo ? 'Subiendo…' : 'Adjuntar archivo'}<input id="archivo" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={subiendo} onChange={subir} className="sr-only" /></label>}
      <p className="mt-2 text-sm text-tenue">PDF, JPG, PNG o WebP de hasta 4 MB.</p></section>
  )
}
