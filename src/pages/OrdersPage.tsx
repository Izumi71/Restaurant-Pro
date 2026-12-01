import { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Clock, Eye, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { ORDER_STATUSES } from '@/lib/constants';
import { formatCurrency, formatDate, formatDateTime, getErrorMessage } from '@/lib/utils';
import { orderSchema, type OrderForm } from '@/schemas';
import type {
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
  Product,
  Profile,
  RestaurantTable,
} from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';

const orderResolver = zodResolver(orderSchema) as Resolver<OrderForm>;

function emptyOrderForm(): OrderForm {
  return {
    customer_id: null,
    table_id: null,
    notes: '',
    items: [{ product_id: '', quantity: 1, notes: '' }],
  };
}

function statusLabel(status: OrderStatus | null): string {
  if (!status) return 'Inicio';
  return ORDER_STATUSES.find((item) => item.value === status)?.label ?? status;
}

function statusColor(status: OrderStatus | null): string {
  if (!status) return 'slate';
  return ORDER_STATUSES.find((item) => item.value === status)?.color ?? 'slate';
}

export function OrdersPage() {
  const { user, profile, hasRole } = useAuth();
  const { success, error, confirm } = useToast();
  const isAdmin = hasRole('admin');

  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [waiters, setWaiters] = useState<Pick<Profile, 'id' | 'full_name'>[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [tableFilter, setTableFilter] = useState('all');
  const [waiterFilter, setWaiterFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [detailItems, setDetailItems] = useState<OrderItem[]>([]);
  const [detailHistory, setDetailHistory] = useState<OrderStatusHistory[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [formWaiterId, setFormWaiterId] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<OrderForm>({
    resolver: orderResolver,
    defaultValues: emptyOrderForm(),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const watchedItems = watch('items');

  const loadOrders = useCallback(async () => {
    const [ordersRes, tablesRes, customersRes, waitersRes, productsRes] = await Promise.all([
      supabase
        .from('orders')
        .select(
          '*, customer:customers(id, first_name, last_name), table:restaurant_tables!orders_table_id_fkey(id, number), waiter:profiles(id, full_name)',
        )
        .order('created_at', { ascending: false })
        .limit(300),
      supabase.from('restaurant_tables').select('*').order('number', { ascending: true }),
      supabase.from('customers').select('*').order('first_name', { ascending: true }).limit(500),
      supabase
        .from('profiles')
        .select('id, full_name')
        .in('role', ['waiter', 'supervisor', 'admin'])
        .eq('active', true)
        .order('full_name', { ascending: true }),
      supabase.from('products').select('*').order('name', { ascending: true }),
    ]);

    if (ordersRes.error) error(getErrorMessage(ordersRes.error));
    else setOrders((ordersRes.data as Order[] | null) ?? []);

    if (tablesRes.error) error(getErrorMessage(tablesRes.error));
    else setTables((tablesRes.data as RestaurantTable[] | null) ?? []);

    if (customersRes.error) error(getErrorMessage(customersRes.error));
    else setCustomers((customersRes.data as Customer[] | null) ?? []);

    if (waitersRes.error) error(getErrorMessage(waitersRes.error));
    else setWaiters((waitersRes.data as Pick<Profile, 'id' | 'full_name'>[] | null) ?? []);

    if (productsRes.error) error(getErrorMessage(productsRes.error));
    else setProducts((productsRes.data as Product[] | null) ?? []);

    setLoading(false);
  }, [error]);

  const loadDetail = useCallback(
    async (orderId: string) => {
      setDetailLoading(true);
      const [orderRes, itemsRes, historyRes] = await Promise.all([
        supabase
          .from('orders')
          .select(
            '*, customer:customers(id, first_name, last_name), table:restaurant_tables!orders_table_id_fkey(id, number), waiter:profiles(id, full_name)',
          )
          .eq('id', orderId)
          .maybeSingle(),
        supabase
          .from('order_items')
          .select('*, product:products(id, name, image_url)')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true }),
        supabase
          .from('order_status_history')
          .select('*, profile:profiles(id, full_name)')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true }),
      ]);

      if (orderRes.error) error(getErrorMessage(orderRes.error));
      else setDetailOrder((orderRes.data as Order | null) ?? null);

      if (itemsRes.error) error(getErrorMessage(itemsRes.error));
      else setDetailItems((itemsRes.data as OrderItem[] | null) ?? []);

      if (historyRes.error) error(getErrorMessage(historyRes.error));
      else setDetailHistory((historyRes.data as OrderStatusHistory[] | null) ?? []);

      setDetailLoading(false);
    },
    [error],
  );

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const reload = useCallback(() => {
    void loadOrders();
    if (detailId) void loadDetail(detailId);
  }, [loadOrders, loadDetail, detailId]);

  useRealtime({ table: 'orders', onChange: reload });
  useRealtime({ table: 'restaurant_tables', onChange: reload });
  useRealtime({ table: 'order_items', onChange: reload });

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const customerName = `${order.customer?.first_name ?? ''} ${order.customer?.last_name ?? ''}`.toLowerCase();
      const matchesSearch =
        !query ||
        String(order.order_number).includes(query) ||
        customerName.includes(query) ||
        String(order.table?.number ?? '').includes(query) ||
        (order.waiter?.full_name ?? '').toLowerCase().includes(query);

      const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
      const matchesTable = tableFilter === 'all' || order.table_id === tableFilter;
      const matchesWaiter = waiterFilter === 'all' || order.waiter_id === waiterFilter;

      const day = formatDate(order.created_at, 'yyyy-MM-dd');
      const matchesFrom = !dateFrom || day >= dateFrom;
      const matchesTo = !dateTo || day <= dateTo;

      return matchesSearch && matchesStatus && matchesTable && matchesWaiter && matchesFrom && matchesTo;
    });
  }, [orders, search, statusFilter, tableFilter, waiterFilter, dateFrom, dateTo]);

  const formTotal = useMemo(
    () =>
      (watchedItems ?? []).reduce((total, item) => {
        const product = products.find((candidate) => candidate.id === item.product_id);
        return total + (product ? Number(product.price) * Number(item.quantity || 0) : 0);
      }, 0),
    [watchedItems, products],
  );

  const openDetail = (order: Order) => {
    setDetailId(order.id);
    setDetailOrder(order);
    setDetailItems([]);
    setDetailHistory([]);
    void loadDetail(order.id);
  };

  const closeDetail = () => {
    setDetailId(null);
    setDetailOrder(null);
    setDetailItems([]);
    setDetailHistory([]);
  };

  const changeStatus = async (order: Order, status: OrderStatus, reason: string | null): Promise<boolean> => {
    if (status === order.status) return true;
    setStatusBusy(true);
    const { error: rpcError } = await supabase.rpc('update_order_status', {
      p_order_id: order.id,
      p_status: status,
      p_reason: reason,
    });
    setStatusBusy(false);

    if (rpcError) {
      error(getErrorMessage(rpcError));
      return false;
    }

    success(`Pedido #${order.order_number} actualizado a ${statusLabel(status)}`);
    await loadOrders();
    if (detailId === order.id) await loadDetail(order.id);
    return true;
  };

  const handleStatusSelect = (order: Order, status: OrderStatus) => {
    if (status === order.status) return;
    if (status === 'cancelled') {
      setCancelTarget(order);
      setCancelReason('');
      return;
    }
    void changeStatus(order, status, null);
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    const ok = await changeStatus(cancelTarget, 'cancelled', cancelReason.trim() || null);
    if (ok) {
      setCancelTarget(null);
      setCancelReason('');
    }
  };

  const requestBill = async (order: Order) => {
    if (order.bill_requested) {
      success('La cuenta ya fue solicitada para este pedido');
      return;
    }
    const { error: rpcError } = await supabase.rpc('request_bill', { p_order_id: order.id });
    if (rpcError) {
      error(getErrorMessage(rpcError));
      return;
    }
    success('Cuenta solicitada correctamente');
    await loadOrders();
    if (detailId === order.id) await loadDetail(order.id);
  };

  const handleDelete = async (order: Order) => {
    const ok = await confirm({
      title: `Eliminar pedido #${order.order_number}`,
      description: 'Se eliminarán el pedido, sus productos e historial. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;

    const { error: deleteError } = await supabase.from('orders').delete().eq('id', order.id);
    if (deleteError) {
      error(getErrorMessage(deleteError));
      return;
    }
    success('Pedido eliminado');
    if (detailId === order.id) closeDetail();
    await loadOrders();
  };

  const openCreate = () => {
    reset(emptyOrderForm());
    setEditingOrder(null);
    setFormWaiterId(user?.id ?? '');
    setFormOpen(true);
  };

  const openEdit = async (order: Order) => {
    const { data, error: itemsError } = await supabase
      .from('order_items')
      .select('*, product:products(id, name, image_url)')
      .eq('order_id', order.id)
      .order('created_at', { ascending: true });

    if (itemsError) {
      error(getErrorMessage(itemsError));
      return;
    }

    const items = (data as OrderItem[] | null) ?? [];
    setEditingOrder(order);
    setFormWaiterId(order.waiter_id ?? '');
    reset({
      customer_id: order.customer_id,
      table_id: order.table_id,
      notes: order.notes ?? '',
      items:
        items.length > 0
          ? items.map((item) => ({
              product_id: item.product_id,
              quantity: item.quantity,
              notes: item.notes ?? '',
            }))
          : [{ product_id: '', quantity: 1, notes: '' }],
    });
    setFormOpen(true);
  };

  const onSubmit = handleSubmit(async (values) => {
    const payload = values.items.map((item) => ({
      product_id: item.product_id,
      quantity: Number(item.quantity),
      notes: item.notes?.trim() ? item.notes.trim() : null,
    }));

    try {
      if (editingOrder) {
        const { error: rpcError } = await supabase.rpc('update_order', {
          p_order_id: editingOrder.id,
          p_notes: values.notes?.trim() ? values.notes.trim() : null,
          p_items: payload,
        });
        if (rpcError) throw rpcError;
        success(`Pedido #${editingOrder.order_number} actualizado`);
      } else {
        const { error: rpcError } = await supabase.rpc('create_order', {
          p_customer_id: values.customer_id,
          p_table_id: values.table_id,
          p_waiter_id: formWaiterId || user?.id || null,
          p_notes: values.notes?.trim() ? values.notes.trim() : null,
          p_items: payload,
        });
        if (rpcError) throw rpcError;
        success('Pedido creado correctamente');
      }

      const editedId = editingOrder?.id ?? null;
      setFormOpen(false);
      setEditingOrder(null);
      reset(emptyOrderForm());
      await loadOrders();
      if (editedId && detailId === editedId) await loadDetail(editedId);
    } catch (submitError) {
      error(getErrorMessage(submitError));
    }
  });

  const columns: Column<Order>[] = [
    {
      key: 'number',
      header: 'Número',
      render: (order) => <span className="font-semibold text-ink-900">#{order.order_number}</span>,
    },
    {
      key: 'date',
      header: 'Fecha',
      hideOnMobile: true,
      render: (order) => <span className="text-ink-600">{formatDateTime(order.created_at)}</span>,
    },
    {
      key: 'table',
      header: 'Mesa',
      render: (order) => (order.table ? `Mesa ${order.table.number}` : 'Sin mesa'),
    },
    {
      key: 'customer',
      header: 'Cliente',
      hideOnMobile: true,
      render: (order) =>
        order.customer ? `${order.customer.first_name} ${order.customer.last_name}` : 'Cliente ocasional',
    },
    {
      key: 'waiter',
      header: 'Mesero',
      hideOnMobile: true,
      render: (order) => order.waiter?.full_name ?? '—',
    },
    {
      key: 'total',
      header: 'Total',
      render: (order) => <span className="font-semibold text-ink-900">{formatCurrency(order.total)}</span>,
    },
    {
      key: 'status',
      header: 'Estado',
      render: (order) => (
        <div className="flex flex-col items-start gap-1">
          <Badge color={statusColor(order.status)} dot>
            {statusLabel(order.status)}
          </Badge>
          {order.bill_requested && <span className="text-[11px] font-medium text-amber-600">Cuenta solicitada</span>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'text-right',
      render: (order) => (
        <div className="flex items-center justify-end gap-1">
          <button className="btn-ghost btn-sm btn-icon" onClick={() => openDetail(order)} aria-label="Ver detalle" title="Ver detalle">
            <Eye className="h-4 w-4" />
          </button>
          <button
            className="btn-ghost btn-sm btn-icon"
            onClick={() => void openEdit(order)}
            disabled={order.status !== 'pending' && order.status !== 'confirmed'}
            aria-label="Editar pedido"
            title="Editar pedido"
          >
            <Pencil className="h-4 w-4" />
          </button>
          {isAdmin && (
            <button
              className="btn-ghost btn-sm btn-icon text-rose-600 hover:bg-rose-50"
              onClick={() => void handleDelete(order)}
              aria-label="Eliminar pedido"
              title="Eliminar pedido"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Pedidos"
        description="Consulta, filtra y gestiona todos los pedidos del restaurante."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Nuevo pedido
          </Button>
        }
      />

      <DataTable
        data={filteredOrders}
        columns={columns}
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por número, cliente, mesa o mesero…"
        rowKey={(order) => order.id}
        pageSize={12}
        emptyTitle="No hay pedidos"
        emptyDescription="No se encontraron pedidos con los filtros seleccionados."
        toolbar={
          <>
            <Select
              className="w-auto"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as OrderStatus | 'all')}
              aria-label="Filtrar por estado"
            >
              <option value="all">Todos los estados</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </Select>
            <Select
              className="w-auto"
              value={tableFilter}
              onChange={(event) => setTableFilter(event.target.value)}
              aria-label="Filtrar por mesa"
            >
              <option value="all">Todas las mesas</option>
              {tables.map((table) => (
                <option key={table.id} value={table.id}>
                  Mesa {table.number}
                </option>
              ))}
            </Select>
            <Select
              className="w-auto"
              value={waiterFilter}
              onChange={(event) => setWaiterFilter(event.target.value)}
              aria-label="Filtrar por mesero"
            >
              <option value="all">Todos los meseros</option>
              {waiters.map((waiter) => (
                <option key={waiter.id} value={waiter.id}>
                  {waiter.full_name}
                </option>
              ))}
            </Select>
            <div className="flex items-center gap-1.5">
              <Input
                className="w-auto"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                aria-label="Fecha desde"
              />
              <span className="text-xs text-ink-400">a</span>
              <Input
                className="w-auto"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                aria-label="Fecha hasta"
              />
            </div>
          </>
        }
      />

      <Modal
        open={Boolean(detailOrder)}
        onClose={closeDetail}
        title={detailOrder ? `Pedido #${detailOrder.order_number}` : 'Detalle del pedido'}
        description={detailOrder ? `Creado el ${formatDateTime(detailOrder.created_at)}` : undefined}
        size="lg"
        footer={
          detailOrder ? (
            <>
              <Button variant="secondary" onClick={closeDetail}>
                Cerrar
              </Button>
              <Button
                variant="secondary"
                icon={<Pencil className="h-4 w-4" />}
                disabled={detailOrder.status !== 'pending' && detailOrder.status !== 'confirmed'}
                onClick={() => void openEdit(detailOrder)}
              >
                Editar
              </Button>
              <Button
                variant="secondary"
                icon={<Receipt className="h-4 w-4" />}
                disabled={detailOrder.bill_requested || detailOrder.status === 'delivered' || detailOrder.status === 'cancelled'}
                onClick={() => void requestBill(detailOrder)}
              >
                Solicitar cuenta
              </Button>
              <Select
                className="w-44"
                value={detailOrder.status}
                onChange={(event) => handleStatusSelect(detailOrder, event.target.value as OrderStatus)}
                disabled={statusBusy}
                aria-label="Cambiar estado del pedido"
              >
                {ORDER_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </Select>
            </>
          ) : undefined
        }
      >
        {detailOrder && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-ink-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Estado</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <Badge color={statusColor(detailOrder.status)} dot>
                    {statusLabel(detailOrder.status)}
                  </Badge>
                  {detailOrder.bill_requested && <Badge color="amber">Cuenta solicitada</Badge>}
                </div>
              </div>
              <div className="rounded-lg bg-ink-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Mesa y mesero</p>
                <p className="mt-1.5 text-sm font-medium text-ink-800">
                  {detailOrder.table ? `Mesa ${detailOrder.table.number}` : 'Sin mesa'} · {detailOrder.waiter?.full_name ?? 'Sin mesero'}
                </p>
              </div>
              <div className="rounded-lg bg-ink-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Cliente</p>
                <p className="mt-1.5 text-sm font-medium text-ink-800">
                  {detailOrder.customer
                    ? `${detailOrder.customer.first_name} ${detailOrder.customer.last_name}`
                    : 'Cliente ocasional'}
                </p>
              </div>
              <div className="rounded-lg bg-ink-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Fecha</p>
                <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-800">
                  <Clock className="h-3.5 w-3.5 text-ink-400" /> {formatDateTime(detailOrder.created_at)}
                </p>
              </div>
            </div>

            <section>
              <h4 className="mb-2 text-sm font-semibold text-ink-900">Productos</h4>
              <div className="overflow-hidden rounded-lg border border-ink-200">
                <table className="table min-w-0">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="text-center">Cant.</th>
                      <th className="text-right">Precio</th>
                      <th className="text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailLoading && detailItems.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-sm text-ink-500">
                          Cargando productos…
                        </td>
                      </tr>
                    ) : detailItems.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-sm text-ink-500">
                          Este pedido no tiene productos.
                        </td>
                      </tr>
                    ) : (
                      detailItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <p className="font-medium text-ink-800">{item.product?.name ?? 'Producto'}</p>
                            {item.notes && <p className="mt-0.5 text-xs font-medium text-amber-700">Obs.: {item.notes}</p>}
                          </td>
                          <td className="text-center">{item.quantity}</td>
                          <td className="text-right">{formatCurrency(item.unit_price)}</td>
                          <td className="text-right font-medium">{formatCurrency(Number(item.unit_price) * item.quantity)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 flex justify-end gap-6 border-t border-ink-100 pt-2 text-sm">
                <span className="text-ink-500">Total</span>
                <span className="font-bold text-ink-900">{formatCurrency(detailOrder.total)}</span>
              </div>
            </section>

            {detailOrder.notes && (
              <section>
                <h4 className="mb-2 text-sm font-semibold text-ink-900">Observaciones</h4>
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{detailOrder.notes}</p>
              </section>
            )}

            <section>
              <h4 className="mb-2 text-sm font-semibold text-ink-900">Historial de estados</h4>
              {detailLoading && detailHistory.length === 0 ? (
                <p className="text-sm text-ink-500">Cargando historial…</p>
              ) : detailHistory.length === 0 ? (
                <p className="text-sm text-ink-500">Sin cambios de estado registrados.</p>
              ) : (
                <ol className="space-y-3">
                  {detailHistory.map((entry) => (
                    <li key={entry.id} className="flex gap-3">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                      <div className="min-w-0 flex-1 rounded-lg border border-ink-100 p-2.5">
                        <p className="text-sm font-medium text-ink-800">
                          {statusLabel(entry.from_status)} → {statusLabel(entry.to_status)}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {formatDateTime(entry.created_at)} · {entry.profile?.full_name ?? 'Sistema'}
                        </p>
                        {entry.reason && <p className="mt-1 text-xs text-rose-600">Motivo: {entry.reason}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </Modal>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingOrder ? `Editar pedido #${editingOrder.order_number}` : 'Nuevo pedido'}
        description={
          editingOrder
            ? 'Solo se pueden modificar pedidos pendientes o confirmados.'
            : 'Selecciona la mesa, el cliente y los productos del pedido.'
        }
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="order-form" loading={isSubmitting}>
              {editingOrder ? 'Guardar cambios' : 'Crear pedido'}
            </Button>
          </>
        }
      >
        <form id="order-form" onSubmit={onSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mesa" error={errors.table_id?.message}>
              <Controller
                control={control}
                name="table_id"
                render={({ field }) => (
                  <Select value={field.value ?? ''} onChange={(event) => field.onChange(event.target.value || null)}>
                    <option value="">Sin mesa</option>
                    {tables.map((table) => (
                      <option key={table.id} value={table.id}>
                        Mesa {table.number} · {table.location}
                      </option>
                    ))}
                  </Select>
                )}
              />
            </Field>

            <Field label="Cliente" error={errors.customer_id?.message}>
              <Controller
                control={control}
                name="customer_id"
                render={({ field }) => (
                  <Select value={field.value ?? ''} onChange={(event) => field.onChange(event.target.value || null)}>
                    <option value="">Cliente ocasional</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.first_name} {customer.last_name}
                      </option>
                    ))}
                  </Select>
                )}
              />
            </Field>

            <Field label="Mesero">
              {editingOrder ? (
                <div className="input bg-ink-50 text-ink-500">{editingOrder.waiter?.full_name ?? 'Sin mesero'}</div>
              ) : (
                <Select value={formWaiterId} onChange={(event) => setFormWaiterId(event.target.value)}>
                  <option value="">Sin asignar</option>
                  {formWaiterId && !waiters.some((waiter) => waiter.id === formWaiterId) && (
                    <option value={formWaiterId}>{profile?.full_name ?? user?.email ?? 'Usuario actual'}</option>
                  )}
                  {waiters.map((waiter) => (
                    <option key={waiter.id} value={waiter.id}>
                      {waiter.full_name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label="Observaciones generales" error={errors.notes?.message}>
              <Textarea rows={2} placeholder="Indicaciones para cocina o el servicio…" {...register('notes')} />
            </Field>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-ink-900">Productos</p>
                {errors.items?.message && <p className="text-xs font-medium text-rose-600">{errors.items.message}</p>}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => append({ product_id: '', quantity: 1, notes: '' })}
              >
                Agregar producto
              </Button>
            </div>
            <div className="space-y-2">
              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="grid gap-2 rounded-lg border border-ink-200 p-3 sm:grid-cols-[minmax(0,1fr)_90px_minmax(0,1fr)_auto]"
                >
                  <div>
                    <Select {...register(`items.${index}.product_id`)} aria-label="Producto">
                      <option value="">Selecciona un producto</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} · {formatCurrency(product.price)}
                          {product.available ? '' : ' (no disponible)'}
                        </option>
                      ))}
                    </Select>
                    {errors.items?.[index]?.product_id?.message && (
                      <p className="mt-1 text-xs font-medium text-rose-600">{errors.items[index]?.product_id?.message}</p>
                    )}
                  </div>
                  <div>
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      placeholder="Cant."
                      {...register(`items.${index}.quantity`)}
                      aria-label="Cantidad"
                    />
                    {errors.items?.[index]?.quantity?.message && (
                      <p className="mt-1 text-xs font-medium text-rose-600">{errors.items[index]?.quantity?.message}</p>
                    )}
                  </div>
                  <Input placeholder="Observaciones del producto" {...register(`items.${index}.notes`)} aria-label="Observaciones" />
                  <button
                    type="button"
                    className="btn-ghost btn-icon self-start text-rose-600 hover:bg-rose-50"
                    onClick={() => remove(index)}
                    disabled={fields.length === 1}
                    aria-label="Quitar producto"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-ink-100 pt-3">
            <span className="text-sm text-ink-500">Total del pedido</span>
            <span className="text-lg font-bold text-ink-900">{formatCurrency(formTotal)}</span>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={cancelTarget ? `Cancelar pedido #${cancelTarget.order_number}` : 'Cancelar pedido'}
        description="Indica el motivo de la cancelación. La mesa quedará disponible automáticamente."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>
              Volver
            </Button>
            <Button variant="danger" loading={statusBusy} onClick={() => void confirmCancel()}>
              Confirmar cancelación
            </Button>
          </>
        }
      >
        <Field label="Motivo de cancelación">
          <Textarea
            rows={3}
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            placeholder="Ej. El cliente se retiró sin consumir…"
          />
        </Field>
      </Modal>
    </div>
  );
}
