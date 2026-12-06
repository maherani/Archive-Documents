import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Vazirmatn", "Tahoma", "system-ui", "sans-serif"],
      },
      colors: {
        vault: {
          canvas: "var(--vault-bg-canvas)",
          card: "var(--vault-surface-card)",
          input: "var(--vault-surface-input)",
          "border-card": "var(--vault-border-card)",
          "border-input": "var(--vault-border-input)",
          "border-checkbox": "var(--vault-border-checkbox)",
          "orange-start": "var(--vault-accent-orange-start)",
          "orange-end": "var(--vault-accent-orange-end)",
          "text-primary": "var(--vault-text-primary)",
          "text-secondary": "var(--vault-text-secondary)",
          "text-muted": "var(--vault-text-muted)",
          "error-bg": "var(--vault-error-bg)",
          "error-border": "var(--vault-error-border)",
          "error-text": "var(--vault-error-text)",
        },
      },
      borderRadius: {
        "vault-card": "var(--vault-radius-card)",
        "vault-input": "var(--vault-radius-input)",
        "vault-button": "var(--vault-radius-button)",
      },
    },
  },
  plugins: [],
};

export default config;
