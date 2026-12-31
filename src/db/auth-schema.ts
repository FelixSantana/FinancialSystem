// Tablas de Better Auth, en su propio esquema de PostgreSQL. Solo el rol
// finanzas_auth puede leerlas: la aplicación financiera nunca ve contraseñas ni sesiones.
import { bigint, boolean, index, integer, pgSchema, text, timestamp } from 'drizzle-orm/pg-core'

export const authSchema = pgSchema('auth')
const instante = (nombre: string) => timestamp(nombre, { withTimezone: true })

export const user = authSchema.table('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: instante('created_at').notNull().defaultNow(),
  updatedAt: instante('updated_at').notNull().defaultNow(),
})

export const session = authSchema.table('session', {
  id: text('id').primaryKey(),
  expiresAt: instante('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: instante('created_at').notNull().defaultNow(),
  updatedAt: instante('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, (t) => [index('session_user_idx').on(t.userId)])

export const account = authSchema.table('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: instante('access_token_expires_at'),
  refreshTokenExpiresAt: instante('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: instante('created_at').notNull().defaultNow(),
  updatedAt: instante('updated_at').notNull().defaultNow(),
}, (t) => [index('account_user_idx').on(t.userId)])

export const verification = authSchema.table('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: instante('expires_at').notNull(),
  createdAt: instante('created_at').notNull().defaultNow(),
  updatedAt: instante('updated_at').notNull().defaultNow(),
}, (t) => [index('verification_identifier_idx').on(t.identifier)])

export const rateLimit = authSchema.table('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})
