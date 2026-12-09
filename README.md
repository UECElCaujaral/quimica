# Química 3D Lab

Laboratorio interactivo de química en 3D con prólogo animado estilo *Kurzgesagt* (2D + 3D), tabla periódica interactiva de 118 elementos, generación de escenarios moleculares con inteligencia artificial y narración de voz.

## Características principales

- **Prólogo animado 2D y 3D**: Introducción visual sincronizada al audio que explica la organización de la tabla periódica antes de entrar al simulador, con opción para saltar el prólogo.
- **Tabla periódica interactiva (118 elementos)**: Vista superior compacta con información atómica, configuración electrónica y selección de elementos para combinar en experimentos.
- **Simulador 3D optimizado**: Escena Three.js ligera diseñada para funcionar con fluidez incluso en equipos antiguos (`Modo ligero` disponible), con cámara orbital, aparatos de laboratorio, enlaces químicos y partículas.
- **Escenarios con IA + Narración de voz**: Genera reacciones y modelos 3D a partir de texto en español usando **Groq** (con respaldo automático a **Gemini**) y narración de voz con **ElevenLabs** (con respaldo automático al sintetizador del navegador).
- **Respaldo multi-API**: Soporta múltiples claves de Groq y ElevenLabs para cambiar automáticamente si alguna clave falla o alcanza su límite de uso.

## Seguridad para repositorios públicos

- Todas las claves API se leen exclusivamente desde variables de entorno en el servidor (`server.ts`) y nunca se exponen en el código del cliente ni en el repositorio.
- El archivo `.gitignore` bloquea cualquier archivo `.env*` para evitar subir secretos accidentalmente a GitHub.

## Requisitos previos

- Node.js 20 o superior
- Claves API opcionales según los proveedores que desees habilitar:
  - **Groq** (`GROQ_API_KEY` o múltiples claves)
  - **ElevenLabs** (`ELEVENLABS_API_KEY` o múltiples claves)
  - **Gemini** (`GEMINI_API_KEY`)

## Instalación y ejecución local

1. Clona este repositorio e instala las dependencias:

```bash
npm install
```

2. Crea tu archivo `.env` a partir de `.env.example`:

```bash
cp .env.example .env
```

3. Configura tus variables en `.env` (puedes agregar múltiples claves para respaldo automático):

```env
GROQ_API_KEY_1=tu_clave_groq_1
GROQ_API_KEY_2=tu_clave_groq_2
ELEVENLABS_API_KEY_1=tu_clave_elevenlabs_1
ELEVENLABS_API_KEY_2=tu_clave_elevenlabs_2
GEMINI_API_KEY=tu_clave_gemini
```

4. Inicia el servidor de desarrollo en el puerto `3000`:

```bash
npm run dev
```

5. Para compilar y ejecutar en producción:

```bash
npm run build
npm start
```

## Publicar enlace en vivo con GitHub Actions (GitHub Pages)

Este repositorio incluye el flujo automático `.github/workflows/deploy.yml` para generar un enlace público en GitHub Pages (`https://tu-usuario.github.io/tu-repositorio/`):

1. Sube el proyecto a tu repositorio público en GitHub (en la rama `main` o `master`).
2. Ve a **Settings → Pages** en tu repositorio de GitHub.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.
4. Ve a la pestaña **Actions** (o haz un push) para ejecutar **Desplegar en GitHub Pages**. Al finalizar, aparecerá el enlace directo de la aplicación.

> En GitHub Pages (alojamiento estático sin servidor Node.js), la aplicación funciona de forma autónoma con el prólogo animado 2D/3D, la tabla periódica interactiva, el motor local de modelado 3D y la voz del navegador. Para usar Groq, Gemini y ElevenLabs en vivo, ejecútala con el servidor Node.js (`npm start`).

## Licencia

Distribuido bajo la licencia Apache-2.0. Consulta el archivo `LICENSE` para más información.
