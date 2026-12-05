"use client";

import { useEffect, useRef, useState } from "react";

/**
 * HM-031 bot signals for public forms (no third-party CAPTCHA, APP 8):
 * - a honeypot field humans never see or reach by keyboard;
 * - the time the form was shown, so instant submissions can be discarded server-side.
 * The server answers a tripped trap with a normal-looking success and stores nothing.
 */
export function useBotTrap() {
  const startedAt = useRef<number | null>(null);
  const [website, setWebsite] = useState("");

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  return {
    website,
    setWebsite,
    payload: () => ({
      website: website || undefined,
      form_started_at: startedAt.current ?? undefined,
    }),
  };
}

export function HoneypotField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}
    >
      <label htmlFor={id}>Leave this field empty</label>
      <input
        id={id}
        name="website"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
