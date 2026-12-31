'use client'
import { UserX } from 'lucide-react'
import { useState, useTransition } from 'react'
import { accionEliminarCuenta } from '@/modules/acceso/acciones'
import { Dialogo } from './dialogo'

function Confirmar({ cerrar }: { cerrar: () => void }) {
  const [error, setError] = useState(''), [enviando, iniciar] = useTransition()
  const enviar = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const clave = String(new FormData(e.currentTarget).get('password') ?? ''); setError(''); iniciar(async () => { const r = await accionEliminarCuenta(clave).catch((x) => { if (String(x?.digest).startsWith('NEXT_REDIRECT')) throw x; return { error: 'No hay conexión con el servidor. Intenta de nuevo.' } }); if (r?.error) setError(r.error) }) }
  return <form onSubmit={enviar} noValidate className="grid gap-4">
    <p className="rounded-lg bg-pendiente-suave p-3 text-pendiente-texto">Se borran para siempre tu cuenta, movimientos, programaciones, metas, comprobantes y todo lo demás. No se puede deshacer.</p>
    <p>Si quieres conservar tu información, <a href="/api/respaldo" download className="enlace">descarga antes una copia</a>.</p>
    <label className="block font-medium">Tu contraseña<input name="password" type="password" autoComplete="current-password" maxLength={128} className="campo font-normal" /></label>
    <p role="alert" className="text-gasto-texto empty:hidden">{error}</p>
    <div className="flex flex-wrap justify-end gap-3"><button type="button" className="boton-2" onClick={cerrar} disabled={enviando}>Volver</button><button className="boton bg-[#c02d33] hover:bg-[#9f2026]" disabled={enviando}>{enviando ? 'Eliminando…' : 'Eliminar para siempre'}</button></div>
  </form>
}
export function EliminarCuenta() {
  return <section className="panel p-6"><h2 className="text-lg font-bold">Eliminar cuenta</h2><p className="mb-4 mt-1 text-tenue">Borra tu cuenta y toda tu información financiera.</p>
    <Dialogo titulo="Eliminar tu cuenta" className="boton-2 text-gasto-texto" boton={<><UserX size={18} aria-hidden />Eliminar mi cuenta</>}>{(cerrar) => <Confirmar cerrar={cerrar} />}</Dialogo></section>
}
