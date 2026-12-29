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
 * Zero-blur live crimson/coral/amber ambient background (radial-gradient only, GPU-composited).
 */
export default function LiveCoralAmbientBg() {
  const prefersReduced = useReducedMotion();
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 45, damping: 24, mass: 1 });
  const smoothY = useSpring(mouseY, { stiffness: 45, damping: 24, mass: 1 });

  const parallax1X = useTransform(smoothX, [-0.5, 0.5], [-42, 42]);
  const parallax1Y = useTransform(smoothY, [-0.5, 0.5], [-28, 28]);
  const parallax2X = useTransform(smoothX, [-0.5, 0.5], [36, -36]);
  const parallax2Y = useTransform(smoothY, [-0.5, 0.5], [24, -24]);
  const parallax3X = useTransform(smoothX, [-0.5, 0.5], [-22, 22]);
  const parallax3Y = useTransform(smoothY, [-0.5, 0.5], [30, -30]);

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
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#0B0908]"
      style={{ transform: "translateZ(0)", contain: "strict" }}
    >
      <MDiv
        style={prefersReduced ? undefined : { x: parallax1X, y: parallax1Y, willChange: "transform" }}
        className="absolute -left-[18%] -top-[20%] h-[78vw] max-h-[960px] w-[78vw] max-w-[960px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : { x: [0, 80, -35, 0], y: [0, 55, 90, 0], scale: [1, 1.12, 0.94, 1], opacity: [0.85, 1, 0.72, 0.85] }
          }
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(217,43,43,0.26) 0%, rgba(217,43,43,0.12) 38%, transparent 70%)",
          }}
        />
      </MDiv>

      <MDiv
        style={prefersReduced ? undefined : { x: parallax2X, y: parallax2Y, willChange: "transform" }}
        className="absolute -right-[20%] top-[6%] h-[74vw] max-h-[920px] w-[74vw] max-w-[920px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : { x: [0, -90, -30, 0], y: [0, 70, -40, 0], scale: [1, 0.92, 1.14, 1], opacity: [0.8, 1, 0.72, 0.8] }
          }
          transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(242,100,68,0.24) 0%, rgba(230,57,70,0.12) 40%, transparent 70%)",
          }}
        />
      </MDiv>

      <MDiv
        style={prefersReduced ? undefined : { x: parallax3X, y: parallax3Y, willChange: "transform" }}
        className="absolute -bottom-[26%] left-[18%] h-[70vw] max-h-[860px] w-[70vw] max-w-[860px]"
      >
        <MDiv
          animate={
            prefersReduced
              ? undefined
              : { x: [0, -70, 80, 0], y: [0, -50, -20, 0], scale: [1, 1.1, 0.95, 1], opacity: [0.78, 1, 0.7, 0.78] }
          }
          transition={{ duration: 29, repeat: Infinity, ease: "easeInOut" }}
          className="h-full w-full rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(122,31,20,0.24) 0%, rgba(242,100,68,0.1) 44%, transparent 72%)",
          }}
        />
      </MDiv>
    </div>
  );
}
