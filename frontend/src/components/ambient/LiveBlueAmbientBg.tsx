"use client";

import { useEffect } from "react";
import {
  MDiv,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "@/components/motion/MotionPrimitives";

/**
 * Zero-blur volumetric royal-blue / cobalt / sapphire ambient background.
 * Uses pure multi-stop radial-gradient(...) layers (identical soft look, ZERO GPU blur repaint!).
 * Promoted to dedicated GPU compositor layers with transform: translateZ(0).
 */
export default function LiveBlueAmbientBg() {
  const prefersReduced = useReducedMotion();
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 42, damping: 24, mass: 1 });
  const smoothY = useSpring(mouseY, { stiffness: 42, damping: 24, mass: 1 });

  const p1x = useTransform(smoothX, [-0.5, 0.5], [-40, 40]);
  const p1y = useTransform(smoothY, [-0.5, 0.5], [-26, 26]);
  const p2x = useTransform(smoothX, [-0.5, 0.5], [34, -34]);
  const p2y = useTransform(smoothY, [-0.5, 0.5], [22, -22]);
  const p3x = useTransform(smoothX, [-0.5, 0.5], [-24, 24]);
  const p3y = useTransform(smoothY, [-0.5, 0.5], [28, -28]);

  useEffect(() => {
    if (prefersReduced) return;
    const onMove = (e: PointerEvent) => {
      mouseX.set(e.clientX / Math.max(window.innerWidth, 1) - 0.5);
      mouseY.set(e.clientY / Math.max(window.innerHeight, 1) - 0.5);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [prefersReduced, mouseX, mouseY]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#03050A]"
      style={{ transform: "translateZ(0)", contain: "strict" }}
    >
      {/* Pure radial-gradient diagonal sapphire light beam (no filter: blur) */}
      <div
        className="absolute -left-[20%] top-[4%] h-[560px] w-[140%] -rotate-[14deg]"
        style={{
          background:
            "radial-gradient(ellipse 52% 48% at 50% 50%, rgba(29,99,255,0.22) 0%, rgba(14,59,158,0.12) 40%, rgba(56,189,248,0.05) 62%, transparent 78%)",
          transform: "translateZ(0) rotate(-14deg)",
        }}
      />

      {/* Orb 1: Deep Royal Blue */}
      <MDiv
        style={
          prefersReduced
            ? { transform: "translateZ(0)" }
            : { x: p1x, y: p1y, willChange: "transform", transform: "translateZ(0)" }
        }
        className="absolute -left-[18%] -top-[22%] h-[78vw] max-h-[960px] w-[78vw] max-w-[960px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : {
                  x: [0, 80, -30, 0],
                  y: [0, 50, 90, 0],
                  scale: [1, 1.12, 0.94, 1],
                  opacity: [0.85, 1, 0.72, 0.85],
                }
          }
          transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(29,99,255,0.26) 0%, rgba(14,59,158,0.16) 34%, rgba(10,36,114,0.06) 56%, transparent 72%)",
            willChange: "transform, opacity",
          }}
        />
      </MDiv>

      {/* Orb 2: Electric Cobalt / Sapphire */}
      <MDiv
        style={
          prefersReduced
            ? { transform: "translateZ(0)" }
            : { x: p2x, y: p2y, willChange: "transform", transform: "translateZ(0)" }
        }
        className="absolute -right-[20%] top-[6%] h-[74vw] max-h-[920px] w-[74vw] max-w-[920px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : {
                  x: [0, -90, -25, 0],
                  y: [0, 65, -35, 0],
                  scale: [1, 0.93, 1.13, 1],
                  opacity: [0.78, 1, 0.7, 0.78],
                }
          }
          transition={{ duration: 28, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(37,99,235,0.24) 0%, rgba(14,59,158,0.14) 36%, rgba(10,36,114,0.05) 58%, transparent 72%)",
            willChange: "transform, opacity",
          }}
        />
      </MDiv>

      {/* Orb 3: Subtle Deep Sapphire / Cyan Horizon */}
      <MDiv
        style={
          prefersReduced
            ? { transform: "translateZ(0)" }
            : { x: p3x, y: p3y, willChange: "transform", transform: "translateZ(0)" }
        }
        className="absolute -bottom-[26%] left-[20%] h-[70vw] max-h-[860px] w-[70vw] max-w-[860px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : {
                  x: [0, -65, 70, 0],
                  y: [0, -50, -18, 0],
                  scale: [1, 1.1, 0.95, 1],
                  opacity: [0.72, 0.95, 0.68, 0.72],
                }
          }
          transition={{ duration: 31, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(56,189,248,0.14) 0%, rgba(10,36,114,0.16) 38%, transparent 70%)",
            willChange: "transform, opacity",
          }}
        />
      </MDiv>

      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 38%, transparent 22%, rgba(3,5,10,0.68) 100%)",
        }}
      />
    </div>
  );
}
