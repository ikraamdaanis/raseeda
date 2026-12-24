import { addDays, format } from "date-fns";
import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { DOCUMENT_TYPE_DEFAULTS } from "~/consts/document-types";
import {
  DEFAULT_CURRENCY_CONVERSION,
  DEFAULT_INVOICE_DATE_FORMAT,
  DEFAULT_INVOICE_SECTIONS,
  DEFAULT_INVOICE_THEME,
  DEFAULT_PAYMENT_LABELS,
  DEFAULT_TABLE_SETTINGS,
  STORED_INVOICE_FORMATS
} from "~/schema/invoice";
import {
  CURRENT_INVOICE_SCHEMA_VERSION,
  migrateInvoiceData
} from "~/schema/migrations";
import type {
  BlankDefaults,
  DocumentType,
  Invoice,
  InvoiceClient,
  InvoiceItem,
  InvoiceItemTax,
  InvoiceLabels,
  InvoicePaymentDetails,
  InvoicePreset,
  InvoiceSectionKey,
  InvoiceSeller,
  InvoiceSignature,
  InvoiceTerms,
  InvoiceTheme,
  LabelLanguage,
  TableSettings
} from "~/types";
import {
  isSameCurrency,
  pickSecondCurrency
} from "~/utils/currency-conversion";
import { applyDocumentType } from "~/utils/document-type";
import { applyPreset } from "~/utils/invoice-preset";
import { applyLabelPreset } from "~/utils/label-preset";
import { getBrowserLanguage, getLocaleDefaults } from "~/utils/locale-defaults";

export const invoiceDefault: Invoice = {
  id: "1",
  documentType: "invoice",
  title: "Invoice",
  image: "",
  number: "INV-0001",
  refersTo: "",
  poNumber: "",
  // Dates are stamped per document in createBlankDocument(), not baked in here.
  // Keeping the module-level default static (empty) means every isolate renders
  // the same first paint, so a server crossing midnight can't disagree with the
  // client's local date and trigger a hydration mismatch.
  invoiceDate: "",
  dueDate: "",
  paidBy: "",
  servicePeriod: "",
  supplyDate: "",
  seller: {
    label: "From",
    content: "",
    placeholder:
      "Acme Inc.\n123 Main St.\nAnytown, USA 12345\n(555) 555-5555\ninfo@acmeinc.com"
  },
  client: {
    label: "To",
    content: "",
    placeholder:
      "John Doe\n123 Main St.\nAnytown, USA 12345\n(555) 555-5555\njohn.doe@example.com"
  },
  shipping: {
    label: "Ship to",
    content: "",
    placeholder:
      "John Doe\n456 Delivery Rd.\nAnytown, USA 12345\n(555) 555-5555"
  },
  items: [
    {
      id: crypto.randomUUID(),
      description: "",
      quantity: 1,
      unit: "",
      unitPrice: 0
    }
  ],
  tableSettings: DEFAULT_TABLE_SETTINGS,
  labels: {
    invoiceNumber: "Invoice No.",
    invoiceDate: "Date",
    paymentDue: "Due date",
    poNumber: "PO number",
    servicePeriod: "Service period",
    supplyDate: "Date of supply",
    subtotal: "Subtotal",
    tax: "Tax",
    fees: "Fees",
    discounts: "Discounts",
    total: "Total",
    amountPaid: "Amount paid",
    balanceDue: "Balance due",
    refersTo: "Refers to invoice",
    paidBy: "Paid by"
  },
  tax: {
    percentage: null,
    exempt: false,
    note: "",
    perLine: false
  },
  fees: 0,
  discounts: 0,
  discountType: "fixed",
  amountPaid: 0,
  paidDate: "",
  currencyConversion: DEFAULT_CURRENCY_CONVERSION,
  terms: {
    label: "Terms and conditions",
    content: ""
  },
  notes: {
    label: "Notes",
    content: ""
  },
  latePayment: {
    label: "Late payment",
    content: ""
  },
  signature: {
    image: "",
    caption: ""
  },
  paymentDetails: {
    label: "Payment details",
    labels: DEFAULT_PAYMENT_LABELS,
    methods: [],
    bankName: "",
    accountName: "",
    accountNumber: "",
    routingNumber: "",
    iban: "",
    bic: "",
    sortCode: "",
    paymentLink: "",
    qrCodeContent: "sepa",
    upiId: "",
    terms: ""
  },
  pdfSettings: {
    backgroundColor: "#ffffff"
  },
  currency: "$",
  currencyCode: "USD",
  theme: DEFAULT_INVOICE_THEME,
  sections: DEFAULT_INVOICE_SECTIONS,
  dateFormat: DEFAULT_INVOICE_DATE_FORMAT,
  ...STORED_INVOICE_FORMATS
};

/**
 * The single factory that seeds a fresh, blank document of a type (issue
 * #132), with that type's title and labels. Every new document is created
 * here. A new document always starts blank (including a static default number
 * the user edits inline); the returned invoice is a fully independent
 * snapshot, never sharing nested objects with the default. The issue and due
 * dates are stamped from the clock at call time (due the type's `dueDays`
 * out: 30 days, or the same day for a receipt's date paid), so a document
 * created today is dated today rather than whenever the module was loaded.
 * Its currency, number format, currency position, paper size and labels'
 * language come from the browser's language (issues #117, #126 and #217)
 * unless given, as the automation API gives the stored-invoice defaults so
 * the same data always makes the same invoice. Defaults given without a
 * currency are in US dollars, and without a language in English.
 */
export function createBlankDocument(
  documentType: DocumentType,
  defaults: BlankDefaults = getLocaleDefaults(getBrowserLanguage())
): Invoice {
  const { language = "en", ...formats } = defaults;
  const now = new Date();
  const { dueDays } = DOCUMENT_TYPE_DEFAULTS[documentType];

  return applyLabelPreset(
    applyDocumentType(
      {
        ...structuredClone(invoiceDefault),
        ...formats,
        invoiceDate: format(now, "yyyy-MM-dd"),
        dueDate: format(addDays(now, dueDays), "yyyy-MM-dd"),
        items: invoiceDefault.items.map(item => ({
          ...item,
          id: crypto.randomUUID()
        }))
      },
      documentType
    ),
    language
  );
}

// A new blank invoice, the document most start from.
export function createBlankInvoice(defaults?: BlankDefaults): Invoice {
  return createBlankDocument("invoice", defaults);
}

// Helper to apply updater (value or function)
function applyUpdater<T>(current: T, updater: T | ((prev: T) => T)): T {
  return typeof updater === "function"
    ? (updater as (prev: T) => T)(current)
    : updater;
}

// Actions type
interface InvoiceActions {
  // Whole state operations
  setInvoice: (invoice: Invoice) => void;

  // Theme
  setTheme: (
    theme: InvoiceTheme | ((prev: InvoiceTheme) => InvoiceTheme)
  ) => void;

  // A preset's look, as one change (so one undo step)
  setPreset: (preset: InvoicePreset) => void;

  // Sections
  setSection: (section: InvoiceSectionKey, on: boolean) => void;

  // Dates
  setDateFormat: (dateFormat: Invoice["dateFormat"]) => void;
  setNumberFormat: (numberFormat: Invoice["numberFormat"]) => void;
  setCurrencyPosition: (currencyPosition: Invoice["currencyPosition"]) => void;
  setPaperSize: (paperSize: Invoice["paperSize"]) => void;

  // Document type: swaps the title, sample number and labels still on the
  // old type's defaults for the new type's. A sample number swapped takes
  // `number` instead when given (the session numbers it after the library).
  setDocumentType: (documentType: DocumentType, number?: string) => void;

  // Language preset: every printed label in a language, overwriting what was
  // typed.
  setLabelLanguage: (language: LabelLanguage) => void;

  // Title
  setTitle: (title: string) => void;

  // Image
  setImage: (image: string) => void;

  // Currency
  setCurrency: (
    currency: Invoice["currency"],
    currencyCode: Invoice["currencyCode"]
  ) => void;

  // Seller
  setSeller: (
    seller: InvoiceSeller | ((prev: InvoiceSeller) => InvoiceSeller)
  ) => void;

  // Client
  setClient: (
    client: InvoiceClient | ((prev: InvoiceClient) => InvoiceClient)
  ) => void;

  // Shipping
  setShipping: (
    shipping:
      Invoice["shipping"] | ((prev: Invoice["shipping"]) => Invoice["shipping"])
  ) => void;

  // Details
  setNumber: (number: string) => void;
  setRefersTo: (refersTo: string) => void;
  setPoNumber: (poNumber: string) => void;
  setInvoiceDate: (date: string) => void;
  setDueDate: (date: string) => void;
  setPaidBy: (paidBy: string) => void;
  setServicePeriod: (servicePeriod: string) => void;
  setSupplyDate: (date: string) => void;

  // Labels
  setLabels: (
    labels: InvoiceLabels | ((prev: InvoiceLabels) => InvoiceLabels)
  ) => void;

  // Line Items
  setTableSettings: (
    settings: TableSettings | ((prev: TableSettings) => TableSettings)
  ) => void;
  addItem: (item: InvoiceItem) => void;
  removeItem: (itemId: string) => void;
  updateItem: (
    index: number,
    field: keyof InvoiceItem,
    value: string | number
  ) => void;
  // A line's own tax rate; none puts it back on the invoice's.
  setItemTax: (itemId: string, tax: InvoiceItemTax | undefined) => void;
  // A line's amount typed straight in, with quantity and price hidden: one
  // at that price.
  setItemAmount: (itemId: string, amount: number) => void;

  // Pricing
  setTax: (
    tax: Invoice["tax"] | ((prev: Invoice["tax"]) => Invoice["tax"])
  ) => void;
  setFees: (fees: number) => void;
  setDiscounts: (discounts: number) => void;
  setDiscountType: (discountType: Invoice["discountType"]) => void;
  setAmountPaid: (amountPaid: number) => void;
  setPaidDate: (paidDate: string) => void;
  setSecondCurrency: (
    currency: Invoice["currency"],
    currencyCode: Invoice["currencyCode"]
  ) => void;
  setCurrencyConversion: (
    currencyConversion:
      | Invoice["currencyConversion"]
      | ((prev: Invoice["currencyConversion"]) => Invoice["currencyConversion"])
  ) => void;

  // Terms
  setTerms: (
    terms: InvoiceTerms | ((prev: InvoiceTerms) => InvoiceTerms)
  ) => void;

  // Notes
  setNotes: (
    notes: InvoiceTerms | ((prev: InvoiceTerms) => InvoiceTerms)
  ) => void;

  // Late payment
  setLatePayment: (
    latePayment: InvoiceTerms | ((prev: InvoiceTerms) => InvoiceTerms)
  ) => void;

  // Signature
  setSignature: (
    signature: InvoiceSignature | ((prev: InvoiceSignature) => InvoiceSignature)
  ) => void;

  // Payment details
  setPaymentDetails: (
    paymentDetails:
      | InvoicePaymentDetails
      | ((prev: InvoicePaymentDetails) => InvoicePaymentDetails)
  ) => void;
}

export type InvoiceStore = Invoice & InvoiceActions;

export const useInvoiceStore = create<InvoiceStore>()(
  subscribeWithSelector(
    immer(set => ({
      // Initial state
      ...invoiceDefault,

      // Whole state operations
      setInvoice: invoice =>
        set(() => {
          // Every caller hands over current data (stored and imported invoices
          // are migrated as they're read), so this only validates it:
          // re-running the migrations would undo a label typed to match an old
          // default. Totals are derived at render, so there is nothing to
          // recompute here.
          return migrateInvoiceData(invoice, CURRENT_INVOICE_SCHEMA_VERSION);
        }),

      // Theme
      setTheme: theme =>
        set(state => {
          state.theme = applyUpdater(state.theme, theme);
        }),

      setPreset: preset =>
        set(state => {
          const next = applyPreset(
            { theme: state.theme, tableSettings: state.tableSettings },
            preset
          );

          state.theme = next.theme;
          state.tableSettings = next.tableSettings;
        }),

      // Sections
      setSection: (section, on) =>
        set(state => {
          state.sections[section] = on;
        }),

      // Dates
      setDateFormat: dateFormat =>
        set(state => {
          state.dateFormat = dateFormat;
        }),

      // Amounts
      setNumberFormat: numberFormat =>
        set(state => {
          state.numberFormat = numberFormat;
        }),

      setCurrencyPosition: currencyPosition =>
        set(state => {
          state.currencyPosition = currencyPosition;
        }),

      setPaperSize: paperSize =>
        set(state => {
          state.paperSize = paperSize;
        }),

      setDocumentType: (documentType, number) =>
        set(state => {
          const next = applyDocumentType(
            {
              documentType: state.documentType,
              title: state.title,
              number: state.number,
              labels: state.labels
            },
            documentType
          );
          const isNumberSwapped = next.number !== state.number;

          state.documentType = next.documentType;
          state.title = next.title;
          state.number = isNumberSwapped && number ? number : next.number;
          state.labels = next.labels;
        }),

      setLabelLanguage: language =>
        set(state => {
          const next = applyLabelPreset(
            {
              documentType: state.documentType,
              title: state.title,
              labels: state.labels,
              tableSettings: state.tableSettings,
              seller: state.seller,
              client: state.client,
              shipping: state.shipping,
              paymentDetails: state.paymentDetails,
              terms: state.terms,
              notes: state.notes,
              latePayment: state.latePayment
            },
            language
          );

          state.title = next.title;
          state.labels = next.labels;
          state.tableSettings = next.tableSettings;
          state.seller = next.seller;
          state.client = next.client;
          state.shipping = next.shipping;
          state.paymentDetails = next.paymentDetails;
          state.terms = next.terms;
          state.notes = next.notes;
          state.latePayment = next.latePayment;
        }),

      // Title
      setTitle: title =>
        set(state => {
          state.title = title;
        }),

      // Image
      setImage: image =>
        set(state => {
          state.image = image;
        }),

      // Currency. A rate quoted for the old currency would be wrong for the
      // new one, so it's cleared with its date, and a second currency the
      // invoice now matches moves to another.
      setCurrency: (currency, currencyCode) =>
        set(state => {
          const next = { currency, currencyCode };
          const conversion = state.currencyConversion;
          const matchesSecond = isSameCurrency(next, conversion);

          if (!isSameCurrency(state, next) || matchesSecond) {
            conversion.rate = 0;
            conversion.date = "";
          }

          if (matchesSecond) {
            Object.assign(conversion, pickSecondCurrency(next));
          }

          state.currency = currency;
          state.currencyCode = currencyCode;
        }),

      // Seller
      setSeller: seller =>
        set(state => {
          state.seller = applyUpdater(state.seller, seller);
        }),

      // Client
      setClient: client =>
        set(state => {
          state.client = applyUpdater(state.client, client);
        }),

      // Shipping
      setShipping: shipping =>
        set(state => {
          state.shipping = applyUpdater(state.shipping, shipping);
        }),

      // Details
      setNumber: number =>
        set(state => {
          state.number = number;
        }),

      setRefersTo: refersTo =>
        set(state => {
          state.refersTo = refersTo;
        }),

      setPoNumber: poNumber =>
        set(state => {
          state.poNumber = poNumber;
        }),

      setInvoiceDate: date =>
        set(state => {
          state.invoiceDate = date;
        }),

      setDueDate: date =>
        set(state => {
          state.dueDate = date;
        }),

      setPaidBy: paidBy =>
        set(state => {
          state.paidBy = paidBy;
        }),

      setServicePeriod: servicePeriod =>
        set(state => {
          state.servicePeriod = servicePeriod;
        }),

      setSupplyDate: date =>
        set(state => {
          state.supplyDate = date;
        }),

      // Labels
      setLabels: labels =>
        set(state => {
          state.labels = applyUpdater(state.labels, labels);
        }),

      // Line Items
      setTableSettings: settings =>
        set(state => {
          state.tableSettings = applyUpdater(state.tableSettings, settings);
        }),

      addItem: item =>
        set(state => {
          state.items.push(item);
        }),

      removeItem: itemId =>
        set(state => {
          state.items = state.items.filter(item => item.id !== itemId);
        }),

      updateItem: (index, field, value) =>
        set(state => {
          // A late blur can name a row that has since been removed.
          if (index < 0 || index >= state.items.length) return;

          const item = state.items[index];

          switch (field) {
            case "id":
            case "description":
            case "unit":
              item[field] = String(value);
              break;
            case "quantity":
            case "unitPrice":
              item[field] = Number(value);
              break;
          }
        }),

      setItemTax: (itemId, tax) =>
        set(state => {
          const item = state.items.find(candidate => candidate.id === itemId);

          if (!item) return;

          if (tax) {
            item.tax = tax;
          } else {
            delete item.tax;
          }
        }),

      setItemAmount: (itemId, amount) =>
        set(state => {
          const item = state.items.find(candidate => candidate.id === itemId);

          if (!item) return;

          item.quantity = 1;
          item.unitPrice = amount;
        }),

      // Pricing
      setTax: tax =>
        set(state => {
          state.tax = applyUpdater(state.tax, tax);
        }),

      setFees: fees =>
        set(state => {
          state.fees = fees;
        }),

      setDiscounts: discounts =>
        set(state => {
          state.discounts = discounts;
        }),

      setDiscountType: discountType =>
        set(state => {
          state.discountType = discountType;

          // A fixed amount larger than 100 becomes an impossible percentage on
          // toggle (the % input itself caps at 100), so clamp it rather than
          // silently discounting the whole invoice.
          if (discountType === "percentage" && state.discounts > 100) {
            state.discounts = 100;
          }
        }),

      setAmountPaid: amountPaid =>
        set(state => {
          state.amountPaid = amountPaid;
        }),

      setPaidDate: paidDate =>
        set(state => {
          state.paidDate = paidDate;
        }),

      // Like the invoice currency, a new second currency clears the old rate.
      setSecondCurrency: (currency, currencyCode) =>
        set(state => {
          const conversion = state.currencyConversion;
          const next = { currency, currencyCode };

          if (!isSameCurrency(conversion, next)) {
            conversion.rate = 0;
            conversion.date = "";
          }

          conversion.currency = currency;
          conversion.currencyCode = currencyCode;
        }),

      setCurrencyConversion: currencyConversion =>
        set(state => {
          state.currencyConversion = applyUpdater(
            state.currencyConversion,
            currencyConversion
          );
        }),

      // Terms
      setTerms: terms =>
        set(state => {
          state.terms = applyUpdater(state.terms, terms);
        }),

      // Notes
      setNotes: notes =>
        set(state => {
          state.notes = applyUpdater(state.notes, notes);
        }),

      // Late payment
      setLatePayment: latePayment =>
        set(state => {
          state.latePayment = applyUpdater(state.latePayment, latePayment);
        }),

      // Signature
      setSignature: signature =>
        set(state => {
          state.signature = applyUpdater(state.signature, signature);
        }),

      // Payment details
      setPaymentDetails: paymentDetails =>
        set(state => {
          state.paymentDetails = applyUpdater(
            state.paymentDetails,
            paymentDetails
          );
        })
    }))
  )
);
