# raseeda

A free, local-first invoice generator that runs entirely in your browser. Fill in the details, pick a font and download a PDF. No account needed, no tracking cookies, and your invoices never leave your device. The site counts anonymous usage (event names, country, browser family, OS, device type, language, the kind of site a visit came from, and a few bucketed details of the invoices made, such as the currency code), plus Cloudflare Web Analytics' cookieless page views, and nothing else.

**Live app:** [raseeda.com](https://raseeda.com)

raseeda makes the document and stops there: it isn't an invoice tracker, CRM or accounting tool. What's in and out of scope is in [PRODUCT.md](PRODUCT.md#scope).

## Features

- Create invoices with seller and client details, line items, tax, fees, discounts, and terms
- Make quotes, proforma invoices, receipts and credit notes too, each with its own title, labels ("Valid until", "Date paid", "Total credit"), all renameable, and closing rows: a quote ends on its total, a receipt shows its total as paid, and a credit note names the invoice it refers to. Duplicate any of them as another type (a quote as an invoice), and find each type in the library by its filter or its name
- Payment details section: bank name, account and routing numbers, IBAN, BIC / SWIFT and sort code, each under a label you can rename ("BSB", "IFSC", "CLABE"), other ways to pay such as PayPal, Venmo, Pix or UPI, and payment notes
- Set the whole invoice in any of eleven fonts, with your choice of size and weight
- Pick an accent colour for the title, section headings, table header and total, and a colour for the rest of the text
- Save and load invoice documents locally in IndexedDB
- Reusable templates for repeat work
- Start from a page for each document type or trade: quote, proforma invoice, receipt, credit note, and freelance, contractor and retail invoices
- Fill in a client from your past invoices as you type their name
- Fill in your own details and payment details from your past invoices
- Fill in a line item, with its unit and price, from your past invoices as you type it
- Upload your logo
- Any currency, with custom symbols when you need them
- Export to PDF in one click
- Import and export all data (invoices, templates, images) as a backup, or delete it all
- Show a payment on the invoice with its date, and an optional PAID stamp
- A small on-device API for scripts and assistants (see below)
- Works offline: no network needed once the editor has loaded
- No sign-up, no accounts, no tracking cookies; only anonymous usage counts, off under Global Privacy Control

## Scripting the editor

While the editor (`/create`) is open, `window.raseeda` lets a script or an AI assistant driving the browser make and export invoices without clicking. It reads and writes the same browser storage the editor does; nothing is sent anywhere.

| Call | What it does |
| --- | --- |
| `version` | The API version, currently `1` |
| `guide`, `schema` | The addresses of the agent guide and the data's JSON Schema |
| `listInvoices()` | Every invoice: `id`, `name`, `documentType`, `number`, `client`, `total`, `currency`, `currencyCode`, `invoiceDate`, `dueDate`, `updatedAt` |
| `getInvoice(id)` | An invoice's data, in the shape an export's `invoiceData` has |
| `createInvoice(data)` | Adds an invoice and opens it, returning its id. Takes the same shape; anything left out takes a new invoice's value |
| `openInvoice(id)` | Opens an invoice in the editor |
| `getPdf(id?)` | The PDF of that invoice, or the open one, as a `Blob` |
| `downloadPdf(id?)` | Saves that PDF as a download |
| `importData(json)` | Imports a whole export file (its text or the parsed object), as Import Data does |

Every call except `version` returns a promise.

```js
const id = await raseeda.createInvoice({
  number: "INV-0042",
  client: { content: "Acme Ltd\n1 High Street" },
  items: [{ description: "Design work", quantity: 10, unit: "hrs", unitPrice: 80 }]
});
await raseeda.downloadPdf(id);
```

The rules of the data (document types, tax, columns, number formats, languages, payment details), more examples and a click path for agents that can't run scripts are in the agent guide, [`public/llms-full.txt`](public/llms-full.txt), served at https://raseeda.com/llms-full.txt. The data's exact shape is the JSON Schema at [`public/invoice.schema.json`](public/invoice.schema.json), written from the import schema by `bun run build:invoice-schema`.

## Tech Stack

- **React 19** with the React Compiler
- **TanStack Start** and **TanStack Router**: app framework and routing
- **Vite 8**: build tooling
- **TypeScript**: strict mode
- **Zustand** + **Immer**: invoice state
- **Dexie**: IndexedDB persistence
- **Zod**: invoice schema and validation
- **React Hook Form** + **Zod**: dialog forms
- **@react-pdf/renderer**: PDF export
- **Tailwind CSS 4** + **shadcn/ui** + **Base UI**: styling and components
- **Tabler Icons**: icon set
- **Sonner**: toast notifications
- **date-fns**: date formatting
- **lodash-es**: utilities

## Getting Started

Requires [Bun](https://bun.sh).

```bash
bun install
bun run dev
```

The app runs at [http://localhost:3000](http://localhost:3000).

## Development

```bash
bun run dev          # Dev server (port 3000)
bun run dev:phone    # Dev server on an https address for a phone (cloudflared)
bun run build        # Production build
bun run serve        # Preview production build
bun run test         # Run tests (Vitest)
bun run lint         # ESLint
bun run format       # Prettier
bun run check        # Format + lint fix
bun run check-types  # TypeScript (no emit)
bun run check-unused # unused files, exports and packages (Knip)
bun run ts-lint      # Type check (watch)
bun run deploy       # Build and deploy to Cloudflare Workers
```

Run the suite with `bun run test`, not plain `bun test`. The script runs Vitest,
which shims IndexedDB via `fake-indexeddb`; `bun test` uses Bun's own runner and
skips that setup, so the Dexie-backed tests fail as if something were broken.

## Project Structure

```
app/
  routes/              # TanStack file-based routes (/, /create)
  router.tsx           # Router and query client setup
components/
  editor/              # Invoice editor UI
  pdf/                 # PDF layout and download
  dialogs/             # Save, open, import, and template modals
  tables/              # Invoice and template list views
  ui/                  # shadcn/ui primitives
context/               # React Context (document state, canvas view)
db/                    # Dexie IndexedDB setup and CRUD
schema/                # Zod invoice schema and migrations
stores/                # Zustand store and selectors
hooks/                 # Custom React hooks
utils/                 # Utility functions
consts/                # Constants (currencies, fonts, events)
types/                 # TypeScript type definitions
styles/                # Global CSS (Tailwind theme, fonts)
lib/                   # Helper utilities (cn() classname merger)
```

## Deployment

Deployed to Cloudflare Workers via Wrangler. Run `bun run deploy` to build and deploy. Configure targets in `wrangler.jsonc`.

## License

[MIT](LICENSE)
