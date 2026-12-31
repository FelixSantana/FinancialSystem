'use server'
import { isAPIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/server/auth'

export async function accionSalir() {
  await auth().api.signOut({ headers: await headers() }).catch((e) => { if (!isAPIError(e)) throw e })
  redirect('/entrar')
}
