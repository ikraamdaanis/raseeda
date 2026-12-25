import { useShallow } from "zustand/react/shallow";
import { InspectorGroupLabel } from "~/components/editor/shell/inspector/inspector-controls";
import { LayoutPicture } from "~/components/editor/shell/inspector/layout-picture";
import { PRESETS } from "~/consts/invoice-presets";
import { cn } from "~/lib/utils";
import { recordHistoryAction } from "~/stores/invoice-history";
import { useInvoiceStore } from "~/stores/invoice-store";
import { findPreset } from "~/utils/invoice-preset";

// The looks raseeda ships, each a layout with its own font and colours
// (issue #273). Picking one is a single undo step; the tile of the layout in
// use stays marked while the font and colours are changed on top, and the
// heading says Custom once they no longer match the look as picked. At the top
// of the inspector's Style section, and a tab of its own in the phone's Style
// tray.
export function LayoutPicker() {
  const look = useInvoiceStore(
    useShallow(state => ({
      theme: state.theme,
      tableSettings: state.tableSettings
    }))
  );
  const setPreset = useInvoiceStore(state => state.setPreset);
  const isCustom = findPreset(look) === null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <InspectorGroupLabel>Layout</InspectorGroupLabel>
        {isCustom && (
          <span className="text-muted-foreground text-xs max-md:text-base/6">
            Custom
          </span>
        )}
      </div>
      <div
        role="group"
        aria-label="Layout"
        className="grid grid-cols-3 gap-1.5 max-md:grid-cols-6"
      >
        {PRESETS.map(preset => {
          const isSelected = look.theme.layout === preset.theme.layout;

          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() =>
                recordHistoryAction("Layout", "page", () => setPreset(preset))
              }
              className={cn(
                "group text-muted-foreground hover:text-foreground focus-visible:ring-ring flex flex-col items-center gap-1 rounded-md p-1 text-xs outline-none focus-visible:ring-1",
                isSelected && "text-foreground"
              )}
            >
              <LayoutPicture
                layout={preset.theme.layout}
                accent={preset.theme.accent}
                isSelected={isSelected}
              />
              {preset.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
