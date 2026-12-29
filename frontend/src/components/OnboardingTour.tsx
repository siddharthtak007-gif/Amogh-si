"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Joyride, type Step } from "react-joyride";
import { createClient } from "@/lib/supabase/client";

type OnboardingTourProps = {
  buttonClassName?: string;
  children?: ReactNode;
};

const steps: Step[] = [
  {
    target: "#tour-search",
    title: "Search & Select",
    content:
      "Search for Nifty or BankNifty strikes and jump straight into a live market view with a single click.",
    placement: "bottom",
  },
  {
    target: "#tour-chart",
    title: "Dual-Plot Chart",
    content:
      "Watch the live price action and the AI prediction overlay side by side to understand momentum and structure.",
    placement: "top",
  },
  {
    target: "#tour-signals",
    title: "High-Probability Signals",
    content:
      "Read the Entry, Target, Stop-Loss, and Confidence score to evaluate whether the setup deserves your attention.",
    placement: "left",
  },
  {
    target: "#tour-chain",
    title: "Live Greeks Data",
    content:
      "Inspect open interest and premium movement in the option chain to validate whether the market is aligning with the signal.",
    placement: "top",
  },
  {
    target: "#tour-execution",
    title: "Take Action",
    content:
      "Use this prediction as your decision framework before placing a trade, combining market context with disciplined risk management.",
    placement: "bottom",
  },
];

const joyrideStyles = {
  options: {
    arrowColor: "#0a1226",
    backgroundColor: "#0a1226",
    overlayColor: "rgba(3, 5, 10, 0.82)",
    primaryColor: "#2563EB",
    textColor: "#FFFFFF",
    zIndex: 10000,
    beaconSize: 48,
  },
  tooltip: {
    borderRadius: "18px",
    border: "1px solid rgba(59, 130, 246, 0.35)",
    boxShadow: "0 20px 60px rgba(3, 5, 10, 0.8)",
  },
  buttonBack: {
    color: "#E2E8F0",
    borderRadius: "10px",
    border: "1px solid rgba(255, 255, 255, 0.16)",
  },
  buttonNext: {
    backgroundColor: "#2563EB",
    borderRadius: "10px",
    color: "#FFFFFF",
    fontWeight: 600,
  },
  buttonSkip: {
    color: "#94A3B8",
  },
};

export default function OnboardingTour({ buttonClassName, children }: OnboardingTourProps) {
  const [run, setRun] = useState(false);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [hasSeenTour, setHasSeenTour] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;

    async function initTour() {
      const supabase = createClient();
      if (!supabase) {
        if (active) {
          setLoading(false);
        }
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (user?.id) {
        setUserId(user.id);
        const { data, error } = await supabase
          .from("users")
          .select("has_seen_tour")
          .eq("id", user.id)
          .maybeSingle();

        if (!active) return;

        if (!error) {
          const seen = Boolean(data?.has_seen_tour);
          setHasSeenTour(seen);
          if (!seen) {
            setRun(true);
          }
        }
      }

      if (active) {
        setLoading(false);
      }
    }

    void initTour();

    return () => {
      active = false;
    };
  }, []);

  const markTourAsSeen = async () => {
    const supabase = createClient();
    if (!supabase || !userId) return;

    const { error } = await supabase.from("users").update({ has_seen_tour: true }).eq("id", userId);

    if (!error) {
      setHasSeenTour(true);
    }
  };

  const handleTourFinish = async () => {
    setRun(false);
    await markTourAsSeen();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setRun(true);
        }}
        disabled={loading}
        className={
          buttonClassName ||
          "rounded-full border border-[rgba(242,100,68,0.3)] bg-[rgba(242,100,68,0.16)] px-3.5 py-1.5 text-[13px] font-medium text-[#FFF5F0] transition hover:bg-[rgba(242,100,68,0.24)]"
        }
      >
        {loading ? "Loading…" : hasSeenTour ? "Replay Guide" : "Setup Guide"}
      </button>

      <Joyride
        run={run}
        steps={steps}
        continuous
        styles={joyrideStyles}
        locale={{ back: "Back", close: "Close", last: "Finish", next: "Next", skip: "Skip" }}
        // @ts-expect-error - `react-joyride` types (v3) may not include `callback` prop
        callback={({ status }) => {
          if (status === "finished" || status === "skipped") {
            void handleTourFinish();
          }
        }}
      />

      {children}
    </>
  );
}
