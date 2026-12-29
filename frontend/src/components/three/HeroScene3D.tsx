"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  MDiv,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "@/components/motion/MotionPrimitives";

export interface HeroSnapshotRow {
  symbol: string;
  move: string;
  detail: string;
  gold: boolean;
}

interface HeroScene3DProps {
  isDark: boolean;
  rows: HeroSnapshotRow[];
}

/**
 * Interactive 3D Layered Glassmorphic Showcase:
 * - Native WebGL volumetric cobalt/sapphire light-field shader (60fps, zero extra deps)
 * - Frosted dark navy glass plates with electric-blue glowing focal card & specular sheen
 * - Pointer-reactive parallax tilt via MotionValues (zero React re-renders per frame)
 */
export default function HeroScene3D({ isDark, rows }: HeroScene3DProps) {
  const prefersReduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const glintPct = useMotionValue(42);

  const springX = useSpring(pointerX, { stiffness: 120, damping: 20, mass: 0.6 });
  const springY = useSpring(pointerY, { stiffness: 120, damping: 20, mass: 0.6 });
  const smoothGlint = useSpring(glintPct, { stiffness: 90, damping: 18 });

  const sceneRotateY = useTransform(springX, [-0.5, 0.5], [-14, 4]);
  const sceneRotateX = useTransform(springY, [-0.5, 0.5], [9, -5]);
  const backShiftX = useTransform(springX, [-0.5, 0.5], [20, -14]);
  const backShiftY = useTransform(springY, [-0.5, 0.5], [14, -12]);
  const focalLiftX = useTransform(springX, [-0.5, 0.5], [-14, 18]);
  const focalLiftY = useTransform(springY, [-0.5, 0.5], [-9, 12]);
  const sheenBg = useTransform(
    smoothGlint,
    (v: number) =>
      `linear-gradient(118deg, transparent ${v - 28}%, rgba(147,197,253,0.28) ${v}%, transparent ${v + 24}%)`
  );

  // Native WebGL volumetric royal-blue / cobalt light beam shader
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isDark || prefersReduced) return;

    const gl = canvas.getContext("webgl", { alpha: true, antialias: false });
    if (!gl) return;

    const vsSrc = `
      attribute vec2 a_pos;
      void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
    `;
    const fsSrc = `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;
      void main() {
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        vec2 p = uv - 0.5;
        p.x *= u_res.x / max(u_res.y, 1.0);
        vec2 m = u_mouse * 0.22;
        float t = u_time * 0.26;
        vec2 c1 = vec2(sin(t) * 0.2, cos(t * 0.75) * 0.14) + m;
        vec2 c2 = vec2(-cos(t * 0.65) * 0.24, sin(t * 0.85) * 0.18) - m * 0.5;
        float g1 = exp(-dot(p - c1, p - c1) * 4.4);
        float g2 = exp(-dot(p - c2, p - c2) * 5.8);
        vec3 royal = vec3(0.11, 0.39, 1.0);
        vec3 cyan = vec3(0.22, 0.74, 0.97);
        vec3 col = royal * g1 * 0.36 + cyan * g2 * 0.18;
        float alpha = clamp(g1 * 0.42 + g2 * 0.2, 0.0, 0.52);
        gl_FragColor = vec4(col, alpha);
      }
    `;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let rafId = 0;
    const start = performance.now();
    const render = (now: number) => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uMouse, pointerX.get(), -pointerY.get());
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isDark, prefersReduced, pointerX, pointerY]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (prefersReduced) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      pointerX.set(nx);
      pointerY.set(ny);
      glintPct.set(50 + nx * 90);
    },
    [prefersReduced, pointerX, pointerY, glintPct]
  );

  const handlePointerLeave = useCallback(() => {
    pointerX.set(0);
    pointerY.set(0);
    glintPct.set(42);
  }, [pointerX, pointerY, glintPct]);

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative flex min-h-[430px] w-full items-center justify-center lg:min-h-[540px]"
    >
      {/* WebGL Cobalt Volumetric Light Field */}
      {isDark ? (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-95"
        />
      ) : null}

      {/* Fallback Ambient Blue Halo (pure radial-gradient, zero blur repaint) */}
      {isDark ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[540px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(29,99,255,0.26) 0%, rgba(14,59,158,0.12) 38%, transparent 70%)",
          }}
        />
      ) : null}

      <div className="relative w-full max-w-[560px] [perspective:1400px]">
        {/* Background receding frosted navy plate */}
        <MDiv
          aria-hidden="true"
          style={
            prefersReduced
              ? undefined
              : {
                  x: backShiftX,
                  y: backShiftY,
                  rotateY: -18,
                  rotateX: 8,
                }
          }
          className={`pointer-events-none absolute -right-4 -top-10 hidden h-[330px] w-[86%] rounded-[24px] lg:block ${
            isDark
              ? "glass-blue opacity-50"
              : "border border-slate-200 bg-blue-50/70 opacity-75"
          }`}
        />

        {/* Lower corner offset sapphire rim card */}
        <MDiv
          aria-hidden="true"
          style={
            prefersReduced
              ? undefined
              : {
                  x: focalLiftX,
                  y: backShiftY,
                  rotateY: -12,
                  rotateX: 6,
                }
          }
          className={`pointer-events-none absolute -left-5 bottom-[-20px] hidden h-[200px] w-[72%] rounded-[22px] lg:block ${
            isDark
              ? "border border-[#3B82F6]/25 bg-[#050a18]/80 backdrop-blur-xl shadow-[0_20px_60px_rgba(3,5,10,0.85)]"
              : "border border-slate-200 bg-white/80"
          }`}
        />

        {/* Main 3D Glassmorphic Desk Showcase */}
        <MDiv
          initial={prefersReduced ? undefined : { opacity: 0, y: 24 }}
          animate={
            prefersReduced
              ? { opacity: 1 }
              : { opacity: 1, y: [0, -6, 0] }
          }
          transition={
            prefersReduced
              ? { duration: 0.25 }
              : {
                  opacity: { duration: 0.7, ease: [0.22, 1, 0.36, 1] },
                  y: { duration: 6.5, repeat: Infinity, ease: "easeInOut" },
                }
          }
          style={
            prefersReduced
              ? undefined
              : {
                  rotateY: sceneRotateY,
                  rotateX: sceneRotateX,
                  transformStyle: "preserve-3d",
                  willChange: "transform",
                }
          }
          className={`relative rounded-[24px] p-6 sm:p-8 ${
            isDark
              ? "glass-blue"
              : "rounded-[24px] border border-slate-200/90 bg-white/95 shadow-[0_20px_60px_rgba(15,23,42,0.08)]"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#3B82F6]">
                <span aria-hidden="true" className="inline-block h-1.5 w-1.5 rotate-45 bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
                Live Desk Snapshot
              </p>
              <h2
                className={`mt-2.5 text-[28px] font-semibold leading-[1.12] tracking-[-0.02em] sm:text-[32px] ${
                  isDark ? "text-white" : "text-[#0F172A]"
                }`}
              >
                Precision at every tick
              </h2>
            </div>
            <div
              className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                isDark
                  ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                  : "border-emerald-600/25 bg-emerald-50 text-emerald-700"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#22c55e]"
              />
              Online
            </div>
          </div>

          <div className="mt-6 space-y-3 [transform-style:preserve-3d]">
            {rows.map((row, idx) =>
              row.gold ? (
                <MDiv
                  key={row.symbol}
                  style={
                    prefersReduced
                      ? undefined
                      : { x: focalLiftX, y: focalLiftY, translateZ: 40 }
                  }
                  whileHover={prefersReduced ? undefined : { scale: 1.02 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className={`relative z-20 flex items-center justify-between overflow-hidden rounded-[16px] p-5 ${
                    isDark
                      ? "glass-blue-focal"
                      : "border border-[#2563EB]/40 bg-gradient-to-r from-[#eff6ff] to-white shadow-[0_14px_34px_rgba(37,99,235,0.14)]"
                  }`}
                >
                  {/* Specular sweeping blue light highlight */}
                  <MDiv
                    aria-hidden="true"
                    style={{ background: sheenBg }}
                    className="pointer-events-none absolute inset-0 opacity-80"
                  />
                  <div className="relative z-10 min-w-0">
                    <p
                      translate="no"
                      className={`text-[18px] font-bold tracking-[-0.015em] ${
                        isDark ? "text-white" : "text-[#0F172A]"
                      }`}
                    >
                      {row.symbol}
                    </p>
                    <p
                      className={`mt-1 text-[12.5px] ${
                        isDark ? "text-[#A1B0C8]" : "text-[#475569]"
                      }`}
                    >
                      {row.detail}
                    </p>
                  </div>
                  <span className="cta-blue relative z-10 shrink-0 px-3.5 py-1.5 font-mono text-[12.5px] font-semibold tabular-nums text-white">
                    {row.move}
                  </span>
                </MDiv>
              ) : (
                <MDiv
                  key={row.symbol}
                  style={
                    prefersReduced
                      ? undefined
                      : { translateZ: idx === 1 ? 14 : 4 }
                  }
                  className={`flex items-center justify-between rounded-[14px] border px-5 py-4 transition-colors duration-200 ${
                    idx === 1 ? "lg:translate-x-3" : "lg:translate-x-6"
                  } ${
                    isDark
                      ? "border-white/[0.10] bg-[#0a1226]/65 hover:border-[#3B82F6]/40"
                      : "border-slate-200 bg-[#F8FAFC] hover:border-[#2563EB]/30"
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      translate="no"
                      className={`text-[16px] font-semibold tracking-[-0.01em] ${
                        isDark ? "text-white" : "text-[#0F172A]"
                      }`}
                    >
                      {row.symbol}
                    </p>
                    <p
                      className={`mt-0.5 text-[12px] ${
                        isDark ? "text-[#94A3B8]" : "text-[#475569]"
                      }`}
                    >
                      {row.detail}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg border px-3 py-1 font-mono text-[12px] font-semibold tabular-nums ${
                      isDark
                        ? "border-[#3B82F6]/25 bg-[#0e1b38]/80 text-[#38BDF8]"
                        : "border-blue-200 bg-blue-50 text-[#1D4ED8]"
                    }`}
                  >
                    {row.move}
                  </span>
                </MDiv>
              )
            )}
          </div>

          <div
            className={`mt-6 flex items-center justify-between border-t pt-4 font-mono text-[10.5px] uppercase tracking-[0.14em] ${
              isDark
                ? "border-white/[0.12] text-[#94A3B8]"
                : "border-slate-200 text-[#64748B]"
            }`}
          >
            <span translate="no">AMOGH Engine</span>
            <span className={isDark ? "text-[#38BDF8]" : "text-[#1D4ED8]"}>
              Institutional Grade
            </span>
          </div>
        </MDiv>
      </div>
    </div>
  );
}
