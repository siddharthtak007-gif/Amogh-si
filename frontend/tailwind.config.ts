import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#050507",
        surface: {
          DEFAULT: "#0D0E11",
          raised: "#14161A",
          gunmetal: "#1C1F26",
          border: "rgba(255, 255, 255, 0.12)",
        },
        gold: {
          light: "#F6DC97",
          champagne: "#E5C67E",
          DEFAULT: "#C89B3C",
          muted: "#B8925A",
          deep: "#7A5616",
        },
        lime: {
          cta: "#D8EE2A",
          hover: "#E3F54D",
        },
        muted: "#8E929B",
        accent: {
          DEFAULT: "#E5C67E",
          muted: "#B8925A",
        },
        long: "#22c55e",
        short: "#ef4444",
        warn: "#eab308",
      },
      fontFamily: {
        display: ["var(--font-serif)", "Georgia", "serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      letterSpacing: {
        editorial: "-0.02em",
      },
    },
  },
  plugins: [],
};

export default config;
