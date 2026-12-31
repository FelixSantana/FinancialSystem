'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { clienteAuth } from '@/lib/cliente-auth'
import { useAviso } from './aviso'
import { BotonAccion } from './formulario'

const dispositivo = (a: string) => `${/Edg\//.test(a) ? 'Edge' : /Chrome\//.test(a) ? 'Chrome' : /Firefox\//.test(a) ? 'Firefox' : /Safari\//.test(a) ? 'Safari' : 'Navegador'}${/iPhone|iPad/.test(a) ? ' en iPhone o iPad' : /Android/.test(a) ? ' en Android' : /Windows/.test(a) ? ' en Windows' : /Mac OS/.test(a) ? ' en Mac' : /Linux/.test(a) ? ' en Linux' : ''}`
export type Sesion = { id: string; actual: boolean; desde: string; ip: string | null; agente: string }
type Suceso = { id: string; cuando: string; nombre: string | null; texto: string }

export function Seguridad({ correo, sesiones, sucesos }: { correo: string; sesiones: Sesion[]; sucesos: Suceso[] }) {
  const router = useRouter(), avisar = useAviso(), [error, setError] = useState(''), [enviando, setEnviando] = useState(false), otras = sesiones.length - 1
  async function cambiar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = e.currentTarget, d = new FormData(f), currentPassword = String(d.get('actual')), newPassword = String(d.get('nueva'))
    if (newPassword.length < 12) return setError('La contraseña nueva debe tener al menos 12 caracteres.')
    if (newPassword !== d.get('repetida')) return setError('Las dos contraseñas nuevas no coinciden.')
    if (newPassword === currentPassword) return setError('La contraseña nueva debe ser distinta de la actual.')
    setError(''); setEnviando(true)
    try {
      const r = await clienteAuth.changePassword({ currentPassword, newPassword, revokeOtherSessions: true })
      if (r.error) return setError(r.error.status === 429 ? 'Demasiados intentos. Espera un minuto y prueba otra vez.' : r.error.code === 'INVALID_PASSWORD' ? 'La contraseña actual no es correcta.' : 'No se pudo cambiar. Intenta de nuevo.')
      f.reset(); avisar('Contraseña cambiada. Se cerraron las demás sesiones.'); router.refresh()
    } catch { setError('No hay conexión con el servidor. Intenta de nuevo.') } finally { setEnviando(false) }
  }
  const cerrarOtras = async () => { const r = await clienteAuth.revokeOtherSessions(); if (r.error) return { error: 'No se pudieron cerrar. Intenta de nuevo.' }; router.refresh(); return { ok: 'Se cerraron las demás sesiones.' } }
  return <section className="panel p-6"><h2 className="text-lg font-bold">Seguridad</h2><p className="mt-1 break-words text-tenue">Entras con {correo}</p>
    <details className="mt-2"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-enlace">Cambiar contraseña</summary>
      <form onSubmit={cambiar} noValidate className="grid gap-4 pb-3 pt-1"><input type="email" name="username" autoComplete="username" defaultValue={correo} hidden readOnly />{([['actual', 'Contraseña actual', 'current-password'], ['nueva', 'Contraseña nueva', 'new-password'], ['repetida', 'Repite la contraseña nueva', 'new-password']] as const).map(([n, t, a]) => <label key={n} className="block font-medium">{t}<input name={n} type="password" autoComplete={a} maxLength={128} required className="campo font-normal" /></label>)}
        <p role="alert" className="text-gasto-texto empty:hidden">{error}</p><button className="boton justify-self-start" disabled={enviando}>Cambiar contraseña</button></form></details>
    <h3 className="mt-3 font-semibold">Sesiones abiertas</h3><ul className="mt-1 divide-y divide-borde">{sesiones.map((s) => <li key={s.id} className="py-2">{dispositivo(s.agente)}{s.actual && <span className="ml-2 rounded-md bg-suave px-2 py-0.5 text-sm font-medium text-tenue">Esta</span>}<span className="block text-sm text-tenue">Desde el {s.desde}{s.ip && `, dirección ${s.ip}`}</span></li>)}</ul>
    {otras > 0 && <div className="mt-2"><BotonAccion accion={cerrarOtras} pregunta="¿Cerrar las demás sesiones?" detalle="Habrá que volver a entrar en esos dispositivos. Esta sesión sigue abierta." confirmar="Cerrar sesiones">Cerrar las demás ({otras})</BotonAccion></div>}
    <details className="mt-3"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-enlace">Actividad reciente</summary><ul className="max-h-80 divide-y divide-borde overflow-y-auto" tabIndex={0} aria-label="Actividad reciente">{sucesos.map((s) => <li key={s.id} className="py-2 pr-2"><span className="block break-words">{s.texto}{s.nombre && `, ${s.nombre}`}</span><span className="text-sm tabular-nums text-tenue">{s.cuando}</span></li>)}</ul></details>
  </section>
}
