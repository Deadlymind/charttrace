"use client";
import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * True once a part of the page comes near the screen, or after some seconds
 * in which the page had nothing better to do. Whoever scrolls, jumps or prints
 * then finds it finished.
 */
export function useSoon<T extends Element>(patience: number): [RefObject<T | null>, boolean] {
  const element = useRef<T>(null);
  const [soon, setSoon] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    let idle = 0;
    const eye = new IntersectionObserver(
      (entries) => {
        // While a page starts, several reports can arrive at once: any of them counts.
        if (entries.some((entry) => entry.isIntersecting)) setSoon(true);
      },
      { rootMargin: "300px" },
    );
    eye.observe(element.current);
    const wait = setTimeout(() => {
      if ("requestIdleCallback" in window) idle = requestIdleCallback(() => setSoon(true), { timeout: 2000 });
      else setSoon(true);
    }, patience);
    return () => {
      eye.disconnect();
      clearTimeout(wait);
      if (idle) cancelIdleCallback(idle);
    };
  }, [patience]);
  return [element, soon];
}
