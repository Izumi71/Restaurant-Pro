import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChefHat, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { Field, Input } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { loginSchema, type LoginForm } from '@/schemas';
import { getErrorMessage } from '@/lib/utils';

export function LoginPage() {
  const { signIn, session, loading } = useAuth();
  const { error } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  if (!loading && session) return <Navigate to="/app/dashboard" replace />;

  const onSubmit = async (data: LoginForm) => {
    try {
      await signIn(data.email, data.password);
      navigate('/app/dashboard', { replace: true });
    } catch (err) {
      error(getErrorMessage(err));
    }
  };

  return (
    <div className="flex min-h-screen">
      <div className="hidden w-1/2 flex-col justify-between bg-ink-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600"><ChefHat className="h-6 w-6" /></span>
          <div><p className="font-bold">Restaurant Pro</p><p className="text-xs text-ink-400">Gestión integral de restaurantes</p></div>
        </div>
        <div className="max-w-md">
          <h1 className="text-4xl font-bold leading-tight">Toda tu operación, en una sola plataforma.</h1>
          <p className="mt-4 text-ink-300">Pedidos, mesas, cocina, colas, reservas, caja y comunicación del equipo en tiempo real.</p>
          <div className="mt-10 grid grid-cols-3 gap-4 text-center">
            {[['24/7', 'Tiempo real'], ['100%', 'Conectado'], ['5', 'Roles activos']].map(([value, label]) => (
              <div key={label} className="rounded-xl border border-ink-700 bg-ink-800/60 p-4">
                <p className="text-xl font-bold text-brand-400">{value}</p><p className="mt-1 text-xs text-ink-400">{label}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-ink-500">© {new Date().getFullYear()} Restaurant Pro</p>
      </div>
      <div className="flex flex-1 items-center justify-center bg-white p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white"><ChefHat className="h-5 w-5" /></span>
            <p className="font-bold text-ink-900">Restaurant Pro</p>
          </div>
          <h2 className="text-2xl font-bold text-ink-900">Bienvenido de nuevo</h2>
          <p className="mt-1 text-sm text-ink-500">Ingresa tus credenciales para continuar.</p>
          <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4">
            <Field label="Correo electrónico" error={errors.email?.message}>
              <div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" /><Input className="pl-9" type="email" autoComplete="email" placeholder="nombre@restaurante.com" {...register('email')} /></div>
            </Field>
            <Field label="Contraseña" error={errors.password?.message}>
              <div className="relative"><LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" /><Input className="pl-9 pr-10" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" {...register('password')} />
                <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600" onClick={() => setShowPassword((v) => !v)} aria-label="Mostrar contraseña">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
              </div>
            </Field>
            <div className="flex justify-end"><Link to="/forgot-password" className="text-xs font-semibold text-brand-600 hover:underline">¿Olvidaste tu contraseña?</Link></div>
            <Button type="submit" className="w-full" loading={isSubmitting}>Iniciar sesión</Button>
          </form>
        </div>
      </div>
    </div>
  );
}
