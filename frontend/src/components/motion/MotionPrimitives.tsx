"use client";

import {
  motion,
  MotionConfig,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "framer-motion";
import { useCallback, type ReactNode } from "react";

// React 19 + framer-motion v10 JSX typing compatibility wrappers
export const MDiv: any = motion.div;
export const MSection: any = motion.section;
export const MArticle: any = motion.article;
export const MHeader: any = motion.header;
export const MSpan: any = motion.span;

export { MotionConfig, useMotionValue, useReducedMotion, useSpring, useTransform };

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * GPU-accelerated 3D perspective hover tilt using Framer Motion MotionValues.
 * Zero React re-renders per pointer frame; automatically disabled under prefers-reduced-motion.
 */
export function Tilt3DCard({
  children,
  className = "",
  maxTilt = 6,
}: Tilt3DCardProps) {
  const prefersReduced = useReducedMotion();
  const normX = useMotionValue(0);
  const normY = useMotionValue(0);

  const smoothX = useSpring(normX, { stiffness: 220, damping: 22, mass: 0.4 });
  const smoothY = useSpring(normY, { stiffness: 220, damping: 22, mass: 0.4 });

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-maxTilt, maxTilt]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [maxTilt, -maxTilt]);

  const handleMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (prefersReduced) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      normX.set((e.clientX - rect.left) / rect.width - 0.5);
      normY.set((e.clientY - rect.top) / rect.height - 0.5);
    },
    [normX, normY, prefersReduced]
  );

  const handleLeave = useCallback(() => {
    normX.set(0);
    normY.set(0);
  }, [normX, normY]);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className="[perspective:1100px]">
      <MDiv
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: "preserve-3d",
          willChange: "transform",
        }}
        className={className}
      >
        {children}
      </MDiv>
    </div>
  );
}
