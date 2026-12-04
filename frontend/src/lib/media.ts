import { useEffect, useState } from "react";

/**
 * Tracks a CSS media query and re-renders when it changes.
 *
 * Screens without `matchMedia` (tests, old browsers) report `false`, which keeps the
 * desktop layout.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(query)?.matches),
  );

  useEffect(() => {
    const list = typeof window === "undefined" ? undefined : window.matchMedia?.(query);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);

  return matches;
}

/** The board's phone layout: drag-and-drop columns need a wide screen. */
export const COMPACT_QUERY = "(max-width: 1023px)";
