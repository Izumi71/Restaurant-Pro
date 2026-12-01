import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  CircleDollarSign,
  CreditCard,
  MessageSquare,
  PackageCheck,
  ReceiptText,
  ShoppingBag,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { EmptyState, LoadingPage, PageHeader } from '@/components/ui/Feedback';
import { Select } from '@/components/ui/Field';
import { useNotifications } from '@/hooks/useNotifications';
import { formatDateTime } from '@/lib/utils';
import type { AppNotification } from '@/types/database';

type ReadFilter = 'all' | 'unread' | 'read';

const NOTIFICATION_TYPES = [
  { value: 'all', label: 'Todos los tipos' },
  { value: 'new_order', label: 'Nuevo pedido' },
  { value: 'order_ready', label: 'Pedido listo' },
  { value: 'new_message', label: 'Nuevo mensaje' },
  { value: 'turn_called', label: 'Turno llamado' },
  { value: 'payment', label: 'Pago' },
  { value: 'bill_request', label: 'Solicitud de cuenta' },
];

function notificationIcon(type: string) {
  switch (type) {
    case 'new_order':
      return ShoppingBag;
    case 'order_ready':
      return PackageCheck;
    case 'new_message':
      return MessageSquare;
    case 'turn_called':
      return Bell;
    case 'payment':
      return CreditCard;
    case 'bill_request':
      return ReceiptText;
    default:
      return CircleDollarSign;
  }
}

function notificationTypeLabel(type: string): string {
  return NOTIFICATION_TYPES.find((item) => item.value === type)?.label ?? 'Notificación';
}

function notificationColor(type: string): string {
  switch (type) {
    case 'new_order':
      return 'bg-sky-50 text-sky-600';
    case 'order_ready':
      return 'bg-emerald-50 text-emerald-600';
    case 'new_message':
      return 'bg-violet-50 text-violet-600';
    case 'turn_called':
      return 'bg-amber-50 text-amber-600';
    case 'payment':
      return 'bg-brand-50 text-brand-600';
    case 'bill_request':
      return 'bg-rose-50 text-rose-600';
    default:
      return 'bg-ink-100 text-ink-600';
  }
}

export default function NotificationsPage() {
  const { notifications, loading, unread, markAsRead, markAllAsRead } = useNotifications();
  const [typeFilter, setTypeFilter] = useState('all');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const filtered = useMemo(() => {
    return notifications.filter((notification) => {
      if (typeFilter !== 'all' && notification.type !== typeFilter) return false;
      if (readFilter === 'unread' && notification.read_at) return false;
      if (readFilter === 'read' && !notification.read_at) return false;
      return true;
    });
  }, [notifications, readFilter, typeFilter]);

  const handleMarkAsRead = async (notification: AppNotification) => {
    if (notification.read_at || markingId) return;
    setMarkingId(notification.id);
    try {
      await markAsRead(notification.id);
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAll = async () => {
    if (markingAll || unread === 0) return;
    setMarkingAll(true);
    try {
      await markAllAsRead();
    } finally {
      setMarkingAll(false);
    }
  };

  if (loading) return <LoadingPage label="Cargando notificaciones…" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificaciones"
        description="Revisa avisos del sistema, pedidos, mensajes y pagos."
        actions={
          <Button
            variant="secondary"
            icon={<CheckCheck className="h-4 w-4" />}
            onClick={() => void handleMarkAll()}
            loading={markingAll}
            disabled={unread === 0}
          >
            Marcar todas como leídas
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Centro de notificaciones"
          subtitle={`${unread} sin leer · ${notifications.length} en total`}
          action={
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                aria-label="Filtrar por tipo"
                className="sm:w-52"
              >
                {NOTIFICATION_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </Select>
              <Select
                value={readFilter}
                onChange={(event) => setReadFilter(event.target.value as ReadFilter)}
                aria-label="Filtrar por estado de lectura"
                className="sm:w-44"
              >
                <option value="all">Todas</option>
                <option value="unread">No leídas</option>
                <option value="read">Leídas</option>
              </Select>
            </div>
          }
        />
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<BellOff className="h-6 w-6" />}
                title="No hay notificaciones"
                description={
                  notifications.length === 0
                    ? 'Cuando haya actividad importante, aparecerá aquí.'
                    : 'No hay notificaciones que coincidan con los filtros seleccionados.'
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-ink-100">
              {filtered.map((notification) => {
                const Icon = notificationIcon(notification.type);
                const isUnread = !notification.read_at;
                return (
                  <li
                    key={notification.id}
                    className={`flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start sm:justify-between ${
                      isUnread ? 'bg-brand-50/30' : 'bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 gap-3">
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${notificationColor(notification.type)}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-ink-900">{notification.title}</p>
                          {isUnread && (
                            <Badge color="sky" dot>
                              No leída
                            </Badge>
                          )}
                          <Badge color="slate">{notificationTypeLabel(notification.type)}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-ink-600">{notification.body}</p>
                        <p className="mt-2 text-xs text-ink-400">{formatDateTime(notification.created_at)}</p>
                      </div>
                    </div>
                    <div className="shrink-0 sm:pl-4">
                      {isUnread ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleMarkAsRead(notification)}
                          loading={markingId === notification.id}
                        >
                          Marcar como leída
                        </Button>
                      ) : (
                        <span className="inline-flex items-center rounded-lg px-3 py-2 text-xs font-medium text-ink-400">
                          Leída
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
