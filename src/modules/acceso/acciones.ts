'use server'
import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@/server/auth'

export async function accionSalir() {
  await auth().api.signOut({ headers: await headers() }).catch((e) => { if (!(e instanceof APIError)) throw e })
  redirect('/entrar')
}
