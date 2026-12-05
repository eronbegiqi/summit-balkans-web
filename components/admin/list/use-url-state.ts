'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

type Primitive = string | number;
type UrlState = Record<string, Primitive>;

/**
 * List view state (search, filters, sort, page…) kept in the URL query string,
 * so refresh, back/forward and shared links all restore the same view.
 *
 * - Values equal to their default are left out of the URL.
 * - Changing anything other than `page` resets `page` to its default.
 * - Numbers in `defaults` are parsed back as numbers; junk falls back to the default.
 */
export function useUrlState<T extends UrlState>(defaults: T): [T, (patch: Partial<T>) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const state = useMemo(() => {
    const next = { ...defaults };
    for (const key of Object.keys(defaults) as (keyof T)[]) {
      const raw = params.get(key as string);
      if (raw === null) continue;
      if (typeof defaults[key] === 'number') {
        const n = Number(raw);
        if (Number.isFinite(n)) next[key] = n as T[keyof T];
      } else {
        next[key] = raw as T[keyof T];
      }
    }
    return next;
    // defaults is a module-level constant in every caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const update = useCallback(
    (patch: Partial<T>) => {
      const merged = { ...state, ...patch };
      if (!('page' in patch) && 'page' in defaults) (merged as UrlState).page = defaults.page;
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(merged)) {
        if (v !== defaults[k] && v !== '' && v !== undefined) qs.set(k, String(v));
      }
      const query = qs.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, pathname, router]
  );

  return [state, update];
}
