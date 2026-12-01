# E2Square CRM — Institutional Growth Platform

Paquete inicial de producto y desarrollo para construir un CRM B2B multiempresa, multiproducto y global.

## Objetivo
Centralizar la gestión comercial de instituciones, contactos, oportunidades, actividades, campañas, comunicaciones, documentos, metas, comisiones e inteligencia comercial.

## Decisiones confirmadas
- Usuarios: toda la organización; 20–30 usuarios iniciales.
- Clientes: colegios, universidades, grupos educativos, empresas, asociaciones y otras organizaciones.
- Estructura: empresa principal con capacidad de incorporar otras empresas.
- Asignación: combinación de vendedor, oficina y territorio.
- Productos iniciales: IHS, Centro de Idiomas Digital, E-Sports, Xplore Together, Arukay, Evaluaciones y TOEFL.
- Una institución puede tener múltiples contactos y oportunidades simultáneas.
- Pipeline configurable por producto.
- Venta: directa, comisión, licencia/suscripción y combinaciones.
- Oportunidades: monto, volumen, precio, moneda, costo, margen, probabilidad y fecha de cierre.
- Metas e incentivos: sí; comisiones configurables y sujetas a aprobación/pago.
- Integraciones: Google Workspace/Gmail, Google Calendar, WhatsApp Business, Excel y sistemas propios.
- Alcance: global, multimoneda y multiidioma.
- Roles: administrador, dirección general, director comercial, gerente de oficina, vendedor, marketing y consulta.
- Importación Excel con detección de duplicados.
- UX: minimalista, moderna y ejecutiva.
- Marca: E2Square.
- Desarrollo: Windows + Claude Code + GitHub privado; no usar VS Code; no desplegar ni realizar cambios destructivos sin autorización expresa.

## Cómo usar este paquete
1. Crear un repositorio privado llamado `e2square-crm`.
2. Copiar todos los archivos de este paquete a la raíz del repositorio.
3. Abrir Claude Code desde la carpeta del repositorio.
4. Leer `CLAUDE.md`.
5. Ejecutar el prompt de inicio incluido al final de `ROADMAP.md`.
6. Trabajar por entregas; no avanzar sin pruebas y aceptación de la fase anterior.

## Estado
Este paquete es una base funcional y técnica inicial. Las reglas comerciales específicas, tarifas, territorios, comisiones y pipelines deberán parametrizarse con datos reales antes de producción.

## Desarrollo local (Windows PowerShell)
Requisitos: Node.js 22+, Docker Desktop (para Supabase local) y Git.

```powershell
npm install
Copy-Item .env.example .env.local
npx supabase start        # imprime la URL y la anon key; cópialas a .env.local
npx supabase db reset     # aplica migraciones y seed
npm run dev               # http://localhost:3000
```

Controles antes de cada entrega: `npm run check` (lint + typecheck + pruebas).

## Primer administrador (proyecto de Supabase remoto)
1. Aplica las migraciones al proyecto remoto (el CLI usa el stack local si no pasas `--remote`):
   ```powershell
   npx supabase login
   npx supabase link --project-ref rechaurextrdspfofeli
   npx supabase db push --remote
   ```
   Te pedirá la contraseña de la base (Supabase > Project Settings > Database). Repite solo `db push --remote` cada vez que se mergee una fase con migraciones nuevas.
2. En el SQL Editor de Supabase ejecuta una sola vez (con tu correo):
   ```sql
   select public.bootstrap_organization('E2Square', 'e2square', 'tu-correo@dominio.com');
   ```
3. En Authentication > Users usa **Add user > Create new user** con ese mismo correo, una contraseña temporal y *Auto Confirm User* activado. Después entra a la app, usa **¿Olvidaste tu contraseña?** y define tu contraseña definitiva. Quedas como Administrador. El orden de los pasos 2 y 3 no importa: si el usuario ya existía, la invitación lo liga al momento (igual para usuarios que invites después desde Administración).
4. En Authentication > Sign In / Providers desactiva **Allow new users to sign up** (solo se entra por invitación).
5. En Authentication > URL Configuration agrega `http://localhost:3000/auth/callback` (y la URL de producción cuando exista) a Redirect URLs.

Los siguientes usuarios: invítalos en Administración > Usuarios > **Invitar** con su rol. Si `SUPABASE_SERVICE_ROLE_KEY` está en Vercel (paso 8 de abajo), les llega el correo de invitación de Supabase y al abrirlo crean su contraseña. Sin esa variable, créalos en Supabase igual que en el paso 3 y pídeles que definan su contraseña con **¿Olvidaste tu contraseña?**.

## Publicar para el piloto (Vercel)
Se usa la misma cuenta de Vercel de los otros proyectos (LetsGo, DLX-IHS).
1. Vercel > **Add New… > Project** > importa `wrhg1970/E2square` (framework: Next.js, sin cambiar comandos).
2. En **Environment Variables** agrega `NEXT_PUBLIC_SUPABASE_URL` (`https://rechaurextrdspfofeli.supabase.co`) y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (la llave anon/publishable de Supabase > Project Settings > API). La service_role solo va en `SUPABASE_SERVICE_ROLE_KEY` (paso 8), nunca en una variable `NEXT_PUBLIC_`.
3. **Deploy**. Cada merge a `main` se publica solo; cada PR tiene su vista previa.
4. En Supabase > Authentication > URL Configuration: **Site URL** = la URL de Vercel (por ejemplo `https://e2square.vercel.app`) y en **Redirect URLs** agrega `https://e2square.vercel.app/auth/callback` y `https://e2square.vercel.app/auth/invitacion` (lo mismo con tu dominio propio) (y `https://*-wrhg1970-1343s-projects.vercel.app/auth/callback` si quieres probar recuperación de contraseña en las vistas previas). Sin esto, el correo de "olvidé mi contraseña" manda a localhost.
5. Antes de cada publicación con migraciones nuevas: `npx supabase db push --remote`.
6. En Supabase > Project Settings > **Data API**, revisa que **Exposed schemas** incluya `public` (y `graphql_public`). Si queda vacío, el API no arranca (log de Postgres: `schema "pg_pgrst_no_exposed_schemas" does not exist`; en la app: error PGRST002 y "Sin acceso todavía" aunque el perfil esté bien).
7. Correo (recuperar contraseña): el SMTP de fábrica de Supabase solo envía a miembros del equipo de Supabase. Configura SMTP propio en Authentication > Emails > SMTP Settings (Google Workspace: `smtp.gmail.com`, puerto 465, usuario de la cuenta y una contraseña de aplicación) y sube el límite en Authentication > Rate Limits.
8. Invitaciones por correo: en Vercel agrega `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Project Settings > API Keys > service_role, secreta; solo Production) y vuelve a publicar. El servidor la usa únicamente para `inviteUserByEmail`, después de comprobar que quien invita tiene el permiso `admin.users`. El correo usa la plantilla *Invite user* de Authentication > Emails y el SMTP del paso 7.

## Google Workspace (Gmail, Calendar y Sheets)
App OAuth **interna** del Workspace (sirve para todos los dominios de la misma organización, sin revisión de Google).
1. https://console.cloud.google.com → nuevo proyecto "E2Square CRM".
2. APIs y servicios → Biblioteca: habilitar **Gmail API**, **Google Calendar API** y **Google Sheets API**.
3. Google Auth Platform → Branding (nombre y correo de soporte) → Público: **Interno** → Acceso a datos: `openid`, `email`, `gmail.readonly`, `gmail.send`, `calendar.events`, `spreadsheets.readonly`.
4. Clientes → Crear cliente → Aplicación web, con URIs de redirección `https://e2square.vercel.app/api/google/callback` y `http://localhost:3000/api/google/callback`.
5. En Vercel (Settings → Environment Variables) y en `.env.local`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_TOKEN_KEY`. La llave se genera en PowerShell con:
   `$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)`
6. Redeploy en Vercel. Cada usuario conecta su cuenta en **Integraciones**. Quien conectó antes de un permiso nuevo (p. ej. `spreadsheets.readonly` para importar por liga de Google Sheets) debe volver a conectar.
7. Sincronización nocturna (3:00 a. m. hora de CDMX, definida en `vercel.json`): un administrador entra a **Integraciones → Generar la clave de tareas nocturnas**, la copia y la guarda en Vercel como `CRON_SECRET` (Production). Después, redeploy. Vercel la manda a `/api/cron/gmail`. La base solo guarda su hash y procesa a cada usuario con sus propios permisos. No hace falta la llave service_role.

Importar por liga de Google Sheets (instituciones, oportunidades y prospectos): se lee la pestaña de la liga (`gid`) con la cuenta de Google del usuario; si no la tiene conectada o no tiene acceso, se intenta como hoja pública («Cualquier persona con el vínculo»).

Se guarda solo remitente, destinatarios, asunto, fecha y extracto de los correos con contactos del CRM. El refresh token se cifra con AES-256-GCM antes de llegar a la base, y nadie (ni el admin) lee la conexión de otro usuario.

## WhatsApp Business (API oficial de Meta)

Lo que un contacto escribe al número de la empresa queda en la ficha de su institución (se reconoce por los últimos 10 dígitos del teléfono). Desde la ficha también se envían mensajes. No usa WhatsApp Web ni guarda contraseñas.

Reglas de envío. Las aplica la base, no la pantalla:
- **Mensaje libre**: solo dentro de las 24 h desde el último mensaje del contacto, que es la ventana de servicio de Meta.
- **Fuera de esa ventana**: solo plantillas aprobadas en WhatsApp Manager y registradas en Integraciones, y solo a contactos con consentimiento registrado. El consentimiento se marca en la ficha, con cómo lo autorizó, y queda en la bitácora.
- **"No contactar"**: no recibe nada. Si el contacto responde BAJA, STOP, ALTO o CANCELAR, se marca así automáticamente.
- **Lada**: un teléfono de 10 dígitos en una institución de México se envía con lada 52. Otros países necesitan la lada internacional.

1. En https://developers.facebook.com crea una app de tipo Business con el producto WhatsApp, ligada al portafolio de negocio de la empresa, y registra el número.
2. En Meta › WhatsApp › API Setup copia el **Phone number ID**; en App settings › Basic copia el **App Secret**.
3. En el CRM: Integraciones › WhatsApp › "Conectar o actualizar un número" (solo administradores). Al guardar aparece un **token de verificación**, que se muestra una sola vez.
4. En Meta › WhatsApp › Configuration › Webhook: Callback URL `https://e2square.vercel.app/api/whatsapp/webhook`, Verify token = el token del paso 3. Suscribe el campo `messages`.
5. Para enviar, crea en Meta Business Settings › System users un usuario de sistema con permiso `whatsapp_business_messaging`. Genera su token y agrégalo en Vercel como `WHATSAPP_ACCESS_TOKEN` (Production y Preview); luego haz Redeploy.
6. Registra en Integraciones las plantillas ya aprobadas, con el mismo nombre e idioma que en Meta.

El App Secret se guarda en la base en una tabla que ningún usuario puede leer, y con él la base verifica la firma de cada aviso de Meta. Un mensaje sin firma válida se rechaza. Si Meta reenvía un aviso, el mensaje no se duplica. Los estados enviado, entregado, leído y falló llegan por el mismo webhook. Recibir no necesita variables en Vercel; enviar necesita solo el token del paso 5.

## Inteligencia artificial (Gemini o Claude)

La IA es opcional y se activa solo en el servidor. Mientras no esté configurada, la app funciona igual y muestra "pendiente".
La licencia de Gemini en Google Workspace no da acceso para aplicaciones: se necesita una clave de API propia.

1. Crea la clave:
   - Gemini: https://aistudio.google.com/apikey
   - Claude: https://console.anthropic.com/settings/keys
2. En Vercel › e2square › Settings › Environment Variables agrega, para Production y Preview:
   - `AI_PROVIDER` = `gemini` (o `anthropic`)
   - `GEMINI_API_KEY` (o `ANTHROPIC_API_KEY`) = la clave
   - Opcional: `AI_MODEL` para usar otro modelo (por defecto `gemini-3.8-flash` o `claude-opus-5-5`).
3. Vuelve a desplegar (Deployments › Redeploy). En Integraciones debe decir "Activa".

Cambiar de proveedor es cambiar esas variables; no hay que tocar código. La IA solo recibe los datos de la oportunidad que el usuario ya puede ver, se ejecuta cuando alguien la pide y no guarda nada. Cada consulta tiene un costo pequeño por uso con el proveedor.

**Buscar datos de una institución** (Nueva institución › Buscar): con un sitio web, el servidor lee lo que el propio sitio publica, en la portada y hasta 3 páginas de "Contacto", "Ubicación" o "Campus" del mismo sitio, sin necesitar clave: nombre, tipo (por el nombre), teléfono, correo, redes y la dirección escrita con "C.P." (calle, colonia y C.P.; el estado sale del código postal y la ciudad del texto). Si el sitio muestra varios campus o planteles, ofrece una ficha por cada uno para elegir. Con la IA activa, además busca en internet por nombre o sitio y, si hay varias coincidencias, las muestra para elegir. Nada se guarda hasta que el usuario revisa y pulsa "Crear institución". Con Claude, la búsqueda web debe estar permitida en la consola de Anthropic (Settings › Privacy/Web search); cada búsqueda web tiene un costo adicional por uso.

## Pruebas de base de datos
Pruebas E2E en navegador (Playwright) contra Supabase **local**, nunca contra el remoto:
```powershell
npx supabase start; npx supabase db reset
npx playwright install chromium        # solo la primera vez
$env:SUPABASE_SERVICE_ROLE_KEY = "<service_role de npx supabase status>"
npm run e2e
```
Recorren login, alta de institución con contacto, aviso de duplicados, oportunidad con productos, actividad, cierre ganado, dashboard, exportación CSV y cierre de sesión. Tu `.env.local` debe apuntar al Supabase local mientras corren.

`npx supabase test db` corre las pruebas pgTAP de `supabase/tests` (aislamiento entre organizaciones, permisos y auditoría).
