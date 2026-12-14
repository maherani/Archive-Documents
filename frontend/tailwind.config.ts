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
          "workspace-canvas": "var(--vault-workspace-canvas)",
          "surface-primary": "var(--vault-surface-primary)",
          "table-header": "var(--vault-surface-table-header)",
          "surface-elevated": "var(--vault-surface-elevated)",
          "surface-active-pill": "var(--vault-surface-active-pill)",
          "border-divider": "var(--vault-border-divider)",
          "workspace-text-primary": "var(--vault-workspace-text-primary)",
          "workspace-text-secondary": "var(--vault-workspace-text-secondary)",
          "workspace-text-muted": "var(--vault-workspace-text-muted)",
          "orange-tint-10": "var(--vault-accent-orange-tint-10)",
          "orange-tint-12": "var(--vault-accent-orange-tint-12)",
          "semantic-success": "var(--vault-semantic-success)",
          "semantic-success-tint": "var(--vault-semantic-success-tint)",
          "semantic-warning": "var(--vault-semantic-warning)",
          "semantic-warning-tint": "var(--vault-semantic-warning-tint)",
          "semantic-danger": "var(--vault-semantic-danger)",
          "semantic-danger-tint": "var(--vault-semantic-danger-tint)",
          "semantic-info": "var(--vault-semantic-info)",
          "semantic-info-tint": "var(--vault-semantic-info-tint)",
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
