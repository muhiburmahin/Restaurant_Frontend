"use client";

import { useEffect, useRef } from "react";

/**
 * Multi-step flows: when the step (or success screen) changes, the button
 * that triggered it unmounts and keyboard focus falls back to <body>,
 * losing the user's place. Attach the returned ref to the new step's
 * heading (tabIndex={-1}) and pass the step state as deps — focus moves
 * to the heading so keyboard/screen-reader users start at the top of
 * the new step. The first render never steals focus.
 */
export function useStepFocus<T extends HTMLElement>(deps: readonly unknown[]) {
  const ref = useRef<T>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    ref.current?.focus({ preventScroll: false });
    // Justified: deps are the caller-supplied step state, by design not
    // statically analysable; the effect must run exactly when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
