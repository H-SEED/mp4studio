import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        neon: {
          DEFAULT: "#00FF66",
          dim: "#00E65A",
          muted: "rgba(0, 255, 102, 0.25)",
        },
        surface: {
          DEFAULT: "#0a120c",
          panel: "rgba(8, 16, 10, 0.92)",
          border: "rgba(0, 255, 102, 0.18)",
        },
      },
      boxShadow: {
        neon: "0 0 24px rgba(0, 255, 102, 0.35), 0 0 4px rgba(0, 255, 102, 0.5)",
        "neon-sm": "0 0 12px rgba(0, 255, 102, 0.25)",
      },
      backgroundImage: {
        topo:
          "linear-gradient(rgba(0, 255, 102, 0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 255, 102, 0.03) 1px, transparent 1px)",
      },
      backgroundSize: {
        topo: "48px 48px",
      },
    },
  },
  plugins: [],
};

export default config;