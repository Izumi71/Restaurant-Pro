import { useCallback, useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Banknote, Calculator, Lock, LockOpen, MinusCircle, PlusCircle, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EmptyState, PageHeader, StatCard } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { supabase } from '@/lib/supabase';
import { formatCurrency, formatDateTime, getErrorMessage } from '@/lib/utils';
import {
  cashClosingSchema,
  cashMovementSchema,
  cashOpeningSchema,
  type CashClosingForm,
  type CashMovementForm,
  type CashOpeningForm,
} from '@/schemas';
import type { CashMovement, CashRegister, Payment } from '@/types/database';

type CashRegisterRow = CashRegister & { opener?: { id: string; full_name: string } | null };

export function CashPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [openRegister, setOpenRegister] = useState<CashRegisterRow | null>(null);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [history, setHistory] = useState<CashRegisterRow[]>([]);
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const openForm = useForm<CashOpeningForm>({
    resolver: zodResolver(cashOpeningSchema),
    defaultValues: { initial_amount: 0 },
  });
  const movementForm = useForm<CashMovementForm>({
    resolver: zodResolver(cashMovementSchema),
    defaultValues: { type: 'income', amount: 0, concept: '' },
  });
  const closeForm = useForm<CashClosingForm>({
    resolver: zodResolver(cashClosingSchema),
    defaultValues: { actual_amount: 0 },
  });

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data: reg, error: regErr } = await supabase
        .from('cash_registers')
        .select('*, opener:profiles!cash_registers_opened_by_fkey(id,full_name)')
        .eq('opened_by', user.id)
        .eq('status', 'open')
        .maybeSingle();
      if (regErr) throw regErr;
      const current = (reg as CashRegisterRow | null) ?? null;
      setOpenRegister(current);

      if (current) {
        const [movRes, payRes] = await Promise.all([
          supabase
            .from('cash_movements')
            .select('*')
            .eq('cash_register_id', current.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('payments')
            .select('*, order:orders(id,order_number,total)')
            .eq('cash_register_id', current.id)
            .eq('status', 'completed')
            .order('created_at', { ascending: false }),
        ]);
        if (movRes.error) throw movRes.error;
        if (payRes.error) throw payRes.error;
        setMovements((movRes.data as CashMovement[]) ?? []);
        setPayments((payRes.data as Payment[]) ?? []);
      } else {
        setMovements([]);
        setPayments([]);
      }

      let historyQuery = supabase
        .from('cash_registers')
        .select('*, opener:profiles!cash_registers_opened_by_fkey(id,full_name)')
        .eq('opened_by', user.id)
        .eq('status', 'closed')
        .order('closed_at', { ascending: false });
      if (historyFrom) historyQuery = historyQuery.gte('closed_at', `${historyFrom}T00:00:00`);
      if (historyTo) historyQuery = historyQuery.lte('closed_at', `${historyTo}T23:59:59.999`);
      const { data: hist, error: histErr } = await historyQuery.limit(50);
      if (histErr) throw histErr;
      setHistory((hist as CashRegisterRow[]) ?? []);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [user, toast, historyFrom, historyTo]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeTables(['cash_registers', 'cash_movements', 'payments'], () => {
    void load();
  });

  const incomeMovements = useMemo(
    () => movements.filter((m) => m.type === 'income').reduce((s, m) => s + Number(m.amount), 0),
    [movements],
  );
  const expenseMovements = useMemo(
    () => movements.filter((m) => m.type === 'expense').reduce((s, m) => s + Number(m.amount), 0),
    [movements],
  );
  const paymentsTotal = useMemo(() => payments.reduce((s, p) => s + Number(p.amount), 0), [payments]);
  const expectedBalance = useMemo(
    () => Number(openRegister?.initial_amount ?? 0) + incomeMovements - expenseMovements + paymentsTotal,
    [openRegister, incomeMovements, expenseMovements, paymentsTotal],
  );

  const onOpenCash = openForm.handleSubmit(async (values) => {
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('open_cash_register', { p_initial_amount: values.initial_amount });
      if (error) throw error;
      toast.success('Caja abierta correctamente.');
      setOpenModal(false);
      openForm.reset({ initial_amount: 0 });
      await load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  });

  const onAddMovement = movementForm.handleSubmit(async (values) => {
    if (!openRegister || !user) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.from('cash_movements').insert({
        cash_register_id: openRegister.id,
        type: values.type,
        amount: values.amount,
        concept: values.concept,
        created_by: user.id,
      });
      if (error) throw error;
      toast.success('Movimiento registrado.');
      movementForm.reset({ type: values.type, amount: 0, concept: '' });
      await load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  });

  const onCloseCash = closeForm.handleSubmit(async (values) => {
    if (!openRegister) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('close_cash_register', {
        p_cash_register_id: openRegister.id,
        p_actual_amount: values.actual_amount,
      });
      if (error) throw error;
      const closed = data as CashRegister;
      const diff = Number(closed.difference ?? 0);
      if (Math.abs(diff) > 0.009) {
        toast.toast(`Caja cerrada con diferencia de ${formatCurrency(diff)}.`, 'warning');
      } else {
        toast.success('Caja cerrada correctamente.');
      }
      setCloseModal(false);
      closeForm.reset({ actual_amount: 0 });
      await load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  });

  const movementColumns: Column<CashMovement>[] = [
    { key: 'date', header: 'Fecha', render: (r) => formatDateTime(r.created_at) },
    {
      key: 'type',
      header: 'Tipo',
      render: (r) => (
        <Badge color={r.type === 'income' ? 'emerald' : 'rose'}>
          {r.type === 'income' ? 'Ingreso' : 'Egreso'}
        </Badge>
      ),
    },
    { key: 'concept', header: 'Concepto', render: (r) => r.concept },
    {
      key: 'amount',
      header: 'Importe',
      render: (r) => (
        <span className={r.type === 'income' ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>
          {r.type === 'income' ? '+' : '-'}
          {formatCurrency(Number(r.amount))}
        </span>
      ),
      className: 'text-right',
    },
  ];

  const historyColumns: Column<CashRegisterRow>[] = [
    { key: 'opened', header: 'Apertura', render: (r) => formatDateTime(r.opened_at) },
    { key: 'closed', header: 'Cierre', render: (r) => formatDateTime(r.closed_at) },
    {
      key: 'initial',
      header: 'Inicial',
      render: (r) => formatCurrency(Number(r.initial_amount)),
      className: 'text-right',
    },
    {
      key: 'expected',
      header: 'Esperado',
      render: (r) => formatCurrency(Number(r.expected_amount ?? 0)),
      className: 'text-right',
    },
    {
      key: 'actual',
      header: 'Real',
      render: (r) => formatCurrency(Number(r.actual_amount ?? 0)),
      className: 'text-right',
    },
    {
      key: 'diff',
      header: 'Diferencia',
      render: (r) => {
        const diff = Number(r.difference ?? 0);
        return (
          <span className={Math.abs(diff) > 0.009 ? 'font-semibold text-rose-600' : 'text-emerald-600'}>
            {formatCurrency(diff)}
          </span>
        );
      },
      className: 'text-right',
    },
  ];

  const actualAmount = closeForm.watch('actual_amount');
  const closeDiff = Number(actualAmount || 0) - expectedBalance;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caja"
        description="Apertura, movimientos, cobros y cierre de tu caja."
        actions={
          !openRegister ? (
            <Button icon={<LockOpen className="h-4 w-4" />} onClick={() => setOpenModal(true)}>
              Abrir caja
            </Button>
          ) : (
            <Button
              variant="danger"
              icon={<Lock className="h-4 w-4" />}
              onClick={() => {
                closeForm.reset({ actual_amount: Number(expectedBalance.toFixed(2)) });
                setCloseModal(true);
              }}
            >
              Cerrar caja
            </Button>
          )
        }
      />

      {!loading && !openRegister && (
        <EmptyState
          icon={<Wallet className="h-6 w-6" />}
          title="No tienes una caja abierta"
          description="Abre una caja para registrar movimientos y cobrar pedidos."
          action={
            <Button icon={<LockOpen className="h-4 w-4" />} onClick={() => setOpenModal(true)}>
              Abrir caja
            </Button>
          }
        />
      )}

      {openRegister && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Monto inicial"
              value={formatCurrency(Number(openRegister.initial_amount))}
              icon={<Banknote className="h-5 w-5" />}
              color="brand"
            />
            <StatCard
              label="Ingresos"
              value={formatCurrency(incomeMovements)}
              icon={<PlusCircle className="h-5 w-5" />}
              color="emerald"
            />
            <StatCard
              label="Egresos"
              value={formatCurrency(expenseMovements)}
              icon={<MinusCircle className="h-5 w-5" />}
              color="amber"
            />
            <StatCard
              label="Pagos cobrados"
              value={formatCurrency(paymentsTotal)}
              icon={<Wallet className="h-5 w-5" />}
              color="sky"
            />
            <StatCard
              label="Saldo esperado"
              value={formatCurrency(expectedBalance)}
              icon={<Calculator className="h-5 w-5" />}
              color="violet"
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,360px)_1fr]">
            <Card>
              <CardHeader
                title="Registrar movimiento"
                subtitle={`Caja abierta el ${formatDateTime(openRegister.opened_at)}`}
              />
              <CardContent>
                <form className="space-y-4" onSubmit={onAddMovement}>
                  <Field label="Tipo" error={movementForm.formState.errors.type?.message} required>
                    <Select {...movementForm.register('type')}>
                      <option value="income">Ingreso</option>
                      <option value="expense">Egreso</option>
                    </Select>
                  </Field>
                  <Field label="Importe" error={movementForm.formState.errors.amount?.message} required>
                    <Input type="number" step="0.01" min="0" {...movementForm.register('amount')} />
                  </Field>
                  <Field label="Concepto" error={movementForm.formState.errors.concept?.message} required>
                    <Input {...movementForm.register('concept')} placeholder="Descripción del movimiento" />
                  </Field>
                  <div className="flex justify-end">
                    <Button type="submit" loading={submitting}>
                      Registrar movimiento
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Movimientos de caja" subtitle={`${movements.length} movimientos registrados`} />
              <CardContent className="p-0">
                <DataTable
                  data={movements}
                  columns={movementColumns}
                  loading={loading}
                  rowKey={(r) => r.id}
                  emptyTitle="Sin movimientos"
                  emptyDescription="Los ingresos y egresos aparecerán aquí."
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader title="Historial de cajas cerradas" subtitle="Cierres anteriores del usuario actual" />
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
            <Field label="Desde">
              <Input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <Input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} />
            </Field>
          </div>
          <DataTable
            data={history}
            columns={historyColumns}
            loading={loading}
            rowKey={(r) => r.id}
            emptyTitle="Sin cierres"
            emptyDescription="No hay cajas cerradas en el rango seleccionado."
          />
        </CardContent>
      </Card>

      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Abrir caja"
        description="Indica el monto inicial con el que comienzas el turno."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpenModal(false)}>
              Cancelar
            </Button>
            <Button loading={submitting} onClick={onOpenCash}>
              Abrir caja
            </Button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={onOpenCash}>
          <Field label="Monto inicial" error={openForm.formState.errors.initial_amount?.message} required>
            <Input type="number" step="0.01" min="0" {...openForm.register('initial_amount')} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title="Cerrar caja"
        description="Ingresa el monto real contado en caja."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCloseModal(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={submitting} onClick={onCloseCash}>
              Cerrar caja
            </Button>
          </>
        }
      >
        <form className="space-y-4" onSubmit={onCloseCash}>
          <div className="rounded-xl bg-ink-50 p-4 text-sm text-ink-700">
            <div className="flex justify-between">
              <span>Saldo esperado</span>
              <span className="font-semibold">{formatCurrency(expectedBalance)}</span>
            </div>
          </div>
          <Field label="Monto real" error={closeForm.formState.errors.actual_amount?.message} required>
            <Input type="number" step="0.01" min="0" {...closeForm.register('actual_amount')} />
          </Field>
          {Math.abs(closeDiff) > 0.009 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Diferencia detectada: <span className="font-semibold">{formatCurrency(closeDiff)}</span>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
