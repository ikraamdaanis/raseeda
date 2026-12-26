import {
  isNil,
  isPlainObject,
  isUndefined,
  mapValues,
  mergeWith,
  omitBy,
  pick
} from "lodash-es";
import { APP_NAME } from "~/consts/app";
import { normalizeCurrency, resolveCurrencyCode } from "~/consts/currencies";
import { DOCUMENT_TYPE_DEFAULTS } from "~/consts/document-types";
import { STORED_INVOICE_FORMATS } from "~/consts/invoice-defaults";
import { documentActions } from "~/context/editor-session";
import { createInvoice, getAllInvoices, getInvoice } from "~/db";
import {
  CURRENT_INVOICE_SCHEMA_VERSION,
  migrateInvoiceData
} from "~/schema/migrations";
import { useDocumentStore } from "~/stores/document-store";
import {
  INVOICE_DATA_KEYS,
  selectInvoiceData
} from "~/stores/invoice-selectors";
import { createBlankDocument, useInvoiceStore } from "~/stores/invoice-store";
import type { InvoiceDocument } from "~/types";
import { buildPdf } from "~/utils/build-pdf";
import { readDocumentType } from "~/utils/document-type";
import { ensureRowIds } from "~/utils/ensure-row-ids";
import { executeImport, parseExportText } from "~/utils/import-data";
import {
  getClientName,
  getInvoiceDate,
  getInvoiceTotal
} from "~/utils/invoice-library";
import { deriveInvoiceName } from "~/utils/invoice-name";
import { readLabelLanguage } from "~/utils/label-preset";
import { addDaysToIsoDate } from "~/utils/payment-terms";
import { saveFile, toPdfFileName } from "~/utils/save-file";
import { SITE_URL } from "~/utils/site-meta";
import { stopCounting } from "~/utils/track";

// Bumped when a call changes in a way existing scripts would notice.
const API_VERSION = 1;

// The global the API sits on: the app's name in lower case, as the README
// and llms.txt document it.
const GLOBAL_NAME = APP_NAME.toLowerCase();

function summarize(document: InvoiceDocument) {
  const { invoiceData } = document;

  return {
    id: document.id,
    name: document.name,
    documentType: invoiceData.documentType,
    number: invoiceData.number,
    client: getClientName(document),
    total: getInvoiceTotal(document),
    currency: invoiceData.currency,
    currencyCode: invoiceData.currencyCode,
    invoiceDate: getInvoiceDate(document) ? invoiceData.invoiceDate : null,
    dueDate: invoiceData.dueDate || null,
    updatedAt: new Date(document.updatedAt).toISOString()
  };
}

// An id left out, or one that isn't text, names no invoice either: the same
// error, rather than whatever the database makes of it.
async function requireInvoice(id: unknown): Promise<InvoiceDocument> {
  const document =
    typeof id === "string" && id ? await getInvoice(id) : undefined;

  if (!document) throw new Error(`No invoice with the id "${String(id)}"`);

  return document;
}

// The parts of an invoice that are objects, besides `labels`. One given is
// laid over the blank's, so a part given in part keeps the rest of a new
// invoice's: `seller: { content }` its label in the language asked for,
// `theme: { accent }` the new invoice's font.
const OBJECT_PARTS = [
  "seller",
  "client",
  "shipping",
  "tableSettings",
  "tax",
  "currencyConversion",
  "terms",
  "notes",
  "latePayment",
  "paymentDetails",
  "signature",
  "pdfSettings",
  "theme",
  "sections"
] as const;

// A list given (payment methods) replaces the blank's rather than merging
// into it by position.
function keepGivenArray(_blankValue: unknown, givenValue: unknown) {
  return Array.isArray(givenValue) ? givenValue : undefined;
}

// A way to pay with nothing in it, which says what kind of value each of its
// keys takes; a new invoice lists none to read that from.
const EMPTY_METHOD = { id: "", name: "", detail: "" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return isPlainObject(value);
}

// What a script gave for a key, read against a new invoice's value for it,
// or undefined where it's the wrong kind of value and so counts as left out:
// text may be given as a number (`number: 42` is "42"), and a part or a list
// only as one. A part's own keys and a list's rows are read the same way, so
// `paymentDetails: { iban: 123 }` and `items: [{ description: 42 }]` keep
// their digits; a key a new invoice doesn't have (a line's own `tax`) is
// passed on as given. Left to the stored-data schema, `tax: "20"` would
// print a "Tax 0%" row and `number: 42` the number "1", its fallbacks for a
// damaged record. Figures and switches are left to the schema, which reads
// "20" as 20.
function readGiven(blankValue: unknown, given: unknown): unknown {
  if (typeof blankValue === "string") {
    if (typeof given === "string") return given;

    return typeof given === "number" && Number.isFinite(given)
      ? String(given)
      : undefined;
  }

  if (Array.isArray(blankValue)) {
    if (!Array.isArray(given)) return undefined;

    const [blankRow]: unknown[] = blankValue;

    // A row that isn't an object is left for the schema to drop.
    return given.map((row: unknown) =>
      isRecord(row) ? readGiven(blankRow, row) : row
    );
  }

  if (isRecord(blankValue)) {
    if (!isRecord(given)) return undefined;

    return omitBy(
      mapValues(given, (value, key) => readGiven(blankValue[key], value)),
      isUndefined
    );
  }

  return given;
}

// The invoice named, or the open one (with edits still in the save delay)
// when none is.
async function invoiceForPdf(id?: string) {
  const openId = useDocumentStore.getState().documentId;

  if (id && id !== openId) {
    const document = await requireInvoice(id);

    return { invoice: document.invoiceData, name: document.name };
  }

  const invoice = selectInvoiceData(useInvoiceStore.getState());
  const { documentName, nameSource } = useDocumentStore.getState();

  return {
    invoice,
    name:
      nameSource === "user" && documentName
        ? documentName
        : deriveInvoiceName(invoice)
  };
}

// A small API for scripts and assistants driving the editor in a browser, so
// they can make and export invoices without clicking. It only reads and writes
// this browser's storage, as the editor does; nothing is sent anywhere. Any
// call stops this page load's usage counts (utils/track.ts): a script driving
// the page isn't a person using it.
const api = {
  version: API_VERSION,
  // Where an agent that finds the API reads how to use it.
  guide: `${SITE_URL}/llms-full.txt`,
  schema: `${SITE_URL}/invoice.schema.json`,
  // Every invoice in the library, most recently edited first.
  async listInvoices() {
    stopCounting();
    const documents = await getAllInvoices();

    return documents
      .map(summarize)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  // An invoice's data, as it appears in an export's `invoiceData`.
  async getInvoice(id: string) {
    stopCounting();
    return structuredClone((await requireInvoice(id)).invoiceData);
  },
  // Adds an invoice to the library and opens it. Takes invoice data as an
  // export's `invoiceData` has it; anything left out (or given as null) takes
  // a new document's value (today's date, due 30 days after the issue date,
  // or on it for a receipt, and so on). Returns its id. Tax is
  // `tax: { percentage, exempt, note, perLine }`; with `perLine` on, an item's
  // own `tax: { percentage, exempt }` overrides the invoice's rate.
  // `numberFormat` ("comma-dot", "dot-comma", "space-comma", "apostrophe-dot",
  // "indian"), `currencyPosition` ("before", "after") and `paperSize` ("A4",
  // "Letter") are "comma-dot", "before" and "A4" when left out, whatever the
  // browser's language. `paymentDetails.labels` renames the bank fields, and
  // `paymentDetails.methods` (`{ id, name, detail }[]`) lists other ways to
  // pay, printed below them. `paymentDetails.paymentLink` is a link to pay
  // online, printed last and clickable in the PDF. With
  // `sections.paymentQrCode` on, `paymentDetails.qrCodeContent` ("sepa",
  // "upi", "paymentLink") picks what the QR code encodes, and
  // `paymentDetails.upiId` is a UPI code's payee. `documentType` ("invoice",
  // "quote", "proforma-invoice", "receipt", "credit-note") is "invoice" when
  // left out. A `currency` given alone takes its symbol's code, and a
  // `currencyCode` given alone its symbol. A title, a number, or the label
  // of the number, the due date or the total, when left out, takes that
  // type's ("Quote", "QUO-0001", "Valid until" and so on). A
  // receipt with no `amountPaid` is paid in full, `paidBy` is how a receipt
  // was paid and `refersTo` the invoice a credit note refers to, both printed
  // as text. `language` ("en", "de", "fr", "es", "it", "nl", "pt", "pl") sets
  // every printed label from that language's preset; labels, a title or
  // headings given are laid over it. Left out, the labels are English.
  // A value of the wrong kind counts as left out, in a part or a line too,
  // except text given as a number, which is read as its digits (`readGiven`).
  async createInvoice(data: unknown) {
    stopCounting();

    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new TypeError("Invoice data must be an object");
    }

    const documentType = readDocumentType(Reflect.get(data, "documentType"));
    const language = readLabelLanguage(Reflect.get(data, "language"));
    // A blank of the type and language asked for, so a quote left without a
    // title or labels takes the quote's.
    const blank = createBlankDocument(documentType, {
      ...STORED_INVOICE_FORMATS,
      language
    });
    // A key given as undefined or null counts as left out, and so does a
    // value of the wrong kind (`readGiven`).
    const shape = {
      ...blank,
      paymentDetails: { ...blank.paymentDetails, methods: [EMPTY_METHOD] }
    };
    const known = omitBy(
      mapValues(pick(data, INVOICE_DATA_KEYS), (given: unknown, key) =>
        readGiven(Reflect.get(shape, key), given)
      ),
      isNil
    );
    // An issue date given with no due date moves the due date with it, the
    // type's days after.
    const dueDate =
      typeof known.invoiceDate === "string" && known.dueDate === undefined
        ? (addDaysToIsoDate(
            known.invoiceDate,
            DOCUMENT_TYPE_DEFAULTS[documentType].dueDays
          ) ?? blank.dueDate)
        : blank.dueDate;
    // A currency given with no code takes the code of its symbol, rather
    // than the blank's USD ("€" alone is EUR, and prints no "USD" after it).
    const currencyCode =
      typeof known.currency === "string" && known.currencyCode === undefined
        ? resolveCurrencyCode({ currency: known.currency, currencyCode: "" })
        : blank.currencyCode;
    // A code given with no currency takes its symbol, rather than the
    // blank's "$": "GBP" alone prints "£", and a code with no symbol known
    // prints as itself ("INR 100.00"), as an invoice that stores its code as
    // its currency does.
    const currency =
      typeof known.currencyCode === "string" &&
      known.currencyCode.trim() &&
      known.currency === undefined
        ? normalizeCurrency(known.currencyCode.trim().toUpperCase())
        : blank.currency;
    // Labels given are laid over the type's, so `labels: { total }` on a
    // receipt keeps its "Date paid".
    const labels = isRecord(known.labels)
      ? { ...blank.labels, ...known.labels }
      : blank.labels;
    const objectParts = Object.fromEntries(
      OBJECT_PARTS.flatMap(key => {
        const given: unknown = known[key];

        return isPlainObject(given)
          ? [[key, mergeWith({}, blank[key], given, keepGivenArray)]]
          : [];
      })
    );
    const invoiceData = ensureRowIds(
      migrateInvoiceData(
        {
          ...blank,
          dueDate,
          currency,
          currencyCode,
          ...known,
          ...objectParts,
          labels
        },
        CURRENT_INVOICE_SCHEMA_VERSION
      )
    );
    const now = new Date();
    const document: InvoiceDocument = {
      id: crypto.randomUUID(),
      name: deriveInvoiceName(invoiceData),
      nameSource: "auto",
      invoiceData,
      templateId: null,
      rev: 1,
      createdAt: now,
      updatedAt: now
    };

    await createInvoice(document);
    await documentActions.openInvoice(document.id);

    return document.id;
  },
  async openInvoice(id: string) {
    stopCounting();
    await requireInvoice(id);
    await documentActions.openInvoice(id);
  },
  // The PDF of the invoice named, or of the open one, as a Blob.
  async getPdf(id?: string) {
    stopCounting();
    const { invoice } = await invoiceForPdf(id);

    return buildPdf(invoice);
  },
  // Saves the PDF of the invoice named, or of the open one, as a download.
  async downloadPdf(id?: string) {
    stopCounting();
    const { invoice, name } = await invoiceForPdf(id);

    saveFile(await buildPdf(invoice), toPdfFileName(name));
  },
  // Imports a whole export file (its JSON text, or the parsed object), as the
  // Import dialog does.
  async importData(json: unknown) {
    stopCounting();
    const parsed = parseExportText(
      typeof json === "string" ? json : JSON.stringify(json)
    );
    const result = await executeImport(parsed);

    // The open blank, still untouched, moves past the numbers that came in.
    await documentActions.renumberNewDocument();

    return result;
  }
};

// Puts the API on window while the editor is open. Returns a function that
// takes it off again.
export function exposeAutomationApi() {
  Object.assign(window, { [GLOBAL_NAME]: api });

  return () => {
    Reflect.deleteProperty(window, GLOBAL_NAME);
  };
}
