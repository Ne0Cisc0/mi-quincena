# Mi Quincena

Aplicación personal de finanzas con una interfaz mobile-first, almacenamiento local o sincronización opcional con Supabase, y consultas de Binance de solo lectura.

**App publicada:** https://mi-quincena-ten.vercel.app

## Desarrollo local

```bash
npm ci
npm run dev
```

En Windows, copia `.env.example` como `.env.local` solo si vas a configurar Supabase o Binance. No subas `.env.local` al repositorio.

```bash
npm test
npm run build
```

## Despliegue seguro

Despliega el proyecto en **Vercel** conectado a este repositorio para que la interfaz y las funciones de `/api` estén en el mismo origen. GitHub Pages solo sirve archivos estáticos y no ejecuta las funciones de Binance/BCV/P2P.

Configura en Vercel las variables que correspondan, directamente en **Project Settings → Environment Variables**:

- `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` para sincronización de la interfaz.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `BINANCE_OWNER_USER_ID` para autorizar la consulta de Binance.
- `BINANCE_API_KEY` y `BINANCE_API_SECRET` para Binance Spot de solo lectura.

Las claves privadas de Binance deben existir únicamente como secretos del servidor en Vercel o en el `.env.local` ignorado de desarrollo. Nunca uses el prefijo `VITE_` para una clave privada ni pegues secretos en GitHub, issues o el chat.

La tasa Binance P2P USDT/VES se obtiene del mercado público y se reduce a una mediana de precios; no requiere credenciales privadas. La consulta Spot sí requiere sesión autorizada y permisos de solo lectura.
