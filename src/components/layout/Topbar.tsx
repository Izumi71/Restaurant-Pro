import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, Search, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/hooks/useNotifications';
import { NAV_ITEMS } from './Sidebar';
import { ROLES } from '@/lib/constants';
import { cn, formatDateTime, initials } from '@/lib/utils';
import type { AppNotification } from '@/types/database';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const navigate = useNavigate();
  const { profile, signOut, role } = useAuth();
  const { notifications, unread, markAsRead, markAllAsRead } = useNotifications();
  const [query, setQuery] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return NAV_ITEMS.filter((item) => !item.roles || (role && item.roles.includes(role)))
      .filter((item) => item.label.toLowerCase().includes(term))
      .slice(0, 6);
  }, [query, role]);

  const roleLabel = ROLES.find((item) => item.value === role)?.label ?? 'Sin rol';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200 bg-white/95 px-4 backdrop-blur sm:px-6">
      <button className="btn-ghost btn-icon lg:hidden" onClick={onMenuClick} aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
      <div ref={searchRef} className="relative hidden max-w-md flex-1 sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          className="input pl-9"
          placeholder="Buscar módulos…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && results[0]) { navigate(results[0].to); setQuery(''); } }}
        />
        {query && (
          <div className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl">
            {results.length ? results.map((item) => (
              <button key={item.to} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-ink-50" onClick={() => { navigate(item.to); setQuery(''); }}>
                <item.icon className="h-4 w-4 text-ink-400" /> {item.label}
              </button>
            )) : <p className="px-4 py-3 text-sm text-ink-500">Sin resultados</p>}
          </div>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <div className="relative">
          <button className="btn-ghost btn-icon relative" onClick={() => { setShowNotifications((v) => !v); setShowProfile(false); }} aria-label="Notificaciones">
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
          </button>
          {showNotifications && (
            <div className="absolute right-0 top-12 z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
                <p className="font-semibold text-ink-900">Notificaciones</p>
                <button className="text-xs font-medium text-brand-600 hover:underline" onClick={() => void markAllAsRead()}>Marcar leídas</button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {notifications.length === 0 ? <p className="px-4 py-8 text-center text-sm text-ink-500">No hay notificaciones</p> : notifications.slice(0, 12).map((item: AppNotification) => (
                  <button key={item.id} onClick={() => void markAsRead(item.id)} className={cn('flex w-full gap-3 border-b border-ink-100 px-4 py-3 text-left hover:bg-ink-50', !item.read_at && 'bg-brand-50/50')}>
                    <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', item.read_at ? 'bg-ink-300' : 'bg-brand-500')} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink-800">{item.title}</span>
                      <span className="block truncate text-xs text-ink-500">{item.body}</span>
                      <span className="mt-0.5 block text-[10px] text-ink-400">{formatDateTime(item.created_at)}</span>
                    </span>
                  </button>
                ))}
              </div>
              <button className="w-full px-4 py-3 text-center text-xs font-semibold text-brand-600 hover:bg-ink-50" onClick={() => { navigate('/app/notifications'); setShowNotifications(false); }}>Ver todas</button>
            </div>
          )}
        </div>
        <div className="relative">
          <button className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-ink-100" onClick={() => { setShowProfile((v) => !v); setShowNotifications(false); }}>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{initials(profile?.full_name ?? 'U')}</span>
            <span className="hidden text-left lg:block">
              <span className="block text-xs font-semibold text-ink-800">{profile?.full_name ?? 'Usuario'}</span>
              <span className="block text-[10px] text-ink-500">{roleLabel}</span>
            </span>
            <ChevronDown className="hidden h-4 w-4 text-ink-400 sm:block" />
          </button>
          {showProfile && (
            <div className="absolute right-0 top-12 z-30 w-56 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-xl">
              <div className="border-b border-ink-100 px-4 py-3">
                <p className="truncate text-sm font-semibold text-ink-900">{profile?.full_name}</p>
                <p className="truncate text-xs text-ink-500">{profile?.email ?? roleLabel}</p>
              </div>
              <button className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50" onClick={() => { navigate('/app/notifications'); setShowProfile(false); }}><UserRound className="h-4 w-4" /> Mi actividad</button>
              <button className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-rose-600 hover:bg-rose-50" onClick={() => void signOut()}><LogOut className="h-4 w-4" /> Cerrar sesión</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
