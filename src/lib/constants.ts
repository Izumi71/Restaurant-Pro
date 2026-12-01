import type { AppRole, OrderStatus, ReservationStatus, TableStatus, TurnStatus } from '@/types/database';

export const ROLES: { value: AppRole; label: string; description: string }[] = [
  { value: 'admin', label: 'Administrador', description: 'Acceso completo al sistema' },
  { value: 'supervisor', label: 'Supervisor', description: 'Supervisión de operaciones y reportes' },
  { value: 'waiter', label: 'Mesero', description: 'Mesas, pedidos y clientes' },
  { value: 'cook', label: 'Cocinero', description: 'Pantalla de cocina y estados' },
  { value: 'cashier', label: 'Cajero', description: 'Caja, pagos y ventas' },
];

export const TABLE_STATUSES: { value: TableStatus; label: string; color: string }[] = [
  { value: 'available', label: 'Disponible', color: 'emerald' },
  { value: 'occupied', label: 'Ocupada', color: 'rose' },
  { value: 'reserved', label: 'Reservada', color: 'amber' },
  { value: 'cleaning', label: 'En limpieza', color: 'sky' },
];

export const ORDER_STATUSES: { value: OrderStatus; label: string; color: string }[] = [
  { value: 'pending', label: 'Pendiente', color: 'amber' },
  { value: 'confirmed', label: 'Confirmado', color: 'sky' },
  { value: 'preparing', label: 'En preparación', color: 'violet' },
  { value: 'ready', label: 'Listo', color: 'emerald' },
  { value: 'delivered', label: 'Entregado', color: 'slate' },
  { value: 'cancelled', label: 'Cancelado', color: 'rose' },
];

export const RESERVATION_STATUSES: { value: ReservationStatus; label: string; color: string }[] = [
  { value: 'pending', label: 'Pendiente', color: 'amber' },
  { value: 'confirmed', label: 'Confirmada', color: 'emerald' },
  { value: 'in_progress', label: 'En atención', color: 'sky' },
  { value: 'finished', label: 'Finalizada', color: 'slate' },
  { value: 'cancelled', label: 'Cancelada', color: 'rose' },
];

export const TURN_STATUSES: { value: TurnStatus; label: string; color: string }[] = [
  { value: 'waiting', label: 'En espera', color: 'amber' },
  { value: 'called', label: 'Llamado', color: 'sky' },
  { value: 'attending', label: 'Atendiendo', color: 'violet' },
  { value: 'attended', label: 'Atendido', color: 'emerald' },
  { value: 'cancelled', label: 'Cancelado', color: 'slate' },
  { value: 'absent', label: 'Ausente', color: 'rose' },
];

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'wallet', label: 'Billetera digital' },
] as const;

export const QUEUE_SERVICES = [
  { value: 'mesa', label: 'Mesa', prefix: 'M' },
  { value: 'barra', label: 'Barra', prefix: 'B' },
  { value: 'para_llevar', label: 'Para llevar', prefix: 'L' },
] as const;

export const STATUS_COLORS: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  rose: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  slate: 'bg-slate-100 text-slate-700 ring-slate-600/20',
};
