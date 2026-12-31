'use client'
import { Check } from 'lucide-react'
import { useRef, useState } from 'react'
import { accionConfirmar } from '@/modules/programaciones/acciones'
import { BotonAccion, Campo, ErrorGeneral, useEnvio } from './formulario'

type Props = { movimiento?: string | null; ocurrencia?: string | null; ingreso: boolean; hoy: string; /** Estimado cuando el importe es variable: se pide el real. */ importe?: string | null; grande?: boolean }

export function Confirmar({ movimiento, ocurrencia, ingreso, importe, hoy, grande }: Props) {
  const clase = grande ? 'boton' : 'inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md px-2 text-sm font-semibold text-enlace hover:bg-suave'
  const texto = <><Check size={grande ? 20 : 16} aria-hidden />{ingreso ? 'Marcar recibido' : 'Marcar pagado'}</>
  const base = () => { const d = new FormData(); if (ocurrencia) d.set('ocurrencia', ocurrencia); else d.set('movimiento', movimiento!); return d }
  if (!importe) return <BotonAccion accion={() => accionConfirmar(base())} className={clase}>{texto}</BotonAccion>
  return <ConImporte {...{ clase, texto, base, importe, hoy, ingreso }} />
}

function ConImporte({ clase, texto, base, importe, hoy, ingreso }: { clase: string; texto: React.ReactNode; base: () => FormData; importe: string; hoy: string; ingreso: boolean }) {
  const dialogo = useRef<HTMLDialogElement>(null), [abierto, setAbierto] = useState(false)
  const { enviar, enviando, estado } = useEnvio((d) => { for (const [k, v] of base()) d.set(k, v); return accionConfirmar(d) }, () => dialogo.current?.close())
  return <>
    <button type="button" className={clase} onClick={() => { setAbierto(true); dialogo.current?.showModal() }}>{texto}</button>
    <dialog ref={dialogo} aria-label="Confirmar importe" onClose={() => setAbierto(false)} className="panel m-auto w-[min(400px,calc(100vw-32px))] p-6 text-left text-tinta">{abierto && <form onSubmit={enviar} noValidate className="grid gap-4">
      <h2 className="text-lg font-bold">{ingreso ? '¿Cuánto recibiste?' : '¿Cuánto pagaste?'}</h2>
      <Campo nombre="importe" etiqueta="Importe real" estado={estado} ayuda="El importe programado es un estimado.">{(p) => <input {...p} autoFocus inputMode="decimal" autoComplete="off" defaultValue={importe} onFocus={(e) => e.target.select()} className="campo text-xl font-semibold tabular-nums" />}</Campo>
      <Campo nombre="fecha" etiqueta="Fecha" estado={estado}>{(p) => <input {...p} type="date" max={hoy} defaultValue={hoy} />}</Campo>
      <ErrorGeneral estado={estado} /><div className="flex justify-end gap-3"><button type="button" className="boton-2" onClick={() => dialogo.current?.close()}>Volver</button><button className="boton" disabled={enviando}>Confirmar</button></div></form>}</dialog>
  </>
}
