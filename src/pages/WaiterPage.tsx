import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, ReceiptText, RefreshCw, Table2, UtensilsCrossed } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader, StatCard } from '@/components/ui/Feedback';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { ORDER_STATUSES, TABLE_STATUSES } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatTime, getErrorMessage } from '@/lib/utils';
import type { OrderStatus, TableStatus } from '@/types/database';

interface WaiterTable {
  id: string;
  number: number;
  capacity: number;
  location: string;
  status: TableStatus;
  waiter_id: string | null;
}
interface WaiterOrder {
  id: string;
  order_number: number;
  status: OrderStatus;
  total: number;
  created_at: string;
  table: { number: number } | { number: number }[] | null;
  customer: { first_name: string; last_name: string } | { first_name: string; last_name: string }[] | null;
}
function one<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? ((value[0] as T | undefined) ?? null) : (value as T);
}

export function WaiterPage() {
  const { user, role } = useAuth();
  const toast = useToast();
  const [tables, setTables] = useState<WaiterTable[]>([]);
  const [orders, setOrders] = useState<WaiterOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    let tableQuery = supabase.from('restaurant_tables').select('id,number,capacity,location,status,waiter_id').order('number');
    let orderQuery = supabase.from('orders').select('id,order_number,status,total,created_at,table:restaurant_tables!orders_table_id_fkey(number),customer:customers(first_name,last_name)').in('status', ['pending', 'confirmed', 'preparing', 'ready']).order('created_at', { ascending: false }).limit(50);
    if (role === 'waiter' && user) {
      tableQuery = tableQuery.eq('waiter_id', user.id);
      orderQuery = orderQuery.eq('waiter_id', user.id);
    }
    const [tableRes, orderRes] = await Promise.all([tableQuery, orderQuery]);
    if (tableRes.error) throw tableRes.error;
    if (orderRes.error) throw orderRes.error;
    setTables((tableRes.data ?? []) as WaiterTable[]);
    setOrders(((orderRes.data ?? []) as unknown as WaiterOrder[]).map((order) => ({
      ...order,
      table: one(order.table),
      customer: one(order.customer),
    })));
  }, [role, user]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try { await load(); } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setLoading(false); }
  }, [load, toast]);

  useEffect(() => { void refresh(); }, [refresh]);
  useRealtimeTables(['restaurant_tables', 'orders'], () => { void load().catch((error) => toast.error(getErrorMessage(error))); });

  const requestBill = async (order: WaiterOrder) => {
    setRequesting(order.id);
    try {
      const { error } = await supabase.rpc('request_bill', { p_order_id: order.id });
      if (error) throw error;
      toast.success(`Se solicitó la cuenta del pedido #${order.order_number}.`);
      await load();
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setRequesting(null); }
  };

  const occupied = tables.filter((table) => table.status === 'occupied').length;
  const available = tables.filter((table) => table.status === 'available').length;

  return (
    <div className="space-y-6">
      <PageHeader title="Panel de meseros" description="Consulta tus mesas, pedidos activos y solicitudes de cuenta." actions={<Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()} loading={loading}>Actualizar</Button>} />
      {loading ? <LoadingPage label="Cargando información de sala…" /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Mesas asignadas" value={String(tables.length)} icon={<Table2 className="h-5 w-5" />} color="brand" />
            <StatCard label="Mesas ocupadas" value={String(occupied)} icon={<UtensilsCrossed className="h-5 w-5" />} color="amber" />
            <StatCard label="Mesas disponibles" value={String(available)} icon={<Table2 className="h-5 w-5" />} color="emerald" />
          </div>

          <Card>
            <CardHeader title="Estado de mesas" subtitle="Distribución actual de las mesas que puedes atender" action={<Link className="text-sm font-semibold text-brand-700 hover:underline" to="/app/tables">Gestionar mesas</Link>} />
            <CardContent>
              {tables.length === 0 ? <EmptyState title="No hay mesas asignadas" description={role === 'waiter' ? 'Solicita al administrador que te asigne mesas.' : 'Aún no se han creado mesas.'} /> : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {tables.map((table) => {
                    const meta = TABLE_STATUSES.find((status) => status.value === table.status);
                    return <div key={table.id} className="rounded-xl border border-ink-200 p-4">
                      <div className="flex items-center justify-between"><p className="text-lg font-bold">Mesa {table.number}</p><Badge color={meta?.color ?? 'slate'}>{meta?.label ?? table.status}</Badge></div>
                      <p className="mt-1 text-sm text-ink-500">{table.capacity} personas · {table.location}</p>
                    </div>;
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Pedidos activos" subtitle="Solicita la cuenta cuando el cliente haya terminado" action={<Link className="text-sm font-semibold text-brand-700 hover:underline" to="/app/orders">Ver todos</Link>} />
            <CardContent className="space-y-3">
              {orders.length === 0 ? <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No hay pedidos activos" description="Los pedidos asignados aparecerán aquí." /> : orders.map((order) => {
                const status = ORDER_STATUSES.find((item) => item.value === order.status);
                const table = one(order.table);
                const customer = one(order.customer);
                return <div key={order.id} className="flex flex-col gap-3 rounded-xl border border-ink-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-ink-900">Pedido #{order.order_number}</span><Badge color={status?.color ?? 'slate'}>{status?.label ?? order.status}</Badge></div>
                    <p className="mt-1 text-sm text-ink-500">{table ? `Mesa ${table.number}` : 'Sin mesa'} · {customer ? `${customer.first_name} ${customer.last_name}` : 'Cliente sin registrar'} · {formatTime(order.created_at)}</p>
                    <p className="mt-1 font-semibold">{formatCurrency(Number(order.total))}</p>
                  </div>
                  <Button variant="secondary" size="sm" icon={<ReceiptText className="h-4 w-4" />} loading={requesting === order.id} onClick={() => void requestBill(order)}>Solicitar cuenta</Button>
                </div>;
              })}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
