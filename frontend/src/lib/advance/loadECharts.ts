"use client";

export interface EChartsInstance {
  setOption: (option: Record<string, unknown>, notMerge?: boolean) => void;
  resize: () => void;
  dispose: () => void;
  on: (eventName: string, handler: (params: Record<string, unknown>) => void) => void;
  off: (eventName: string) => void;
}

export interface EChartsGlobal {
  init: (
    dom: HTMLElement,
    theme?: string | Record<string, unknown> | null,
    opts?: { renderer?: "canvas" | "svg" }
  ) => EChartsInstance;
}

declare global {
  interface Window {
    echarts?: EChartsGlobal;
  }
}

const ECHARTS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/echarts@5.6.0/dist/echarts.min.js";

let loadPromise: Promise<EChartsGlobal | null> | null = null;

/**
 * Dynamically loads Apache ECharts 5 from CDN without touching package.json.
 * Resolves to null cleanly if offline / blocked so callers can render an SVG fallback.
 */
export function loadECharts(): Promise<EChartsGlobal | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }
  if (window.echarts) {
    return Promise.resolve(window.echarts);
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<EChartsGlobal | null>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-advance-echarts="true"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(window.echarts ?? null), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(null), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = ECHARTS_CDN_URL;
    script.async = true;
    script.dataset.advanceEcharts = "true";

    const timeout = window.setTimeout(() => {
      resolve(window.echarts ?? null);
    }, 6000);

    script.onload = () => {
      window.clearTimeout(timeout);
      resolve(window.echarts ?? null);
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      loadPromise = null;
      resolve(null);
    };

    document.head.appendChild(script);
  });

  return loadPromise;
}
