type TypeScaleVariant = "default" | "compact";

type TypeScaleRole =
  "display" | "title" | "subtitle" | "body" | "caption" | "micro";

// Class strings per role and step (size + leading). Arbitrary values over the CSS variables,
// with the px values as fallbacks, so a component renders the right size even
// where the `type-scale` tokens were never installed, and stock
// tailwind-merge reads them as font-size / line-height (a bare `text-caption`
// would be taken for a color and dropped next to `text-muted-foreground`).
// Literal strings on purpose: Tailwind only generates classes it can read in
// source. Generated upstream by Fluid Functionalism; reinstall, do not edit.
// <generated:type-classes>
const typeClasses = {
  default: {
    display:
      "text-[length:var(--fs-display,28px)] leading-[var(--lh-display,34px)]",
    title: "text-[length:var(--fs-title,16px)] leading-[var(--lh-title,22px)]",
    subtitle:
      "text-[length:var(--fs-subtitle,14px)] leading-[var(--lh-subtitle,20px)]",
    body: "text-[length:var(--fs-body,13px)] leading-[var(--lh-body,20px)]",
    caption:
      "text-[length:var(--fs-caption,12px)] leading-[var(--lh-caption,16px)]",
    micro: "text-[length:var(--fs-micro,11px)] leading-[var(--lh-micro,14px)]"
  },
  compact: {
    display:
      "text-[length:var(--fs-display-compact,24px)] leading-[var(--lh-display-compact,30px)]",
    title:
      "text-[length:var(--fs-title-compact,15px)] leading-[var(--lh-title-compact,20px)]",
    subtitle:
      "text-[length:var(--fs-subtitle-compact,13px)] leading-[var(--lh-subtitle-compact,18px)]",
    body: "text-[length:var(--fs-body-compact,12px)] leading-[var(--lh-body-compact,18px)]",
    caption:
      "text-[length:var(--fs-caption-compact,11px)] leading-[var(--lh-caption-compact,14px)]",
    micro:
      "text-[length:var(--fs-micro-compact,10px)] leading-[var(--lh-micro-compact,12px)]"
  }
} as const satisfies Record<TypeScaleVariant, Record<TypeScaleRole, string>>;

// </generated:type-classes>

/** The class string for one role at one step (size + leading). */
export function typeClass(
  role: TypeScaleRole,
  variant: TypeScaleVariant = "default"
): string {
  return typeClasses[variant][role];
}
