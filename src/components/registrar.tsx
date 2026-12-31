'use client'
import { Plus, X } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import type { Catalogo } from '@/modules/catalogos/servicio'
import { FormularioMovimiento, FormularioTransferencia } from './formulario-movimiento'

const TIPOS = [['expense', 'Gasto'], ['income', 'Ingreso'], ['transfer', 'Transferencia']] as const

/** Con `fecha`, abre el formulario en ese día: así se registra desde el calendario. */
export function Registrar({ catalogo, hoy, fecha }: { catalogo: Catalogo; hoy: string; fecha?: string }) {
  const dialogo = useRef<HTMLDialogElement>(null), [tipo, setTipo] = useState<(typeof TIPOS)[number][0]>('expense'), [abierto, setAbierto] = useState(false)
  const cerrar = () => dialogo.current?.close()
  return <>
    <button className={fecha ? 'boton-2' : 'boton shrink-0 px-4'} onClick={() => { setAbierto(true); dialogo.current?.showModal() }}><Plus size={20} aria-hidden />{fecha ? 'Registrar en este día' : 'Registrar'}</button>
    <dialog ref={dialogo} aria-label="Registrar un movimiento" onClose={() => setAbierto(false)} className="panel m-auto max-h-[92dvh] w-[min(640px,calc(100vw-24px))] overflow-y-auto p-5 text-tinta sm:p-6">
      {abierto && <>
        <div className="mb-5 flex items-center justify-between gap-2">
          <div role="group" aria-label="Tipo de movimiento" className="flex gap-1 rounded-lg bg-suave p-1">{TIPOS.map(([k, t]) => <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setTipo(k)} className={`h-11 rounded-md px-2.5 text-sm font-semibold sm:px-4 sm:text-base ${tipo === k ? 'bg-superficie shadow-sm' : 'text-tenue'}`}>{t}</button>)}</div>
          <button type="button" aria-label="Cerrar" onClick={cerrar} className="grid size-11 place-items-center rounded-lg hover:bg-suave"><X size={22} aria-hidden /></button>
        </div>
        {!catalogo.cuentas.some((c) => c.status === 'active') ? <p>Primero registra una cuenta para saber de dónde sale o a dónde entra el dinero. <Link href="/cuentas" onClick={cerrar} className="enlace">Ir a Cuentas</Link></p>
          : tipo === 'transfer' ? <FormularioTransferencia catalogo={catalogo} hoy={hoy} fecha={fecha} alGuardar={cerrar} />
          : <FormularioMovimiento key={tipo} clase={tipo} catalogo={catalogo} hoy={hoy} fecha={fecha} alGuardar={cerrar} />}
      </>}
    </dialog>
  </>
}
