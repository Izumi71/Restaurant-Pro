# Restaurant Pro

Sistema web integral de gestión de restaurantes construido con **React + Vite + TypeScript + Tailwind CSS + Supabase**.

Incluye dashboard en tiempo real, carta (categorías/productos), mesas, clientes, pedidos, panel de meseros, pantalla de cocina (KDS), reservas, cola de turnos con pantalla pública, mensajería interna, notificaciones, caja, pagos, reportes y administración de usuarios con roles y RLS.

## 1. Requisitos

- Node.js 20+ (probado con Node 26)
- Un proyecto de Supabase
- `npm` 10+

## 2. Configuración

1. Copia el archivo de ejemplo:

   ```bash
   cp .env.example .env.local
   ```

2. Completa en `.env.local`:

   ```env
   VITE_SUPABASE_URL=https://TU_PROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=TU_PUBLISHABLE_O_ANON_KEY
   ```

   > La clave `sb_publishable_...` o `anon` es pública y segura para el frontend. **Nunca** uses `service_role` en variables `VITE_*`.

3. Aplica el esquema de base de datos:

   - Abre el proyecto en [Supabase Dashboard](https://supabase.com/dashboard).
   - Ve a **SQL Editor → New query**.
   - Pega todo el contenido de `supabase/migrations/0001_initial.sql` y pulsa **Run**.

   El script crea tablas, relaciones, índices, triggers, funciones RPC, políticas RLS, el bucket de Storage `images` y la publicación Realtime.

   Si tienes `psql` disponible, también puedes configurar `SUPABASE_DB_URL` en `.env.local` y ejecutar `npm run db:migrate`.

4. Instala dependencias y arranca:

   ```bash
   npm install
   npm run dev
   ```

## 3. Primer usuario administrador

El trigger `handle_new_user` crea automáticamente un `profile` cuando un usuario se registra en Supabase Auth. Para crear el primer administrador:

1. En Supabase Dashboard → **Authentication → Users → Add user**, crea el usuario con email y contraseña.
2. En **Table Editor → profiles**, cambia su `role` a `admin`.
3. Inicia sesión en la aplicación con ese usuario.

Los Roles disponibles son: `admin`, `supervisor`, `waiter`, `cook` y `cashier`. Cada rol ve solo los módulos permitidos y las políticas RLS validan los permisos en la base de datos.

## 4. Estructura

```text
src/
├── components/     # UI reutilizable, layout y protectores de ruta
├── contexts/       # Auth y notificaciones toast/confirmación
├── hooks/          # Realtime, debounce, notificaciones
├── lib/            # Cliente Supabase, env, constantes, utilidades
├── pages/          # Pantallas de cada módulo
├── routes/         # Definición de rutas y permisos
├── schemas/        # Validaciones Zod
└── types/          # Interfaces TypeScript
supabase/migrations # Esquema SQL completo
scripts/            # Utilidades locales (no se incluyen en el bundle)
```

## 5. Funcionalidades destacadas

- **Tiempo real:** pedidos, mesas, turnos, mensajes y notificaciones mediante Supabase Realtime.
- **Integridad:** totales de pedidos y pagos calculados en base de datos mediante RPC (`create_order`, `update_order`, `register_payment`, `next_turn`, `close_cash_register`, etc.).
- **Numeración de turnos:** secuencial por servicio y día, controlada por `queue_counters` con bloqueo transaccional; el historial se conserva.
- **Seguridad:** RLS en todas las tablas, storage con políticas, validación Zod en formularios y claves públicas únicamente en el frontend.
- **Exportación:** CSV compatible con Excel y impresión/PDF desde Reportes.

## 6. Comandos

```bash
npm run dev       # Servidor de desarrollo
npm run build     # Compilación de producción (tsc + vite)
npm run preview   # Previsualizar build
npm run lint      # Comprobación de tipos
npm run db:migrate # Aplica SQL si SUPABASE_DB_URL está configurado
```

## 7. Notas de despliegue

- Configura las mismas variables `VITE_*` en tu plataforma de despliegue.
- En Supabase → Authentication → URL Configuration, añade la URL de producción a **Site URL** y **Redirect URLs** para la recuperación de contraseña.
- El bucket `images` es público para lectura; la escritura está restringida por RLS a roles autorizados.
