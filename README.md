# Harvey — asistente de voz personal

Harvey es un asistente de voz en español, con personalidad de mayordomo elegante y un poco de humor seco. Se instala como app en el celular y en el PC, se despierta cuando dices «Harvey» y te ayuda con tu día: correos, agenda, tiendas, redes sociales, gastos, recordatorios y más.

Está hecho con **Next.js**, usa **Claude** (Anthropic) como cerebro y guarda su memoria en **Supabase**. Se publica gratis en **Vercel**.

> Todos los nombres, lugares, marcas y personas que aparecen en el código (Tomás Arriagada, Puerto Albatros, La Caldera del Muelle, Casa Brisa, El Guardián del Faro, Crónicas del Abismo, Viajes Cóndor…) son **inventados**: son ejemplos para que adaptes Harvey a tu vida.

---

## Qué hace

| | |
|---|---|
| 🎙️ **Habla y escucha** | Le hablas y responde con voz (voz neuronal gratis de Microsoft, o ElevenLabs si tienes cuenta). Se despierta con la palabra «Harvey», sin internet, gracias a Vosk. |
| 🧑‍💼 **Avatar 3D** | Un personaje holográfico que mueve los labios con la voz, parpadea y mira lo que está haciendo. |
| ☀️ **Resumen de la mañana** | Todos los días a las 7:30 te avisa al celular con un resumen: correos importantes, ventas, redes, gastos e informes. |
| 📬 **Gmail, Calendar, Drive y Tasks** | Lee tus correos importantes, tu agenda y tus archivos; redacta borradores (solo envía si le dices que sí). |
| 🛒 **Tiendas Shopify** | Ventas del día y de la semana, aviso al celular con cada pedido nuevo, y cambios simples (precio, stock, descuentos) con confirmación. |
| 📣 **Facebook, Instagram y anuncios** | Seguidores, alcance, mensajes sin leer, resultados de campañas y alerta si un anuncio gasta sin vender. |
| 🎬 **Reels programados** | Publica Reels en Instagram y Facebook a la hora que le digas. |
| ▶️ **YouTube** | Suscriptores, vistas y comentarios sin responder de tus canales. |
| ✍️ **Contenido** | Escribe posts con ideas de imagen y hashtags, y los guarda como borradores. |
| 🎞️ **Taller de video** | Subes un video hablando a cámara y te lo devuelve vertical, sin silencios y con subtítulos (con ffmpeg en GitHub Actions). |
| 💸 **Gastos** | Lee los avisos de tu banco en Gmail y te dice cuánto gastaste y en qué. |
| ⏰ **Recordatorios y listas** | «Recuérdame pagar la luz el 25», listas de compras, pendientes. |
| 🧠 **Memoria** | Recuerda lo que le cuentas de ti. |
| 💬 **Telegram, Spotify y más** | Te atiende también por Telegram, controla tu Spotify, calcula rutas y busca en internet. |

Todo lo que publica, envía, compra o borra **pide tu confirmación antes**.

---

## Instalación

### 1. Lo que necesitas

- [Node.js](https://nodejs.org) 22 o superior.
- Una cuenta de [Anthropic](https://console.anthropic.com) (clave de API para Claude).
- Un proyecto gratis en [Supabase](https://supabase.com).
- (Opcional) Una cuenta gratis en [Vercel](https://vercel.com) para publicarlo en internet.

### 2. Descargar e instalar

```bash
git clone https://github.com/tu-usuario/harvey.git
cd harvey
npm install
```

### 3. Configurar las claves

```bash
cp .env.example .env.local
```

Abre `.env.local` y completa **por lo menos** estas:

| Variable | De dónde sale |
|---|---|
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys |
| `SUPABASE_URL` y `SUPABASE_SERVICE_KEY` | Supabase → Project Settings → API |
| `HARVEY_LOGIN_PASSWORD_HASH` y `HARVEY_SESSION_SECRET` | Se crean solas con `node scripts/crear-clave.mjs` (te pide la contraseña para entrar a Harvey) |

Las demás son opcionales: cada una enciende una función (Gmail, Shopify, Meta, YouTube, Telegram, Spotify, voz de ElevenLabs, transcripción con Groq, avisos push, taller de video…). En `.env.example` están todas, agrupadas y explicadas.

### 4. Crear las tablas

En Supabase → **SQL Editor**, ejecuta en orden los archivos de la carpeta `supabase/`: `esquema.sql`, `fase3.sql`, `fase4.sql`, `fase6.sql` y `fase7.sql`.

> En `fase3.sql` y `fase4.sql` cambia `https://tu-harvey.vercel.app` por la dirección de tu Harvey.

### 5. Probarlo en tu computador

```bash
npm run dev
```

Abre http://localhost:3000 y entra con la contraseña que elegiste.

### 6. Publicarlo en internet (opcional)

1. Sube el proyecto a tu GitHub y conéctalo en Vercel.
2. Copia tus variables de `.env.local` a Vercel → Settings → Environment Variables (o usa `node scripts/subir-claves.mjs`).
3. En el celular, abre la dirección en Safari o Chrome y elige **«Agregar a la pantalla de inicio»**.

---

## Personalizarlo

- **Tu perfil:** crea `contexto/perfil.md` con lo que quieras que Harvey sepa de ti. Esta carpeta nunca se sube a GitHub.
- **Su personalidad:** las instrucciones están en `lib/harvey.ts`. Ahí cambias el nombre del usuario, las marcas, los proyectos y el tono.
- **Tu ciudad:** `HARVEY_CASA_CIUDAD`, `HARVEY_CASA_LAT` y `HARVEY_CASA_LON` en `.env.local` (para el clima y las rutas).
- **La voz:** en Ajustes, dentro de la app, eliges entre varias voces en español.

## Cómo está ordenado

```
app/         pantallas y rutas de la API (chat, voz, oído, relojes automáticos, Shopify, Meta…)
components/  la interfaz y el avatar 3D
lib/         la lógica de cada servicio (Gmail, Shopify, Meta, YouTube, voz, memoria, gastos…)
public/      modelo 3D, reconocimiento de la palabra «Harvey» y archivos de la app
scripts/     ayudantes para crear claves, subirlas a Vercel, registrar webhooks, etc.
supabase/    tablas de la base de datos
google/      lector de Gmail/Calendar/Drive para Google Apps Script
worker/      taller de video (ffmpeg) que corre en GitHub Actions
```

## Créditos

- Personaje 3D: «Business_Male_03» de [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (licencia MIT).
- Cabeza escaneada del modelo anterior: Lee Perry-Smith / Infinite-Realities (CC BY 3.0).
- Letra de los subtítulos: Montserrat (SIL Open Font License, ver `worker/fuentes/OFL.txt`).
- Palabra de activación: [Vosk](https://alphacephei.com/vosk/) (Apache 2.0).

## Licencia

[MIT](LICENSE) © 2026 Alejandro Balbontin
