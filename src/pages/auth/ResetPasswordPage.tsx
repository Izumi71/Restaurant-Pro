import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { Field, Input } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { getErrorMessage } from '@/lib/utils';

const schema = z.object({ password: z.string().min(6, 'Mínimo 6 caracteres'), confirm: z.string() }).refine((data) => data.password === data.confirm, { message: 'Las contraseñas no coinciden', path: ['confirm'] });
type Form = z.infer<typeof schema>;

export function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const { success, error } = useToast();
  const navigate = useNavigate();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) });

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes('type=recovery')) setReady(true);
    supabase.auth.getSession().then(({ data }) => { if (data.session?.user?.aud === 'authenticated') setReady(true); });
  }, []);

  const onSubmit = async (data: Form) => {
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: data.password });
      if (updateError) throw updateError;
      success('Contraseña actualizada correctamente.');
      navigate('/app/dashboard', { replace: true });
    } catch (err) { error(getErrorMessage(err)); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 p-4">
      <div className="w-full max-w-md card p-8">
        <h1 className="text-2xl font-bold text-ink-900">Nueva contraseña</h1>
        <p className="mt-2 text-sm text-ink-500">{ready ? 'Elige una contraseña segura para tu cuenta.' : 'Abre el enlace de recuperación enviado a tu correo para continuar.'}</p>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
          <Field label="Nueva contraseña" error={errors.password?.message}><Input type="password" disabled={!ready} {...register('password')} /></Field>
          <Field label="Confirmar contraseña" error={errors.confirm?.message}><Input type="password" disabled={!ready} {...register('confirm')} /></Field>
          <Button type="submit" className="w-full" disabled={!ready} loading={isSubmitting}>Guardar contraseña</Button>
        </form>
      </div>
    </div>
  );
}
