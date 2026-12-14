'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/app/components/auth-provider';
import { apiFetch } from '@/app/services/auth';

export type FilterPage =
  'contests' | 'protocol' | 'results' | 'users' | 'ranklist';
type Filters = Record<string, string>;

const saveDelayMs = 600;

function storageKey(page: FilterPage, owner: string | null) {
  return `etrx.pageFilters.v1:${process.env.NEXT_PUBLIC_API_URL}:${page}:${(owner ?? 'guest').toLowerCase()}`;
}

function readLocal(page: FilterPage, owner: string | null): Filters | null {
  try {
    const value = localStorage.getItem(storageKey(page, owner));
    if (!value) return null;
    const data = JSON.parse(value);
    return data && typeof data === 'object' && !Array.isArray(data)
      ? data
      : null;
  } catch {
    return null;
  }
}

function writeLocal(page: FilterPage, owner: string | null, filters: Filters) {
  try {
    localStorage.setItem(storageKey(page, owner), JSON.stringify(filters));
  } catch {}
}

async function readServer(page: FilterPage): Promise<Filters | null> {
  const response = await apiFetch(`/api/settings/filters/${page}`);
  if (!response.ok) throw new Error(`Filters: ${response.status}`);
  const data = await response.json();
  return data?.filters && typeof data.filters === 'object'
    ? (data.filters as Filters)
    : null;
}

async function writeServer(page: FilterPage, filters: Filters) {
  const response = await apiFetch(`/api/settings/filters/${page}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters }),
  });
  if (!response.ok) throw new Error(`Filters: ${response.status}`);
}

function pick(params: URLSearchParams, keys: readonly string[]): Filters {
  const filters: Filters = {};
  for (const key of keys) {
    const values = params.getAll(key);
    if (values.length > 1) filters[key] = JSON.stringify(values);
    else if (values[0]) filters[key] = values[0];
  }
  return filters;
}

function apply(
  params: URLSearchParams,
  keys: readonly string[],
  filters: Filters,
) {
  for (const key of keys) {
    const value = filters[key];
    if (typeof value !== 'string' || !value) continue;
    params.delete(key);
    if (value.startsWith('[')) {
      try {
        const values: unknown = JSON.parse(value);
        if (Array.isArray(values)) {
          for (const item of values)
            if (typeof item === 'string') params.append(key, item);
          continue;
        }
      } catch {}
    }
    params.set(key, value);
  }
}

export function usePageFilters(page: FilterPage, keys: readonly string[]) {
  const auth = useAuth();
  const owner = auth.authenticated ? auth.userId : null;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const latestQuery = useRef(searchParams.toString());
  const keysRef = useRef(keys);
  const saveTimer = useRef<number | null>(null);
  const [target, setTarget] = useState<{
    owner: string | null;
    query: string;
  } | null>(null);

  useEffect(() => {
    latestQuery.current = searchParams.toString();
  }, [searchParams]);

  useEffect(() => {
    if (auth.loading) return;
    let active = true;
    setTarget(null);
    const params = new URLSearchParams(latestQuery.current);
    const hasUrlFilters = keysRef.current.some((key) => params.has(key));
    const finish = (filters: Filters | null) => {
      if (!active) return;
      if (filters && !hasUrlFilters) apply(params, keysRef.current, filters);
      const query = params.toString();
      if (query !== latestQuery.current) {
        latestQuery.current = query;
        router.replace(`${pathname}?${query}`);
      }
      setTarget({ owner, query });
    };
    if (hasUrlFilters) finish(null);
    else if (!owner) finish(readLocal(page, null));
    else
      readServer(page)
        .then((filters) => finish(filters ?? readLocal(page, owner)))
        .catch(() => finish(readLocal(page, owner)));
    return () => {
      active = false;
    };
  }, [auth.loading, owner, page, pathname, router]);

  const ready =
    !auth.loading &&
    target !== null &&
    target.owner === owner &&
    target.query === searchParams.toString();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (ready) setSettled(true);
  }, [ready]);
  useEffect(() => {
    setSettled(false);
  }, [owner]);

  const setQueryParams = useCallback(
    (changes: Record<string, unknown>) => {
      const params = new URLSearchParams(latestQuery.current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || value === null || value === '')
          params.delete(key);
        else if (Array.isArray(value)) {
          params.delete(key);
          for (const item of value) params.append(key, String(item));
        } else params.set(key, String(value));
      }
      const previous = JSON.stringify(
        pick(new URLSearchParams(latestQuery.current), keysRef.current),
      );
      const filters = pick(params, keysRef.current);
      latestQuery.current = params.toString();
      router.replace(`${pathname}?${params.toString()}`);
      if (previous === JSON.stringify(filters)) return;
      writeLocal(page, owner, filters);
      if (!owner) return;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        void writeServer(page, filters).catch((error) =>
          console.warn('Could not save filters.', error),
        );
      }, saveDelayMs);
    },
    [owner, page, pathname, router],
  );

  return { searchParams, setQueryParams, ready: settled || ready };
}
