import { connection } from 'next/server'
import { FormularioAcceso } from '@/components/formulario-acceso'
import { confirmaCorreo, correoActivo } from '@/server/correo'
import { responsable } from '@/server/legal'
export const metadata = { title: 'Crear cuenta' }
export default async function Registro() { await connection(); return <><h1 className="text-3xl font-bold">Crea tu cuenta</h1><FormularioAcceso modo="registro" confirma={confirmaCorreo()} sinRecuperar={!correoActivo()} legal={!!responsable()} /></> }
