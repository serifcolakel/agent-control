const nativewindPreset = require("nativewind/preset");

/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [nativewindPreset],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: "#080F18",
          low: "#0C141E",
          high: "#17202C",
          highest: "#1D2634",
          bright: "#222D3B",
        },
        primary: {
          DEFAULT: "#81ECFF",
          dim: "#00D4EC",
          glow: "rgba(129, 236, 255, 0.25)",
        },
        secondary: {
          DEFAULT: "#FFD709",
          glow: "rgba(255, 215, 9, 0.25)",
        },
        emerald: "#10B981",
        error: "#FF716C",
        gold: "#f4a261",
        danger: "#ef4444",
        "on-surface": {
          DEFAULT: "#E8EEFC",
          dim: "#A5ABB8",
          muted: "#6F7682",
        },
        "on-primary": "#003840",
        "pill-yellow": "#ECC94B",
        "pill-blue": "#63B3ED",
        "pill-purple": "#A882FF",
      },
      fontFamily: {
        ui: ["Inter", "sans-serif"],
        head: ["Space Grotesk", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      spacing: {
        panel: "360px",
        header: "56px",
        footer: "32px",
        log: "220px",
      },
      keyframes: {
        "pulse-cyan": {
          "0%, 100%": { opacity: "0.4", boxShadow: "0 0 5px rgba(129, 236, 255, 0.25)" },
          "50%": { opacity: "1", boxShadow: "0 0 15px rgba(129, 236, 255, 0.25)" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        blink: {
          "50%": { opacity: "0" },
        },
        scanline: {
          from: { transform: "translateY(-100%)" },
          to: { transform: "translateY(400%)" },
        },
        "float-desk": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-2px)" },
        },
      },
      animation: {
        "pulse-cyan": "pulse-cyan 2s ease-in-out infinite",
        "fade-in": "fade-in 0.3s ease forwards",
        blink: "blink 1s step-end infinite",
        scanline: "scanline 6s linear infinite",
        "float-desk": "float-desk 3s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
