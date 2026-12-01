import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const envPath = path.resolve('.env.local');
const env = existsSync(envPath)
  ? Object.fromEntries(
      readFileSync(envPath, 'utf8')
        .split(/\r?\n/)
        .filter((line) => line.trim() && !line.startsWith('#'))
        .map((line) => {
          const index = line.indexOf('=');
          return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^["']|["']$/g, '')];
        }),
    )
  : {};

const migration = path.resolve('supabase/migrations/0001_initial.sql');

if (env.SUPABASE_DB_URL) {
  const result = spawnSync('psql', [env.SUPABASE_DB_URL, '-f', migration], { stdio: 'inherit' });
  if (result.error) {
    console.error('No se pudo ejecutar psql. Instala PostgreSQL client o aplica el SQL manualmente.');
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

console.log(`
No se configuró SUPABASE_DB_URL, por lo que el SQL no se ejecuta automáticamente.

Para aplicar el esquema:
  1. Abre https://supabase.com/dashboard y selecciona tu proyecto.
  2. Entra en SQL Editor > New query.
  3. Pega el contenido de supabase/migrations/0001_initial.sql.
  4. Pulsa "Run".

Alternativamente, añade a tu .env.local:
  SUPABASE_DB_URL=postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres

y vuelve a ejecutar: npm run db:migrate

NOTA: Nunca pongas la service_role key ni la contraseña de la BD en archivos con prefijo VITE_.
`);
