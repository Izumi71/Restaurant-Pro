import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, UserCog, Users } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EmptyState, LoadingPage, PageHeader } from '@/components/ui/Feedback';
import { Select } from '@/components/ui/Field';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { ROLES } from '@/lib/constants';
import { supabase } from '@/lib/supabase';
import { formatDate, getErrorMessage } from '@/lib/utils';
import type { AppRole, Profile } from '@/types/database';

type UserRow = Pick<Profile, 'id' | 'email' | 'full_name' | 'phone' | 'role' | 'active' | 'created_at'>;

export function UsersPage() {
  const { user: currentUser, role: currentRole } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,full_name,phone,role,active,created_at')
      .order('full_name', { ascending: true });
    if (error) throw error;
    setUsers((data ?? []) as UserRow[]);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try { await load(); } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setLoading(false); }
  }, [load, toast]);

  useEffect(() => { void refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return users;
    return users.filter((item) =>
      [item.full_name, item.email ?? '', item.phone ?? '', item.role].some((value) => value.toLocaleLowerCase().includes(term)),
    );
  }, [users, search]);

  const changeRole = async (target: UserRow, role: AppRole) => {
    if (target.id === currentUser?.id) {
      toast.error('No puedes cambiar tu propio rol desde esta pantalla.');
      return;
    }
    setSavingId(target.id);
    try {
      const { error } = await supabase.from('profiles').update({ role }).eq('id', target.id);
      if (error) throw error;
      toast.success(`Rol actualizado para ${target.full_name || target.email || 'el usuario'}.`);
      await load();
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setSavingId(null); }
  };

  const toggleActive = async (target: UserRow) => {
    if (target.id === currentUser?.id) {
      toast.error('No puedes desactivar tu propia cuenta.');
      return;
    }
    setSavingId(target.id);
    try {
      const { error } = await supabase.from('profiles').update({ active: !target.active }).eq('id', target.id);
      if (error) throw error;
      toast.success(target.active ? 'Cuenta desactivada.' : 'Cuenta activada.');
      await load();
    } catch (error) { toast.error(getErrorMessage(error)); }
    finally { setSavingId(null); }
  };

  const columns: Column<UserRow>[] = [
    { key: 'person', header: 'Usuario', render: (row) => <div><p className="font-semibold text-ink-900">{row.full_name || 'Sin nombre'}</p><p className="text-xs text-ink-500">{row.email ?? 'Sin correo'}</p>{row.phone && <p className="text-xs text-ink-400">{row.phone}</p>}</div> },
    { key: 'role', header: 'Rol', render: (row) => <Select aria-label={`Rol de ${row.full_name}`} className="min-w-36" value={row.role} disabled={savingId === row.id || row.id === currentUser?.id} onChange={(event) => void changeRole(row, event.target.value as AppRole)}>{ROLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select> },
    { key: 'status', header: 'Estado', render: (row) => <div className="flex items-center gap-2"><Badge color={row.active ? 'emerald' : 'rose'}>{row.active ? 'Activo' : 'Inactivo'}</Badge><Button size="sm" variant="ghost" disabled={savingId === row.id || row.id === currentUser?.id} onClick={() => void toggleActive(row)}>{row.active ? 'Desactivar' : 'Activar'}</Button></div> },
    { key: 'created', header: 'Registro', render: (row) => formatDate(row.created_at) },
  ];

  if (currentRole !== 'admin') {
    return <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Acceso restringido" description="Solo el administrador puede gestionar las cuentas y sus roles." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Usuarios y permisos" description="Consulta las cuentas registradas, asigna roles y activa o desactiva el acceso." actions={<Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void refresh()} loading={loading}>Actualizar</Button>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5"><div className="flex items-center gap-3"><Users className="h-5 w-5 text-brand-600" /><span className="text-sm text-ink-500">Usuarios registrados</span></div><p className="mt-2 text-2xl font-bold">{users.length}</p></div>
        <div className="card p-5"><div className="flex items-center gap-3"><UserCog className="h-5 w-5 text-emerald-600" /><span className="text-sm text-ink-500">Cuentas activas</span></div><p className="mt-2 text-2xl font-bold">{users.filter((item) => item.active).length}</p></div>
        <div className="card p-5"><div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-violet-600" /><span className="text-sm text-ink-500">Administradores</span></div><p className="mt-2 text-2xl font-bold">{users.filter((item) => item.role === 'admin').length}</p></div>
      </div>
      <Card>
        <CardHeader title="Cuentas del sistema" subtitle="Los usuarios se registran desde Supabase Auth; aquí se administran sus perfiles y permisos." />
        <CardContent>
          {loading ? <LoadingPage label="Cargando usuarios…" /> : users.length === 0 ? <EmptyState title="No hay perfiles" description="Cuando se registren usuarios, aparecerán aquí." /> : (
            <DataTable data={filtered} columns={columns} rowKey={(row) => row.id} search={search} onSearchChange={setSearch} searchPlaceholder="Buscar por nombre, correo o rol…" emptyTitle="Sin coincidencias" emptyDescription="Prueba con otro término de búsqueda." />
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-ink-400">Esta pantalla no crea ni elimina usuarios de Authentication. Para crear una cuenta, utiliza Authentication → Users en Supabase y luego asigna su rol aquí.</p>
    </div>
  );
}
