'use client'
import { useRef, useState, useTransition } from 'react'
import type { Estado } from '@/lib/formulario'
import { useAviso } from './aviso'

/** Envía sin borrar lo escrito si algo falla. La clave se renueva solo al tener éxito, así un reintento no duplica. */
export function useEnvio(accion: (d: FormData) => Promise<Estado>, alExito?: (e: Estado, f: HTMLFormElement) => void) {
  const [estado, setEstado] = useState<Estado>({}), [enviando, iniciar] = useTransition(), clave = useRef(''), avisar = useAviso()
  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (enviando) return
    const f = e.currentTarget, d = new FormData(f)
    clave.current ||= crypto.randomUUID()
    d.set('clave', clave.current)
    iniciar(async () => {
      let r: Estado
      try { r = await accion(d) } catch { r = { error: 'No hay conexión con el servidor. Intenta de nuevo.' } }
      setEstado(r)
      if (r.ok) { clave.current = ''; avisar(r.ok); alExito?.(r, f) }
    })
  }
  return { enviar, enviando, estado }
}

export function Campo({ nombre, etiqueta, estado, ayuda, children, className = '' }: { nombre: string; etiqueta: string; estado: Estado; ayuda?: string; className?: string; children: (p: { id: string; name: string; className: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => React.ReactNode }) {
  const [id] = useState(() => nombre), error = estado.campos?.[nombre]?.[0], nota = error ?? ayuda
  return (
    <label className={`block font-medium ${className}`}>{etiqueta}
      {children({ id, name: nombre, className: 'campo font-normal', 'aria-invalid': !!error, 'aria-describedby': nota ? `${id}-nota` : undefined })}
      {nota && <span id={`${id}-nota`} className={`mt-1 block text-sm font-normal ${error ? 'text-gasto-texto' : 'text-tenue'}`}>{nota}</span>}
    </label>
  )
}

export const ErrorGeneral = ({ estado }: { estado: Estado }) => <p role="alert" className="text-gasto-texto empty:hidden">{estado.error}</p>

/** Botón que ejecuta una acción; con `pregunta` pide confirmación primero. */
export function BotonAccion({ accion, children, pregunta, detalle, confirmar, className = 'boton-2', alExito, etiqueta }: { accion: () => Promise<Estado>; children: React.ReactNode; pregunta?: string; detalle?: string; confirmar?: string; className?: string; alExito?: () => void; etiqueta?: string }) {
  const dialogo = useRef<HTMLDialogElement>(null), [pendiente, iniciar] = useTransition(), avisar = useAviso()
  const ejecutar = () => iniciar(async () => {
    let r: Estado
    try { r = await accion() } catch { r = { error: 'No hay conexión con el servidor. Intenta de nuevo.' } }
    dialogo.current?.close()
    avisar(r.ok ?? r.error ?? '', r.ok ? 'ok' : 'error')
    if (r.ok) alExito?.()
  })
  return <>
    <button type="button" aria-label={etiqueta} disabled={pendiente} className={className} onClick={() => (pregunta ? dialogo.current?.showModal() : ejecutar())}>{children}</button>
    {pregunta && <dialog ref={dialogo} aria-label={pregunta} className="panel m-auto w-[min(440px,calc(100vw-32px))] p-6 text-left text-tinta">
      <h2 className="text-lg font-bold">{pregunta}</h2><p className="mt-2 font-normal text-tenue">{detalle}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3"><button type="button" className="boton-2" onClick={() => dialogo.current?.close()}>Volver</button><button type="button" disabled={pendiente} className="boton bg-[#c02d33] hover:bg-[#9f2026]" onClick={ejecutar}>{confirmar}</button></div>
    </dialog>}
  </>
}
