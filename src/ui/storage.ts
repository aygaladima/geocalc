import { useCallback, useEffect, useState } from "react";
import type { AngleFormat } from "../lib/angles";
import { formatAngle } from "../lib/angles";
import type { Ctx, Values } from "../calculators/types";

export interface Settings {
  dec: number;
  angle: AngleFormat;
  theme: "auto" | "light" | "dark";
}

export const DEFAULT_SETTINGS: Settings = { dec: 3, angle: "dms", theme: "auto" };

export interface Project {
  name: string;
  saved: string;
  values: Record<string, Values>;
  current: string;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...(typeof fallback === "object" && !Array.isArray(fallback) ? fallback : {}), ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function readRaw<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** useState that survives refresh (localStorage). */
export function useStored<T>(key: string, fallback: T, merge = false): [T, (v: T | ((p: T) => T)) => void] {
  const [val, setVal] = useState<T>(() => (merge ? read(key, fallback) : readRaw(key, fallback)));
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  }, [key, val]);
  const set = useCallback((v: T | ((p: T) => T)) => setVal(v), []);
  return [val, set];
}

export function makeCtx(s: Settings): Ctx {
  return {
    dec: s.dec,
    angle: s.angle,
    f: (n, d) => (Number.isFinite(n) ? (Object.is(n, -0) ? 0 : n).toFixed(d ?? s.dec) : "–"),
    ang: (deg) => formatAngle(deg, s.angle, s.dec),
  };
}

export function download(name: string, text: string, mime = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ";charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
