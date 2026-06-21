import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#EDF0EA",
        panel: "#E4E8E0",
        ink: "#14181C",
        "ink-soft": "#59636E",
        seal: "#0B6E4F",
        "seal-deep": "#084D37",
        flag: "#C2381B",
        rule: "#C6CCC0",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        body: ["var(--font-body)", "system-ui", "sans-serif"],
      },
      letterSpacing: {
        stamp: "0.28em",
      },
      keyframes: {
        stampIn: {
          "0%": { opacity: "0", transform: "scale(1.18) rotate(-9deg)" },
          "60%": { opacity: "1", transform: "scale(0.96) rotate(-7deg)" },
          "100%": { opacity: "1", transform: "scale(1) rotate(-7deg)" },
        },
        feed: {
          "0%": { transform: "translateY(-8px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
      },
      animation: {
        stampIn: "stampIn 420ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both",
        feed: "feed 380ms ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;
