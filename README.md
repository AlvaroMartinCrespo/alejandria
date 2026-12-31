# 📚 Alejandría — Aplicación personal de biblioteca (Next.js + Supabase + Google Books)

**Alejandría** es una aplicación web personal de gestión de biblioteca y seguimiento de lectura, construida con **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Supabase** y la **API de Google Books**. Permite organizar tus libros por leer, en curso y leídos, llevar estadísticas de lectura, hacer backups en JSON y usarla como **PWA instalable**, sin necesidad de login ni cuentas de usuario.

Ideal para quien busca una alternativa **self-hosted** y minimalista a apps como Goodreads o StoryGraph, con control total sobre sus propios datos.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3fcf8e?logo=supabase)
![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8)
![License](https://img.shields.io/badge/license-MIT-green)

---

## ✨ Características principales

- 🏠 **Inicio dinámico**: lectura actual con barra de progreso, lista ordenable de pendientes y favoritos destacados.
- 🔍 **Búsqueda e importación desde Google Books**: añade libros a tu biblioteca con metadatos completos (portada, autores, sinopsis, año, páginas).
- 🗂️ **Archivo de leídos por año**, con búsqueda y ordenación.
- 📖 **Ficha de detalle editable**: estado de lectura, puntuación, año, notas personales y eliminación.
- 📊 **Estadísticas de lectura**: totales, páginas leídas, autor más leído, media de valoraciones y gráfico anual.
- 🧾 **Recap descargable en PDF**: el recap anual incluye un botón «Descargar PDF» disponible **solo en diciembre**; el recap total lo tiene **siempre**. El PDF se genera sin dependencias, con maquetación propia, saltos de línea reales y páginas dedicadas a todas las lecturas, valoraciones y autores.
- 📺 **Sección de Anime** (`/anime`, `/anime/[id]`, `/anime/estadisticas`): búsqueda con Jikan (respaldo AniList), temporada y capítulo escritos a mano, estados (Viendo, Pendiente, En pausa, Visto, Abandonado), orden manual, estadísticas y frase japonesa del día.
- 💾 **Exportación e importación**: backup completo en JSON (v5: libros, carpetas, anime, historial y días marcados; acepta v1-v4) y vista imprimible en PDF con libros y anime.
- 🏵️ **Libro del año (BOTY)**: pestaña **BOTY** en Estadísticas con un desplegable por año y el puesto de honor (insignia, portada, título, autor, nota y mes de lectura). En diciembre se elige entre los libros leídos ese año, desde la pestaña o desde la ficha del libro (botón junto a «Favorito»). Solo uno por año, solo en diciembre y solo para libros leídos ese año; los años anteriores quedan bloqueados y la insignia se pierde sola si el libro deja de estar leído o cambia de año. Sin migración: ver abajo.
- ✉️ **Copia de seguridad por correo**: cada 7 días (cron de Vercel + Resend) se envía el JSON completo; también se puede enviar al momento desde Estadísticas con «Enviar copia ahora». Cada intento queda en `backup_log`. Ver `DEPLOYMENT.md`.
- 🎲 **Modo "Sorpréndeme"** para elegir tu próxima lectura al azar.
- 📱 **PWA instalable**, con funcionamiento offline gracias a un modo local automático cuando Supabase no está configurado.
- 🔒 **Edición protegida opcionalmente**: candado con contraseña compartida y sesión persistente en cookie `HttpOnly`.
- 🖥️ **Arranca sin configurar nada**: sin `.env.local` ni API keys la aplicación se levanta en local y se puede navegar por todas las pantallas (modo local). Ver [Empezar](#-empezar).

---

## 🧱 Stack tecnológico

| Capa | Tecnología |
|---|---|
| Framework | [Next.js](https://nextjs.org/) 16 (App Router) |
| Lenguaje | TypeScript |
| Estilos | Tailwind CSS 4 |
| Backend / base de datos | [Supabase](https://supabase.com/) / PostgreSQL (opcional) |
| Fuente de datos de libros | [Google Books API](https://developers.google.com/books) |
| Generación de PDF | Generador propio sin dependencias (`src/lib/recap-pdf*.ts`) |
| Despliegue recomendado | [Vercel](https://vercel.com/) |

Las visualizaciones están inspiradas en el proyecto MIT [Monocharts](https://github.com/Subhan-code/Monocharts) y adaptadas a los datos y al sistema visual de Alejandría mediante Recharts.

---

## 🚀 Empezar

### Solo verla en local (sin claves ni base de datos)

```bash
git clone https://github.com/TU_USUARIO/alejandria.git
cd alejandria
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). No hace falta crear `.env.local` ni añadir ninguna API key.

En este **modo local** la aplicación arranca igualmente y se pueden ver todas las pantallas y sus estados vacíos (los datos que ya existan en `localStorage` se muestran). Sin configuración:

- La edición queda bloqueada hasta configurar la contraseña de edición (ver abajo).
- No hay sincronización con Supabase ni copia por correo.
- La búsqueda de Google Books usa la cuota pública (puede fallar o agotarse); sin conexión o sin cuota, la app sigue funcionando.

> Para una instalación completa con Supabase, búsqueda con clave propia y edición, copia `.env.example` a `.env.local`, rellena lo que necesites y reinicia `npm run dev`.

### Configuración completa (opcional)

```bash
cp .env.example .env.local
```

Todas las variables son opcionales; `.env.example` documenta cada bloque. Resumen:

| Variable | Uso |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Guardar libros, anime y estadísticas en Supabase (solo servidor). |
| `GOOGLE_BOOKS_API_KEY` | Cuota propia de Google Books (opcional). |
| `ALEJANDRIA_PASSWORD_HASH`, `ALEJANDRIA_SESSION_SECRET` | Desbloquear la edición con contraseña. |
| `RESEND_API_KEY`, `BACKUP_EMAIL_TO`, `BACKUP_EMAIL_FROM` | Copia de seguridad por correo. |
| `ALEJANDRIA_TIMEZONE` | Zona horaria del calendario (por defecto `Europe/Madrid`). |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Tiempo real entre dispositivos (opcional). |

#### Configuración de Supabase

1. Crea un proyecto en [Supabase](https://supabase.com/dashboard).
2. Ejecuta `supabase/schema.sql` desde el SQL Editor.
3. Configura `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
4. Si vienes de una versión con puntuación sobre 5, ejecuta también `supabase/migration-rating-10.sql` (una vez, antes de desplegar): cambia el límite a 0-10 y duplica las valoraciones existentes. Es idempotente. Una instalación nueva con `schema.sql` ya sale en 0-10.
5. Para la sección de Anime en una instalación ya existente, ejecuta además `supabase/migration-anime.sql` (aditiva e idempotente) **antes** de desplegar. Los libros siguen funcionando aunque no exista la tabla `anime`; `/anime` mostrará un aviso de migración.
6. Para añadir el mes de finalización a una instalación ya existente, ejecuta `supabase/migration-finished-month.sql` (aditiva e idempotente; los registros actuales quedan con el mes vacío). Una instalación nueva con `schema.sql` ya incluye la columna.
7. Para añadir el estado «Abandonado» (`dropped`) a una instalación ya existente, ejecuta `supabase/migration-book-dropped.sql` (idempotente) antes de usarlo. Una instalación nueva con `schema.sql` ya lo incluye.

#### Configuración de Google Books API

1. Activa la **Books API** en [Google Cloud Console](https://console.cloud.google.com/).
2. Genera una API key y añádela a `GOOGLE_BOOKS_API_KEY`.

Sin clave la búsqueda funciona con la cuota pública; la clave propia evita compartir cuota. Consulta la guía completa paso a paso, incluido el modelo de datos y el despliegue en Vercel, en [`DEPLOYMENT.md`](DEPLOYMENT.md).

#### Proteger la edición con contraseña

La lectura permanece disponible, pero cualquier cambio queda bloqueado hasta abrir el candado de la navegación. Genera el hash y el secreto de sesión sin guardar la contraseña en ningún archivo:

```bash
read -s password
ALEJANDRIA_PASSWORD="$password" node scripts/generate-password-hash.mjs
unset password
```

Copia las dos líneas generadas en `.env.local` o, en producción, en las variables de entorno del despliegue. La sesión dura 30 días y se guarda en una cookie firmada `HttpOnly`; no se almacena ni la contraseña ni la sesión en `localStorage`.

En modo local (sin Supabase), configurar la contraseña también desbloquea la edición y los cambios se guardan en `localStorage` del navegador.

---

## 📂 Estructura del proyecto

```
src/
  app/                 # pantallas y Route Handlers (/api/*)
    anime/             # seguimiento, detalle y estadísticas de anime
    api/               # libros, anime, búsqueda, actividad, copias y salud
  components/          # shell, modales, filas, portadas y proveedores de estado
  lib/
    supabase.ts        # acceso REST a Supabase (solo servidor)
    book-utils.ts      # normalización y etiquetas
    anime-*.ts         # utilidades y validación de anime
    recap-pdf.ts       # datos y descarga del PDF del recap
    recap-pdf-render.ts # generador de PDF sin dependencias
    backup-*.ts        # lógica de la copia de seguridad
    email.ts           # envío con Resend
  types/               # modelos de libro, anime e historial
supabase/              # esquema y migraciones SQL
scripts/               # pruebas y utilidades
```

---

## 🧾 Recap en PDF

Cada recap anual y el recap total tienen un botón **«Descargar PDF»** que genera un documento A4 con maquetación propia:

- **Recap anual**: el botón solo aparece en **diciembre**. Incluye el libro del año, cifras clave, libros destacados, autor más leído, abandonados y racha.
- **Recap total**: el botón está **siempre disponible** e incluye el mejor valorado de la biblioteca y el resumen completo.
- **Todas las lecturas**: página propia con gráfico de libros terminados por mes (en el anual) y la lista completa agrupada por mes o por año, con páginas leídas, nota y etiquetas de favorito, libro del año o abandonado.
- **Valoraciones**: resumen de notas, distribución 0–10 y todos los libros valorados ordenados de mayor a menor nota.
- **Autores**: todos los autores leídos con sus libros, la nota y el mes de cada uno, y la nota media del autor.
- El PDF se dibuja con fuentes estándar de PDF (texto seleccionable y acentos españoles correctos), saltos de línea calculados con métricas reales y paginación automática.
- Para regenerar los PDFs de muestra: `node scripts/make-recap-pdf-samples.mjs [carpeta]`.

---

## 🧪 Pruebas

```bash
npm test          # pruebas de lógica, PDF, backups, BOTY y anuncios
npm run lint      # ESLint
npm run build     # compilación de Next.js
```

---

## ☁️ Despliegue

Pensada para desplegarse en **Vercel**, importando el repositorio y configurando las variables de entorno de `.env.example`. Ninguna clave privada se expone al cliente.

```bash
npm run check:deploy -- https://TU_PROYECTO.vercel.app
```

Consulta [`DEPLOYMENT.md`](DEPLOYMENT.md) para el proceso completo.

---

## 🗺️ Roadmap

El estado detallado por fases (modelo de datos, diseño, reordenación drag & drop, archivo, estadísticas, backup y despliegue) está documentado en `ROADMAP_STATUS.md`.

---

## 🏵️ Libro del año (BOTY)

- **Sin campo nuevo en la base de datos.** El año coronado se guarda como primera línea `[[boty:AAAA]]` de la columna `notes` (`src/lib/boty.ts`). La aplicación nunca la ve: `fromBookRow` la separa y los libros llevan `botyYear` con las notas limpias; `toRow` / `updateBook` la vuelven a unir. Para localizarlos basta una consulta `notes like '[[boty:2026]]%'`.
- **Reglas** (en `lib/boty.ts`, aplicadas en cliente y servidor): un libro por año; conceder, cambiar o retirar solo en diciembre (zona horaria `ALEJANDRIA_TIMEZONE`, por defecto Europe/Madrid) y solo a libros leídos ese mismo año. La ruta `PATCH /api/books/[id]` responde 403 si se incumplen.
- **Copias**: el JSON exporta e importa `botyYear`. Al restaurar, el libro del año de la copia sustituye al que hubiera ese año; una copia anterior a esta función no quita la insignia de los libros que ya la tienen. Si una copia trae varios libros con el mismo año, se queda el primero.
- **Insignia** (`src/components/boty-badge.tsx`): crisantemo imperial (菊花紋章) dorado y sin fondo, 16 pétalos al frente y 16 detrás, tamaños `xs`–`xl`. `BotyTag` es la etiqueta pequeña de filas, tarjetas de estadísticas y vista de impresión.
- Pruebas: `scripts/test-boty.mjs` (incluida en `npm test`).

## 🏆 Desafíos y trofeos anuales

- **29 trofeos**, en ocho familias: libros terminados (3, 5, 10, 15, 25), mejor racha (3, 7, 10, 15, 25 días), autores distintos (3, 5, 10, 15), páginas (2.500, 5.000, 10.000, 15.000), meses activos (3, 6, 9, 12), libros de al menos 750 páginas (1, 3, 5), un libro de al menos 1.000 páginas y autores nuevos (1, 3, 5).
- **Estadísticas > Desafíos** muestra todos los objetivos por año, con iconos grises pendientes y colores por familia al conseguirlos. El recap anual muestra solo los obtenidos; el total destaca el año con más trofeos, incluyendo empates.
- **Cálculo sin migraciones:** páginas con la cuenta anual existente (avance registrado y resto de libros terminados); rachas y meses con avance positivo, inicio o fin de lectura y días marcados manualmente. Solo cuenta el historial de libros existentes. Los autores nuevos se comparan con las lecturas fechadas de años anteriores, normalizando nombres y contando coautorías. Las correcciones recalculan los logros.
- **Avisos de Inicio:** los nuevos logros se agrupan en un banner normal; durante diciembre aparece reducido debajo del BOTY. Se cierran al pulsar la X o abrir Desafíos y caducan a los tres días. La primera carga no anuncia todos los logros históricos. El estado se conserva en `localStorage` por año y modo de biblioteca, no se sincroniza entre dispositivos ni forma parte del backup. Si falta historial, no se detectan nuevos avisos hasta recuperarlo.
- **Cambio de estación:** aviso siempre reducido, solo el día de inicio astronómico en hora peninsular (`Europe/Madrid`). Orden: BOTY, trofeos y estación. Primavera verde, verano amarillo, otoño naranja e invierno azul, con un icono y la frase «Ya estamos en…». Calendario de fechas por año de 2026 a 2049, según [Time and Date](https://www.timeanddate.com/calendar/seasons.html?n=141); debe ampliarse antes de 2050. En 2026: 20 de marzo, 21 de junio, 23 de septiembre y 21 de diciembre. No requiere tablas ni dependencias nuevas.
- **Fechas especiales:** avisos siempre reducidos, sin enlaces ni cierre, solo ese día en hora peninsular (`Europe/Madrid`). El 1 de enero felicita el año nuevo (icono de confeti, tono ámbar) y el 16 de octubre felicita el cumpleaños (icono de tarta, tono rosa). Se muestran después de la estación y funcionan cualquier año.
- **Espaciado:** 8 px entre avisos y 24 px debajo del grupo; si no hay avisos, no queda contenedor ni margen. El selector de año conserva su valor en la URL. Los avisos caducados o con fecha futura se filtran también al mostrar Inicio.
- Pruebas de cálculo en `scripts/test-recap.mjs` y de render aislado en `scripts/test-home-announcements.mjs`, incluidas en `npm test`. Este último reutiliza TypeScript del proyecto; `TYPESCRIPT_PATH` permite indicar otro compilador ya disponible. Con `--visual-fixture` genera una carpeta temporal `.trophies-review-*` para revisar componentes y CSS reales en navegador, cargando React, Lucide y Tailwind desde CDN sin instalarlos. Esta vista no sustituye la validación completa de Next.js; al terminar se debe eliminar la carpeta generada.

## 🎨 Identidad visual

- **Tipografía** (`src/lib/fonts.ts`, `next/font/google`, auto-alojada en el build): Fraunces (serif), Instrument Sans (interfaz), IBM Plex Mono (metadatos: páginas, años, etiquetas de la ficha) y Noto Serif JP (japonés y sellos). Las pilas están en `:root` de `globals.css` (`--serif`, `--sans`, `--mono`, `--jp`).
- **Insignia del libro del año** (`src/components/boty-badge.tsx`): crisantemo imperial dorado; colores en `--boty*` de `globals.css`.
- **Sellos hanko** (`src/components/hanko.tsx`): «Leído» (読了, cuadrado) y «Favorito» (好, redondo), en SVG con un filtro que imita la tinta estampada.
- **Color por portada** (`src/lib/cover-tone.ts`): el color dominante de la portada llega como `--book-color` a la ficha, a «Leyendo ahora» y a las barras de progreso. Sin dependencias; solo funciona con imágenes servidas por `next/image` (mismo origen).
- **Accesibilidad**: `--muted` y `--subtle` cumplen 4,5:1 (AA) sobre todas las superficies oscuras; el texto más pequeño es de 10 px; las animaciones nuevas respetan `prefers-reduced-motion`.

## 🤝 Contribuciones

Este es un proyecto personal, pero las sugerencias, issues y pull requests son bienvenidos.

## 📄 Licencia

MIT — usa, modifica y despliega libremente tu propia instancia de Alejandría.

---

**Palabras clave:** gestor de biblioteca personal, app de seguimiento de lectura, self-hosted book tracker, Next.js Supabase Google Books, alternativa a Goodreads open source, PWA lectura libros.
