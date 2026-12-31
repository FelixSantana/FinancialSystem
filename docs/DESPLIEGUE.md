# Publicar Finanzas Pro

Usa Vercel para la aplicación, Neon para PostgreSQL y Resend para el correo. Los tres tienen un plan gratuito; revisa sus límites y condiciones vigentes. No uses Supabase con este código: su esquema `auth` choca con el nuestro.

## 1. Base de datos

1. Crea un proyecto en [Neon](https://neon.tech) con PostgreSQL 16 o posterior, en la región más cercana a la que uses en Vercel.
   Si tu organización de Neon la administra Vercel, créala desde Vercel, en **Storage**, con la autenticación de Neon apagada y **sin conectarla a ningún proyecto**: al conectarla, Vercel le daría a la aplicación la clave de administrador, que se salta los permisos por usuario.
2. Copia la conexión **directa** (sin `-pooler`) del dueño de la base.
3. Genera dos contraseñas, una por rol. Ejecuta esto dos veces:

```bash
openssl rand -hex 24
```

4. En tu computadora crea `.env.produccion.local`. Git lo ignora: no lo subas ni lo compartas.

```bash
MIGRATION_DATABASE_URL="postgresql://DUEÑO:CLAVE@HOST/BASE?sslmode=verify-full"
DATABASE_URL="postgresql://finanzas_app:PRIMERA_CLAVE@HOST-pooler/BASE?sslmode=verify-full"
AUTH_DATABASE_URL="postgresql://finanzas_auth:SEGUNDA_CLAVE@HOST-pooler/BASE?sslmode=verify-full"
```

En Neon, `HOST-pooler` es el mismo servidor con `-pooler` al final de su primera parte; la consola lo muestra al activar la conexión agrupada.

5. Crea los roles y las tablas:

```bash
node --env-file=.env.produccion.local scripts/roles.ts
```

```bash
node --env-file=.env.produccion.local scripts/migrate.ts
```

La base también acepta un dueño propio en lugar del administrador de Neon. La de producción actual usa `finanzas_owner`; si pierdes su clave, el administrador puede cambiarla desde el editor SQL de Neon con `ALTER ROLE finanzas_owner PASSWORD '…'`.

## 2. Correo

1. Crea una cuenta en [Resend](https://resend.com) y una clave con permiso solo para enviar.
2. Sin dominio propio, Resend solo entrega al correo de tu cuenta de Resend. Si es el mismo con el que entrarás a la aplicación, basta. Con un dominio verificado, define también `EMAIL_FROM`.

## 3. Aplicación

1. En [Vercel](https://vercel.com), importa el repositorio. Detecta Next.js sin cambios.
2. En **Settings, Functions**, elige la región más cercana a la base.
3. Define estas variables para **Production**:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La de `finanzas_app` |
| `AUTH_DATABASE_URL` | La de `finanzas_auth` |
| `BETTER_AUTH_SECRET` | Resultado de `openssl rand -base64 32`, distinto del de desarrollo |
| `BETTER_AUTH_URL` | La dirección pública, con `https://` y sin barra final |
| `ALLOWED_EMAILS` | Tu correo |
| `RESEND_API_KEY` | La clave de Resend |
| `EMAIL_FROM` | Solo con dominio propio |
| `LEGAL_NAME` y `LEGAL_EMAIL` | Responsable y correo de contacto. Son públicos: aparecen en `/terminos` y `/privacidad`. Sin los dos, esas páginas no existen |
| `OPEN_REGISTRATION` | `true` para que cualquiera se registre; se ignora `ALLOWED_EMAILS`. Si también hay `RESEND_API_KEY`, cada persona debe confirmar su correo, y entonces hace falta un dominio verificado |

**No pongas `MIGRATION_DATABASE_URL` en Vercel.** Ese rol se salta los permisos por usuario.

4. Publica y **crea tu cuenta enseguida**. La aplicación no comprueba que el correo sea tuyo al registrarse: hasta que lo hagas, quien sepa tu correo podría ocupar esa cuenta.
5. Cierra sesión y prueba "Olvidé mi contraseña" para confirmar que el correo llega.

## 4. Actualizar

Primero las migraciones y después el código. Descarga una copia antes:

```bash
node --env-file=.env.produccion.local scripts/migrate.ts
```

## 5. Copias de seguridad

- **Tuya:** Configuración, Copia de seguridad, Descargar copia. Incluye los comprobantes. Hazla una vez al mes y antes de actualizar, y guárdala cifrada o en un lugar seguro.
- **De Neon:** permite volver a un momento anterior dentro del plazo de tu plan. Compruébalo en la consola.
- **Completa,** con todas las cuentas y las credenciales:

```bash
pg_dump --format=custom --file=finanzas.dump "CONEXIÓN_DIRECTA_DEL_DUEÑO"
```

Prueba la restauración al menos una vez en una instalación local: una copia que nunca se restauró no es una garantía.

## 6. Si algo falla

| Síntoma | Causa probable |
|---|---|
| "Origen no permitido" o no puedes entrar | `BETTER_AUTH_URL` no coincide con la dirección que abres |
| "password authentication failed" | Las claves de Vercel no son las que tenías al ejecutar `roles.ts`. Corrígelas y ejecútalo otra vez |
| "permission denied" | Faltan migraciones, o una variable usa el rol equivocado |
| No llega el correo | Mira los envíos en Resend y el registro de Vercel, que anota el rechazo sin tus datos |
