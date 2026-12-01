import { useCallback, useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { BellRing, ExternalLink, Megaphone, Pause, Play, Plus, RefreshCw, UserCheck, UserX, Volume2, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, PageHeader } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { QUEUE_SERVICES, TURN_STATUSES } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { formatTime, getErrorMessage } from '@/lib/utils';
import { turnSchema, type TurnForm } from '@/schemas';
import type { QueueCounter, QueueTurn, RestaurantTable, TurnStatus } from '@/types/database';

type Service = (typeof QUEUE_SERVICES)[number]['value'];

const today = () => new Date().toISOString().slice(0, 10);

function serviceMeta(service: string) {
  return QUEUE_SERVICES.find((s) => s.value === service) ?? QUEUE_SERVICES[0];
}

function statusMeta(status: TurnStatus) {
  return TURN_STATUSES.find((s) => s.value === status) ?? TURN_STATUSES[0];
}

function formatTurn(counter: QueueCounter | undefined, turn: QueueTurn): string {
  const prefix = counter?.prefix ?? serviceMeta(turn.service).prefix;
  return `${prefix}${String(turn.turn_number).padStart(3, '0')}`;
}

export function QueuePage() {
  const { success, error: toastError, confirm } = useToast();
  const [date, setDate] = useState(today);
  const [serviceFilter, setServiceFilter] = useState<'all' | Service>('all');
  const [turns, setTurns] = useState<QueueTurn[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [counters, setCounters] = useState<QueueCounter[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [callingService, setCallingService] = useState<Service | null>(null);
  const [callTable, setCallTable] = useState<Record<Service, string>>({ mesa: '', barra: '', para_llevar: '' });

  const form = useForm<TurnForm>({
    resolver: zodResolver(turnSchema),
    defaultValues: { customer_name: '', people: 1, service: 'mesa' },
  });

  const loadTurns = useCallback(async () => {
    const start = `${date}T00:00:00`;
    const endDate = new Date(`${date}T00:00:00`);
    endDate.setDate(endDate.getDate() + 1);
    const { data, error } = await supabase
      .from('queue_turns')
      .select('*, table:restaurant_tables(id,number)')
      .gte('created_at', start)
      .lt('created_at', endDate.toISOString().slice(0, 19))
      .order('created_at', { ascending: true });
    if (error) throw error;
    setTurns((data as QueueTurn[] | null) ?? []);
  }, [date]);

  const loadRefs = useCallback(async () => {
    const [tablesRes, countersRes] = await Promise.all([
      supabase.from('restaurant_tables').select('*').order('number'),
      supabase.from('queue_counters').select('*'),
    ]);
    if (tablesRes.error) throw tablesRes.error;
    if (countersRes.error) throw countersRes.error;
    setTables((tablesRes.data as RestaurantTable[] | null) ?? []);
    setCounters((countersRes.data as QueueCounter[] | null) ?? []);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadTurns(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [loadRefs, loadTurns, toastError]);

  useEffect(() => { void refresh(); }, [refresh]);
  useRealtime({ table: 'queue_turns', onChange: () => { void loadTurns(); } });
  useRealtime({ table: 'restaurant_tables', onChange: () => { void loadRefs(); } });

  const visibleTurns = useMemo(
    () => turns.filter((t) => serviceFilter === 'all' || t.service === serviceFilter),
    [turns, serviceFilter],
  );

  const byStatus = useMemo(() => ({
    waiting: visibleTurns.filter((t) => t.status === 'waiting'),
    called: visibleTurns.filter((t) => t.status === 'called'),
    attending: visibleTurns.filter((t) => t.status === 'attending'),
    history: visibleTurns.filter((t) => ['attended', 'cancelled', 'absent'].includes(t.status)).sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }), [visibleTurns]);

  const availableTables = useMemo(() => tables.filter((t) => t.status === 'available'), [tables]);
  const counterByService = useCallback((service: string) => counters.find((c) => c.service === service), [counters]);

  const createTurn = form.handleSubmit(async (values) => {
    setCreating(true);
    try {
      const { error } = await supabase.rpc('next_turn', {
        p_service: values.service,
        p_customer_name: values.customer_name?.trim() || null,
        p_people: values.people,
      });
      if (error) throw error;
      success('Turno registrado correctamente.');
      form.reset({ customer_name: '', people: 1, service: values.service });
      await loadTurns();
      await loadRefs();
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  });

  const callNext = async (service: Service) => {
    setCallingService(service);
    try {
      const tableId = callTable[service] || null;
      const { error } = await supabase.rpc('call_next_turn', { p_service: service, p_table_id: tableId });
      if (error) throw error;
      success(`Siguiente turno de ${serviceMeta(service).label.toLowerCase()} llamado.`);
      await Promise.all([loadTurns(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setCallingService(null);
    }
  };

  const updateTurn = async (turn: QueueTurn, patch: Partial<Pick<QueueTurn, 'status' | 'table_id' | 'called_at' | 'attended_at'>>, confirmMsg?: { title: string; description: string }) => {
    try {
      if (confirmMsg) {
        const ok = await confirm({ ...confirmMsg, confirmLabel: 'Confirmar', destructive: true });
        if (!ok) return;
      }
      const { error } = await supabase.from('queue_turns').update(patch).eq('id', turn.id);
      if (error) throw error;
      await Promise.all([loadTurns(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    }
  };

  const recall = async (turn: QueueTurn) => {
    await updateTurn(turn, { status: 'called', called_at: new Date().toISOString() });
    success('Turno vuelto a llamar.');
  };

  const startAttending = async (turn: QueueTurn) => { await updateTurn(turn, { status: 'attending' }); success('Turno en atención.'); };
  const markAttended = async (turn: QueueTurn) => { await updateTurn(turn, { status: 'attended', attended_at: new Date().toISOString() }); success('Turno marcado como atendido.'); };
  const pauseTurn = async (turn: QueueTurn) => { await updateTurn(turn, { status: 'waiting' }); success('Turno devuelto a espera.'); };
  const markAbsent = async (turn: QueueTurn) => { await updateTurn(turn, { status: 'absent' }, { title: 'Marcar ausente', description: `¿Marcar el turno ${formatTurn(counterByService(turn.service), turn)} como ausente?` }); success('Turno marcado como ausente.'); };
  const cancelTurn = async (turn: QueueTurn) => { await updateTurn(turn, { status: 'cancelled' }, { title: 'Cancelar turno', description: `¿Cancelar el turno ${formatTurn(counterByService(turn.service), turn)}?` }); success('Turno cancelado.'); };
  const assignTable = async (turn: QueueTurn, tableId: string) => { await updateTurn(turn, { table_id: tableId || null }); success(tableId ? 'Mesa asignada.' : 'Mesa desasignada.'); };

  const TurnCard = ({ turn }: { turn: QueueTurn }) => {
    const meta = statusMeta(turn.status);
    const label = formatTurn(counterByService(turn.service), turn);
    return (
      <div className="rounded-xl border border-ink-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-ink-900">{label}</span>
              <Badge color={meta.color}>{meta.label}</Badge>
            </div>
            <p className="mt-1 text-sm text-ink-600">{turn.customer_name || 'Cliente sin nombre'} · {turn.people} pers. · {serviceMeta(turn.service).label}</p>
            <p className="mt-0.5 text-xs text-ink-400">Creado {formatTime(turn.created_at)}{turn.table ? ` · Mesa ${turn.table.number}` : ''}</p>
          </div>
        </div>
        <div className="mt-3">
          <Select value={turn.table_id ?? ''} onChange={(e) => void assignTable(turn, e.target.value)} aria-label="Asignar mesa">
            <option value="">Sin mesa</option>
            {tables.map((t) => <option key={t.id} value={t.id}>Mesa {t.number} · {t.status === 'available' ? 'Disponible' : t.status}</option>)}
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {turn.status === 'waiting' && <Button size="sm" variant="secondary" icon={<Volume2 className="h-4 w-4" />} onClick={() => void recall(turn)}>Llamar</Button>}
          {turn.status === 'called' && <>
            <Button size="sm" variant="secondary" icon={<BellRing className="h-4 w-4" />} onClick={() => void recall(turn)}>Volver a llamar</Button>
            <Button size="sm" variant="secondary" icon={<Play className="h-4 w-4" />} onClick={() => void startAttending(turn)}>Iniciar atención</Button>
            <Button size="sm" variant="secondary" icon={<Pause className="h-4 w-4" />} onClick={() => void pauseTurn(turn)}>Pausar</Button>
          </>}
          {turn.status === 'attending' && <Button size="sm" variant="secondary" icon={<UserCheck className="h-4 w-4" />} onClick={() => void markAttended(turn)}>Marcar atendido</Button>}
          {!['attended', 'cancelled', 'absent'].includes(turn.status) && <>
            <Button size="sm" variant="secondary" icon={<UserX className="h-4 w-4" />} onClick={() => void markAbsent(turn)}>Ausente</Button>
            <Button size="sm" variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => void cancelTurn(turn)}>Cancelar</Button>
          </>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cola y turnos"
        description="Registra turnos, llama clientes y controla la atención por servicio."
        actions={
          <>
            <Button variant="secondary" icon={<ExternalLink className="h-4 w-4" />} onClick={() => window.open('/queue-display', '_blank', 'noopener,noreferrer')}>Pantalla pública</Button>
            <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()}>Actualizar</Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[360px,1fr]">
        <Card>
          <CardHeader title="Registrar turno" subtitle="Asigna el siguiente número por servicio" />
          <CardContent>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void createTurn(); }}>
              <Field label="Servicio" required error={form.formState.errors.service?.message}>
                <Select {...form.register('service')}>
                  {QUEUE_SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Nombre del cliente" error={form.formState.errors.customer_name?.message}>
                <Input placeholder="Opcional" {...form.register('customer_name')} />
              </Field>
              <Field label="Personas" required error={form.formState.errors.people?.message}>
                <Input type="number" min={1} max={50} {...form.register('people')} />
              </Field>
              <Button type="submit" loading={creating} icon={<Plus className="h-4 w-4" />} className="w-full">Registrar turno</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Llamar siguiente" subtitle="Llama al próximo turno en espera por servicio" />
          <CardContent className="grid gap-4 md:grid-cols-3">
            {QUEUE_SERVICES.map((service) => {
              const waitingCount = turns.filter((t) => t.service === service.value && t.status === 'waiting').length;
              return (
                <div key={service.value} className="rounded-xl border border-ink-200 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-ink-900">{service.label}</p>
                      <p className="text-xs text-ink-500">{waitingCount} en espera</p>
                    </div>
                    <Badge color={waitingCount > 0 ? 'amber' : 'slate'}>{service.prefix}</Badge>
                  </div>
                  <Field label="Mesa (opcional)">
                    <Select value={callTable[service.value]} onChange={(e) => setCallTable((prev) => ({ ...prev, [service.value]: e.target.value }))}>
                      <option value="">Sin mesa / mostrador</option>
                      {availableTables.map((t) => <option key={t.id} value={t.id}>Mesa {t.number}</option>)}
                    </Select>
                  </Field>
                  <Button className="mt-3 w-full" icon={<Megaphone className="h-4 w-4" />} loading={callingService === service.value} disabled={waitingCount === 0} onClick={() => void callNext(service.value)}>
                    Llamar siguiente
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="grid gap-3 sm:grid-cols-2 sm:max-w-xl">
            <Field label="Fecha"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Servicio">
              <Select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value as 'all' | Service)}>
                <option value="all">Todos</option>
                {QUEUE_SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="text-sm text-ink-500">{visibleTurns.length} turno(s) visibles</div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="card py-12 text-center text-sm text-ink-500">Cargando turnos…</div>
      ) : (
        <div className="grid gap-6 2xl:grid-cols-4">
          {([
            ['waiting', 'En espera', 'amber'],
            ['called', 'Llamados', 'sky'],
            ['attending', 'Atendiendo', 'violet'],
            ['history', 'Historial del día', 'slate'],
          ] as const).map(([key, title, color]) => {
            const items = byStatus[key];
            return (
              <Card key={key} className="min-h-[280px]">
                <CardHeader title={title} action={<Badge color={color}>{items.length}</Badge>} />
                <CardContent className="space-y-3">
                  {items.length === 0 ? (
                    <EmptyState title="Sin turnos" description={key === 'history' ? 'No hay turnos finalizados hoy.' : 'No hay turnos en esta columna.'} />
                  ) : items.map((turn) => <TurnCard key={turn.id} turn={turn} />)}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
