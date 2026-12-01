import { useCallback, useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CreditCard, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { PageHeader } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { PAYMENT_METHODS } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/utils';
import { paymentSchema, type PaymentForm } from '@/schemas';
import type { Payment, PaymentMethod } from '@/types/database';

interface PaymentRow extends Payment {
  order?: {
    id: string;
    order_number: number;
    total: number;
    status?: string;
    table?: { id: string; number: number } | null;
  } | null;
  creator?: { id: string; full_name: string } | null;
}

interface PendingOrder {
  id: string;
  order_number: number;
  total: number;
  status: string;
  table?: { id: string; number: number } | null;
  paid: number;
}

const methodLabel = (method: PaymentMethod) => PAYMENT_METHODS.find((m) => m.value === method)?.label ?? method;
const methodColor: Record<PaymentMethod, string> = { cash: 'emerald', card: 'sky', transfer: 'violet', wallet: 'amber' };

export function PaymentsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [pendingOrders, setPendingOrders] = useState<PendingOrder[]>([]);
  const [openCashRegisterId, setOpenCashRegisterId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<PaymentForm>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { order_id: '', amount: 0, method: 'cash' },
  });

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      let q = supabase
        .from('payments')
        .select('*, order:orders(id,order_number,total,status,table:restaurant_tables!orders_table_id_fkey(id,number)), creator:profiles!payments_created_by_fkey(id,full_name)')
        .order('created_at', { ascending: false });
      if (methodFilter !== 'all') q = q.eq('method', methodFilter);
      if (dateFrom) q = q.gte('created_at', `${dateFrom}T00:00:00`);
      if (dateTo) q = q.lte('created_at', `${dateTo}T23:59:59.999`);
      const { data, error } = await q.limit(200);
      if (error) throw error;
      setPayments((data as PaymentRow[]) ?? []);

      const [ordersRes, paymentsRes, cashRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id,order_number,total,status,table:restaurant_tables!orders_table_id_fkey(id,number)')
          .not('status', 'in', '(delivered,cancelled)')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase.from('payments').select('order_id,amount,status').eq('status', 'completed'),
        supabase.from('cash_registers').select('id').eq('opened_by', user.id).eq('status', 'open').maybeSingle(),
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (paymentsRes.error) throw paymentsRes.error;
      if (cashRes.error) throw cashRes.error;

      const paidByOrder = new Map<string, number>();
      ((paymentsRes.data as { order_id: string; amount: number; status: string }[]) ?? []).forEach((p) => {
        paidByOrder.set(p.order_id, (paidByOrder.get(p.order_id) ?? 0) + Number(p.amount));
      });

      type PendingOrderQuery = {
        id: string;
        order_number: number;
        total: number;
        status: string;
        table?: { id: string; number: number } | { id: string; number: number }[] | null;
      };
      const pending: PendingOrder[] = ((ordersRes.data ?? []) as unknown as PendingOrderQuery[])
        .map((o) => ({
          id: o.id,
          order_number: o.order_number,
          total: Number(o.total),
          status: o.status,
          table: Array.isArray(o.table) ? (o.table[0] ?? null) : (o.table ?? null),
          paid: paidByOrder.get(o.id) ?? 0,
        }))
        .filter((o) => Number(o.total) - o.paid > 0.009);

      setPendingOrders(pending);
      setOpenCashRegisterId((cashRes.data as { id: string } | null)?.id ?? null);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [user, toast, methodFilter, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeTables(['payments', 'orders'], () => {
    void load();
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) => {
      const num = String(p.order?.order_number ?? '');
      const id = p.id.toLowerCase();
      return num.includes(q) || id.includes(q);
    });
  }, [payments, search]);

  const selectedOrderId = form.watch('order_id');
  const selectedOrder = pendingOrders.find((o) => o.id === selectedOrderId);
  const pendingAmount = selectedOrder ? Math.max(0, Number(selectedOrder.total) - selectedOrder.paid) : 0;

  useEffect(() => {
    if (selectedOrder) {
      form.setValue('amount', Number(pendingAmount.toFixed(2)));
    }
  }, [selectedOrder, pendingAmount, form]);

  const openModal = () => {
    form.reset({ order_id: pendingOrders[0]?.id ?? '', amount: pendingOrders[0] ? Number((Number(pendingOrders[0].total) - pendingOrders[0].paid).toFixed(2)) : 0, method: 'cash' });
    setModalOpen(true);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    const order = pendingOrders.find((o) => o.id === values.order_id);
    if (!order) {
      toast.error('Selecciona un pedido pendiente de cobro.');
      return;
    }
    const pending = Number(order.total) - order.paid;
    if (values.amount > pending + 0.009) {
      toast.error(`El importe excede el pendiente (${formatCurrency(pending)}).`);
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('register_payment', {
        p_order_id: values.order_id,
        p_amount: values.amount,
        p_method: values.method,
        p_cash_register_id: openCashRegisterId,
      });
      if (error) throw error;
      toast.success('Pago registrado correctamente.');
      setModalOpen(false);

      const willBePaid = values.amount >= pending - 0.009;
      if (willBePaid) {
        const confirmed = await toast.confirm({
          title: 'Marcar pedido como entregado',
          description: `El pedido #${order.order_number} quedó completamente pagado. ¿Deseas marcarlo como entregado?`,
          confirmLabel: 'Marcar entregado',
        });
        if (confirmed) {
          const { error: statusErr } = await supabase.rpc('update_order_status', {
            p_order_id: order.id,
            p_status: 'delivered',
            p_reason: 'Pago completo registrado',
          });
          if (statusErr) throw statusErr;
          toast.success(`Pedido #${order.order_number} marcado como entregado.`);
        }
      }

      await load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  });

  const columns: Column<PaymentRow>[] = [
    { key: 'id', header: 'ID', render: (r) => <span className="font-mono text-xs text-ink-500">{r.id.slice(0, 8)}</span> },
    { key: 'order', header: 'Pedido', render: (r) => (r.order ? `#${r.order.order_number}` : '—') },
    { key: 'table', header: 'Mesa', render: (r) => (r.order?.table ? `Mesa ${r.order.table.number}` : '—') },
    { key: 'amount', header: 'Importe', render: (r) => <span className="font-medium">{formatCurrency(Number(r.amount))}</span>, className: 'text-right' },
    { key: 'method', header: 'Método', render: (r) => <Badge color={methodColor[r.method]}>{methodLabel(r.method)}</Badge> },
    { key: 'status', header: 'Estado', render: (r) => <Badge color={r.status === 'completed' ? 'emerald' : r.status === 'pending' ? 'amber' : 'slate'}>{r.status === 'completed' ? 'Completado' : r.status === 'pending' ? 'Pendiente' : 'Reembolsado'}</Badge> },
    { key: 'date', header: 'Fecha', render: (r) => formatDateTime(r.created_at) },
    { key: 'user', header: 'Usuario', render: (r) => r.creator?.full_name ?? '—', hideOnMobile: true },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pagos"
        description="Consulta pagos registrados y cobra pedidos pendientes."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={openModal}>Registrar pago</Button>}
      />

      <Card>
        <CardHeader title="Listado de pagos" subtitle={`${filtered.length} pagos`} />
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <Field label="Buscar pedido/ID">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nº pedido o ID" />
              </div>
            </Field>
            <Field label="Método">
              <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}>
                <option value="all">Todos</option>
                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </Field>
            <Field label="Desde">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </Field>
          </div>

          <DataTable
            data={filtered}
            columns={columns}
            loading={loading}
            rowKey={(r) => r.id}
            emptyTitle="Sin pagos"
            emptyDescription="No hay pagos que coincidan con los filtros."
          />
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Registrar pago"
        description={openCashRegisterId ? 'El pago se asociará a tu caja abierta.' : 'No tienes caja abierta; el pago se registrará sin caja asociada.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button loading={submitting} onClick={onSubmit} icon={<CreditCard className="h-4 w-4" />}>Registrar pago</Button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="Pedido pendiente" error={form.formState.errors.order_id?.message} required>
            <Select {...form.register('order_id')}>
              <option value="">Selecciona un pedido</option>
              {pendingOrders.map((o) => {
                const pending = Number(o.total) - o.paid;
                return (
                  <option key={o.id} value={o.id}>
                    #{o.order_number} · {o.table ? `Mesa ${o.table.number}` : 'Sin mesa'} · Pendiente {formatCurrency(pending)}
                  </option>
                );
              })}
            </Select>
          </Field>

          {selectedOrder && (
            <div className="rounded-xl bg-ink-50 p-4 text-sm text-ink-700 space-y-1">
              <div className="flex justify-between"><span>Total del pedido</span><span className="font-medium">{formatCurrency(Number(selectedOrder.total))}</span></div>
              <div className="flex justify-between"><span>Pagado</span><span className="font-medium">{formatCurrency(selectedOrder.paid)}</span></div>
              <div className="flex justify-between border-t border-ink-200 pt-1"><span>Pendiente</span><span className="font-semibold">{formatCurrency(pendingAmount)}</span></div>
            </div>
          )}

          <Field label="Importe" error={form.formState.errors.amount?.message} required>
            <Input type="number" step="0.01" min="0.01" max={pendingAmount || undefined} {...form.register('amount')} />
          </Field>
          <Field label="Método de pago" error={form.formState.errors.method?.message} required>
            <Select {...form.register('method')}>
              {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}
