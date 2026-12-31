import { connection } from 'next/server'
import { FormularioAcceso } from '@/components/formulario-acceso'
import { correoActivo } from '@/server/correo'
export const metadata = { title: 'Entrar' }
export default async function Entrar() { await connection(); return <><h1 className="text-3xl font-bold">Entra a tus finanzas</h1><FormularioAcceso modo="entrar" recuperar={correoActivo()} /></> }
