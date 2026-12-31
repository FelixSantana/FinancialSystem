'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { clienteAuth } from '@/lib/cliente-auth'

const ERRORES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'El correo o la contraseña no son correctos.',
  USER_ALREADY_EXISTS: 'No se pudo crear la cuenta con ese correo.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'No se pudo crear la cuenta con ese correo.',
  PASSWORD_TOO_SHORT: 'La contraseña debe tener al menos 12 caracteres.',
  INVALID_EMAIL: 'Escribe un correo válido.',
}

export function FormularioAcceso({ modo, recuperar }: { modo: 'entrar' | 'registro'; recuperar?: boolean }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const nuevo = modo === 'registro'

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const email = String(d.get('email')), password = String(d.get('password'))
    setError(''); setEnviando(true)
    try {
      const r = nuevo ? await clienteAuth.signUp.email({ name: String(d.get('name')).trim(), email, password }) : await clienteAuth.signIn.email({ email, password })
      if (r.error) {
        setError(r.error.status === 429 ? 'Demasiados intentos. Espera un minuto y prueba otra vez.'
          : r.error.status === 403 ? 'Este correo no está autorizado para crear una cuenta.'
          : ERRORES[r.error.code ?? ''] ?? 'No se pudo completar. Intenta de nuevo.')
        return
      }
      router.replace('/inicio'); router.refresh()
    } catch { setError('No hay conexión con el servidor. Intenta de nuevo.') } finally { setEnviando(false) }
  }

  return (
    <form onSubmit={enviar} method="post" className="mt-7 grid gap-5">
      {nuevo && <label className="font-medium">Nombre<input id="name" name="name" required maxLength={80} autoComplete="name" className="campo" /></label>}
      <label className="font-medium">Correo electrónico<input id="email" name="email" type="email" required autoComplete="email" className="campo" /></label>
      <label className="font-medium">Contraseña<input id="password" name="password" type="password" required minLength={nuevo ? 12 : 1} maxLength={128} autoComplete={nuevo ? 'new-password' : 'current-password'} aria-describedby={nuevo ? 'ayuda-clave' : undefined} className="campo" /></label>
      {nuevo && <p id="ayuda-clave" className="-mt-3 text-sm text-tenue">Mínimo 12 caracteres. Una frase larga es más fácil de recordar.</p>}
      <p role="alert" className="text-gasto-texto empty:hidden">{error}</p>
      <button className="boton" disabled={enviando}>{enviando ? 'Un momento…' : nuevo ? 'Crear cuenta' : 'Entrar'}</button>
      {recuperar && <Link className="enlace justify-self-start" href="/recuperar">Olvidé mi contraseña</Link>}
      <p className="text-tenue">{nuevo ? '¿Ya tienes cuenta? ' : '¿Primera vez aquí? '}<Link className="enlace" href={nuevo ? '/entrar' : '/registro'}>{nuevo ? 'Entrar' : 'Crear cuenta'}</Link></p>
    </form>
  )
}
