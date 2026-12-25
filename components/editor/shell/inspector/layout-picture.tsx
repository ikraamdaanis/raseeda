import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { InvoiceLayout } from "~/types";
import { getTintColour } from "~/utils/muted-colour";

// The layout picker's pictures, kept clear of the invoice store so the
// homepage's picture of the editor can draw the same tiles without the
// editor's code (components/home/editor-preview.tsx).

// A stroke of text in a layout's picture: its left edge, top and width on a
// 48 by 62 page, quiet unless it's a heading.
function Bar({
  x,
  y,
  width,
  height = 2,
  strong = false
}: {
  x: number;
  y: number;
  width: number;
  height?: number;
  strong?: boolean;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={1}
      fill="currentColor"
      opacity={strong ? 0.75 : 0.3}
    />
  );
}

// The items as three ruled rows from the given top, then the totals at the
// right.
function ItemsAndTotals({ top }: { top: number }) {
  return (
    <>
      {[0, 1, 2].map(row => (
        <g key={row}>
          <Bar x={6} y={top + row * 5} width={16} />
          <Bar x={36} y={top + row * 5} width={6} />
          <rect
            x={6}
            y={top + 3.25 + row * 5}
            width={36}
            height={0.5}
            fill="currentColor"
            opacity={0.15}
          />
        </g>
      ))}
      <Bar x={30} y={top + 17} width={12} />
      <Bar x={28} y={top + 21} width={14} strong />
    </>
  );
}

// Each layout drawn small: where its title, logo, parties, details and totals
// sit. A picture of the arrangement, not of the invoice.
const PICTURES: Record<InvoiceLayout, (accent: string) => ReactNode> = {
  classic: () => (
    <>
      <Bar x={6} y={7} width={14} height={3} strong />
      <rect x={35} y={6} width={7} height={7} rx={1} fill="currentColor" />
      <Bar x={6} y={14} width={12} />
      <Bar x={6} y={22} width={12} />
      <Bar x={26} y={22} width={16} />
      <Bar x={26} y={26} width={16} />
      <rect
        x={6}
        y={32}
        width={36}
        height={14}
        rx={1.5}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.5}
        opacity={0.35}
      />
      <Bar x={9} y={36} width={14} />
      <Bar x={9} y={41} width={14} />
      <Bar x={30} y={50} width={12} />
      <Bar x={28} y={54} width={14} strong />
    </>
  ),
  ledger: () => (
    <>
      <Bar x={6} y={7} width={10} height={2.5} strong />
      <rect x={36} y={6} width={6} height={6} rx={1} fill="currentColor" />
      <Bar x={6} y={12} width={16} />
      <Bar x={6} y={15.5} width={16} />
      <Bar x={6} y={22} width={12} />
      <Bar x={26} y={22} width={12} />
      <Bar x={6} y={28} width={24} height={3} strong />
      <ItemsAndTotals top={35} />
    </>
  ),
  columns: () => (
    <>
      <rect x={6} y={6} width={7} height={7} rx={1} fill="currentColor" />
      <Bar x={32} y={8} width={10} height={2.5} strong />
      <Bar x={6} y={20} width={9} />
      <Bar x={6} y={23.5} width={9} />
      <Bar x={19} y={20} width={9} />
      <Bar x={19} y={23.5} width={9} />
      <Bar x={34} y={20} width={8} />
      <Bar x={34} y={23.5} width={8} />
      <ItemsAndTotals top={32} />
    </>
  ),
  band: accent => (
    <>
      <rect x={0} y={0} width={48} height={18} fill={getTintColour(accent)} />
      <Bar x={6} y={9} width={14} height={4} strong />
      <Bar x={30} y={10} width={12} height={3} strong />
      <Bar x={6} y={23} width={9} />
      <Bar x={19} y={23} width={9} />
      <Bar x={34} y={23} width={8} />
      <ItemsAndTotals top={31} />
    </>
  ),
  strip: () => (
    <>
      <Bar x={6} y={7} width={12} height={3} strong />
      <rect
        x={6}
        y={14}
        width={36}
        height={7}
        rx={1.5}
        fill="currentColor"
        opacity={0.1}
      />
      <Bar x={9} y={16.5} width={6} />
      <Bar x={18} y={16.5} width={6} />
      <Bar x={27} y={16.5} width={6} />
      <Bar x={6} y={25} width={9} />
      <Bar x={18} y={25} width={9} />
      <Bar x={31} y={25} width={11} height={3} strong />
      <ItemsAndTotals top={33} />
    </>
  ),
  card: () => (
    <>
      <Bar x={6} y={7} width={14} height={3.5} strong />
      <Bar x={6} y={17} width={9} />
      <Bar x={19} y={17} width={9} />
      <Bar x={33} y={17} width={9} />
      <rect
        x={6}
        y={24}
        width={36}
        height={28}
        rx={2.5}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.5}
        opacity={0.35}
      />
      <Bar x={9} y={29} width={14} />
      <Bar x={9} y={34} width={14} />
      <Bar x={9} y={39} width={14} />
      <Bar x={28} y={46} width={11} strong />
    </>
  )
};

/**
 * A layout's tile: its picture on a small page, ringed when it's the layout
 * in use.
 */
export function LayoutPicture({
  layout,
  accent,
  isSelected
}: {
  layout: InvoiceLayout;
  accent: string;
  isSelected: boolean;
}) {
  return (
    <svg
      viewBox="0 0 48 62"
      aria-hidden="true"
      className={cn(
        "bg-paper text-paper-foreground ring-border w-full rounded-sm ring-1",
        isSelected ? "ring-brand-500 ring-2" : "group-hover:ring-foreground/30"
      )}
    >
      {PICTURES[layout](accent)}
    </svg>
  );
}
