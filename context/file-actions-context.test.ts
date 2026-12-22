// @vitest-environment happy-dom
import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  FileActionsProvider,
  useFileActions
} from "~/context/file-actions-context";
import { useInvoicePdf } from "~/hooks/use-invoice-pdf";
import { useTitleSlice } from "~/stores/invoice-selectors";
import { createBlankInvoice, useInvoiceStore } from "~/stores/invoice-store";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => {},
  useSearch: () => ({})
}));
vi.mock("~/context/editor-ui-context", () => ({
  useEditorUi: () => ({ isNarrow: false })
}));
vi.mock("~/context/invoice-document-context", () => ({
  DocumentNotFoundError: class extends Error {},
  useDocumentName: () => "INV-0001",
  useInvoiceDocument: () => ({ status: "editing", isRecord: true })
}));
vi.mock("~/utils/build-pdf", () => ({
  buildPdf: vi.fn(),
  prefetchPdfBuilder: () => {}
}));

let container: HTMLDivElement;
let root: Root;
let rendered: string[];

// Notes the part's name each time it renders.
function useRenderNote(name: string) {
  useEffect(() => {
    rendered.push(name);
  });
}

function FileActionsUser() {
  useFileActions();
  useRenderNote("file actions");

  return null;
}

function PdfUser() {
  useInvoicePdf();
  useRenderNote("pdf");

  return null;
}

function TitleUser() {
  useTitleSlice();
  useRenderNote("title");

  return null;
}

beforeEach(() => {
  rendered = [];
  useInvoiceStore.getState().setInvoice(createBlankInvoice());
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      createElement(
        FileActionsProvider,
        null,
        createElement(FileActionsUser),
        createElement(PdfUser),
        createElement(TitleUser)
      )
    )
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

// The documents panel's rows, the menus and the Download popover all use
// these, so re-rendering them on an edit makes typing slower with every saved
// document (issue #257).
it("an edit re-renders only what shows it, not the file actions", () => {
  rendered = [];

  act(() => useInvoiceStore.getState().setTitle("Edited"));

  expect(rendered).toEqual(["title"]);
});
