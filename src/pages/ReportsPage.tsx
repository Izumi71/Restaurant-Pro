import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, TrendingUp, ShoppingBag, CreditCard, ClipboardList } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader, StatCard } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { PAYMENT_METHODS } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { downloadCsv, formatCurrency, formatDate, getErrorMessage } from '@/lib/utils';

interface PaymentReportRow { amount: number; method: string; status: string; created_at: string; }
interface OrderReportRow { id: string; total: number; status: string; created_at: string; }
interface ItemReportRow { quantity: number; unit_price: number; product: { name: string } | { name: string }[] | null; }

const localDate = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};
function first<T>(value: T | T[] | null): T | null {
  if (value === null) return null;
  return Array.isArray(value) ? ((value[0] as T | undefined) ?? null) : (value as T);
}

export function ReportsPage() {
  const toast = useToast();
  const [from, setFrom] = useState(() => localDate(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => localDate(new Date()));
  const [payments, setPayments] = useState<PaymentReportRow[]>([]);
  const [orders, setOrders] = useState<OrderReportRow[]>([]);
  const [items, setItems] = useState<ItemReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const start = `${from}T00:00:00`;
    const end = `${to}T23:59:59.999`;
    const [paymentsRes, ordersRes, itemsRes] = await Promise.all([
      supabase.from('payments').select('amount,method,status,created_at').gte('created_at', start).lte('created_at', end).eq('status', 'completed'),
      supabase.from('orders').select('id,total,status,created_at').gte('created_at', start).lte('created_at', end),
      supabase.from('order_items').select('quantity,unit_price,product:products(name)').gte('created_at', start).lte('created_at', end),
    ]);
    if (paymentsRes.error) throw paymentsRes.error;
    if (ordersRes.error) throw ordersRes.error;
    if (itemsRes.error) throw itemsRes.error;
    setPayments((paymentsRes.data ?? []) as PaymentReportRow[]);
    setOrders((ordersRes.data ?? []) as OrderReportRow[]);
    setItems((itemsRes.data ?? []) as unknown as ItemReportRow[]);
  }, [from, to]);

  const refresh = useCallback(async () => {
    if (from > to) { toast.error('La fecha inicial no puede ser posterior a la fecha final.'); return; }
    setLoading(true);
    try { await load(); } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setLoading(false); }
  }, [from, to, load, toast]);

  useEffect(() => { void refresh(); }, [refresh]);
  useRealtimeTables(['payments', 'orders', 'order_items'], () => { void load().catch((error) => toast.error(getErrorMessage(error))); });

  const revenue = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const completedOrders = orders.filter((order) => order.status === 'delivered').length;
  const activeOrders = orders.filter((order) => !['delivered', 'cancelled'].includes(order.status)).length;
  const byMethod = useMemo(() => PAYMENT_METHODS.map((method) => ({
    ...method,
    total: payments.filter((payment) => payment.method === method.value).reduce((sum, payment) => sum + Number(payment.amount), 0),
  })).filter((method) => method.total > 0), [payments]);
  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number }>();
    items.forEach((item) => {
      const name = first(item.product)?.name ?? 'Producto no disponible';
      const row = map.get(name) ?? { name, quantity: 0, revenue: 0 };
      row.quantity += Number(item.quantity);
      row.revenue += Number(item.quantity) * Number(item.unit_price);
      map.set(name, row);
    });
    return [...map.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 10);
  }, [items]);

  const exportReport = () => {
    const rows: (string | number)[][] = [
      ['Indicador', 'Valor'],
      ['Periodo', `${from} - ${to}`],
      ['Ingresos cobrados', revenue.toFixed(2)],
      ['Pagos', payments.length],
      ['Pedidos entregados', completedOrders],
      ['Pedidos activos', activeOrders],
      [],
      ['Método de pago', 'Importe'],
      ...byMethod.map((method) => [method.label, method.total.toFixed(2)]),
      [],
      ['Producto', 'Unidades', 'Venta estimada'],
      ...topProducts.map((product) => [product.name, product.quantity, product.revenue.toFixed(2)]),
    ];
    downloadCsv(`reporte-restaurante-${from}-${to}.csv`, rows);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reportes" description="Resumen de ingresos, pedidos y productos vendidos según el periodo seleccionado." actions={<Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportReport} disabled={loading}>Exportar CSV</Button>} />
      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Desde"><Input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="Hasta"><Input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></Field>
          </div>
          <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()} loading={loading}>Actualizar reporte</Button>
        </CardContent>
      </Card>
      {loading ? <LoadingPage label="Generando reporte…" /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Ingresos cobrados" value={formatCurrency(revenue)} icon={<TrendingUp className="h-5 w-5" />} color="emerald" />
            <StatCard label="Pagos registrados" value={String(payments.length)} icon={<CreditCard className="h-5 w-5" />} color="sky" />
            <StatCard label="Pedidos entregados" value={String(completedOrders)} icon={<ClipboardList className="h-5 w-5" />} color="violet" />
            <StatCard label="Pedidos activos" value={String(activeOrders)} icon={<ShoppingBag className="h-5 w-5" />} color="amber" />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Ingresos por método de pago" subtitle={`${formatDate(`${from}T00:00:00`)} – ${formatDate(`${to}T00:00:00`)}`} />
              <CardContent className="space-y-3">
                {byMethod.length === 0 ? <EmptyState title="Sin pagos en el periodo" description="Los pagos completados aparecerán aquí." /> : byMethod.map((method) => (
                  <div key={method.value} className="flex items-center justify-between rounded-lg bg-ink-50 px-4 py-3">
                    <span className="text-sm font-medium text-ink-700">{method.label}</span><span className="font-semibold text-ink-900">{formatCurrency(method.total)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader title="Productos más vendidos" subtitle="Ordenados por unidades incluidas en pedidos" />
              <CardContent className="space-y-3">
                {topProducts.length === 0 ? <EmptyState title="Sin productos vendidos" description="Los productos de los pedidos aparecerán aquí." /> : topProducts.map((product, index) => (
                  <div key={product.name} className="flex items-center justify-between gap-3 border-b border-ink-100 pb-3 last:border-0">
                    <div className="flex min-w-0 items-center gap-3"><Badge color={index === 0 ? 'emerald' : 'slate'}>#{index + 1}</Badge><span className="truncate text-sm font-medium text-ink-800">{product.name}</span></div>
                    <div className="text-right"><p className="text-sm font-semibold">{product.quantity} ud.</p><p className="text-xs text-ink-500">{formatCurrency(product.revenue)}</p></div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader title="Actividad de pedidos" subtitle={`${orders.length} pedido(s) creados durante el periodo`} />
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {['pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled'].map((status) => {
                  const count = orders.filter((order) => order.status === status).length;
                  return <div key={status} className="rounded-lg bg-ink-50 p-3"><p className="text-xs capitalize text-ink-500">{status === 'pending' ? 'Pendientes' : status === 'confirmed' ? 'Confirmados' : status === 'preparing' ? 'En preparación' : status === 'ready' ? 'Listos' : status === 'delivered' ? 'Entregados' : 'Cancelados'}</p><p className="mt-1 text-xl font-bold">{count}</p></div>;
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
