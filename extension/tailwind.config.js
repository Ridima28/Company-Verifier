/** @type {import('tailwindcss').Config} */
export default {
  content: ["./sidepanel.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#16233B", soft: "#4A5871", faint: "#8592A8" },
        paper: { DEFAULT: "#EDF0F4", card: "#FFFFFF", line: "#D5DBE5" },
        band: { low: "#1F8A63", mod: "#C28A1E", elev: "#D2691E", high: "#C2392F", crit: "#7A2160" },
        signal: "#1D5FD1",
      },
      fontFamily: { sans: ['"Segoe UI Variable"', '"Segoe UI"', "system-ui", "-apple-system", "Roboto", "sans-serif"], mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"] },
    },
  },
  plugins: [],
};
