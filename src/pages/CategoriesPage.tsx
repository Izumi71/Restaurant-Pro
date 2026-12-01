import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Beer, Pencil, Plus, Power, PowerOff, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtime } from '@/hooks/useRealtime';
import { getErrorMessage } from '@/lib/utils';
import { categorySchema, type CategoryForm } from '@/schemas';
import type { Category } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/Feedback';

type StatusFilter = 'all' | 'active' | 'inactive';

export function CategoriesPage() {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', description: '', icon: '', active: true },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('categories').select('*').order('name');
      if (error) throw error;
      setCategories((data ?? []) as Category[]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtime({ table: 'categories', onChange: () => { void load(); } });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return categories.filter((category) => {
      const matchesStatus =
        statusFilter === 'all' || (statusFilter === 'active' ? category.active : !category.active);
      const matchesTerm =
        !term ||
        category.name.toLowerCase().includes(term) ||
        (category.description ?? '').toLowerCase().includes(term) ||
        (category.icon ?? '').toLowerCase().includes(term);
      return matchesStatus && matchesTerm;
    });
  }, [categories, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setImageUrl(null);
    reset({ name: '', description: '', icon: '', active: true });
    setModalOpen(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setImageUrl(category.image_url);
    reset({
      name: category.name,
      description: category.description ?? '',
      icon: category.icon ?? '',
      active: category.active,
    });
    setModalOpen(true);
  };

  const onSubmit = async (data: CategoryForm) => {
    setSaving(true);
    try {
      const payload = {
        name: data.name.trim(),
        description: data.description?.trim() || null,
        icon: data.icon?.trim() || null,
        active: data.active,
        image_url: imageUrl,
      };
      if (editing) {
        const { error } = await supabase.from('categories').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Categoría actualizada correctamente');
      } else {
        const { error } = await supabase.from('categories').insert(payload);
        if (error) throw error;
        toast.success('Categoría creada correctamente');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (category: Category) => {
    try {
      const { error } = await supabase.from('categories').update({ active: !category.active }).eq('id', category.id);
      if (error) throw error;
      toast.success(category.active ? 'Categoría desactivada' : 'Categoría activada');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const remove = async (category: Category) => {
    const confirmed = await toast.confirm({
      title: `¿Eliminar la categoría "${category.name}"?`,
      description: 'Los productos asociados quedarán sin categoría. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase.from('categories').delete().eq('id', category.id);
      if (error) throw error;
      toast.success('Categoría eliminada');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const columns: Column<Category>[] = [
    {
      key: 'name',
      header: 'Categoría',
      render: (category) => (
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
            {category.image_url ? (
              <img src={category.image_url} alt={category.name} className="h-full w-full object-cover" />
            ) : (
              <Beer className="h-5 w-5 text-ink-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-ink-900">{category.name}</p>
            <p className="text-xs text-ink-500">{category.icon ? `Icono: ${category.icon}` : 'Sin icono'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'description',
      header: 'Descripción',
      hideOnMobile: true,
      render: (category) => (
        <p className="max-w-md truncate text-sm text-ink-600">{category.description ?? '—'}</p>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (category) => (
        <Badge color={category.active ? 'emerald' : 'slate'} dot>
          {category.active ? 'Activa' : 'Inactiva'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'text-right',
      render: (category) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            className={category.active ? 'btn-ghost btn-sm btn-icon text-amber-600' : 'btn-ghost btn-sm btn-icon text-emerald-600'}
            title={category.active ? 'Desactivar' : 'Activar'}
            onClick={() => void toggleActive(category)}
          >
            {category.active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
          </button>
          <button type="button" className="btn-ghost btn-sm btn-icon" title="Editar" onClick={() => openEdit(category)}>
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" className="btn-ghost btn-sm btn-icon text-rose-600" title="Eliminar" onClick={() => void remove(category)}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Categorías"
        description="Organiza la carta del restaurante por familias de productos."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nueva categoría</Button>}
      />

      <DataTable
        data={filtered}
        columns={columns}
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nombre, descripción o icono…"
        rowKey={(category) => category.id}
        emptyTitle={search || statusFilter !== 'all' ? 'Sin resultados' : 'No hay categorías'}
        emptyDescription={search || statusFilter !== 'all' ? 'Prueba con otros criterios de búsqueda.' : 'Crea la primera categoría para empezar a organizar la carta.'}
        toolbar={
          <>
            <Select
              className="w-auto"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              aria-label="Filtrar por estado"
            >
              <option value="all">Todas las categorías</option>
              <option value="active">Solo activas</option>
              <option value="inactive">Solo inactivas</option>
            </Select>
            <span className="text-xs font-medium text-ink-500">{filtered.length} de {categories.length}</span>
          </>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar categoría' : 'Nueva categoría'}
        description={editing ? 'Actualiza la información de la categoría.' : 'Completa los datos para crear una categoría.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" form="category-form" loading={saving}>
              {editing ? 'Guardar cambios' : 'Crear categoría'}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Field label="Nombre" required error={errors.name?.message}>
            <Input placeholder="Ej. Entrantes" {...register('name')} />
          </Field>
          <Field label="Descripción" error={errors.description?.message}>
            <Textarea rows={3} placeholder="Describe brevemente la categoría" {...register('description')} />
          </Field>
          <Field label="Icono" error={errors.icon?.message} hint="Nombre o identificador del icono (opcional).">
            <Input placeholder="Ej. pizza" {...register('icon')} />
          </Field>
          <ImageUpload value={imageUrl} onChange={setImageUrl} folder="categories" label="Imagen de la categoría" />
          <Checkbox label="Categoría activa" description="Las categorías inactivas no se muestran en la carta." {...register('active')} />
        </form>
      </Modal>
    </div>
  );
}
