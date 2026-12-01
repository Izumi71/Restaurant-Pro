import { useCallback, useEffect, useState } from 'react';
import { addDays, format, startOfDay, subDays } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  AlertTriangle, CalendarDays, ClipboardList, Clock3, Euro, RefreshCw,
  ShoppingBag, TrendingUp, Users, UtensilsCrossed,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { supabase } from '@/lib/supabase';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/utils';
import { ORDER_STATUSES, PAYMENT_METHODS } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { LoadingPage, PageHeader, StatCard } from '@/components/ui/Feedback';
import type { DashboardStats, Order, Payment, RestaurantTable } from '@/types/database';

const PIE_COLORS: Record<string, string> = {
  cash: '#10b981',
  card: '#0ea5e9',
  transfer: '#8b5cf6',
  wallet: '#f59e0b',
};

type TopProductRow = {
  quantity: number;
  unit_price: number;
  product: { name: string } | null;
};

export function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const today = startOfDay(new Date());
      const weekStart = subDays(today, 6);
      const tomorrow = addDays(today, 1);

      const [paymentsRes, ordersRes, pendingRes, reservationsRes, itemsRes, tablesRes, recentRes] = await Promise.all([
        supabase.from('payments').select('amount, method, status, created_at').eq('status', 'completed'),
        supabase.from('orders').select('id, customer_id, status, created_at').gte('created_at', weekStart.toISOString()),
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .in('status', ['pending', 'confirmed', 'preparing', 'ready']),
        supabase
          .from('reservations')
          .select('id', { count: 'exact', head: true })
          .gte('reserved_at', today.toISOString())
          .lt('reserved_at', tomorrow.toISOString()),
        supabase
          .from('order_items')
          .select('quantity, unit_price, product:products(name)')
          .gte('created_at', weekStart.toISOString()),
        supabase.from('restaurant_tables').select('status'),
        supabase
          .from('orders')
          .select('*, customer:customers(id, first_name, last_name), table:restaurant_tables!orders_table_id_fkey(id, number)')
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      if (paymentsRes.error) throw paymentsRes.error;
      if (ordersRes.error) throw ordersRes.error;
      if (pendingRes.error) throw pendingRes.error;
      if (reservationsRes.error) throw reservationsRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (tablesRes.error) throw tablesRes.error;
      if (recentRes.error) throw recentRes.error;

      const payments = (paymentsRes.data ?? []) as Payment[];
      const windowOrders = (ordersRes.data ?? []) as Order[];
      const tables = (tablesRes.data ?? []) as Pick<RestaurantTable, 'status'>[];
      const items = (itemsRes.data ?? []) as unknown as TopProductRow[];

      const totalRevenue = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
      const salesToday = payments
        .filter((payment) => new Date(payment.created_at) >= today)
        .reduce((sum, payment) => sum + Number(payment.amount), 0);

      const ordersToday = windowOrders.filter((order) => new Date(order.created_at) >= today).length;
      const customersServed = new Set(
        windowOrders
          .filter((order) => new Date(order.created_at) >= today && order.customer_id)
          .map((order) => order.customer_id),
      ).size;

      const salesMap = new Map<string, number>();
      payments.forEach((payment) => {
        const key = format(new Date(payment.created_at), 'yyyy-MM-dd');
        salesMap.set(key, (salesMap.get(key) ?? 0) + Number(payment.amount));
      });
      const salesByDay = Array.from({ length: 7 }, (_, index) => {
        const day = subDays(today, 6 - index);
        return {
          day: format(day, 'dd MMM', { locale: es }),
          total: salesMap.get(format(day, 'yyyy-MM-dd')) ?? 0,
        };
      });

      const methodMap = new Map<string, number>();
      payments.forEach((payment) => {
        methodMap.set(payment.method, (methodMap.get(payment.method) ?? 0) + Number(payment.amount));
      });
      const paymentMethods = [...methodMap.entries()].map(([method, total]) => ({ method, total }));

      const productMap = new Map<string, { name: string; quantity: number; revenue: number }>();
      items.forEach((item) => {
        const name = item.product?.name ?? 'Producto eliminado';
        const current = productMap.get(name) ?? { name, quantity: 0, revenue: 0 };
        current.quantity += Number(item.quantity);
        current.revenue += Number(item.quantity) * Number(item.unit_price);
        productMap.set(name, current);
      });
      const topProducts = [...productMap.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);

      setStats({
        salesToday,
        totalRevenue,
        ordersToday,
        pendingOrders: pendingRes.count ?? 0,
        occupiedTables: tables.filter((table) => table.status === 'occupied').length,
        availableTables: tables.filter((table) => table.status === 'available').length,
        reservationsToday: reservationsRes.count ?? 0,
        customersServed,
        topProducts,
        paymentMethods,
        salesByDay,
        recentActivity: (recentRes.data ?? []) as unknown as Order[],
      });
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeTables(['orders', 'order_items', 'payments', 'restaurant_tables', 'reservations'], load);

  return (
    <div>
      <PageHeader
        title="Panel de control"
        description="Resumen operativo del restaurante en tiempo real."
        actions={
          <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()} loading={loading}>
            Actualizar
          </Button>
        }
      />

      {loading ? (
        <LoadingPage label="Calculando indicadores…" />
      ) : loadError ? (
        <Card className="border-rose-200 bg-rose-50/60">
          <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <div>
              <h3 className="font-semibold text-ink-900">No se pudieron cargar los indicadores</h3>
              <p className="mt-1 max-w-md text-sm text-ink-600">{loadError}</p>
            </div>
            <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>Reintentar</Button>
          </CardContent>
        </Card>
      ) : stats ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Ventas de hoy" value={formatCurrency(stats.salesToday)} icon={<Euro className="h-5 w-5" />} color="emerald" />
            <StatCard label="Ingresos totales" value={formatCurrency(stats.totalRevenue)} icon={<TrendingUp className="h-5 w-5" />} color="brand" />
            <StatCard label="Pedidos de hoy" value={String(stats.ordersToday)} icon={<ClipboardList className="h-5 w-5" />} color="sky" />
            <StatCard label="Pedidos pendientes" value={String(stats.pendingOrders)} icon={<Clock3 className="h-5 w-5" />} color="amber" />
            <StatCard label="Mesas ocupadas" value={String(stats.occupiedTables)} icon={<UtensilsCrossed className="h-5 w-5" />} color="violet" />
            <StatCard label="Mesas disponibles" value={String(stats.availableTables)} icon={<UtensilsCrossed className="h-5 w-5" />} color="emerald" />
            <StatCard label="Reservas de hoy" value={String(stats.reservationsToday)} icon={<CalendarDays className="h-5 w-5" />} color="sky" />
            <StatCard label="Clientes atendidos" value={String(stats.customersServed)} icon={<Users className="h-5 w-5" />} color="brand" />
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="Ventas de los últimos 7 días" subtitle="Importe cobrado por día" />
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={stats.salesByDay} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f97316" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#f97316" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={70} tickFormatter={(value) => `${Number(value)} €`} />
                    <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                    <Area type="monotone" dataKey="total" name="Ventas" stroke="#ea580c" strokeWidth={2} fill="url(#salesGradient)" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Métodos de pago" subtitle="Distribución de ingresos" />
              <CardContent>
                {stats.paymentMethods.length === 0 ? (
                  <p className="py-16 text-center text-sm text-ink-500">Aún no hay pagos registrados.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie data={stats.paymentMethods} dataKey="total" nameKey="method" innerRadius={55} outerRadius={95} paddingAngle={3}>
                        {stats.paymentMethods.map((entry) => (
                          <Cell key={entry.method} fill={PIE_COLORS[entry.method] ?? '#94a3b8'} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                      <Legend formatter={(value) => PAYMENT_METHODS.find((method) => method.value === value)?.label ?? String(value)} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader title="Productos más vendidos" subtitle="Últimos 7 días" />
              <CardContent className="space-y-3">
                {stats.topProducts.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-500">Sin ventas registradas en este periodo.</p>
                ) : (
                  stats.topProducts.map((product, index) => (
                    <div key={product.name} className="flex items-center gap-3 rounded-lg border border-ink-100 p-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-600">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink-900">{product.name}</p>
                        <p className="text-xs text-ink-500">{product.quantity} unidades vendidas</p>
                      </div>
                      <span className="text-sm font-semibold text-ink-800">{formatCurrency(product.revenue)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Actividad reciente" subtitle="Últimos pedidos registrados" />
              <CardContent className="space-y-3">
                {stats.recentActivity.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-500">Todavía no se han registrado pedidos.</p>
                ) : (
                  stats.recentActivity.map((order) => {
                    const meta = ORDER_STATUSES.find((status) => status.value === order.status);
                    const customerName = order.customer ? `${order.customer.first_name} ${order.customer.last_name}` : 'Cliente sin registro';
                    return (
                      <div key={order.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-100 p-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-600">
                          <ShoppingBag className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-ink-900">
                            Pedido #{order.order_number}
                            {order.table ? ` · Mesa ${order.table.number}` : ''}
                          </p>
                          <p className="truncate text-xs text-ink-500">{customerName} · {formatDateTime(order.created_at)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge color={meta?.color}>{meta?.label ?? order.status}</Badge>
                          <span className="text-sm font-semibold text-ink-800">{formatCurrency(order.total)}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
