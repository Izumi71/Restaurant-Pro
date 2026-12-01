import { BrowserRouter } from 'react-router-dom';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { SetupScreen } from '@/components/SetupScreen';
import { AppRoutes } from '@/routes/AppRoutes';
import { isSupabaseConfigured } from '@/lib/env';

export default function App() {
  if (!isSupabaseConfigured) return <SetupScreen />;

  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
