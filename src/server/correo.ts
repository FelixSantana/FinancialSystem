import 'server-only'
import { entorno } from './entorno'

export const correoActivo = () => !!entorno().RESEND_API_KEY
/** Cualquiera puede crear su cuenta. */
export const registroAbierto = () => entorno().OPEN_REGISTRATION === 'true'
/** Se confirma la dirección en cuanto haya con qué enviar correos; hasta entonces el registro es directo. */
export const confirmaCorreo = () => registroAbierto() && correoActivo()
const html = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Nunca lanza: un fallo del proveedor queda en el registro del servidor, sin la dirección ni el contenido. */
export async function enviarCorreo(para: string, asunto: string, texto: string, boton?: { texto: string; url: string }) {
  if (!correoActivo()) return
  const env = entorno()
  try {
    const r = await fetch(env.EMAIL_API_URL, {
      method: 'POST', signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [para], subject: `${asunto} | Finanzas Pro`, text: boton ? `${texto}\n\n${boton.texto}: ${boton.url}` : texto,
        html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#17223b;max-width:520px"><h1 style="font-size:20px">${html(asunto)}</h1><p>${html(texto)}</p>${boton ? `<p><a href="${html(boton.url)}" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${html(boton.texto)}</a></p>` : ''}</div>` }),
    })
    if (!r.ok) console.error('El proveedor de correo rechazó el envío', { estado: r.status })
  } catch (e) { console.error('No se pudo enviar un correo', { tipo: e instanceof Error ? e.name : typeof e }) }
}
