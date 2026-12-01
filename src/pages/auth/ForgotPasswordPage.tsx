import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Mail } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field, Input } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { recoverSchema, type RecoverForm } from '@/schemas';
import { getErrorMessage } from '@/lib/utils';

export function ForgotPasswordPage() {
  const { success, error } = useToast();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RecoverForm>({ resolver: zodResolver(recoverSchema) });

  const onSubmit = async (data: RecoverForm) => {
    try {
      const { error: authError } = await supabase.auth.resetPasswordForEmail(data.email, { redirectTo: `${window.location.origin}/reset-password` });
      if (authError) throw authError;
      success('Te hemos enviado un enlace para restablecer tu contraseña.');
    } catch (err) { error(getErrorMessage(err)); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 p-4">
      <div className="w-full max-w-md card p-8">
        <Link to="/login" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" /> Volver al inicio</Link>
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-100 text-brand-600"><Mail className="h-6 w-6" /></div>
        <h1 className="text-2xl font-bold text-ink-900">Recuperar contraseña</h1>
        <p className="mt-2 text-sm text-ink-500">Ingresa tu correo y te enviaremos un enlace seguro para crear una contraseña nueva.</p>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Field label="Correo electrónico" error={errors.email?.message}><Input type="email" placeholder="nombre@restaurante.com" {...register('email')} /></Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Enviar enlace</Button>
        </form>
      </div>
    </div>
  );
}
