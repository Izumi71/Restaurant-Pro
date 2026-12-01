import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

type PostgresEvent = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

interface RealtimeOptions {
  table: string;
  schema?: string;
  event?: PostgresEvent;
  filter?: string;
  channelName?: string;
  onChange: () => void;
}

// Cada ejecución del efecto recibe un nombre único. Esto evita reutilizar
// un canal que ya fue suscrito (por ejemplo, durante el montaje de React StrictMode).
let realtimeChannelInstance = 0;

/** Suscripción simple a cambios de una tabla. */
export function useRealtime({ table, schema = 'public', event = '*', filter, channelName, onChange }: RealtimeOptions) {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    const baseName = channelName ?? `realtime:${table}:${filter ?? 'all'}`;
    const uniqueName = `${baseName}:${++realtimeChannelInstance}`;
    const channel = supabase
      .channel(uniqueName)
      .on(
        'postgres_changes',
        { event, schema, table, ...(filter ? { filter } : {}) },
        () => callbackRef.current(),
      );

    channel.subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, schema, event, filter, channelName]);
}

/** Suscripción a varias tablas en un único canal. */
export function useRealtimeTables(tables: string[], onChange: () => void) {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;
  const key = tables.join(',');

  useEffect(() => {
    const uniqueName = `realtime:multi:${key}:${++realtimeChannelInstance}`;
    const channel = supabase.channel(uniqueName);

    tables.forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => callbackRef.current());
    });

    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
