/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "media",
  content: ["./sidepanel.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "rgb(var(--ink) / <alpha-value>)",
          soft: "rgb(var(--ink-soft) / <alpha-value>)",
          faint: "rgb(var(--ink-faint) / <alpha-value>)",
        },
        paper: {
          DEFAULT: "rgb(var(--paper) / <alpha-value>)",
          card: "rgb(var(--paper-card) / <alpha-value>)",
          subtle: "rgb(var(--paper-subtle) / <alpha-value>)",
          line: "rgb(var(--paper-line) / <alpha-value>)",
        },
        band: {
          low: "rgb(var(--band-low) / <alpha-value>)",
          mod: "rgb(var(--band-mod) / <alpha-value>)",
          elev: "rgb(var(--band-elev) / <alpha-value>)",
          high: "rgb(var(--band-high) / <alpha-value>)",
          crit: "rgb(var(--band-crit) / <alpha-value>)",
        },
        signal: "rgb(var(--signal) / <alpha-value>)",
      },
      fontFamily: {
        sans: ['"Segoe UI Variable"', '"Segoe UI"', "system-ui", "-apple-system", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
