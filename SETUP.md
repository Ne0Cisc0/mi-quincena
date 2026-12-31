# Mi Quincena

App web móvil e instalable para organizar ingresos por quincena, gastos planificados y reales, saldos de cuentas, compras en cuotas, gastos fijos y varias metas de ahorro.

## Probar en la computadora

```powershell
npm install
npm run dev
```

Abre la dirección que muestre Vite (normalmente `http://localhost:5173`). Sin credenciales de Supabase la app funciona en modo local: guarda los datos en ese navegador.

## Activar sincronización gratuita con Supabase

1. Crea un proyecto en [Supabase](https://supabase.com/dashboard).
2. En **SQL Editor**, ejecuta el contenido de `supabase/schema.sql`. La tabla usa RLS para que cada cuenta solo pueda leer y modificar su propio presupuesto.
3. En **Project Settings → API**, copia el **Project URL** y la clave **publishable/anon**. No uses `service_role`.
4. Copia `.env.example` como `.env.local` y completa:

   ```env
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-clave-publica
   ```

5. Reinicia `npm run dev`. Crea una cuenta con tu correo y contraseña. Si Supabase tiene confirmación por correo activada, confirma el mensaje antes de iniciar sesión.
6. Para usar la misma cuenta en teléfono y computadora, publica el sitio en Vercel (o configura la función `/api/bcv-rates` equivalente en otro hosting HTTPS), configura esas mismas variables de entorno y abre la URL publicada en ambos dispositivos. Desde Chrome en Android puedes elegir **Instalar aplicación** o **Agregar a pantalla principal**.

Las cuentas gratuitas y sus límites pueden cambiar; revisa las condiciones actuales de Supabase y del hosting. La app conserva una copia local para poder seguir viendo los datos si se cae la conexión; al volver a conectarse, intenta sincronizar.

## Copias de seguridad

En **Ajustes** puedes exportar/importar un archivo JSON. Guárdalo de forma privada: contiene tu información financiera.

## Monedas

La app consulta USD y EUR en la página oficial del [BCV](https://www.bcv.org.ve/) mediante `/api/bcv-rates`. El BCV presenta las tasas en su web; el proyecto las lee desde esa página porque no se encontró un endpoint JSON público documentado. Si el BCV no responde, intenta `bcv.today` como respaldo no oficial y marca la fuente; guarda la última respuesta local para mostrarla sin conexión. El BCV publica ambas tasas en Bs por moneda; para comparar euros con USD se calcula la razón EUR/USD. **Ajustes** también permite guardar equivalencias manuales de respaldo.

Registra cada ingreso o gasto en su moneda original (Bs, USD o EUR). Al escribir un ingreso en bolívares o euros, el formulario muestra el equivalente en USD. Cada movimiento conserva la tasa usada; la tasa en vivo se usa como referencia para los nuevos cálculos. En cada ingreso también puedes indicar si el concepto está indexado al euro o al BCV: esa etiqueta no sustituye la moneda ni el monto realmente recibido.

El BCV publica el INPC en su [sección de precios al consumidor](https://www.bcv.org.ve/estadisticas/consumidor) mediante archivos estadísticos mensuales, no como una tasa diaria de inflación. Por eso la app no inventa un porcentaje fijo para actualizar tus gastos: guarda fechas, tasas y montos reales para que revises los costos que efectivamente te aplican.

## Cashea y gastos fijos

La [información pública oficial de Cashea](https://www.cashea.app/) describe una inicial y cuotas iguales cada dos semanas; su [Modo Más Cuotas](https://www.cashea.app/mas-cuotas) publica opciones de 6, 9 y 12 cuotas para determinados productos/usuarios. Al crear una compra, la app toma la inicial como fecha base y propone cuotas cada 14 días. Confirma siempre las fechas y montos exactos en el [plan de pago de Cashea](https://www.cashea.app/preguntas-frecuentes/c/pago-de-cuotas): pueden variar según la compra; puedes ajustar la frecuencia al registrar.

Los gastos fijos se guardan como plantillas y se reparten entre la 1ra quincena, la 2da o mitad y mitad. Al navegar a un mes, la app crea los pagos planificados que falten sin duplicar los ya registrados.

## Metas de ahorro

Puedes crear varias metas y asignar cada aporte a una meta. El total que aparece en Cuentas incluye ese dinero; las metas solo lo clasifican y no vuelven a sumarlo al total.

## Cuentas

La app comienza con Binance (USD/USDT), Mercantil (Bs), Bancamiga (Bs) y Dólares en efectivo (USD), todas con saldo cero. En **Cuentas**, edita el saldo actual con el que quieres empezar. Los ingresos y gastos que registres en una cuenta actualizan su saldo estimado; las transferencias mueven saldo entre dos cuentas sin contarse como ingreso ni gasto. El ahorro para la laptop es una parte del dinero de tus cuentas y no se suma otra vez al total.

## Conexión segura de Binance (opcional)

La app consulta saldos de Binance mediante `GET /api/v3/account` y precios públicos para estimar el valor USD de los activos. Solo solicita datos: **no hay rutas de trading ni retiros**.

1. En Binance crea una API key con permiso de lectura únicamente. No habilites trading, margin ni retiros; restringe por IP si tu plan/red lo permite.
2. Para desarrollo local, copia `.env.example` como `.env.local` y completa `BINANCE_API_KEY` y `BINANCE_API_SECRET` **sin prefijo `VITE_`**. Reinicia `npm run dev`. El endpoint de desarrollo solo acepta conexiones desde la misma computadora.
3. En Vercel, configura esas variables como secretos del servidor. Para autorizar solo tu cuenta, configura también `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `BINANCE_OWNER_USER_ID` (el UUID de tu usuario Supabase). La función rechaza consultas sin sesión autorizada. Ten en cuenta que las funciones de Vercel se ejecutan por defecto en Estados Unidos y Binance puede rechazar esas IP; si eso ocurre, despliega la función en una región fuera de EE. UU. (por ejemplo `gru1`).

No pegues la API secret ni las contraseñas de Binance/bancos en el código, en el navegador o en el chat. La lista de activos sin precio público queda separada y no se agrega al total estimado en USD.
