'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from './api';

export interface ListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

type Params = Record<string, string | number | undefined | null>;

/** Search jasto text ma har akshar ma request nagarne. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function toQuery(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** List endpoint (data + meta) load garne. enabled=false bhaye request jaadaina. */
export function useList<T>(path: string, params: Params = {}, enabled = true) {
  const [items, setItems] = useState<T[]>([]);
  const [meta, setMeta] = useState<ListMeta | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const query = toQuery(params);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api<T[]>(`${path}${query}`)
      .then((res) => {
        if (cancelled) return;
        setItems(res.data);
        setMeta((res.meta ?? null) as unknown as ListMeta | null);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, query, enabled, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { items, meta, loading, error, reload };
}