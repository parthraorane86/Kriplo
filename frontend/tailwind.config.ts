import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: "#0F2942", hover: "#173B5E" },
        tealbrand: { DEFAULT: "#0D9488", soft: "#F0FDFA", pill: "#CCFBF1", ink: "#0F766E" },
      },
      fontFamily: {
        head: ["var(--font-jakarta)", "sans-serif"],
        sans: ["var(--font-inter)", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
