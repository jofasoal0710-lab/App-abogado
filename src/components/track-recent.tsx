"use client";

import { useEffect } from "react";
import { pushRecent, cleanRecent, RECENT_KEY, type RecentMatter } from "@/lib/recent-matters";

/** Anota este expediente entre los «Recientes» del menú (solo en este navegador). */
export function TrackRecent({ matter }: { matter: RecentMatter }) {
  const { id, number, title } = matter;
  useEffect(() => {
    try {
      const cur = cleanRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"));
      localStorage.setItem(RECENT_KEY, JSON.stringify(pushRecent(cur, { id, number, title })));
      window.dispatchEvent(new Event("recientes"));
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
  }, [id, number, title]);
  return null;
}
