"use client";

import { useState } from "react";
import type { BffError } from "@/lib/bff-client";
import { useBffQuery, type BffQueryState } from "@/lib/hooks/use-bff-query";

export const PAGE_SIZE = 25;

export interface PagedQueryState<T> extends BffQueryState<T[]> {
  /** Rows for the current page (at most `pageSize`). */
  rows: T[];
  /** 0-based page index. */
  page: number;
  pageSize: number;
  /** True when the server returned more rows than one page holds. */
  hasNext: boolean;
  setPage: (page: number) => void;
}

/**
 * Offset paging over list endpoints that accept `limit` and `offset` but return no total.
 * Each request asks for one row more than a page; if it arrives, there is a next page.
 * Changing a filter (any value in `filterDeps`) returns to the first page.
 */
export function usePagedQuery<T>(
  fetcher: (params: { limit: number; offset: number }) => Promise<{ data: T[] | null; error: BffError | null }>,
  filterDeps: ReadonlyArray<string | number | boolean | null | undefined>,
  enabled = true,
  pageSize = PAGE_SIZE
): PagedQueryState<T> {
  const filterKey = JSON.stringify(filterDeps);
  const [state, setState] = useState({ key: filterKey, page: 0 });
  const page = state.key === filterKey ? state.page : 0;

  const query = useBffQuery(
    () => fetcher({ limit: pageSize + 1, offset: page * pageSize }),
    [...filterDeps, page],
    enabled
  );

  const all = query.data ?? [];
  return {
    ...query,
    rows: all.slice(0, pageSize),
    page,
    pageSize,
    hasNext: all.length > pageSize,
    setPage: (next: number) => setState({ key: filterKey, page: Math.max(0, next) }),
  };
}
