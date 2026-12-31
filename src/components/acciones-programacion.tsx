'use client'
import { Pause, Play, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { accionEliminarProgramacion, accionPausar } from '@/modules/programaciones/acciones'
import { useAviso } from './aviso'
import { BotonAccion } from './formulario'

export function AccionesProgramacion({ id, activa, pendientes }: { id: string; activa: boolean; pendientes: number }) {
  const router = useRouter(), avisar = useAviso(), d = useRef<HTMLDialogElement>(null), [todo, setTodo] = useState(false), [espera, iniciar] = useTransition()
  const eliminar = () => iniciar(async () => {
    const r = await accionEliminarProgramacion(id, todo).catch(() => ({ ok: undefined, error: 'No hay conexión con el servidor. Intenta de nuevo.' }))
    d.current?.close(); avisar(r.ok ?? r.error ?? '', r.ok ? 'ok' : 'error'); if (r.ok) router.replace('/programaciones')
  })
  return <>
    {activa ? <BotonAccion accion={() => accionPausar(id, false)} pregunta="¿Pausar esta programación?" detalle="No se generarán más fechas hasta que la reanudes. Lo que ya está pendiente se conserva." confirmar="Pausar"><Pause size={18} aria-hidden />Pausar</BotonAccion> : <BotonAccion className="boton" accion={() => accionPausar(id, true)}><Play size={18} aria-hidden />Reanudar</BotonAccion>}
    <button type="button" className="boton-2 text-gasto-texto" onClick={() => d.current?.showModal()}><Trash2 size={18} aria-hidden />Eliminar</button>
    <dialog ref={d} aria-label="Eliminar programación" className="panel m-auto w-[min(440px,calc(100vw-32px))] p-6 text-tinta"><h2 className="text-lg font-bold">¿Eliminar esta programación?</h2><p className="mt-2 text-tenue">Los pagos y cobros ya registrados se conservan.</p>
      {pendientes > 0 && <label className="mt-3 flex min-h-11 items-center gap-3"><input id="conPendientes" type="checkbox" checked={todo} onChange={(e) => setTodo(e.target.checked)} className="size-5 shrink-0 accent-azul" />Quitar también {pendientes === 1 ? 'la que está pendiente' : `las ${pendientes} pendientes`}</label>}
      <div className="mt-6 flex justify-end gap-3"><button type="button" className="boton-2" onClick={() => d.current?.close()}>Volver</button><button type="button" disabled={espera} onClick={eliminar} className="boton bg-[#c02d33] hover:bg-[#9f2026]">Eliminar</button></div></dialog>
  </>
}
