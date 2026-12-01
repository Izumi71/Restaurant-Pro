import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChefHat, CheckCircle2, Clock3, RefreshCw, Utensils } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader } from '@/components/ui/Feedback';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { supabase } from '@/lib/supabase';
import { formatTime, getErrorMessage, minutesElapsed } from '@/lib/utils';
import type { OrderStatus } from '@/types/database';

interface KitchenItem {
  id: string;
  quantity: number;
  notes: string | null;
  product: { name: string } | { name: string }[] | null;
}
interface KitchenOrder {
  id: string;
  order_number: number;
  status: OrderStatus;
  notes: string | null;
  created_at: string;
  table: { number: number } | { number: number }[] | null;
  items: KitchenItem[];
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? ((value[0] as T | undefined) ?? null) : (value as T);
}

export function KitchenPage() {
  const toast = useToast();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('orders')
      .select('id,order_number,status,notes,created_at,table:restaurant_tables!orders_table_id_fkey(number),items:order_items(id,quantity,notes,product:products(name))')
      .in('status', ['pending', 'confirmed', 'preparing'])
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    setOrders(((data ?? []) as unknown as KitchenOrder[]).map((order) => ({
      ...order,
      table: first(order.table),
      items: (order.items ?? []).map((item) => ({ ...item, product: first(item.product) })),
    })));
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try { await load(); } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setLoading(false); }
  }, [load, toast]);

  useEffect(() => { void refresh(); }, [refresh]);
  useRealtimeTables(['orders', 'order_items'], () => { void load().catch((error) => toast.error(getErrorMessage(error))); });

  const grouped = useMemo(() => ({
    pending: orders.filter((order) => order.status === 'pending' || order.status === 'confirmed'),
    preparing: orders.filter((order) => order.status === 'preparing'),
  }), [orders]);

  const advance = async (order: KitchenOrder) => {
    const next: OrderStatus = order.status === 'preparing' ? 'ready' : 'preparing';
    setBusyId(order.id);
    try {
      const { error } = await supabase.rpc('update_order_status', {
        p_order_id: order.id,
        p_status: next,
        p_reason: next === 'ready' ? 'Pedido terminado en cocina' : 'Iniciado en cocina',
      });
      if (error) throw error;
      toast.success(next === 'ready' ? `Pedido #${order.order_number} listo.` : `Pedido #${order.order_number} en preparación.`);
      await load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally { setBusyId(null); }
  };

  const OrderCard = ({ order }: { order: KitchenOrder }) => {
    const table = first(order.table);
    const isPreparing = order.status === 'preparing';
    return (
      <article className="rounded-xl border border-ink-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xl font-bold text-ink-900">Pedido #{order.order_number}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-500">
              <span className="flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {formatTime(order.created_at)}</span>
              <span>·</span><span>{table ? `Mesa ${table.number}` : 'Sin mesa asignada'}</span>
              <span>·</span><span>{minutesElapsed(order.created_at)} min</span>
            </p>
          </div>
          <Badge color={isPreparing ? 'violet' : 'amber'}>{isPreparing ? 'En preparación' : 'Pendiente'}</Badge>
        </div>
        <ul className="mt-4 space-y-2 border-t border-ink-100 pt-3">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 text-sm">
              <span className="font-semibold text-ink-800">{item.quantity} × {first(item.product)?.name ?? 'Producto'}</span>
              {item.notes && <span className="max-w-[55%] text-right text-xs text-ink-500">{item.notes}</span>}
            </li>
          ))}
        </ul>
        {order.notes && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Nota: {order.notes}</p>}
        <Button className="mt-4 w-full" icon={isPreparing ? <CheckCircle2 className="h-4 w-4" /> : <ChefHat className="h-4 w-4" />} loading={busyId === order.id} onClick={() => void advance(order)}>
          {isPreparing ? 'Marcar como listo' : 'Iniciar preparación'}
        </Button>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Cocina (KDS)" description="Visualiza los pedidos pendientes y actualiza su preparación." actions={<Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()} loading={loading}>Actualizar</Button>} />
      {loading ? <LoadingPage label="Cargando pedidos de cocina…" /> : orders.length === 0 ? (
        <EmptyState icon={<Utensils className="h-6 w-6" />} title="Cocina al día" description="No hay pedidos pendientes ni en preparación." />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader title="Pendientes" subtitle="Pedidos que deben comenzar a prepararse" action={<Badge color="amber">{grouped.pending.length}</Badge>} />
            <CardContent className="space-y-3">
              {grouped.pending.length ? grouped.pending.map((order) => <OrderCard key={order.id} order={order} />) : <p className="py-8 text-center text-sm text-ink-500">No hay pedidos pendientes.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="En preparación" subtitle="Pedidos que están siendo elaborados" action={<Badge color="violet">{grouped.preparing.length}</Badge>} />
            <CardContent className="space-y-3">
              {grouped.preparing.length ? grouped.preparing.map((order) => <OrderCard key={order.id} order={order} />) : <p className="py-8 text-center text-sm text-ink-500">No hay pedidos en preparación.</p>}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
