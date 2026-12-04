"use client";

import { useState } from "react";

/** The time at mount, read once so render output stays pure and stable between re-renders. */
export function useMountTime(): number {
  const [now] = useState(() => Date.now());
  return now;
}
