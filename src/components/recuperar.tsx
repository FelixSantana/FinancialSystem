'use client'
import Link from 'next/link'
import { useState } from 'react'
import { clienteAuth } from '@/lib/cliente-auth'

const LIMITE = 'Demasiados intentos. Espera unos minutos y prueba otra vez.', RED = 'No hay conexión con el servidor. Intenta de nuevo.'
export function PedirEnlace() {
  const [error, setError] = useState(''), [enviando, setEnviando] = useState(false), [listo, setListo] = useState(false)
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const email = String(new FormData(e.currentTarget).get('email')); setError(''); setEnviando(true)
    try { const r = await clienteAuth.requestPasswordReset({ email }); if (r.error) setError(r.error.status === 429 ? LIMITE : 'No se pudo enviar. Intenta de nuevo.'); else setListo(true) } catch { setError(RED) } finally { setEnviando(false) }
  }
  if (listo) return <div role="status" className="mt-6"><p>Si ese correo tiene una cuenta, te enviamos un enlace. Vence en una hora; revisa también la carpeta de no deseados.</p><Link href="/entrar" className="enlace mt-4 inline-block">Volver a entrar</Link></div>
  return <form onSubmit={enviar} method="post" className="mt-7 grid gap-5"><label className="font-medium">Correo electrónico<input name="email" type="email" required autoComplete="email" className="campo" /></label><p role="alert" className="text-gasto-texto empty:hidden">{error}</p><button className="boton" disabled={enviando}>{enviando ? 'Un momento…' : 'Enviar enlace'}</button><Link href="/entrar" className="enlace">Volver a entrar</Link></form>
}
export function NuevaClave({ token }: { token: string }) {
  const [error, setError] = useState(''), [enviando, setEnviando] = useState(false), [listo, setListo] = useState(false)
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget), newPassword = String(d.get('nueva'))
    if (newPassword !== d.get('repetida')) return setError('Las dos contraseñas no coinciden.')
    setError(''); setEnviando(true)
    try { const r = await clienteAuth.resetPassword({ newPassword, token }); if (r.error) setError(r.error.status === 429 ? LIMITE : r.error.code === 'INVALID_TOKEN' ? 'El enlace venció o ya se usó. Pide otro.' : 'No se pudo cambiar. Intenta de nuevo.'); else setListo(true) } catch { setError(RED) } finally { setEnviando(false) }
  }
  if (listo) return <div role="status" className="mt-6"><p>Tu contraseña cambió y se cerraron todas las sesiones.</p><Link href="/entrar" className="boton mt-5">Entrar</Link></div>
  return <form onSubmit={enviar} method="post" className="mt-7 grid gap-5">{([['nueva', 'Contraseña nueva'], ['repetida', 'Repite la contraseña']] as const).map(([n, t]) => <label key={n} className="font-medium">{t}<input name={n} type="password" required minLength={12} maxLength={128} autoComplete="new-password" className="campo" /></label>)}<p className="-mt-3 text-sm text-tenue">Mínimo 12 caracteres.</p><p role="alert" className="text-gasto-texto empty:hidden">{error}</p><button className="boton" disabled={enviando}>{enviando ? 'Un momento…' : 'Guardar contraseña'}</button><Link href="/recuperar" className="enlace">Pedir otro enlace</Link></form>
}
