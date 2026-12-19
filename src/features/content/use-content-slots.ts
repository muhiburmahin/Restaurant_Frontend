"use client";
import { useEffect, useState } from "react";
import {
  CONTENT_SLOTS_EVENT, CONTENT_SLOTS_STORAGE_KEY, EMPTY_CONTENT_SLOTS,
  readContentSlots, withDefaultContentSlots, type ContentSlots,
} from "./content-slots-core";

/**
 * Hydration-safe read of admin content slots (cart pattern): starts from
 * the shipped approved defaults (so SSR HTML carries the Press/Privacy/
 * Terms copy), loads localStorage after mount — admin saves override the
 * defaults section by section — and refreshes on same-tab saves (custom
 * event) and cross-tab saves (storage event).
 */
export function useContentSlots(): ContentSlots {
  const [slots, setSlots] = useState<ContentSlots>(() =>
    withDefaultContentSlots(EMPTY_CONTENT_SLOTS));
  useEffect(() => {
    const refresh = () => setSlots(withDefaultContentSlots(readContentSlots()));
    // Hydration-safe localStorage read: must run after mount.
    refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === CONTENT_SLOTS_STORAGE_KEY) refresh(); };
    window.addEventListener(CONTENT_SLOTS_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CONTENT_SLOTS_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return slots;
}
