import { useCallback, useState } from "react";
import type { StyleAnalysis } from "../types";

const KEY = "styleprompt:recent";
const MAX = 12;

function readLocal(): StyleAnalysis[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StyleAnalysis[]) : [];
  } catch {
    return [];
  }
}

/** Local cache of recent analyses for offline-ish quick access. */
export function useLocalHistory() {
  // Lazy init: read synchronously so callers can access the cache on first render.
  const [items, setItems] = useState<StyleAnalysis[]>(readLocal);

  const add = useCallback((analysis: StyleAnalysis) => {
    setItems((prev) => {
      const next = [
        analysis,
        ...prev.filter((a) => a.id !== analysis.id),
      ].slice(0, MAX);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage full — ignore */
      }
      return next;
    });
  }, []);

  const get = useCallback((id?: string): StyleAnalysis | undefined => {
    if (!id) return undefined;
    return items.find((a) => a.id === id);
  }, [items]);

  const clear = useCallback(() => {
    setItems([]);
    localStorage.removeItem(KEY);
  }, []);

  return { items, add, get, clear };
}
