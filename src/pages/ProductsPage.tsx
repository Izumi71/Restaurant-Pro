import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImageIcon, Pencil, Plus, Power, PowerOff, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useRealtimeTables } from '@/hooks/useRealtime';
import { formatCurrency, getErrorMessage } from '@/lib/utils';
import { productSchema, type ProductForm } from '@/schemas';
import type { Category, Product } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Field';
import { ImageUpload } from '@/components/ui/ImageUpload';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/Feedback';

type AvailabilityFilter = 'all' | 'available' | 'unavailable';

export function ProductsPage() {
  const toast = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ProductForm>({
    resolver: zodResolver(productSchema),
    defaultValues: { name: '', description: '', category_id: null, price: 0, prep_minutes: 10, available: true },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        supabase.from('products').select('*, category:categories(id, name)').order('name'),
        supabase.from('categories').select('*').order('name'),
      ]);
      if (productsRes.error) throw productsRes.error;
      if (categoriesRes.error) throw categoriesRes.error;
      setProducts((productsRes.data ?? []) as Product[]);
      setCategories((categoriesRes.data ?? []) as Category[]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeTables(['products', 'categories'], load);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products
      .filter((product) => {
        const matchesTerm =
          !term ||
          product.name.toLowerCase().includes(term) ||
          (product.description ?? '').toLowerCase().includes(term);
        const matchesCategory = categoryFilter === 'all' || product.category_id === categoryFilter;
        const matchesAvailability =
          availabilityFilter === 'all' ||
          (availabilityFilter === 'available' ? product.available : !product.available);
        return matchesTerm && matchesCategory && matchesAvailability;
      })
      .sort((a, b) => {
        const categoryA = a.category?.name ?? 'zzz';
        const categoryB = b.category?.name ?? 'zzz';
        return categoryA.localeCompare(categoryB) || a.name.localeCompare(b.name);
      });
  }, [products, search, categoryFilter, availabilityFilter]);

  const openCreate = () => {
    setEditing(null);
    setImageUrl(null);
    reset({ name: '', description: '', category_id: null, price: 0, prep_minutes: 10, available: true });
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setEditing(product);
    setImageUrl(product.image_url);
    reset({
      name: product.name,
      description: product.description ?? '',
      category_id: product.category_id,
      price: Number(product.price),
      prep_minutes: product.prep_minutes,
      available: product.available,
    });
    setModalOpen(true);
  };

  const onSubmit = async (data: ProductForm) => {
    setSaving(true);
    try {
      const payload = {
        name: data.name.trim(),
        description: data.description?.trim() || null,
        category_id: data.category_id || null,
        price: data.price,
        prep_minutes: data.prep_minutes,
        available: data.available,
        image_url: imageUrl,
      };
      if (editing) {
        const { error } = await supabase.from('products').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast.success('Producto actualizado correctamente');
      } else {
        const { error } = await supabase.from('products').insert(payload);
        if (error) throw error;
        toast.success('Producto creado correctamente');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (product: Product) => {
    try {
      const { error } = await supabase.from('products').update({ available: !product.available }).eq('id', product.id);
      if (error) throw error;
      toast.success(product.available ? 'Producto marcado como no disponible' : 'Producto disponible de nuevo');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const remove = async (product: Product) => {
    const confirmed = await toast.confirm({
      title: `¿Eliminar "${product.name}"?`,
      description: 'El producto dejará de estar disponible en la carta. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase.from('products').delete().eq('id', product.id);
      if (error) throw error;
      toast.success('Producto eliminado');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const columns: Column<Product>[] = [
    {
      key: 'product',
      header: 'Producto',
      render: (product) => (
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
            {product.image_url ? (
              <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
            ) : (
              <ImageIcon className="h-5 w-5 text-ink-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-ink-900">{product.name}</p>
            <p className="max-w-xs truncate text-xs text-ink-500">{product.description ?? 'Sin descripción'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Categoría',
      hideOnMobile: true,
      render: (product) => (
        <Badge color="sky">{product.category?.name ?? 'Sin categoría'}</Badge>
      ),
    },
    {
      key: 'price',
      header: 'Precio',
      render: (product) => <span className="font-semibold text-ink-900">{formatCurrency(product.price)}</span>,
    },
    {
      key: 'prep',
      header: 'Preparación',
      hideOnMobile: true,
      render: (product) => <span className="text-sm text-ink-600">{product.prep_minutes} min</span>,
    },
    {
      key: 'available',
      header: 'Disponibilidad',
      render: (product) => (
        <Badge color={product.available ? 'emerald' : 'slate'} dot>
          {product.available ? 'Disponible' : 'No disponible'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      className: 'text-right',
      render: (product) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            className={product.available ? 'btn-ghost btn-sm btn-icon text-amber-600' : 'btn-ghost btn-sm btn-icon text-emerald-600'}
            title={product.available ? 'Marcar no disponible' : 'Marcar disponible'}
            onClick={() => void toggleAvailability(product)}
          >
            {product.available ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
          </button>
          <button type="button" className="btn-ghost btn-sm btn-icon" title="Editar" onClick={() => openEdit(product)}>
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" className="btn-ghost btn-sm btn-icon text-rose-600" title="Eliminar" onClick={() => void remove(product)}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Productos"
        description="Gestiona la carta, precios y disponibilidad de cada plato."
        actions={<Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Nuevo producto</Button>}
      />

      <DataTable
        data={filtered}
        columns={columns}
        loading={loading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar producto por nombre o descripción…"
        rowKey={(product) => product.id}
        emptyTitle={search || categoryFilter !== 'all' || availabilityFilter !== 'all' ? 'Sin resultados' : 'No hay productos'}
        emptyDescription={search || categoryFilter !== 'all' || availabilityFilter !== 'all' ? 'Ajusta los filtros para ver más productos.' : 'Crea el primer producto de la carta.'}
        toolbar={
          <>
            <Select
              className="w-auto"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              aria-label="Filtrar por categoría"
            >
              <option value="all">Todas las categorías</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </Select>
            <Select
              className="w-auto"
              value={availabilityFilter}
              onChange={(event) => setAvailabilityFilter(event.target.value as AvailabilityFilter)}
              aria-label="Filtrar por disponibilidad"
            >
              <option value="all">Toda disponibilidad</option>
              <option value="available">Disponibles</option>
              <option value="unavailable">No disponibles</option>
            </Select>
            <span className="text-xs font-medium text-ink-500">{filtered.length} de {products.length}</span>
          </>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar producto' : 'Nuevo producto'}
        description={editing ? 'Actualiza la información del producto.' : 'Completa los datos para añadir un producto a la carta.'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="submit" form="product-form" loading={saving}>
              {editing ? 'Guardar cambios' : 'Crear producto'}
            </Button>
          </>
        }
      >
        <form id="product-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" required error={errors.name?.message}>
              <Input placeholder="Ej. Paella valenciana" {...register('name')} />
            </Field>
            <Field label="Categoría" error={errors.category_id?.message}>
              <Select
                {...register('category_id', { setValueAs: (value) => (value === '' ? null : value) })}
              >
                <option value="">Sin categoría</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Descripción" error={errors.description?.message}>
            <Textarea rows={3} placeholder="Ingredientes, elaboración o notas del producto" {...register('description')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Precio (€)" required error={errors.price?.message}>
              <Input type="number" step="0.01" min="0" placeholder="0.00" {...register('price', { valueAsNumber: true })} />
            </Field>
            <Field label="Tiempo de preparación (min)" required error={errors.prep_minutes?.message}>
              <Input type="number" min="0" step="1" {...register('prep_minutes', { valueAsNumber: true })} />
            </Field>
          </div>
          <ImageUpload value={imageUrl} onChange={setImageUrl} folder="products" label="Imagen del producto" />
          <Checkbox label="Producto disponible" description="Los productos no disponibles no se pueden pedir." {...register('available')} />
        </form>
      </Modal>
    </div>
  );
}
