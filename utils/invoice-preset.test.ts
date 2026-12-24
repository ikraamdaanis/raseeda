import { describe, expect, it } from "vitest";
import { PRESETS } from "~/consts/invoice-presets";
import { INVOICE_LAYOUTS } from "~/schema/invoice";
import { createBlankInvoice } from "~/stores/invoice-store";
import type { InvoicePreset } from "~/types";
import { buildInvoiceViewModel } from "~/utils/build-invoice-view-model";
import { applyPreset, findPreset } from "~/utils/invoice-preset";

const bold: InvoicePreset = {
  id: "bold",
  name: "Bold",
  theme: {
    layout: "classic",
    font: "inter",
    fontWeight: "Medium",
    size: "large",
    accent: "#1f4d3a",
    textColor: "#222222"
  },
  table: { backgroundColor: "#eef3ef", borderColor: "#cdd8d1" }
};

function filled() {
  const invoice = createBlankInvoice();

  return {
    ...invoice,
    title: "Rechnung",
    items: [
      {
        id: "a",
        description: "Design",
        quantity: 2,
        unit: "h",
        unitPrice: 90
      }
    ],
    tableSettings: {
      ...invoice.tableSettings,
      columnLabels: { ...invoice.tableSettings.columnLabels, amount: "Sum" },
      columns: { quantityAndPrice: true, unit: false }
    }
  };
}

describe("presets", () => {
  it("has a preset for every layout, each with an id of its own", () => {
    const ids = PRESETS.map(preset => preset.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(PRESETS.map(preset => preset.theme.layout))).toEqual(
      new Set(INVOICE_LAYOUTS)
    );
  });

  it("starts a new invoice on the first preset", () => {
    expect(findPreset(createBlankInvoice())).toBe(PRESETS[0]);
  });

  it("sets the theme and the table's colours", () => {
    const styled = applyPreset(filled(), bold);

    expect(styled.theme).toEqual(bold.theme);
    expect(styled.tableSettings.backgroundColor).toBe("#eef3ef");
    expect(styled.tableSettings.borderColor).toBe("#cdd8d1");
  });

  it("changes nothing the invoice says", () => {
    const invoice = filled();
    const styled = applyPreset(invoice, bold);
    const { theme: _theme, tableSettings, ...content } = styled;
    const {
      theme: _before,
      tableSettings: tableBefore,
      ...contentBefore
    } = invoice;

    expect(content).toEqual(contentBefore);
    expect(tableSettings.columnLabels).toEqual(tableBefore.columnLabels);
    expect(tableSettings.columns).toEqual(tableBefore.columns);
    expect(buildInvoiceViewModel(styled)).toEqual(
      buildInvoiceViewModel(invoice)
    );
  });

  it("reads a changed look as no preset", () => {
    const invoice = createBlankInvoice();

    expect(
      findPreset({ ...invoice, theme: { ...invoice.theme, accent: "#ff0000" } })
    ).toBeNull();
    expect(
      findPreset({
        ...invoice,
        tableSettings: { ...invoice.tableSettings, borderColor: "#000000" }
      })
    ).toBeNull();
  });
});
