"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BffError } from "@/lib/bff-client";

export interface BffQueryState<T> {
  data: T | null;
  error: BffError | null;
  /** True until the first response for the current inputs arrives. Reloads refresh in place. */
  isLoading: boolean;
  reload: () => Promise<void>;
}

/**
 * Loads data from a BFF call and exposes loading/error state plus `reload`.
 * `deps` must be primitives (they key the request). Pass `enabled: false` to skip
 * loading, e.g. before authentication resolves. Data lives only in React state:
 * nothing is written to browser storage.
 */
export function useBffQuery<T>(
  fetcher: () => Promise<{ data: T | null; error: BffError | null }>,
  deps: ReadonlyArray<string | number | boolean | null | undefined>,
  enabled = true
): BffQueryState<T> {
  const depsKey = JSON.stringify(deps);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<BffError | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  const requestId = useRef(0);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const load = useCallback(async (key: string) => {
    const id = ++requestId.current;
    const res = await fetcherRef.current();
    if (id !== requestId.current) return; // a newer request superseded this one
    setData(res.data);
    setError(res.error);
    setLoadedKey(key);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load(depsKey);
  }, [enabled, depsKey, load]);

  const reload = useCallback(() => load(depsKey), [load, depsKey]);

  return { data, error, isLoading: enabled && loadedKey !== depsKey, reload };
}
