import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useAuth } from '@/contexts/AuthContext';

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { role } = useAuth();

  return (
    <div className="min-h-screen bg-ink-50">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} role={role} />
      <div className="lg:pl-64">
        <Topbar onMenuClick={() => setMenuOpen(true)} />
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
