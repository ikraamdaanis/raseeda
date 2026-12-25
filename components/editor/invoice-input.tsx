import type { ComponentProps } from "react";
import { Input } from "~/components/ui/input";
import { useIsPreview } from "~/hooks/use-shown-sections";
import { cn } from "~/lib/utils";

export function InvoiceInput({
  className,
  wrapsInPreview = false,
  "data-field": dataField,
  ...props
}: Omit<ComponentProps<typeof Input>, "onChange"> & {
  onChange?: (value: string) => void;
  // An input keeps to one line and cuts off what doesn't fit, where the PDF
  // wraps it. A field that can hold more than a line (the title, a payment
  // link) shows in Preview as it prints: wrapped, a string with no spaces
  // broken wherever the line ends.
  wrapsInPreview?: boolean;
  // The field's path, for undo and the phone's form to find it.
  "data-field"?: string;
}) {
  // Preview reads like the PDF: no placeholders, no editing highlight.
  const isPreview = useIsPreview();

  // It takes the input's text size classes for their line height, so a field
  // of a single line is as tall in both modes.
  if (isPreview && wrapsInPreview) {
    return (
      <p
        id={props.id}
        data-field={dataField}
        className={cn(
          "text-paper-foreground w-full min-w-0 border border-transparent text-base wrap-anywhere md:text-sm",
          className
        )}
        style={props.style}
      >
        {props.value}
      </p>
    );
  }

  return (
    <Input
      {...props}
      data-field={dataField}
      readOnly={isPreview || props.readOnly}
      placeholder={isPreview ? undefined : props.placeholder}
      value={props.value}
      onChange={({ target: { value } }) => {
        props.onChange?.(value);
      }}
      className={cn(
        "rounded-surface text-paper-foreground placeholder:text-paper-muted-foreground hover:bg-brand-50 focus:border-brand-500 focus:bg-brand-50 relative h-[unset] w-full cursor-text resize-none overflow-visible border border-transparent bg-transparent p-0 outline-0 transition-[background-color,border-color,padding] outline-none focus:z-20 focus:px-2 focus:py-1 focus:ring-0 focus:outline-none",
        className,
        isPreview &&
          "pointer-events-none hover:bg-transparent focus:border-transparent focus:bg-transparent focus:p-0"
      )}
    />
  );
}
