import { useCallback, useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarDays, CheckCircle2, Clock3, Pencil, Play, Plus, RefreshCw, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, PageHeader } from '@/components/ui/Feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { RESERVATION_STATUSES } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { cn, formatDateTime, getErrorMessage, toLocalDateTimeInput } from '@/lib/utils';
import { reservationSchema, type ReservationForm } from '@/schemas';
import type { Customer, Reservation, ReservationStatus, RestaurantTable } from '@/types/database';

const today = () => new Date().toISOString().slice(0, 10);

function statusMeta(status: ReservationStatus) {
  return RESERVATION_STATUSES.find((s) => s.value === status) ?? RESERVATION_STATUSES[0];
}

function toIsoFromLocal(value: string): string {
  return new Date(value).toISOString();
}

function toLocalInput(iso: string): string {
  return toLocalDateTimeInput(new Date(iso));
}

function overlapsTwoHours(a: string, b: string): boolean {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) < 2 * 60 * 60 * 1000;
}

const defaultValues = (): ReservationForm => ({
  customer_id: null,
  people: 2,
  reserved_at: toLocalDateTimeInput(new Date()),
  table_id: null,
  notes: '',
  status: 'confirmed',
});

export function ReservationsPage() {
  const { success, error: toastError, confirm } = useToast();
  const [date, setDate] = useState(today);
  const [statusFilter, setStatusFilter] = useState<'all' | ReservationStatus>('all');
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Reservation | null>(null);
  const [saving, setSaving] = useState(false);

  const form = useForm<ReservationForm>({
    resolver: zodResolver(reservationSchema),
    defaultValues: defaultValues(),
  });

  const loadReservations = useCallback(async () => {
    const start = `${date}T00:00:00`;
    const endDate = new Date(`${date}T00:00:00`);
    endDate.setDate(endDate.getDate() + 1);
    const end = endDate.toISOString().slice(0, 19);
    const { data, error } = await supabase
      .from('reservations')
      .select('*, customer:customers(*), table:restaurant_tables(id,number)')
      .gte('reserved_at', start)
      .lt('reserved_at', end)
      .order('reserved_at', { ascending: true });
    if (error) throw error;
    setReservations((data as Reservation[] | null) ?? []);
  }, [date]);

  const loadRefs = useCallback(async () => {
    const [customersRes, tablesRes] = await Promise.all([
      supabase.from('customers').select('*').order('first_name'),
      supabase.from('restaurant_tables').select('*').order('number'),
    ]);
    if (customersRes.error) throw customersRes.error;
    if (tablesRes.error) throw tablesRes.error;
    setCustomers((customersRes.data as Customer[] | null) ?? []);
    setTables((tablesRes.data as RestaurantTable[] | null) ?? []);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadReservations(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [loadRefs, loadReservations, toastError]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtime({ table: 'reservations', onChange: () => { void loadReservations(); } });
  useRealtime({ table: 'restaurant_tables', onChange: () => { void loadRefs(); } });

  const filtered = useMemo(
    () => reservations.filter((r) => statusFilter === 'all' || r.status === statusFilter),
    [reservations, statusFilter],
  );

  const openCreate = () => {
    setEditing(null);
    form.reset({
      ...defaultValues(),
      reserved_at: toLocalDateTimeInput(new Date(`${date}T12:00:00`)),
      status: 'confirmed',
    });
    setModalOpen(true);
  };

  const openEdit = (reservation: Reservation) => {
    setEditing(reservation);
    form.reset({
      customer_id: reservation.customer_id,
      people: reservation.people,
      reserved_at: toLocalInput(reservation.reserved_at),
      table_id: reservation.table_id,
      notes: reservation.notes ?? '',
      status: reservation.status,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
  };

  const checkLocalConflict = (tableId: string | null, reservedAtIso: string, ignoreId?: string): boolean => {
    if (!tableId) return false;
    return reservations.some(
      (r) =>
        r.id !== ignoreId &&
        r.table_id === tableId &&
        !['cancelled', 'finished'].includes(r.status) &&
        overlapsTwoHours(r.reserved_at, reservedAtIso),
    );
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const reservedAtIso = toIsoFromLocal(values.reserved_at);
      const payload = {
        customer_id: values.customer_id || null,
        people: values.people,
        reserved_at: reservedAtIso,
        table_id: values.table_id || null,
        notes: values.notes?.trim() || null,
        status: values.status,
      };

      if (editing) {
        const changedTimeOrTable = editing.table_id !== payload.table_id || editing.reserved_at !== payload.reserved_at;
        if (changedTimeOrTable && checkLocalConflict(payload.table_id, reservedAtIso, editing.id)) {
          throw new Error('La mesa ya tiene una reserva en ese horario (margen de 2 horas).');
        }
        const { error } = await supabase.from('reservations').update(payload).eq('id', editing.id);
        if (error) throw error;
        success('Reserva actualizada correctamente.');
      } else {
        const { error } = await supabase.rpc('create_reservation', {
          p_customer_id: payload.customer_id,
          p_people: payload.people,
          p_reserved_at: payload.reserved_at,
          p_table_id: payload.table_id,
          p_notes: payload.notes,
        });
        if (error) throw error;
        success('Reserva creada correctamente.');
      }

      setModalOpen(false);
      setEditing(null);
      await loadReservations();
      await loadRefs();
    } catch (err) {
      toastError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  });

  const updateStatus = async (reservation: Reservation, status: ReservationStatus) => {
    try {
      if (status === 'cancelled') {
        const ok = await confirm({
          title: 'Cancelar reserva',
          description: `¿Deseas cancelar la reserva${reservation.customer ? ` de ${reservation.customer.first_name} ${reservation.customer.last_name}` : ''}?`,
          confirmLabel: 'Cancelar reserva',
          destructive: true,
        });
        if (!ok) return;
      }

      if (status === 'in_progress') {
        const { error } = await supabase.from('reservations').update({ status: 'in_progress' }).eq('id', reservation.id);
        if (error) throw error;
        if (reservation.table_id) {
          const { error: tableError } = await supabase.from('restaurant_tables').update({ status: 'occupied' }).eq('id', reservation.table_id);
          if (tableError) throw tableError;
        }
        success('Reserva marcada en atención.');
      } else {
        const { error } = await supabase.from('reservations').update({ status }).eq('id', reservation.id);
        if (error) throw error;
        if (status === 'finished' && reservation.table_id) {
          await supabase.from('restaurant_tables').update({ status: 'cleaning' }).eq('id', reservation.table_id);
        }
        if (status === 'cancelled' && reservation.table_id) {
          await supabase.from('restaurant_tables').update({ status: 'available' }).eq('id', reservation.table_id);
        }
        success('Estado de reserva actualizado.');
      }
      await Promise.all([loadReservations(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    }
  };

  const assignTable = async (reservation: Reservation, tableId: string) => {
    try {
      const nextTableId = tableId || null;
      if (checkLocalConflict(nextTableId, reservation.reserved_at, reservation.id)) {
        throw new Error('La mesa ya tiene una reserva en ese horario (margen de 2 horas).');
      }
      const { error } = await supabase.from('reservations').update({ table_id: nextTableId }).eq('id', reservation.id);
      if (error) throw error;
      success(nextTableId ? 'Mesa asignada correctamente.' : 'Mesa desasignada.');
      await Promise.all([loadReservations(), loadRefs()]);
    } catch (err) {
      toastError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reservas"
        description="Gestiona reservas por fecha, asigna mesas y controla su estado en tiempo real."
        actions={
          <>
            <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()}>Actualizar</Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nueva reserva</Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Fecha">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Estado">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ReservationStatus)}>
                <option value="all">Todos</option>
                {RESERVATION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="text-sm text-ink-500">{filtered.length} reserva(s) para la fecha seleccionada</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Agenda del día" subtitle={new Date(`${date}T00:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />
        <CardContent>
          {loading ? (
            <div className="py-12 text-center text-sm text-ink-500">Cargando reservas…</div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<CalendarDays className="h-6 w-6" />} title="No hay reservas" description="No se encontraron reservas para la fecha y filtros seleccionados." action={<Button onClick={openCreate} icon={<Plus className="h-4 w-4" />}>Crear reserva</Button>} />
          ) : (
            <div className="space-y-3">
              {filtered.map((reservation) => {
                const meta = statusMeta(reservation.status);
                return (
                  <div key={reservation.id} className="rounded-xl border border-ink-200 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                            <Clock3 className="h-4 w-4 text-brand-600" />
                            {formatDateTime(reservation.reserved_at)}
                          </span>
                          <Badge color={meta.color}>{meta.label}</Badge>
                        </div>
                        <div className="text-sm text-ink-700">
                          <span className="font-medium">{reservation.customer ? `${reservation.customer.first_name} ${reservation.customer.last_name}` : 'Cliente sin registrar'}</span>
                          <span className="text-ink-400"> · </span>
                          <span>{reservation.people} persona(s)</span>
                          <span className="text-ink-400"> · </span>
                          <span>{reservation.table ? `Mesa ${reservation.table.number}` : 'Sin mesa asignada'}</span>
                        </div>
                        {reservation.notes && <p className="text-sm text-ink-500">{reservation.notes}</p>}
                        <div className="max-w-xs">
                          <Select value={reservation.table_id ?? ''} onChange={(e) => void assignTable(reservation, e.target.value)} aria-label="Asignar mesa">
                            <option value="">Sin mesa</option>
                            {tables.map((table) => (
                              <option key={table.id} value={table.id}>Mesa {table.number} · {table.capacity} pers. · {table.location}</option>
                            ))}
                          </Select>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => openEdit(reservation)}>Editar</Button>
                        {reservation.status !== 'confirmed' && reservation.status !== 'cancelled' && reservation.status !== 'finished' && (
                          <Button variant="secondary" size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => void updateStatus(reservation, 'confirmed')}>Confirmar</Button>
                        )}
                        {reservation.status !== 'in_progress' && reservation.status !== 'cancelled' && reservation.status !== 'finished' && (
                          <Button variant="secondary" size="sm" icon={<Play className="h-4 w-4" />} onClick={() => void updateStatus(reservation, 'in_progress')}>En atención</Button>
                        )}
                        {reservation.status !== 'finished' && reservation.status !== 'cancelled' && (
                          <Button variant="secondary" size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => void updateStatus(reservation, 'finished')}>Finalizar</Button>
                        )}
                        {reservation.status !== 'cancelled' && (
                          <Button variant="danger" size="sm" icon={<XCircle className="h-4 w-4" />} onClick={() => void updateStatus(reservation, 'cancelled')}>Cancelar</Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Editar reserva' : 'Nueva reserva'}
        description={editing ? 'Actualiza los datos de la reserva.' : 'Crea una reserva. La disponibilidad de mesa se valida con margen de 2 horas.'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
            <Button onClick={() => void onSubmit()} loading={saving}>{editing ? 'Guardar cambios' : 'Crear reserva'}</Button>
          </>
        }
      >
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void onSubmit(); }}>
          <Field label="Cliente" error={form.formState.errors.customer_id?.message}>
            <Select {...form.register('customer_id')} onChange={(e) => form.setValue('customer_id', e.target.value || null, { shouldValidate: true })}>
              <option value="">Sin cliente registrado</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
            </Select>
          </Field>
          <Field label="Personas" required error={form.formState.errors.people?.message}>
            <Input type="number" min={1} max={50} {...form.register('people')} />
          </Field>
          <Field label="Fecha y hora" required error={form.formState.errors.reserved_at?.message}>
            <Input type="datetime-local" {...form.register('reserved_at')} />
          </Field>
          <Field label="Mesa" error={form.formState.errors.table_id?.message}>
            <Select {...form.register('table_id')} onChange={(e) => form.setValue('table_id', e.target.value || null, { shouldValidate: true })}>
              <option value="">Sin mesa</option>
              {tables.map((table) => <option key={table.id} value={table.id}>Mesa {table.number} · {table.capacity} pers.</option>)}
            </Select>
          </Field>
          <Field label="Estado" required error={form.formState.errors.status?.message} className={cn(!editing && 'sm:col-span-2')}>
            <Select {...form.register('status')} disabled={!editing}>
              {RESERVATION_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
            {!editing && <span className="mt-1 block text-xs text-ink-400">Las nuevas reservas se crean como confirmadas.</span>}
          </Field>
          <Field label="Notas" error={form.formState.errors.notes?.message} className="sm:col-span-2">
            <Textarea rows={3} placeholder="Alergias, ocasión especial, comentarios…" {...form.register('notes')} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
