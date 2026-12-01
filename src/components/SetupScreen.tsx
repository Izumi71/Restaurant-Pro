import { Copy, ServerOff } from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/env';

export function SetupScreen() {
  if (isSupabaseConfigured) return null;
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 p-4">
      <div className="w-full max-w-2xl card p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-600"><ServerOff className="h-6 w-6" /></div>
        <h1 className="text-2xl font-bold text-ink-900">Configura Supabase para comenzar</h1>
        <p className="mt-2 text-sm text-ink-500">No se encontraron las variables de entorno públicas. Copia el archivo de ejemplo y completa los valores de tu proyecto.</p>
        <div className="mt-6 space-y-3">
          <div className="flex items-center gap-2 rounded-lg bg-ink-900 px-4 py-3 font-mono text-xs text-ink-100">
            <span className="flex-1">cp .env.example .env.local</span>
            <button className="text-ink-400 hover:text-white" onClick={() => void navigator.clipboard.writeText('cp .env.example .env.local')} aria-label="Copiar"><Copy className="h-4 w-4" /></button>
          </div>
          <ul className="list-inside list-disc space-y-1 text-sm text-ink-600">
            <li><code className="rounded bg-ink-100 px-1.5 py-0.5">VITE_SUPABASE_URL</code> — URL de tu proyecto.</li>
            <li><code className="rounded bg-ink-100 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code> — clave pública anon.</li>
            <li>Ejecuta el SQL de <code className="rounded bg-ink-100 px-1.5 py-0.5">supabase/migrations/0001_initial.sql</code> en el editor de Supabase.</li>
          </ul>
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">La clave service_role nunca se usa en el frontend. Solo se emplea en scripts locales para aplicar migraciones.</p>
        </div>
      </div>
    </div>
  );
}
