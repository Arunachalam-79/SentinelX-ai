const v = (n) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: v("bg"), sidebar: v("sidebar"), surface: v("surface"), elevated: v("elevated"), hover: v("hover"),
        line: v("border"), "line-strong": v("border-strong"),
        ink: v("text"), dim: v("text-2"), mute: v("text-3"),
        primary: v("primary"), "primary-dark": v("primary-dark"), ai: v("secondary"),
        ok: v("success"), warn: v("warning"), danger: v("danger"), orange: v("orange"),
      },
      fontFamily: { sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"], mono: ["JetBrains Mono Variable", "JetBrains Mono", "ui-monospace", "monospace"] },
      borderRadius: { card: "12px" },
      boxShadow: { card: "0 1px 0 rgb(255 255 255 / 0.03) inset, 0 8px 24px -12px rgb(0 0 0 / 0.6)", glow: "0 0 0 1px rgb(var(--primary) / .35), 0 0 32px -6px rgb(var(--primary) / .45)" },
      keyframes: {
        sweep: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(100%)" } },
        flash: { "0%": { backgroundColor: "rgb(var(--primary) / .22)" }, "100%": { backgroundColor: "transparent" } },
        ping2: { "0%": { transform: "scale(1)", opacity: ".6" }, "100%": { transform: "scale(2.4)", opacity: "0" } },
      },
      animation: { sweep: "sweep 1.6s ease-in-out infinite", flash: "flash 2.2s ease-out 1", ping2: "ping2 1.8s cubic-bezier(0,0,.2,1) infinite" },
    },
  },
  plugins: [],
};
