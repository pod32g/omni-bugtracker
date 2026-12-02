import type { Config } from "tailwindcss";
import defaultTheme from "tailwindcss/defaultTheme";

// The theme resolves to Omni UI's tokens (the --omni-* variables of public/omni-ui.css,
// copied in from the omni-ui release named in index.html). The colour names are the
// token names, so `bg-surface` is --omni-color-bg-surface and `text-secondary` is
// --omni-color-text-secondary. Light, dark and the cobalt tint come from the bundle:
// nothing here switches on a theme, and there are no colours of our own.
//
// Two Tailwind 3 rules this file has to respect:
// - A colour that is a var() cannot take an opacity modifier (`bg-surface/80` is
//   silently not generated), so every colour is a whole semantic token.
// - Omni UI sets the root font size to --omni-type-body (15 px), so every rem in
//   Tailwind's default theme would shrink by 1/16. The defaults are pinned to px below.

const v = (name: string) => `var(--omni-${name})`;
const remToPx = (value: string) => value.replace(/(-?\d*\.?\d+)rem/g, (_, n) => `${parseFloat(n) * 16}px`);
const pin = <T,>(scale: Record<string, T>): Record<string, T> =>
  Object.fromEntries(
    Object.entries(scale).map(([k, val]) => [
      k,
      (typeof val === "string"
        ? remToPx(val)
        : Array.isArray(val)
          ? [remToPx(val[0]), Object.fromEntries(Object.entries(val[1] ?? {}).map(([p, x]) => [p, remToPx(String(x))]))]
          : val) as T,
    ]),
  );

const status = (part: "fg" | "bg") => ({
  critical: v(`color-status-critical-${part}`),
  warning: v(`color-status-warning-${part}`),
  ok: v(`color-status-ok-${part}`),
  info: v(`color-status-info-${part}`),
  neutral: v(`color-status-neutral-${part}`),
});
const series = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`series-${n}`, v(`color-series-${n}`)]));
const base = { transparent: "transparent", current: "currentColor", inherit: "inherit" };

// Omni's space scale has the same steps as Tailwind's for the keys it defines.
const spaceKeys = ["0.5", "1", "1.5", "2", "2.5", "3", "4", "5", "6", "8", "10", "12", "16", "24"];
const spacing = {
  ...pin(defaultTheme.spacing),
  ...Object.fromEntries(spaceKeys.map((k) => [k, v(`space-${k.replace(".", "-")}`)])),
  gutter: v("layout-gutter"),
  sidebar: v("layout-sidebar"),
  control: v("density-control"),
};

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    screens: defaultTheme.screens,
    spacing,
    fontSize: {
      ...pin(defaultTheme.fontSize),
      xs: [v("type-caption"), { lineHeight: "16px" }],
      base: [v("type-body"), { lineHeight: "1.45" }],
      caption: [v("type-caption"), { lineHeight: "16px" }],
      data: [v("type-data"), { lineHeight: "18px" }],
      body: [v("type-body"), { lineHeight: "1.45" }],
      title: [v("type-title"), { lineHeight: "1.25" }],
      display: [v("type-display"), { lineHeight: "1.1" }],
    },
    lineHeight: pin(defaultTheme.lineHeight),
    maxWidth: (utils) => pin(defaultTheme.maxWidth(utils)),
    columns: pin(defaultTheme.columns),
    fontFamily: {
      sans: v("font-family-sans"),
      mono: v("font-family-mono"),
    },
    borderRadius: {
      none: "0px",
      DEFAULT: v("radius-xs"),
      xs: v("radius-xs"),
      sm: v("radius-sm"),
      md: v("radius-md"),
      lg: v("radius-lg"),
      xl: v("radius-xl"),
      "2xl": v("radius-2xl"),
      full: v("radius-pill"),
      control: v("radius-control"),
      card: v("radius-card"),
      badge: v("radius-badge"),
      sheet: v("radius-sheet"),
    },
    boxShadow: {
      none: "none",
      popover: v("elevation-popover"),
    },
    // The base palette, used by fill, stroke, accent, caret and decoration utilities.
    colors: {
      ...base,
      accent: v("color-accent-fill"),
      surface: v("color-bg-surface"),
      "border-subtle": v("color-border-subtle"),
      "border-strong": v("color-border-strong"),
      "text-primary": v("color-text-primary"),
      "text-secondary": v("color-text-secondary"),
      "text-tertiary": v("color-text-tertiary"),
      focus: v("color-focus-ring"),
      ...status("fg"),
      ...series,
    },
    textColor: {
      ...base,
      primary: v("color-text-primary"),
      secondary: v("color-text-secondary"),
      tertiary: v("color-text-tertiary"),
      disabled: v("color-text-disabled"),
      link: v("color-text-link"),
      accent: v("color-accent-text"),
      "on-accent": v("color-accent-on-fill"),
      "on-destructive": v("color-action-destructive-on-fill"),
      // Destructive actions as text (Delete, Revoke, the danger zone): the one other red,
      // by button.md; the destructive fill is the confirming button inside a confirm.
      // Omni UI has no destructive text token, and action.destructive.fill is gated only
      // as a fill: as dark-theme text it falls to 4.09:1 on hover and raised grounds. The
      // status critical foreground is the same red in light and passes 4.5:1 on every
      // ground, so it carries the text.
      destructive: v("color-status-critical-fg"),
      inverse: v("color-inverse-text"),
      ...status("fg"),
    },
    backgroundColor: {
      ...base,
      app: v("color-bg-app"),
      grouped: v("color-bg-grouped"),
      surface: v("color-bg-surface"),
      raised: v("color-bg-surface-raised"),
      sunken: v("color-bg-sunken"),
      hover: v("color-bg-hover"),
      pressed: v("color-bg-pressed"),
      selected: v("color-bg-selected"),
      scrim: v("color-bg-scrim"),
      accent: v("color-accent-fill"),
      "accent-hover": v("color-accent-fill-hover"),
      destructive: v("color-action-destructive-fill"),
      inverse: v("color-inverse-bg"),
      "border-subtle": v("color-border-subtle"),
      // Solid status colours, for marks such as a severity rail or an over-budget bar.
      ...status("fg"),
      // Status washes, the ground of a tag.
      ...Object.fromEntries(Object.entries(status("bg")).map(([k, val]) => [`${k}-wash`, val])),
      ...series,
    },
    borderColor: {
      ...base,
      DEFAULT: v("color-border-subtle"),
      subtle: v("color-border-subtle"),
      strong: v("color-border-strong"),
      accent: v("color-accent-text"),
      focus: v("color-focus-ring"),
      destructive: v("color-status-critical-fg"),
      ...status("fg"),
    },
    ringColor: {
      ...base,
      DEFAULT: v("color-focus-ring"),
      focus: v("color-focus-ring"),
      accent: v("color-accent-text"),
    },
    extend: {
      letterSpacing: {
        caps: "0.12em",
      },
    },
  },
  plugins: [],
} satisfies Config;
