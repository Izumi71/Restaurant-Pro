import { useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';

interface ImageUploadProps {
  value: string | null;
  onChange: (url: string | null) => void;
  folder?: string;
  label?: string;
}

export function ImageUpload({ value, onChange, folder = 'general', label = 'Imagen' }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const { error } = useToast();

  const upload = async (file: File) => {
    if (!file.type.startsWith('image/')) { error('Selecciona un archivo de imagen válido'); return; }
    if (file.size > 5 * 1024 * 1024) { error('La imagen no debe superar 5 MB'); return; }
    setUploading(true);
    try {
      const extension = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
      const path = `${folder}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('images').upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('images').getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (err) {
      error(err instanceof Error ? err.message : 'No se pudo subir la imagen');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-ink-300 bg-ink-50">
          {value ? <img src={value} alt="Vista previa" className="h-full w-full object-cover" /> : <ImagePlus className="h-7 w-7 text-ink-400" />}
        </div>
        <div className="flex-1 space-y-2">
          <label className="btn-secondary cursor-pointer">
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {uploading ? 'Subiendo…' : 'Seleccionar imagen'}
            <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ''; }} />
          </label>
          {value && (
            <button type="button" className="btn-ghost btn-sm text-rose-600" onClick={() => onChange(null)}>
              <Trash2 className="h-4 w-4" /> Quitar
            </button>
          )}
          <p className="text-xs text-ink-400">JPG, PNG o WebP · máx. 5 MB</p>
        </div>
      </div>
    </div>
  );
}
