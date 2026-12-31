'use client'
import { X } from 'lucide-react'
import { useRef, useState } from 'react'

/** Botón que abre un formulario en una ventana. El contenido solo existe mientras está abierta. */
export function Dialogo({ boton, titulo, className = 'boton-2', children }: { boton: React.ReactNode; titulo: string; className?: string; children: (cerrar: () => void) => React.ReactNode }) {
  const d = useRef<HTMLDialogElement>(null), [abierto, setAbierto] = useState(false), cerrar = () => d.current?.close()
  return <>
    <button type="button" className={className} onClick={() => { setAbierto(true); d.current?.showModal() }}>{boton}</button>
    <dialog ref={d} aria-label={titulo} onClose={() => setAbierto(false)} className="panel m-auto max-h-[92dvh] w-[min(640px,calc(100vw-24px))] overflow-y-auto p-5 text-left text-tinta sm:p-6">{abierto && <>
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-lg font-bold">{titulo}</h2><button type="button" aria-label="Cerrar" onClick={cerrar} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-suave"><X size={22} aria-hidden /></button></div>{children(cerrar)}</>}</dialog>
  </>
}
