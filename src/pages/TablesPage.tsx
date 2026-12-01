import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle, ClipboardList, DoorOpen, MapPin, Pencil, Plus, RefreshCw,
  Trash2, UserCog, Users, UtensilsCrossed,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { cn, formatCurrency, getErrorMessage } from '@/lib/utils';
import { ORDER_STATUSES, TABLE_STATUSES } from '@/lib/constants';
import { tableSchema, type TableForm } from '@/schemas';
import type { OrderStatus, RestaurantTable, TableStatus } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

interface CurrentOrder {
  id: string;
  order_number: number;
  status: OrderStatus;
  total: number;
}

interface TableRow extends RestaurantTable {
  current_order: CurrentOrder | null;
}

interface WaiterOption {
  id: string;
  full_name: string;
}

type StatusFilter = 'all' | TableStatus;

const ACCENTS: Record<TableStatus, string> = {
  available: 'border-l-emerald-500',
  occupied: 'border-l-rose-500',
  reserved: 'border-l-amber-500',
  cleaning: 'border-l-sky-500',
};

const ICON_BG: Record<TableStatus, string> = {
  available: 'bg-emerald-50 text-emerald-700',
  occupied: 'bg-rose-50 text-rose-700',
  reserved: 'bg-amber-50 text-amber-700',
  cleaning: 'bg-sky-50 text-sky-700',
};

const tableMeta = (status: TableStatus) => TABLE_STATUSES.find((item) => item.value === status) ?? TABLE_STATUSES[0];
const orderMeta = (status: OrderStatus) => ORDER_STATUSES.find((item) => item.value === status) ?? { value: status, label: status, color: 'slate' };

export function TablesPage() {
  const toast = useToast();
  const [tables, setTables] = useState<TableRow[]>([]);
  const [waiters, setWaiters] = useState<WaiterOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TableRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [waiterTarget, setWaiterTarget] = useState<TableRow | null>(null);
  const [waiterId, setWaiterId] = useState('');
  const [waiterSaving, setWaiterSaving] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<TableForm>({
    resolver: zodResolver(tableSchema),
    defaultValues: { number: undefined, capacity: 2, location: '', status: 'available', waiter_id: null },
  });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tablesRes, waitersRes] = await Promise.all([
        supabase.from('restaurant_tables').select('*, waiter:profiles(id, full_name)').order('number'),
        supabase
          .from('profiles')
          .select('id, full_name')
          .in('role', ['waiter', 'admin', 'supervisor'])
          .eq('active', true)
          .order('full_name'),
      ]);
      if (tablesRes.error) throw tablesRes.error;
      if (waitersRes.error) throw waitersRes.error;

      const rows = (tablesRes.data ?? []) as TableRow[];
      const orderIds = rows
        .map((row) => row.current_order_id)
        .filter((id): id is string => Boolean(id));
      const ordersById = new Map<string, CurrentOrder>();
      if (orderIds.length > 0) {
        const ordersRes = await supabase.from('orders').select('id, order_number, status, total').in('id', orderIds);
        if (ordersRes.error) throw ordersRes.error;
        (ordersRes.data ?? []).forEach((order) => {
          const current = order as CurrentOrder;
          ordersById.set(current.id, current);
        });
      }

      setTables(rows.map((row) => ({
        ...row,
        current_order: row.current_order_id ? ordersById.get(row.current_order_id) ?? null : null,
      })));
      setWaiters((waitersRes.data ?? []) as WaiterOption[]);
    } catch (err) {
      const message = getErrorMessage(err);
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeTables(['restaurant_tables', 'orders'], load);

  const locations = useMemo(
    () => [...new Set(tables.map((table) => table.location))].sort((a, b) => a.localeCompare(b)),
    [tables],
  );

  const filtered = useMemo(() => {
    const term = search.trim();
    return tables.filter((table) => {
      const matchesStatus = statusFilter === 'all' || table.status === statusFilter;
      const matchesLocation = locationFilter === 'all' || table.location === locationFilter;
      const matchesNumber = !term || String(table.number).includes(term);
      return matchesStatus && matchesLocation && matchesNumber;
    });
  }, [tables, search, statusFilter, locationFilter]);

  const openCreate = () => {
    setEditing(null);
    reset({ number: undefined, capacity: 2, location: '', status: 'available', waiter_id: null });
    setModalOpen(true);
  };

  const openEdit = (table: TableRow) => {
    setEditing(table);
    reset({
      number: table.number,
      capacity: table.capacity,
      location: table.location,
      status: table.status,
      waiter_id: table.waiter_id,
    });
    setModalOpen(true);
  };

  const onSubmit = async (data: TableForm) => {
    setSaving(true);
    try {
      const payload = {
        number: data.number,
        capacity: data.capacity,
        location: data.location.trim(),
        status: data.status,
        waiter_id: data.waiter_id || null,
      };
      if (editing) {
        const { error } = await supabase.from('restaurant_tables').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Mesa actualizada correctamente');
      } else {
        const { error } = await supabase.from('restaurant_tables').insert(payload);
        if (error) throw error;
        toast.success('Mesa creada correctamente');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (table: TableRow, status: TableStatus) => {
    if (status === table.status) return;
    try {
      const { error } = await supabase.from('restaurant_tables').update({ status }).eq('id', table.id);
      if (error) throw error;
      toast.success(`Mesa ${table.number}: ${tableMeta(status).label}`);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const openWaiter = (table: TableRow) => {
    setWaiterTarget(table);
    setWaiterId(table.waiter_id ?? '');
  };

  const saveWaiter = async () => {
    if (!waiterTarget) return;
    setWaiterSaving(true);
    try {
      const { error } = await supabase
        .from('restaurant_tables')
        .update({ waiter_id: waiterId || null })
        .eq('id', waiterTarget.id);
      if (error) throw error;
      toast.success(waiterId ? 'Mesero asignado correctamente' : 'Mesero quitado de la mesa');
      setWaiterTarget(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setWaiterSaving(false);
    }
  };

  const release = async (table: TableRow) => {
    const confirmed = await toast.confirm({
      title: `¿Liberar la mesa ${table.number}?`,
      description: 'Se eliminará el pedido actual y la asignación de mesero, y la mesa quedará disponible.',
      confirmLabel: 'Liberar mesa',
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase
        .from('restaurant_tables')
        .update({ status: 'available', current_order_id: null, waiter_id: null })
        .eq('id', table.id);
      if (error) throw error;
      toast.success(`Mesa ${table.number} liberada`);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const remove = async (table: TableRow) => {
    const confirmed = await toast.confirm({
      title: `¿Eliminar la mesa ${table.number}?`,
      description: 'Esta acción no se puede deshacer. Los pedidos asociados conservarán su histórico.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase.from('restaurant_tables').delete().eq('id', table.id);
      if (error) throw error;
      toast.success('Mesa eliminada');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Mesas"
        description="Visualiza la distribución del salón y gestiona su estado en tiempo real."
        actions={
          <>
            <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()} loading={loading}>
              Actualizar
            </Button>
            <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nueva mesa</Button>
          </>
        }
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            className="sm:max-w-xs"
            placeholder="Buscar por número de mesa…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Buscar mesa por número"
          />
          <Select
            className="w-auto"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            aria-label="Filtrar por estado"
          >
            <option value="all">Todos los estados</option>
            {TABLE_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </Select>
          <Select
            className="w-auto"
            value={locationFilter}
            onChange={(event) => setLocationFilter(event.target.value)}
            aria-label="Filtrar por ubicación"
          >
            <option value="all">Todas las ubicaciones</option>
            {locations.map((location) => (
              <option key={location} value={location}>{location}</option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {TABLE_STATUSES.map((status) => (
            <Badge key={status.value} color={status.color} dot>
              {status.label}: {tables.filter((table) => table.status === status.value).length}
            </Badge>
          ))}
          <span className="text-xs font-medium text-ink-500">{filtered.length} de {tables.length} mesas</span>
        </div>
      </div>

      {loading ? (
        <LoadingPage label="Cargando mesas…" />
      ) : loadError ? (
        <Card className="border-rose-200 bg-rose-50/60">
          <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <div>
              <h3 className="font-semibold text-ink-900">No se pudieron cargar las mesas</h3>
              <p className="mt-1 max-w-md text-sm text-ink-600">{loadError}</p>
            </div>
            <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>Reintentar</Button>
          </div>
        </Card>
      ) : tables.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="h-6 w-6" />}
          title="No hay mesas registradas"
          description="Crea la primera mesa para empezar a organizar el salón."
          action={<Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nueva mesa</Button>}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="h-6 w-6" />}
          title="Sin mesas para estos filtros"
          description="Cambia el estado, la ubicación o el número buscado."
          action={
            <Button
              variant="secondary"
              onClick={() => { setSearch(''); setStatusFilter('all'); setLocationFilter('all'); }}
            >
              Limpiar filtros
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((table) => {
            const meta = tableMeta(table.status);
            const currentOrder = table.current_order;
            const orderStatus = currentOrder ? orderMeta(currentOrder.status) : null;
            return (
              <Card key={table.id} className={cn('flex flex-col gap-4 border-l-4 p-5', ACCENTS[table.status])}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl text-lg font-bold', ICON_BG[table.status])}>
                      {table.number}
                    </span>
                    <div>
                      <p className="font-semibold text-ink-900">Mesa {table.number}</p>
                      <p className="flex items-center gap-1 text-xs text-ink-500">
                        <Users className="h-3.5 w-3.5" /> {table.capacity} personas
                      </p>
                    </div>
                  </div>
                  <Badge color={meta.color} dot>{meta.label}</Badge>
                </div>

                <div className="space-y-1.5 text-sm">
                  <p className="flex items-center gap-2 text-ink-600">
                    <MapPin className="h-4 w-4 text-ink-400" /> {table.location}
                  </p>
                  <p className="flex items-center gap-2 text-ink-600">
                    <UserCog className="h-4 w-4 text-ink-400" />
                    {table.waiter?.full_name ?? 'Sin mesero asignado'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-ink-600">
                    <ClipboardList className="h-4 w-4 text-ink-400" />
                    {currentOrder && orderStatus ? (
                      <>
                        <span className="font-medium text-ink-800">Pedido #{currentOrder.order_number}</span>
                        <Badge color={orderStatus.color}>{orderStatus.label}</Badge>
                        <span className="ml-auto text-sm font-semibold text-ink-800">{formatCurrency(currentOrder.total)}</span>
                      </>
                    ) : (
                      <span>Sin pedido activo</span>
                    )}
                  </div>
                </div>

                <div className="mt-auto space-y-2 border-t border-ink-100 pt-3">
                  <Select
                    className="py-1.5 text-xs"
                    value={table.status}
                    onChange={(event) => void changeStatus(table, event.target.value as TableStatus)}
                    aria-label={`Cambiar estado de la mesa ${table.number}`}
                  >
                    {TABLE_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>Estado: {status.label}</option>
                    ))}
                  </Select>
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button type="button" className="btn-ghost btn-sm btn-icon" title="Asignar o cambiar mesero" onClick={() => openWaiter(table)}>
                        <UserCog className="h-4 w-4" />
                      </button>
                      <button type="button" className="btn-ghost btn-sm btn-icon" title="Editar mesa" onClick={() => openEdit(table)}>
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" className="btn-ghost btn-sm btn-icon text-rose-600" title="Eliminar mesa" onClick={() => void remove(table)}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <Button variant="secondary" size="sm" icon={<DoorOpen className="h-4 w-4" />} onClick={() => void release(table)}>
                      Liberar
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar mesa ${editing.number}` : 'Nueva mesa'}
        description={editing ? 'Actualiza los datos y la asignación de la mesa.' : 'Registra una nueva mesa en el salón.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" form="table-form" loading={saving}>
              {editing ? 'Guardar cambios' : 'Crear mesa'}
            </Button>
          </>
        }
      >
        <form id="table-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Número de mesa" required error={errors.number?.message}>
              <Input type="number" min="1" step="1" placeholder="Ej. 12" {...register('number', { valueAsNumber: true })} />
            </Field>
            <Field label="Capacidad" required error={errors.capacity?.message}>
              <Input type="number" min="1" step="1" {...register('capacity', { valueAsNumber: true })} />
            </Field>
          </div>
          <Field label="Ubicación" required error={errors.location?.message} hint="Ej. Salón principal, Terraza, Barra.">
            <Input list="table-locations" placeholder="Ej. Terraza" {...register('location')} />
            <datalist id="table-locations">
              {locations.map((location) => <option key={location} value={location} />)}
            </datalist>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Estado" required error={errors.status?.message}>
              <Select {...register('status')}>
                {TABLE_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>{status.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Mesero asignado" error={errors.waiter_id?.message}>
              <Select {...register('waiter_id', { setValueAs: (value) => (value === '' ? null : value) })}>
                <option value="">Sin asignar</option>
                {waiters.map((waiter) => (
                  <option key={waiter.id} value={waiter.id}>{waiter.full_name}</option>
                ))}
              </Select>
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={waiterTarget !== null}
        onClose={() => setWaiterTarget(null)}
        title={waiterTarget ? `Mesero de la mesa ${waiterTarget.number}` : 'Asignar mesero'}
        description="Selecciona el mesero responsable de esta mesa."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setWaiterTarget(null)}>Cancelar</Button>
            <Button onClick={() => void saveWaiter()} loading={waiterSaving}>Guardar</Button>
          </>
        }
      >
        <Field label="Mesero">
          <Select value={waiterId} onChange={(event) => setWaiterId(event.target.value)}>
            <option value="">Sin asignar</option>
            {waiters.map((waiter) => (
              <option key={waiter.id} value={waiter.id}>{waiter.full_name}</option>
            ))}
          </Select>
        </Field>
      </Modal>
    </div>
  );
}
