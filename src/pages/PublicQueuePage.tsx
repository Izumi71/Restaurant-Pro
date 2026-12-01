import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, Clock3, UtensilsCrossed } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Feedback';
import { useRealtime } from '@/hooks/useRealtime';
import { supabase } from '@/lib/supabase';
import { formatTime, getErrorMessage } from '@/lib/utils';
import type { TurnStatus } from '@/types/database';

interface PublicTurn {
  id: string;
  turn_number: number;
  service: string;
  customer_name: string | null;
  people: number;
  status: TurnStatus;
  called_at: string | null;
  created_at: string;
}

const serviceLabels: Record<string, { label: string; prefix: string }> = {
  mesa: { label: 'Mesa', prefix: 'M' },
  barra: { label: 'Barra', prefix: 'B' },
  para_llevar: { label: 'Para llevar', prefix: 'L' },
};

const turnLabel = (turn: PublicTurn) =>
  `${serviceLabels[turn.service]?.prefix ?? 'T'}${String(turn.turn_number).padStart(3, '0')}`;

export function PublicQueuePage() {
  const [turns, setTurns] = useState<PublicTurn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const today = new Date();
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const { data, error: queryError } = await supabase
      .from('queue_turns')
      .select('id,turn_number,service,customer_name,people,status,called_at,created_at')
      .eq('day', day)
      .in('status', ['waiting', 'called', 'attending'])
      .order('created_at', { ascending: true });
    if (queryError) {
      setError(getErrorMessage(queryError));
      setTurns([]);
    } else {
      setTurns((data ?? []) as PublicTurn[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useRealtime({ table: 'queue_turns', onChange: () => { void load(); } });

  const called = useMemo(() => turns.filter((turn) => turn.status === 'called' || turn.status === 'attending').slice(0, 6), [turns]);
  const waiting = useMemo(() => turns.filter((turn) => turn.status === 'waiting').slice(0, 10), [turns]);

  return (
    <main className="min-h-screen bg-ink-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600"><UtensilsCrossed className="h-7 w-7" /></div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-brand-300">Restaurant Pro</p>
          <h1 className="mt-2 text-3xl font-black sm:text-5xl">Turnos y atención</h1>
          <p className="mt-2 text-ink-300">Consulte los turnos llamados y los que siguen en espera</p>
        </header>

        {error && <div className="mb-6 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100">{error}</div>}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-emerald-400/30 bg-emerald-950/40 text-white">
            <CardHeader title={<span className="flex items-center gap-2 text-xl text-white"><BellRing className="h-5 w-5 text-emerald-300" /> Turnos llamados</span>} subtitle={<span className="text-emerald-100/70">Por favor, acérquese al punto de atención indicado por el personal.</span>} />
            <CardContent>
              {loading ? <p className="py-10 text-center text-ink-300">Cargando turnos…</p> : called.length === 0 ? (
                <EmptyState title="No hay turnos llamados" description="Cuando se llame un turno aparecerá aquí." />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {called.map((turn) => (
                    <div key={turn.id} className="rounded-2xl border border-emerald-300/30 bg-emerald-400/10 p-5">
                      <div className="text-4xl font-black tracking-wider text-emerald-200 sm:text-5xl">{turnLabel(turn)}</div>
                      <p className="mt-2 text-sm text-emerald-50">{serviceLabels[turn.service]?.label ?? turn.service}</p>
                      <Badge color={turn.status === 'attending' ? 'violet' : 'emerald'}>{turn.status === 'attending' ? 'En atención' : 'Llamado'}</Badge>
                      {turn.called_at && <p className="mt-3 flex items-center gap-1 text-xs text-emerald-100/70"><Clock3 className="h-3.5 w-3.5" /> {formatTime(turn.called_at)}</p>}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-sky-400/30 bg-sky-950/40 text-white">
            <CardHeader title={<span className="text-xl text-white">Próximos turnos</span>} subtitle={<span className="text-sky-100/70">Turnos que permanecen en espera.</span>} />
            <CardContent>
              {loading ? <p className="py-10 text-center text-ink-300">Cargando turnos…</p> : waiting.length === 0 ? (
                <EmptyState title="No hay turnos en espera" description="La cola está al día." />
              ) : (
                <div className="space-y-2">
                  {waiting.map((turn, index) => (
                    <div key={turn.id} className="flex items-center justify-between gap-3 rounded-xl border border-sky-200/15 bg-white/5 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-400/15 text-sm font-bold text-sky-200">{index + 1}</span>
                        <div>
                          <p className="font-bold">{turnLabel(turn)}</p>
                          <p className="text-xs text-sky-100/60">{serviceLabels[turn.service]?.label ?? turn.service} · {turn.people} persona(s)</p>
                        </div>
                      </div>
                      <span className="text-xs text-sky-100/60">{formatTime(turn.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        <p className="mt-8 text-center text-xs text-ink-400">La pantalla se actualiza automáticamente.</p>
      </div>
    </main>
  );
}
