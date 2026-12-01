import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CreditCard, Mail, MapPin, Pencil, Phone, Plus, Trash2, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { formatCurrency, formatDateTime, getErrorMessage, initials } from '@/lib/utils';
import { ORDER_STATUSES } from '@/lib/constants';
import { customerSchema, type CustomerForm } from '@/schemas';
import type { Customer, Order } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/Feedback';

export function CustomersPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [detailOrders, setDetailOrders] = useState<Order[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<CustomerForm>({
    resolver: zodResolver(customerSchema),
    defaultValues: { first_name: '', last_name: '', document: '', phone: '', email: '', address: '' },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('customers').select('*').order('last_name');
      if (error) throw error;
      setCustomers((data ?? []) as Customer[]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtime({ table: 'customers', onChange: () => { void load(); } });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter((customer) => {
      const fullName = `${customer.first_name} ${customer.last_name}`.toLowerCase();
      return (
        fullName.includes(term) ||
        (customer.document ?? '').toLowerCase().includes(term) ||
        (customer.phone ?? '').toLowerCase().includes(term)
      );
    });
  }, [customers, search]);

  const openCreate = () => {
    setEditing(null);
    reset({ first_name: '', last_name: '', document: '', phone: '', email: '', address: '' });
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    reset({
      first_name: customer.first_name,
      last_name: customer.last_name,
      document: customer.document ?? '',
      phone: customer.phone ?? '',
      email: customer.email ?? '',
      address: customer.address ?? '',
    });
    setModalOpen(true);
  };

  const openDetail = async (customer: Customer) => {
    setDetailCustomer(customer);
    setDetailOrders([]);
    setDetailLoading(true);
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, status, total, created_at')
        .eq('customer_id', customer.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setDetailOrders((data ?? []) as Order[]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const onSubmit = async (data: CustomerForm) => {
    setSaving(true);
    try {
      const payload = {
        first_name: data.first_name.trim(),
        last_name: data.last_name.trim(),
        document: data.document?.trim() || null,
        phone: data.phone?.trim() || null,
        email: data.email?.trim() || null,
        address: data.address?.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('customers').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Cliente actualizado correctamente');
      } else {
        const { error } = await supabase.from('customers').insert(payload);
        if (error) throw error;
        toast.success('Cliente creado correctamente');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (customer: Customer) => {
    const confirmed = await toast.confirm({
      title: `¿Eliminar a ${customer.first_name} ${customer.last_name}?`,
      description: 'Su historial de pedidos se conservará, pero quedará sin cliente asociado.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase.from('customers').delete().eq('id', customer.id);
      if (error) throw error;
      toast.success('Cliente eliminado');
      if (detailCustomer?.id === customer.id) setDetailCustomer(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const totalSpent = detailOrders.reduce((sum, order) => sum + Number(order.total), 0);

  const columns: Column<Customer>[] = [
    {
      key: 'customer',
      header: 'Cliente',
      render: (customer) => (
        <button
          type="button"
          onClick={() => void openDetail(customer)}
          className="group flex items-center gap-3 text-left"
          title="Ver ficha e historial del cliente"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-600">
            {initials(`${customer.first_name} ${customer.last_name}`)}
          </span>
          <span className="min-w-0">
            <span className="block font-semibold text-ink-900 group-hover:text-brand-600">
              {customer.first_name} {customer.last_name}
            </span>
            <span className="block truncate text-xs text-ink-500">{customer.email ?? 'Sin correo'}</span>
          </span>
        </button>
      ),
    },
    {
      key: 'document',
      header: 'Documento',
      hideOnMobile: true,
      render: (customer) => <span className="text-sm text-ink-600">{customer.document ?? '—'}</span>,
    },
    {
      key: 'phone',
      header: 'Teléfono',
      render: (customer) => <span className="text-sm text-ink-600">{customer.phone ?? '—'}</span>,
    },
    {
      key: 'address',
      header: 'Dirección',
      hideOnMobile: true,
      render: (customer) => <p className="max-w-xs truncate text-sm text-ink-600">{customer.address ?? '—'}</p>,
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'text-right',
      render: (customer) => (
        <div className="flex items-center justify-end gap-1">
          <button type="button" className="btn-ghost btn-sm btn-icon" title="Editar" onClick={() => openEdit(customer)}>
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" className="btn-ghost btn-sm btn-icon text-rose-600" title="Eliminar" onClick={() => void remove(customer)}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Clientes"
        description="Registra a tus clientes y consulta su historial de consumo."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nuevo cliente</Button>}
      />

      <DataTable
        data={filtered}
        columns={columns}
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nombre, documento o teléfono…"
        rowKey={(customer) => customer.id}
        emptyTitle={search ? 'Sin resultados' : 'No hay clientes'}
        emptyDescription={search ? 'Prueba con otro nombre, documento o teléfono.' : 'Registra el primer cliente para empezar.'}
        toolbar={<span className="text-xs font-medium text-ink-500">{filtered.length} de {customers.length}</span>}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        description={editing ? 'Actualiza los datos de contacto del cliente.' : 'Registra los datos del nuevo cliente.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" form="customer-form" loading={saving}>
              {editing ? 'Guardar cambios' : 'Crear cliente'}
            </Button>
          </>
        }
      >
        <form id="customer-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombres" required error={errors.first_name?.message}>
              <Input placeholder="Ej. Laura" {...register('first_name')} />
            </Field>
            <Field label="Apellidos" required error={errors.last_name?.message}>
              <Input placeholder="Ej. Gómez Ruiz" {...register('last_name')} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Documento" error={errors.document?.message} hint="Opcional">
              <Input placeholder="DNI, NIE o pasaporte" {...register('document')} />
            </Field>
            <Field label="Teléfono" error={errors.phone?.message}>
              <Input type="tel" placeholder="+34 600 000 000" {...register('phone')} />
            </Field>
          </div>
          <Field label="Correo electrónico" error={errors.email?.message}>
            <Input type="email" placeholder="cliente@correo.com" {...register('email')} />
          </Field>
          <Field label="Dirección" error={errors.address?.message}>
            <Textarea rows={2} placeholder="Calle, número, ciudad" {...register('address')} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={detailCustomer !== null}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer ? `${detailCustomer.first_name} ${detailCustomer.last_name}` : 'Cliente'}
        description="Ficha del cliente e historial de pedidos."
        size="lg"
        footer={<Button variant="secondary" onClick={() => setDetailCustomer(null)}>Cerrar</Button>}
      >
        {detailCustomer && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-600">
                {initials(`${detailCustomer.first_name} ${detailCustomer.last_name}`)}
              </span>
              <div className="space-y-1 text-sm text-ink-600">
                {detailCustomer.document && (
                  <p className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-ink-400" />{detailCustomer.document}</p>
                )}
                <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-ink-400" />{detailCustomer.phone ?? 'Sin teléfono'}</p>
                <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-ink-400" />{detailCustomer.email ?? 'Sin correo'}</p>
                <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-ink-400" />{detailCustomer.address ?? 'Sin dirección'}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Frecuencia de visitas</p>
                <p className="mt-1 text-2xl font-bold text-ink-900">{detailOrders.length}</p>
                <p className="text-xs text-ink-500">pedidos registrados</p>
              </div>
              <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Importe total</p>
                <p className="mt-1 text-2xl font-bold text-ink-900">{formatCurrency(totalSpent)}</p>
                <p className="text-xs text-ink-500">consumo acumulado</p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-ink-900">Historial de pedidos</h4>
              {detailLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
                </div>
              ) : detailOrders.length === 0 ? (
                <div className="flex flex-col items-center rounded-xl border border-dashed border-ink-300 py-8 text-center">
                  <UserRound className="h-7 w-7 text-ink-400" />
                  <p className="mt-2 text-sm font-medium text-ink-700">Sin pedidos registrados</p>
                  <p className="text-xs text-ink-500">Este cliente todavía no ha realizado pedidos.</p>
                </div>
              ) : (
                <div className="table-wrap rounded-xl border border-ink-200">
                  <table className="table min-w-[480px]">
                    <thead>
                      <tr>
                        <th>Pedido</th>
                        <th>Fecha</th>
                        <th>Estado</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailOrders.map((order) => {
                        const meta = ORDER_STATUSES.find((status) => status.value === order.status);
                        return (
                          <tr key={order.id}>
                            <td className="font-semibold text-ink-900">#{order.order_number}</td>
                            <td className="text-sm text-ink-600">{formatDateTime(order.created_at)}</td>
                            <td><Badge color={meta?.color}>{meta?.label ?? order.status}</Badge></td>
                            <td className="text-right text-sm font-semibold text-ink-800">{formatCurrency(order.total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
