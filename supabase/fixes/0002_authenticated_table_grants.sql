-- Restaurant Pro: permisos SQL para el cliente autenticado.
-- Ejecutar en Supabase > SQL Editor con una cuenta administradora.
-- RLS permanece habilitado; las políticas existentes siguen filtrando
-- qué filas puede leer o modificar cada rol.

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON ALL TABLES IN SCHEMA public
TO authenticated;

-- Comprobación: todas las tablas de public deben continuar protegidas por RLS.
SELECT
    schemaname,
    tablename,
    rowsecurity AS rls_activo
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- Comprobación de permisos de lectura para las tablas que utiliza el panel.
SELECT
    table_name,
    has_table_privilege(
        'authenticated',
        format('public.%I', table_name),
        'SELECT'
    ) AS puede_consultar
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;
