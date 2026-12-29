"use client";

import { useEffect, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

declare global {
  interface Window {
    __amoghScrollMounted?: boolean;
  }
}

function canElementScroll(target: EventTarget | null, deltaY: number): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.hasAttribute("data-scroll-lock") || el.getAttribute("role") === "dialog") {
      return true;
    }
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight + 2
    ) {
      const atTop = el.scrollTop <= 0 && deltaY < 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && deltaY > 0;
      if (!atTop && !atBottom) return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Single global inertial wheel smooth-scroll provider (Lenis-tuned parameters):
 * - Single-instance guard prevents duplicate RAF loops in React Strict Mode / HMR
 * - Full cancelAnimationFrame + event listener cleanup on unmount
 * - lerp: 0.15, wheelMultiplier: 1.4, touchMultiplier: 2, syncTouch: false (native touch inertia preserved; no duration mixed with lerp)
 * - Bypassed under prefers-reduced-motion, coarse pointers, and scrollable modals/tables
 */
export default function SmoothScrollProvider({ children }: Props) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (window.__amoghScrollMounted) return;
    window.__amoghScrollMounted = true;

    const LERP = 0.15;
    const WHEEL_MULTIPLIER = 1.4;

    let currentY = window.scrollY;
    let targetY = window.scrollY;
    let rafId = 0;
    let running = false;
    let destroyed = false;

    const maxScroll = () =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

    const clamp = (y: number) => Math.max(0, Math.min(maxScroll(), y));

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      running = false;
    };

    const tick = () => {
      if (destroyed) {
        stopLoop();
        return;
      }
      const diff = targetY - currentY;
      if (Math.abs(diff) < 0.35) {
        currentY = targetY;
        window.scrollTo({ top: currentY, behavior: "instant" as ScrollBehavior });
        stopLoop();
        return;
      }
      currentY += diff * LERP;
      window.scrollTo({ top: currentY, behavior: "instant" as ScrollBehavior });
      rafId = window.requestAnimationFrame(tick);
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (canElementScroll(e.target, e.deltaY)) return;

      // Normalize wheel deltaMode (lines/pages → pixels)
      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 32;
      else if (e.deltaMode === 2) delta *= window.innerHeight;

      e.preventDefault();
      if (!running) {
        currentY = window.scrollY;
        targetY = window.scrollY;
      }
      targetY = clamp(targetY + delta * WHEEL_MULTIPLIER);
      if (!running) {
        running = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onScrollSync = () => {
      if (!running) {
        currentY = window.scrollY;
        targetY = window.scrollY;
      }
    };

    const onResize = () => {
      targetY = clamp(targetY);
      currentY = clamp(currentY);
    };

    const onKeyInterrupt = (e: KeyboardEvent) => {
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "PageDown" ||
        e.key === "PageUp" ||
        e.key === "Home" ||
        e.key === "End" ||
        e.key === " "
      ) {
        stopLoop();
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScrollSync, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("keydown", onKeyInterrupt, { passive: true });

    return () => {
      destroyed = true;
      stopLoop();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScrollSync);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyInterrupt);
      window.__amoghScrollMounted = false;
    };
  }, []);

  return <>{children}</>;
}
