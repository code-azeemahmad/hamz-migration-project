"use client";

import { useSyncExternalStore } from "react";

/*
 * Keeps small pieces of UI state (the open workspace section, the open case) in the
 * query string, so they survive a reload, can be bookmarked or opened in a new tab, and
 * Back/Forward move between them. Only non-sensitive identifiers go in the URL (section
 * names and record ids the signed-in user can already open); access is still checked by
 * the server for every request.
 */

const URL_CHANGE = "hm:urlchange";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(URL_CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(URL_CHANGE, onChange);
  };
}

/** The current value of one query parameter (null on the server and when absent). */
export function useSearchParam(name: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(name),
    () => null
  );
}

/** The URL for the current path with some parameters changed (null removes one). */
export function urlWithParams(updates: Record<string, string | null>, base?: string): string {
  const url = new URL(base ?? window.location.href, window.location.origin);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ""}${url.hash}`;
}

/** Changes query parameters, adding a history entry unless `replace` is set. */
export function setSearchParams(updates: Record<string, string | null>, options: { replace?: boolean } = {}) {
  const next = urlWithParams(updates);
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  if (options.replace) window.history.replaceState(window.history.state, "", next);
  else window.history.pushState(window.history.state, "", next);
  window.dispatchEvent(new Event(URL_CHANGE));
}
