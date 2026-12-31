import 'server-only'
import pg from 'pg'
import { conUsuario as conUsuarioEn, crearDb, type Db, type Tx } from '@/db/con-usuario'
import { entorno } from './entorno'

const g = globalThis as unknown as { finanzasDb?: Db }
const db = () => (g.finanzasDb ??= crearDb(new pg.Pool({ connectionString: entorno().DATABASE_URL, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 })))

export const conUsuario = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => conUsuarioEn(db(), userId, fn)
