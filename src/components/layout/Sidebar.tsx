import { NavLink } from 'react-router-dom';
import {
  BarChart3, Beer, Bell, BookOpen, ChefHat, CircleUserRound, ClipboardList,
  CreditCard, LayoutDashboard, MessageSquare, ReceiptText, Settings2, ShoppingBag,
  Ticket, Timer, UtensilsCrossed, Wallet, X,
} from 'lucide-react';
import type { AppRole } from '@/types/database';
import { cn } from '@/lib/utils';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: AppRole[];
  group: string;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/app/dashboard', label: 'Panel', icon: LayoutDashboard, group: 'General' },
  { to: '/app/orders', label: 'Pedidos', icon: ClipboardList, group: 'General' },
  { to: '/app/tables', label: 'Mesas', icon: UtensilsCrossed, group: 'General' },
  { to: '/app/reservations', label: 'Reservas', icon: BookOpen, group: 'General' },
  { to: '/app/customers', label: 'Clientes', icon: CircleUserRound, group: 'General' },
  { to: '/app/products', label: 'Productos', icon: ShoppingBag, group: 'Carta', roles: ['admin', 'supervisor', 'waiter'] },
  { to: '/app/categories', label: 'Categorías', icon: Beer, group: 'Carta', roles: ['admin', 'supervisor'] },
  { to: '/app/waiter', label: 'Panel meseros', icon: Ticket, group: 'Operación', roles: ['admin', 'supervisor', 'waiter'] },
  { to: '/app/kitchen', label: 'Cocina (KDS)', icon: ChefHat, group: 'Operación', roles: ['admin', 'supervisor', 'cook'] },
  { to: '/app/queue', label: 'Cola y turnos', icon: Timer, group: 'Operación', roles: ['admin', 'supervisor', 'waiter'] },
  { to: '/app/cash', label: 'Caja', icon: Wallet, group: 'Economía', roles: ['admin', 'supervisor', 'cashier'] },
  { to: '/app/payments', label: 'Pagos', icon: CreditCard, group: 'Economía', roles: ['admin', 'supervisor', 'cashier'] },
  { to: '/app/reports', label: 'Reportes', icon: BarChart3, group: 'Economía', roles: ['admin', 'supervisor'] },
  { to: '/app/messages', label: 'Mensajería', icon: MessageSquare, group: 'Equipo' },
  { to: '/app/notifications', label: 'Notificaciones', icon: Bell, group: 'Equipo' },
  { to: '/app/users', label: 'Usuarios', icon: Settings2, group: 'Administración', roles: ['admin'] },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  role: AppRole | null;
}

export function Sidebar({ open, onClose, role }: SidebarProps) {
  const visible = NAV_ITEMS.filter((item) => !item.roles || (role && item.roles.includes(role)));
  const groups = [...new Set(visible.map((item) => item.group))];

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-ink-950/50 lg:hidden" onClick={onClose} />}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-ink-800 bg-ink-900 transition-transform duration-200 lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      )}>
        <div className="flex h-16 items-center justify-between border-b border-ink-800 px-5">
          <NavLink to="/app/dashboard" onClick={onClose} className="flex items-center gap-3 text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600"><UtensilsCrossed className="h-5 w-5" /></span>
            <span>
              <span className="block text-sm font-bold leading-tight">Restaurant Pro</span>
              <span className="block text-[11px] text-ink-400">Gestión integral</span>
            </span>
          </NavLink>
          <button className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-800 lg:hidden" onClick={onClose} aria-label="Cerrar menú"><X className="h-5 w-5" /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {groups.map((group) => (
            <div key={group} className="mb-5">
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-ink-500">{group}</p>
              <div className="space-y-1">
                {visible.filter((item) => item.group === group).map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={onClose}
                    className={({ isActive }) => cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-300 hover:bg-ink-800 hover:text-white',
                    )}
                  >
                    <item.icon className="h-[18px] w-[18px] shrink-0" />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-ink-800 p-3">
          <a href="/queue-display" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink-300 hover:bg-ink-800 hover:text-white">
            <ReceiptText className="h-[18px] w-[18px]" /> Pantalla pública
          </a>
        </div>
      </aside>
    </>
  );
}
