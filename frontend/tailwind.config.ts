import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        mono:    ["var(--font-mono)", "monospace"],
      },
      colors: {
        base:    "#02050A",
        surface: "#060D17",
        elevated:"#0B1526",
        card:    "#0C1830",
        accent:  "#38BDF8",
        success: "#4ADE80",
        danger:  "#F87171",
        warn:    "#FB923C",
      },
      keyframes: {
        "fade-up": {
          "0%":   { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-dot": {
          "0%, 100%": { opacity: "1",   transform: "scale(1)" },
          "50%":      { opacity: "0.4", transform: "scale(0.75)" },
        },
        shimmer: {
          "from": { backgroundPosition: "-200% 0" },
          "to":   { backgroundPosition:  "200% 0" },
        },
        "slash-flash": {
          "0%":   { backgroundColor: "rgba(248,113,113,0)" },
          "25%":  { backgroundColor: "rgba(248,113,113,0.18)" },
          "100%": { backgroundColor: "rgba(248,113,113,0)" },
        },
      },
      animation: {
        "fade-up":    "fade-up 0.45s cubic-bezier(0.22,1,0.36,1) both",
        "pulse-dot":  "pulse-dot 2.2s ease-in-out infinite",
        shimmer:      "shimmer 1.6s linear infinite",
        "slash-flash":"slash-flash 0.7s ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
