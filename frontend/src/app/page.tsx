"use client";

import dynamic from "next/dynamic";
import { useScroll } from "framer-motion";
import AuthForm from "@/components/AuthForm";
import {
  MArticle,
  MDiv,
  MSection,
  MotionConfig,
  useReducedMotion,
  useSpring,
  useTransform,
} from "@/components/motion/MotionPrimitives";
import type { HeroSnapshotRow } from "@/components/three/HeroScene3D";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

// Lazy-load 3D WebGL cobalt hero (Vercel bundle-dynamic-imports)
const HeroScene3D = dynamic(() => import("@/components/three/HeroScene3D"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[430px] w-full items-center justify-center lg:min-h-[540px]">
      <div className="glass-blue h-[360px] w-full max-w-[540px] rounded-[24px] opacity-60" />
    </div>
  ),
});

const metrics = [
  { label: "Historical Accuracy", value: "85%" },
  { label: "Live Signals", value: "< 80ms" },
  { label: "Risk Filters", value: "RR 1:2+" },
];

const features = [
  {
    title: "Real-Time Option Chain Analysis",
    description:
      "Monitor volatility, open interest, and premium decay with a live desk that surfaces high-conviction setups before the crowd reacts.",
    index: "/01",
    featured: false,
  },
  {
    title: "ML-Powered Trade Trajectory",
    description:
      "Receive entry, target, and stop-loss guidance backed by predictive modeling that adapts to real market momentum.",
    index: "/02",
    featured: true,
  },
  {
    title: "Strict Risk Management",
    description:
      "Only the highest-quality opportunities pass through our risk framework, so your capital is protected by design.",
    index: "/03",
    featured: false,
  },
];

const snapshotRows: HeroSnapshotRow[] = [
  {
    symbol: "NIFTY 50",
    move: "+1.24%",
    detail: "Momentum breakout",
    gold: true,
  },
  {
    symbol: "BANKNIFTY",
    move: "+0.86%",
    detail: "Volatility compression",
    gold: false,
  },
  {
    symbol: "CE Premiums",
    move: "Cooling",
    detail: "RR window improving",
    gold: false,
  },
];

const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

export default function HomePage() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  // Scroll-linked parallax refs
  const heroRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLElement>(null);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroTextRaw = useTransform(heroScroll, [0, 1], [0, -32]);
  const heroSceneRaw = useTransform(heroScroll, [0, 1], [0, -76]);
  const heroBeamRaw = useTransform(heroScroll, [0, 1], [0, 56]);

  const scrollSpringCfg = { stiffness: 180, damping: 28, restDelta: 0.001 };
  const heroTextY = useSpring(heroTextRaw, scrollSpringCfg);
  const heroSceneY = useSpring(heroSceneRaw, scrollSpringCfg);
  const heroBeamY = useSpring(heroBeamRaw, scrollSpringCfg);

  const { scrollYProgress: gridScroll } = useScroll({
    target: gridRef,
    offset: ["start end", "end start"],
  });
  // Center column glides smoothly into alignment with left & right columns
  const centerColRaw = useTransform(gridScroll, [0, 0.5, 1], [42, 0, -24]);
  const centerColY = useSpring(centerColRaw, scrollSpringCfg);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem("theme") as "dark" | "light" | null;
    const nextTheme = storedTheme ?? "dark";
    setTheme(nextTheme);
    document.documentElement.classList.toggle("light", nextTheme === "light");
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem("theme", theme);
  }, [theme]);

  const scrollToAuth = useCallback(() => {
    document.getElementById("auth-section")?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "start",
    });
  }, [prefersReduced]);

  const handleLogout = useCallback(() => {
    document.cookie = "custom_auth=; path=/; max-age=0";
    router.push("/");
  }, [router]);

  const isDark = theme === "dark";

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`relative min-h-screen overflow-x-clip transition-colors duration-300 ${
          isDark ? "bg-[#03050A] text-white" : "bg-[#FAF9F7] text-[#0F172A]"
        }`}
      >
        {/* Accessible Skip Link */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#2563EB] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>

        {/* Pure CSS radial-gradient diagonal cobalt/sapphire beam (zero GPU blur repaint) */}
        {isDark ? (
          <MDiv
            aria-hidden="true"
            style={
              prefersReduced
                ? { transform: "translateZ(0)" }
                : { y: heroBeamY, willChange: "transform", transform: "translateZ(0)" }
            }
            className="pointer-events-none fixed inset-0 overflow-hidden"
          >
            <div
              className="absolute -right-[22%] -top-[28%] h-[920px] w-[1380px] -rotate-[18deg]"
              style={{
                background:
                  "radial-gradient(ellipse 52% 48% at 50% 50%, rgba(29,99,255,0.24) 0%, rgba(14,59,158,0.14) 36%, rgba(10,36,114,0.05) 60%, transparent 76%)",
              }}
            />
            <div
              className="absolute -left-[18%] top-[20%] h-[680px] w-[860px] rounded-full"
              style={{
                background:
                  "radial-gradient(circle, rgba(10,36,114,0.24) 0%, rgba(14,59,158,0.08) 42%, transparent 72%)",
              }}
            />
          </MDiv>
        ) : null}

        {/* Minimal Single-Row Top Navigation Bar */}
        <header
          className={`sticky top-0 z-40 w-full backdrop-blur-md transition-colors duration-200 ${
            isDark
              ? "border-b border-white/[0.10] bg-[#03050A]/75"
              : "border-b border-[rgba(15,23,42,0.08)] bg-[#FAF9F7]/90"
          }`}
        >
          <div className="mx-auto flex h-[72px] max-w-[1360px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
            {/* Left: Brand Emblem + Wordmark */}
            <div className="flex min-w-0 items-center gap-3">
              <div
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${
                  isDark
                    ? "border-[#3B82F6]/45 bg-gradient-to-br from-[#1D63FF]/35 to-[#0A2472]/50 shadow-[0_0_20px_rgba(37,99,235,0.3)]"
                    : "border-blue-200 bg-blue-50"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className={`h-4 w-4 ${isDark ? "text-[#38BDF8]" : "text-[#1D4ED8]"}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M4 17l5.5-6 4 4L20 7" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M15.5 7H20v4.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="flex min-w-0 items-baseline gap-2.5">
                <span
                  translate="no"
                  className="text-[20px] font-bold leading-none tracking-[-0.03em]"
                >
                  AM<span className={isDark ? "text-[#3B82F6]" : "text-[#1D4ED8]"}>OGH</span>
                </span>
                <span
                  className={`hidden truncate text-[12px] tracking-[0.01em] sm:inline ${
                    isDark ? "text-[#94A3B8]" : "text-[#475569]"
                  }`}
                >
                  Predictive F&amp;O Intelligence
                </span>
              </div>
            </div>

            {/* Center: Navigation Links */}
            <nav aria-label="Primary" className="hidden items-center gap-7 text-[13.5px] font-medium md:flex">
              <a
                href="#capabilities"
                className={`rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  isDark ? "text-[#A1B0C8] hover:text-white" : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                Features
              </a>
              <a
                href="#auth-section"
                className={`rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  isDark ? "text-[#A1B0C8] hover:text-white" : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                Secure Access
              </a>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                className={`rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  isDark ? "text-[#A1B0C8] hover:text-white" : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {isDark ? "☀️ Day Mode" : "🌙 Dark Mode"}
              </button>
            </nav>

            {/* Right: Frosted Glass Secondary + Electric Blue Primary Actions */}
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                className={`btn-glass px-3 py-2 text-[12.5px] font-medium md:hidden ${
                  isDark ? "" : "border-slate-200 bg-white text-[#0F172A]"
                }`}
              >
                {isDark ? "☀️ Day" : "🌙 Dark"}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className={`btn-glass px-4 py-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
                  isDark ? "" : "border-slate-200 bg-white text-[#0F172A]"
                }`}
              >
                Logout
              </button>
              <a
                href="#auth-section"
                className="cta-blue px-5 py-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93C5FD]"
              >
                Open Desk
              </a>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          className="relative z-10 mx-auto max-w-[1360px] px-5 sm:px-8 lg:px-12"
        >
          {/* ─── Section 1: Pitch-Black Split Hero with Scroll-Linked Parallax ─── */}
          <section
            ref={heroRef}
            className="grid min-h-[calc(100vh-88px)] items-center gap-12 py-12 lg:grid-cols-[46%_54%] lg:gap-10 lg:py-16"
          >
            <MDiv
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              style={prefersReduced ? undefined : { y: heroTextY }}
              transition={{ duration: 0.65, ease: REVEAL_EASE }}
              className="relative z-10 text-left"
            >
              <div
                className={`inline-flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] ${
                  isDark
                    ? "border-[#3B82F6]/30 bg-[#0a1226]/70 text-[#38BDF8] backdrop-blur-md"
                    : "border-blue-200 bg-blue-50 text-[#1D4ED8]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rotate-45 rounded-[1px] bg-[#2563EB] shadow-[0_0_10px_#3B82F6]"
                />
                Live Market Signal Engine
              </div>

              <h1 className="mt-7 text-[40px] font-bold leading-[1.08] tracking-[-0.03em] text-balance sm:text-[52px] xl:text-[60px]">
                <span className={isDark ? "text-white" : "text-[#0F172A]"}>
                  Dominate the F&amp;O market with predictive analytics built for{" "}
                </span>
                <span className="text-blue-gradient">
                  high-probability setups.
                </span>
              </h1>

              <p
                className={`mt-6 max-w-prose text-[15.5px] leading-relaxed sm:text-[16.5px] ${
                  isDark ? "text-[#94A3B8]" : "text-[#475569]"
                }`}
              >
                Move from reactive trading to a disciplined edge with real-time option chain analysis, ML-guided guidance, and strict risk filters that only let the smartest opportunities through.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={scrollToAuth}
                  className="cta-blue px-7 py-3.5 text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93C5FD]"
                >
                  Start Winning Today
                </button>
                <span
                  className={`text-[13px] ${
                    isDark ? "text-[#A1B0C8]" : "text-[#475569]"
                  }`}
                >
                  Secure onboarding • Instant access to the live desk
                </span>
              </div>

              {/* Hairline Metrics Strip */}
              <div
                className={`mt-12 grid max-w-[500px] grid-cols-3 gap-6 border-t pt-7 ${
                  isDark ? "border-white/[0.12]" : "border-[rgba(15,23,42,0.1)]"
                }`}
              >
                {metrics.map((item, idx) => (
                  <MDiv
                    key={item.label}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.5,
                      delay: 0.18 + idx * 0.08,
                      ease: REVEAL_EASE,
                    }}
                  >
                    <p className="text-[30px] font-bold leading-none tracking-[-0.025em] tabular-nums sm:text-[36px]">
                      <span className={isDark ? "text-blue-gradient" : "text-[#0F172A]"}>
                        {item.value}
                      </span>
                    </p>
                    <p
                      className={`mt-2 text-[11px] font-medium uppercase tracking-[0.08em] ${
                        isDark ? "text-[#94A3B8]" : "text-[#475569]"
                      }`}
                    >
                      {item.label}
                    </p>
                  </MDiv>
                ))}
              </div>
            </MDiv>

            {/* Right Column: Layered Glassmorphic 3D Showcase moving faster on scroll */}
            <MDiv style={prefersReduced ? undefined : { y: heroSceneY }}>
              <Suspense
                fallback={
                  <div className="flex min-h-[430px] w-full items-center justify-center lg:min-h-[540px]">
                    <div className="glass-blue h-[360px] w-full max-w-[540px] rounded-[24px] opacity-60" />
                  </div>
                }
              >
                <HeroScene3D isDark={isDark} rows={snapshotRows} />
              </Suspense>
            </MDiv>
          </section>

          {/* ─── Section 2: Illuminated Rounded Container — Staggered Column Scroll-Parallax Grid ─── */}
          <MSection
            ref={gridRef}
            id="capabilities"
            className="blue-wave-section relative my-8 scroll-mt-24 overflow-hidden p-7 sm:p-12 lg:my-14 lg:p-16"
          >
            {/* Subtle oversized watermark arrow */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -right-6 -top-10 select-none text-[240px] font-extralight leading-none ${
                isDark ? "text-[#3B82F6]/[0.07]" : "text-[#1D4ED8]/[0.05]"
              }`}
            >
              ↗
            </span>

            <div className="relative z-10 mb-12 flex flex-col justify-between gap-6 border-b pb-8 md:flex-row md:items-end border-white/[0.12]">
              <div>
                <p className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#3B82F6]">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rotate-45 bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
                  Core Capabilities
                </p>
                <h2 className="mt-3 text-[34px] font-bold leading-[1.1] tracking-[-0.025em] text-balance sm:text-[46px]">
                  <span className={isDark ? "text-white" : "text-[#0F172A]"}>Built for </span>
                  <span className="text-blue-gradient">disciplined execution.</span>
                </h2>
              </div>
              <span className={`font-mono text-[12px] tabular-nums ${isDark ? "text-[#94A3B8]" : "text-[#475569]"}`}>
                /01 → /03
              </span>
            </div>

            {/* 3-Column Grid with Sequential → Arrows & Center Column Scroll-Parallax */}
            <div className="relative z-10 grid items-stretch gap-6 lg:grid-cols-[1fr_auto_1fr_auto_1fr] lg:gap-4">
              {features.map((feature, idx) => (
                <div key={feature.title} className="contents">
                  <MArticle
                    initial={{ opacity: 0, y: 28 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: "-50px" }}
                    transition={{
                      duration: 0.55,
                      delay: idx * 0.12,
                      ease: REVEAL_EASE,
                    }}
                    style={
                      !prefersReduced && idx === 1
                        ? { y: centerColY, willChange: "transform" }
                        : undefined
                    }
                    whileHover={prefersReduced ? undefined : { y: -6 }}
                    className={`group relative flex flex-col justify-between overflow-hidden rounded-[18px] p-7 transition-[transform,border-color,background-color,box-shadow] duration-200 ${
                      feature.featured
                        ? isDark
                          ? "glass-blue-focal"
                          : "border border-[#2563EB]/40 bg-gradient-to-b from-blue-50 to-white shadow-[0_14px_34px_rgba(37,99,235,0.12)]"
                        : isDark
                          ? "glass-blue hover:border-[#3B82F6]/50"
                          : "border border-slate-200 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.04)] hover:border-[#2563EB]/35"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[12px] font-semibold tracking-[0.08em] tabular-nums text-[#38BDF8]">
                          {feature.index}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`text-[14px] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                            isDark ? "text-[#3B82F6]" : "text-[#1D4ED8]"
                          }`}
                        >
                          ↗
                        </span>
                      </div>
                      <h3
                        className={`mt-5 text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] ${
                          isDark ? "text-white" : "text-[#0F172A]"
                        }`}
                      >
                        {feature.title}
                      </h3>
                      <p
                        className={`mt-3.5 text-[14.5px] leading-relaxed ${
                          isDark ? "text-[#94A3B8]" : "text-[#475569]"
                        }`}
                      >
                        {feature.description}
                      </p>
                    </div>
                  </MArticle>

                  {idx < features.length - 1 ? (
                    <MDiv
                      aria-hidden="true"
                      initial={{ opacity: 0, x: -8 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, margin: "-50px" }}
                      transition={{ duration: 0.4, delay: idx * 0.14 + 0.12 }}
                      className="hidden items-center justify-center font-mono text-[20px] text-[#3B82F6]/70 lg:flex"
                    >
                      →
                    </MDiv>
                  ) : null}
                </div>
              ))}
            </div>
          </MSection>

          {/* ─── Section 3: Rising Showcase Auth Container (Hairline Dividers + Watermark ↗) ─── */}
          <MSection
            id="auth-section"
            initial={prefersReduced ? undefined : { opacity: 0, y: 56, scale: 0.96 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.7, ease: REVEAL_EASE }}
            className={`relative my-16 scroll-mt-24 overflow-hidden rounded-[24px] p-7 sm:p-12 lg:my-24 lg:p-16 ${
              isDark ? "glass-blue" : "border border-slate-200 bg-white shadow-[0_12px_40px_rgba(15,23,42,0.06)]"
            }`}
          >
            {/* Pure CSS radial-gradient edge wash + oversized watermark arrow (no blur repaint) */}
            {isDark ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-36 -left-28 h-[520px] w-[720px] rounded-full"
                style={{
                  background:
                    "radial-gradient(circle, rgba(29,99,255,0.20) 0%, rgba(10,36,114,0.08) 45%, transparent 72%)",
                }}
              />
            ) : null}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-[-40px] right-4 select-none text-[220px] font-extralight leading-none ${
                isDark ? "text-white/[0.04]" : "text-slate-900/[0.03]"
              }`}
            >
              ↗
            </span>

            <div className="relative z-10 grid gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
              <div className="text-left">
                <p className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#3B82F6]">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rotate-45 bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
                  Secure Access
                </p>
                <h2 className="mt-4 text-[34px] font-bold leading-[1.1] tracking-[-0.025em] text-balance sm:text-[46px]">
                  <span className={isDark ? "text-white" : "text-[#0F172A]"}>
                    Join the premium desk and{" "}
                  </span>
                  <span className="text-blue-gradient">unlock your edge.</span>
                </h2>
                <p
                  className={`mt-5 max-w-prose text-[15px] leading-relaxed ${
                    isDark ? "text-[#94A3B8]" : "text-[#475569]"
                  }`}
                >
                  Sign in with Google or create a password-protected account to access your dashboard and trade intelligence.
                </p>

                {/* Numbered hairline rows */}
                <div
                  className={`mt-8 divide-y border-y text-[14px] ${
                    isDark
                      ? "divide-white/[0.12] border-white/[0.12] text-[#E2E8F0]"
                      : "divide-slate-200 border-slate-200 text-[#1E293B]"
                  }`}
                >
                  <div className="flex items-center gap-4 py-3.5">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#38BDF8]">/01</span>
                    <span>Zero-friction onboarding for new traders</span>
                  </div>
                  <div className="flex items-center gap-4 py-3.5">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#38BDF8]">/02</span>
                    <span>Encrypted authentication and secure profile storage</span>
                  </div>
                  <div className="flex items-center gap-4 py-3.5">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#38BDF8]">/03</span>
                    <span>Protected access to your personalized dashboard</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-center lg:justify-end">
                <AuthForm />
              </div>
            </div>
          </MSection>

          {/* Hairline Structured Footer */}
          <footer
            className={`flex flex-wrap items-center justify-between gap-4 border-t py-8 text-[12.5px] ${
              isDark
                ? "border-white/[0.12] text-[#94A3B8]"
                : "border-slate-200 text-[#475569]"
            }`}
          >
            <span translate="no" className="text-[18px] font-bold tracking-[-0.03em]">
              <span className={isDark ? "text-white" : "text-[#0F172A]"}>AM</span>
              <span className={isDark ? "text-[#3B82F6]" : "text-[#1D4ED8]"}>OGH</span>
            </span>
            <span>Predictive F&amp;O Intelligence</span>
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}
