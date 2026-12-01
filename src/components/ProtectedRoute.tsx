import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { LoadingPage } from '@/components/ui/Feedback';
import type { AppRole } from '@/types/database';

interface ProtectedRouteProps {
  children: ReactNode;
  roles?: AppRole[];
}

export function ProtectedRoute({ children, roles }: ProtectedRouteProps) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingPage label="Verificando sesión…" />;
  if (!session) return <Navigate to="/login" state={{ from: location }} replace />;
  if (!profile?.active) return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 p-4">
      <div className="card max-w-md p-8 text-center">
        <h1 className="text-xl font-bold text-ink-900">Cuenta inactiva</h1>
        <p className="mt-2 text-sm text-ink-500">Tu cuenta no tiene acceso al sistema. Contacta al administrador.</p>
      </div>
    </div>
  );
  if (roles && !roles.includes(profile.role)) return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}
