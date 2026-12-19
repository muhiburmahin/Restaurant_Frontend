"use client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GalleryImage } from "@/lib/types";

// Prev/next uses router.replace, which remounts this component. Keep the
// opener + last focused control across that remount so focus return and
// keyboard position survive photo changes.
let savedOpener: HTMLElement | null = null;
let savedFocusLabel: string | null = null;

export function Lightbox({ images, currentId }: { images: GalleryImage[]; currentId: string }) {
  const router = useRouter();
  const index = Math.max(0, images.findIndex((i) => i.id === currentId));
  const image = images[index];
  const go = useCallback((dir: 1 | -1) => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="dialog"]')) {
      savedFocusLabel = active.getAttribute("aria-label");
    }
    const next = images[(index + dir + images.length) % images.length];
    router.replace(`/gallery/${next.id}`, { scroll: false });
  }, [images, index, router]);
  // aria-modal dialog: move focus in on open, trap Tab, return focus to the
  // photo link that opened it (previously focus stayed on the page behind).
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [opener] = useState<HTMLElement | null>(() => {
    if (typeof document === "undefined") return null;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body &&
      !active.closest('[role="dialog"]')) savedOpener = active;
    return savedOpener;
  });
  useEffect(() => {
    const target = savedFocusLabel
      ? dialogRef.current?.querySelector<HTMLElement>(`button[aria-label="${savedFocusLabel}"]`)
      : null;
    (target ?? closeRef.current)?.focus();
    savedFocusLabel = null;
    const dialog = dialogRef.current;
    return () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && dialog?.contains(active)) {
        savedFocusLabel = active.getAttribute("aria-label");
      }
      // Defer: on prev/next remount a new dialog exists by the next tick and
      // owns focus; only a real close returns focus to the opener.
      setTimeout(() => {
        if (document.querySelector('[role="dialog"]')) return;
        savedFocusLabel = null;
        if (opener && opener.isConnected) opener.focus();
        savedOpener = null;
      }, 0);
    };
  }, [opener]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.back();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>("button")];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!dialogRef.current.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [go, router]);
  if (!image) return null;
  const btn = "flex min-h-11 min-w-11 items-center justify-center rounded-full bg-secondary-soft text-on-dark hover:bg-primary hover:text-on-primary";
  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={`Photo: ${image.caption}`}
      className="on-dark fixed inset-0 z-[80] flex flex-col bg-secondary/95 p-4 sm:p-8" onClick={() => router.back()}>
      <div className="flex items-center justify-between text-on-dark">
        <p className="text-sm font-medium">{index + 1} of {images.length} · {image.category}</p>
        <button ref={closeRef} aria-label="Close photo" onClick={() => router.back()} className={btn}><X className="size-5" aria-hidden /></button>
      </div>
      <div className="relative mx-auto my-4 w-full max-w-5xl flex-1" onClick={(e) => e.stopPropagation()}>
        <Image src={image.src} alt={image.alt} fill sizes="100vw" className="rounded-lg object-contain" loading="eager" fetchPriority="high" />
      </div>
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4" onClick={(e) => e.stopPropagation()}>
        <button aria-label="Previous photo" onClick={() => go(-1)} className={btn}><ChevronLeft className="size-5" aria-hidden /></button>
        <p className="text-center font-display text-xl text-on-dark">{image.caption}</p>
        <button aria-label="Next photo" onClick={() => go(1)} className={btn}><ChevronRight className="size-5" aria-hidden /></button>
      </div>
    </div>
  );
}
