# Correcciones de Restaurant Pro

## Consultas con relación ambigua entre pedidos y mesas
Se especificó la clave foránea `orders_table_id_fkey` en las consultas anidadas
que parten de `orders` y solicitan los datos de `restaurant_tables`.

Archivos ajustados:
- `src/pages/DashboardPage.tsx`
- `src/pages/OrdersPage.tsx`
- `src/pages/PaymentsPage.tsx`
- `src/pages/KitchenPage.tsx`
- `src/pages/WaiterPage.tsx`

No se eliminó ni modificó ninguna clave foránea de la base de datos.

## Permisos de tablas
Se agregó `supabase/fixes/0002_authenticated_table_grants.sql`.
Ejecutarlo manualmente en Supabase SQL Editor. Concede SELECT, INSERT, UPDATE
y DELETE al rol `authenticated`; las políticas RLS existentes siguen aplicándose.
No concede TRUNCATE ni desactiva RLS.

## Validación
- TypeScript: `tsc -b` ejecutado correctamente.
- No se pudo completar `vite build` en este entorno porque el ZIP no contiene
  el binario nativo de Rollup para Linux. Ejecuta `npm install` y `npm run build`
  en tu PC Windows para validar la compilación local.
