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

export function FormularioAcceso({ modo, recuperar, confirma, sinRecuperar, legal, aviso }: { modo: 'entrar' | 'registro'; recuperar?: boolean; confirma?: boolean; sinRecuperar?: boolean; legal?: boolean; aviso?: string }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [sinConfirmar, setSinConfirmar] = useState(''), [enviado, setEnviado] = useState(false)
  const nuevo = modo === 'registro'

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const email = String(d.get('email')), password = String(d.get('password'))
    setError(''); setSinConfirmar(''); setEnviando(true)
    try {
      const r = nuevo ? await clienteAuth.signUp.email({ name: String(d.get('name')).trim(), email, password }) : await clienteAuth.signIn.email({ email, password })
      if (r.error) {
        if (r.error.code === 'EMAIL_NOT_VERIFIED') setSinConfirmar(email)
        setError(r.error.status === 429 ? 'Demasiados intentos. Espera un momento y prueba otra vez.'
          : r.error.code === 'EMAIL_NOT_VERIFIED' ? 'Falta confirmar tu correo con el enlace que te enviamos.'
          : r.error.status === 403 ? 'Este correo no está autorizado para crear una cuenta.'
          : ERRORES[r.error.code ?? ''] ?? 'No se pudo completar. Intenta de nuevo.')
        return
      }
      if (nuevo && confirma) { setEnviado(true); return }
      router.replace('/inicio'); router.refresh()
    } catch { setError('No hay conexión con el servidor. Intenta de nuevo.') } finally { setEnviando(false) }
  }

  async function reenviar() {
    setError(''); setEnviando(true)
    try { const r = await clienteAuth.sendVerificationEmail({ email: sinConfirmar }); if (r.error) setError(r.error.status === 429 ? 'Demasiados intentos. Espera unos minutos y prueba otra vez.' : 'No se pudo enviar. Intenta de nuevo.'); else setEnviado(true) } catch { setError('No hay conexión con el servidor. Intenta de nuevo.') } finally { setEnviando(false) }
  }

  if (enviado) return <div role="status" className="mt-6"><p>Te enviamos un correo con un enlace. Ábrelo para confirmar que la dirección es tuya y después entra con tu contraseña. Vence en 24 horas; revisa también la carpeta de no deseados.</p><Link href="/entrar" className="enlace mt-4 inline-block" onClick={() => { setEnviado(false); setSinConfirmar('') }}>Ir a entrar</Link></div>
  return (
    <form onSubmit={enviar} method="post" className="mt-7 grid gap-5">
      {aviso && !error && <p role="status" className="rounded-lg bg-suave p-3">{aviso}</p>}
      {nuevo && <label className="font-medium">Nombre<input id="name" name="name" required maxLength={80} autoComplete="name" className="campo" /></label>}
      <label className="font-medium">Correo electrónico<input id="email" name="email" type="email" required autoComplete="email" className="campo" /></label>
      <label className="font-medium">Contraseña<input id="password" name="password" type="password" required minLength={nuevo ? 12 : 1} maxLength={128} autoComplete={nuevo ? 'new-password' : 'current-password'} aria-describedby={nuevo ? 'ayuda-clave' : undefined} className="campo" /></label>
      {nuevo && <p id="ayuda-clave" className="-mt-3 text-sm text-tenue">Mínimo 12 caracteres. Una frase larga es más fácil de recordar.{sinRecuperar && ' Guárdala bien: todavía no se puede recuperar si la olvidas.'}</p>}
      <p role="alert" className="text-gasto-texto empty:hidden">{error}</p>
      {sinConfirmar && <button type="button" className="boton-2" onClick={reenviar} disabled={enviando}>Enviar otro enlace</button>}
      {nuevo && legal && <p className="text-sm text-tenue">Al crear tu cuenta confirmas que tienes al menos 18 años y aceptas los <Link className="enlace" href="/terminos" target="_blank">Términos de uso</Link> y la <Link className="enlace" href="/privacidad" target="_blank">Política de privacidad</Link>.</p>}
      <button className="boton" disabled={enviando}>{enviando ? 'Un momento…' : nuevo ? 'Crear cuenta' : 'Entrar'}</button>
      {recuperar && <Link className="enlace justify-self-start" href="/recuperar">Olvidé mi contraseña</Link>}
      <p className="text-tenue">{nuevo ? '¿Ya tienes cuenta? ' : '¿Primera vez aquí? '}<Link className="enlace" href={nuevo ? '/entrar' : '/registro'}>{nuevo ? 'Entrar' : 'Crear cuenta'}</Link></p>
    </form>
  )
}
