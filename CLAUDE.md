# CLAUDE.md

## Project Overview

raseeda is a free, local-first invoice generator that runs entirely in the browser. No accounts, no tracking of individuals; all invoice data stays on the user's device in IndexedDB. The only thing pages send back is an anonymous usage event: its name and a few bucketed fields, never invoice content.

What raseeda is for, and what it deliberately leaves out (it is not an invoice tracker), is in the Scope section of `PRODUCT.md`. Check a feature against it before proposing or building one.

## Tech Stack

- **Framework:** TanStack Start (React 19 + TanStack Router)
- **Language:** TypeScript (strict mode)
- **Build:** Vite 8 with React Compiler (Babel plugin)
- **Styling:** Tailwind CSS 4 + shadcn/ui (base-nova style) + Base UI primitives
- **State:** Zustand (with Immer + subscribeWithSelector middleware) for invoice data; React Context for UI state
- **Storage:** Dexie (IndexedDB wrapper); no backend for data. The only request is the anonymous usage beacon to `/api/event`
- **PDF:** @react-pdf/renderer
- **Forms:** React Hook Form + Zod validation
- **Icons:** Tabler Icons (`@tabler/icons-react`)
- **Package Manager:** Bun
- **Deployment:** Cloudflare Workers (`wrangler deploy`)

## Commands

```bash
bun run dev          # Start dev server (port 3000)
bun run dev:phone    # Dev server on an https address for a phone (cloudflared)
bun run build        # Production build
bun run serve        # Preview production build
bun run test         # Run the test suite (Vitest)
bun run test:e2e:production  # Build, serve, and run e2e/production (service worker, prerendered pages)
bun run lint         # ESLint
bun run format       # Prettier
bun run check        # Format + lint fix
bun run check-types  # TypeScript type check (no emit)
bun run check-unused # Knip: unused files, exports and packages
bun run ts-lint      # Type check with watch mode
bun run cf-typegen   # Regenerate the Worker's Env types (worker-configuration.d.ts)
```

Run tests with `bun run test`, not plain `bun test`. The `test` script runs
Vitest, which loads the setup file that shims IndexedDB (`fake-indexeddb`);
`bun test` invokes Bun's own runner instead, bypassing that setup and failing
the Dexie/migration suites with what looks like real breakage.

## Project Structure

```
app/routes/          # TanStack file-based routes (__root.tsx, index.tsx, create.tsx)
components/          # React components
components/ui/       # shadcn/ui primitives (Button, Dialog, Drawer, etc.)
stores/              # Zustand store + selectors
context/             # React Context providers (UI state, document state)
db/                  # Dexie IndexedDB: database.ts (versions, upgrades), index.ts (reads, writes)
hooks/               # Custom React hooks
utils/               # Utility functions
consts/              # Constants (currencies, events)
types/               # TypeScript type definitions
styles/              # Global CSS (Tailwind theme, fonts)
lib/                 # Helper utilities (cn() classname merger)
```

## Code Conventions

### Imports

- **Absolute imports only** via the `~/` path alias (e.g. `~/components/...`), configured in tsconfig `paths`; no relative imports (enforced by ESLint).
- Use `import type { X }` for type-only imports (enforced).

### Naming

- Components: `PascalCase` (e.g., `InvoiceEditor`)
- Hooks: `use*` prefix (e.g., `useInvoiceStore`)
- Utilities: `camelCase` (e.g., `calculateInvoiceTotals`)
- Constants: `SCREAMING_SNAKE_CASE` (e.g., `DEFAULT_FONT_COLOUR`)
- Types: `PascalCase` (e.g., `InvoiceTemplate`, `TextSettings`)
- Zustand selectors: `use*Slice` / `use*Settings` (e.g., `useTitleSlice`, `useTableSettingsSlice`)
- Unused variables: prefix with `_`

### Formatting (Prettier)

- 2-space indentation, 80-char print width
- Double quotes, semicolons, no trailing commas
- Tailwind class sorting via prettier-plugin-tailwindcss

### Components

- Functional components with hooks only
- Props destructured at definition with type annotations
- Use `cn()` from `lib/utils` to merge Tailwind classes
- Use CVA (class-variance-authority) for component variants

## State Management Patterns

### Zustand Store (invoice data)

- Single store in `stores/invoice-store.ts` with Immer + subscribeWithSelector
- Write mutable-looking code inside `set()`; Immer handles immutability
- Use `applyUpdater<T>()` helper for value-or-function updaters
- Auto-recalculate totals via `recalculate()` when items/tax/fees/discounts change

### Selectors (performance)

- Define sliced selectors in `stores/invoice-selectors.ts`
- Always use `useShallow()` for shallow equality to prevent unnecessary re-renders
- Subscribe only to the state slice a component needs

### Context (UI state)

- `InvoiceDocumentProvider`: hydrates the editor session (`context/editor-session.ts`), takes the editor lock while the editor is on screen and shows the "open in another tab" notice when another tab has it; `useInvoiceDocument` exposes the open invoice's identity, status and actions
- `EditorUiProvider`: edit/preview mode (on a phone, read from `phoneView`: the form or the page), which side panels are open (on a phone, the left one is the document list screen and the right one the Style tray), the documents panel's tab (`documents` or `templates`) (`showLibrary` opens it with focus in its search), the command palette
- `FileActionsProvider`: new/open/duplicate/version history/templates/import/export and their dialogs, shared by the project menu, documents panel and command palette
- `CanvasViewProvider`: zoom (a level or fit)

## Key Architecture Decisions

- **No backend for data**; all persistence is IndexedDB via Dexie. The Worker's one endpoint is `POST /api/event` (`app/analytics-event.ts`)
- **Anonymous usage counts** (issues #85, #104): `track()` / `trackInvoice()` / `trackPageView()` (`utils/track.ts`) send an event name from `consts/analytics-events.ts` by `sendBeacon` to `/api/event`, with `key=value` fields that are each bucketed in the browser and checked against a list in `consts/analytics-events.ts` on the server (`EVENT_FIELDS`): the kind of site the visit came from (`utils/traffic-source.ts`, never the address) and the `?ref=`/`utm_source`, language, display mode, and for the editor's events a library-size range, the invoice's currency code (listed codes only) and a PDF's printed sections. The server adds country plus bucketed browser, OS and device (`utils/user-agent.ts`) and writes Workers Analytics Engine (`ANALYTICS` binding); blob and double positions are append-only. The channel lives in memory for the page load. No-op in dev, under Global Privacy Control, in an automated browser (`navigator.webdriver`) and for the rest of a page load once a script calls `window.raseeda` (`stopCounting`); the server also drops signed agents (`Signature-Agent`); nothing stored on the device, and IndexedDB is never opened just to count. Never add names, amounts, typed text or identifiers to an event, and never store more of `request.cf` than the country. Queries live in `scripts/usage-report.sql`; count with `SUM(_sample_interval)`
- **Agent guide** (issue #252): `public/llms.txt` leads agents to the editor's on-device API (`context/automation-api.ts`, `window.raseeda`); `public/llms-full.txt` is its full reference, which the README points to, with a click path for agents that can't run scripts; `/create` links it (`rel="help"`). `public/invoice.schema.json` is the JSON Schema of what `createInvoice` takes, written from `invoiceSchema` by `bun run build:invoice-schema` (`utils/invoice-json-schema.ts`), with a new invoice's values as defaults; a test fails while it's stale. Change the three with the API
- **Autosave, no Save step** (issue #86, [ADR 0001](docs/adr/0001-save-through-one-path-and-let-the-last-write-win.md)): one tab has the editor at a time (`context/editor-lock.ts`: an app-wide Web Lock taken before the database opens; a second `/create` tab shows "open in another tab" with Use here, which asks the first over a BroadcastChannel to write what's pending and let go). `context/editor-session.ts` gives each open invoice a save controller (`context/save-controller.ts`: 500ms debounce, 2s max wait, one write at a time), the one write path: it creates a new invoice on its first real edit, then updates its content (`updateInvoiceContent`), with no revision check and no live query, since nothing else writes the open invoice. Pending edits are written when the tab is hidden, and the browser asks before closing while a write is pending or failing. A failed write is shown, not recovered: a banner with Retry now and Download a backup, the edits kept in memory and retried; nothing is kept in localStorage. Each invoice keeps a `versions` history (`utils/version-thinning.ts`)
- **Undo and redo** (`stores/invoice-history.ts`): snapshots of the invoice data, grouped by the focused field's `data-field` path within 500ms, every discrete action its own step. Store changes carry an origin (`stores/change-origin.ts`): `edit` is recorded and saved, `history` is saved, `load` is neither. Logos nothing saved references are swept once, when the editor opens (`load` in `context/editor-session.ts`), so a removed logo stays for undo until the next load; one stored in the past day is kept, since another tab whose writes failed may still hold it
- **Content-Security-Policy** on every page (`consts/content-security-policy.ts`) only allows raseeda's own origin, plus the Cloudflare Web Analytics beacon's script (`static.cloudflareinsights.com`), which Cloudflare adds to every page and which reports to the site's own `/cdn-cgi/rum`. Every page, `/create` and the 404 page (`404.html`) included, is pre-rendered and served as a static file (issue #237), with one policy on `/*` in `public/_headers` whose `'unsafe-inline'` the build swaps for the hash of every page's inline scripts (`scripts/hash-prerendered-csp.ts`); only `/api/*` runs the Worker (`wrangler.jsonc`), and `app/server.ts` sends the base policy in development. `bun run test:e2e:production` checks the built site; it is what keeps raseeda's no-data-leaves-the-device promise true, so never loosen it further to add a third-party request. raseeda's own origin receives the anonymous usage events and the Web Analytics page views; the policy still blocks every other origin. Zod runs jitless (`lib/configure-zod.ts`, imported wherever zod is) because the policy forbids eval
- **React Compiler enabled**: automatic memoization; avoid manual useMemo/useCallback unless necessary. It runs through `@rolldown/plugin-babel` in `vite.config.ts`, where `requireReactCompiler` fails a build whose editor comes out uncompiled (issue #257). An effect mustn't rely on its component re-rendering for something it doesn't read, such as its own width: observe it, as `InvoiceTextArea` does
- **Deferred parts** (issue #257): what the editor's first screen doesn't show (the calendar, command palette, phone form, and the import, rename, save template and version history dialogs) is listed in `components/editor/deferred-parts.ts`, each fetched by `useDeferredPart` once the editor is idle, or at once when it's asked for sooner. Import one directly and it's back in the first download. A phone's first screen is the form, so `/create` waits for it there
- **Document rows** (issue #257): the documents panel's rows share one right-click menu and one ⋯ menu (`RowMenus`), and a row is a `memo` given plain values, since every save hands the list new objects for every document. A menu or an object per row makes the editor slow to open and to save with hundreds of documents
- **PDF generation** (`@react-pdf/renderer`) lives in the `components/pdf/invoice-pdf-*` modules and is built on demand by `hooks/use-invoice-pdf.ts`, which loads the builder lazily
- **Print** (issue #127) prints the generated PDF, never the editor page, so there are no print styles. In desktop Chrome, Edge and Firefox `printPdfInFrame` (`utils/print-pdf.ts`) prints it from a hidden `blob:` frame (the policy's one `frame-src`); elsewhere (`printsInFrame`) Print opens the PDF in a new tab for the browser's viewer. Phones leave Print out, since there it would only repeat Download's Open in a new tab. ⌘/Ctrl+P is caught in `EditorShortcuts`
- **PDF fonts** (issue #117): react-pdf takes one file per weight and has no font fallback, so each invoice font's weights are merged from the script subsets Fontsource ships for it (Latin, Latin Extended, Vietnamese, Cyrillic, Greek; each character keeps its Latin glyph, so Latin text kerns as before; a Latin Extended or Vietnamese letter next to one the Latin subset shares, as in "ȚA", sets unkerned) into `styles/pdf-fonts/` by `bun run build:pdf-fonts` (needs fontTools). The same script writes `consts/font-coverage.ts`; `getCurrencyMarker` prints a currency's code instead of a symbol the invoice's font can't draw ("₹" in Lora prints "INR"), in the editor and the PDF alike
- **Number format** (issue #117): each invoice's `numberFormat` (comma-dot, dot-comma, space-comma, apostrophe-dot, indian) and `currencyPosition` (before, after) say how every amount is written; `formatCurrency(amount, getMoneyFormat(invoice))` writes it, never Intl, so the editor, PDF and library agree. Spaces are U+00A0 and Swiss groups U+2019, since no invoice font has U+202F. Zero-decimal currencies (`ZERO_DECIMAL_CURRENCIES`) round to whole units in `calculateInvoiceTotals`. Money and quantity inputs read the invoice's decimal separator (`toPlainDecimal`). A new blank invoice in the editor takes both from how `Intl` writes an amount in `navigator.language` (`utils/locale-defaults.ts`), and its currency from the region's (`REGION_CURRENCIES`, `consts/region-currencies.ts`, issue #217; USD where it isn't listed); stored invoices without them, and the automation API, use comma-dot, before and USD
- **Paper size** (issue #117): `paperSize` is A4 or Letter. The PDF page and the items table's width read `PDF_PAGE_SIZES` (`utils/pdf-styles.ts`), and the canvas sizes the page by it. New blank invoices take Letter in CLDR's Letter territories; stored invoices, templates and the home preview are A4
- **Language presets** (issue #126): `consts/label-presets.ts` is the one table of every printed label's wording, a row per label and a column per language (`LABEL_LANGUAGES`); the title, number, issue date, due date and total labels have a row per document type. `applyLabelPreset` (`utils/label-preset.ts`) overwrites every label with a language's, as one undo step from the inspector's Language row; nothing stores the language, so the row reads it back with `findLabelLanguage` ("Custom labels" once one is renamed). The printed words that aren't labels (PAID, Exempt, "on" in a per-rate tax row, Exchange rate, Scan to pay) are `PRINTED_WORDS`, printed in the language the labels are most in (`getPrintedLanguage`, issue #219). `applyDocumentType` swaps a label still on its type's default in any preset language, reading a label languages share as the one the invoice is most in. A new blank in the editor starts in the browser's language when there's a preset for it (`getLocaleDefaults`), else English; stored invoices, trade templates and the automation API (unless given `language`) stay English
- **Payment details** (issue #117): each bank field prints under `paymentDetails.labels` (renameable, a cleared one prints the default), in its currency's order (`getBankFieldOrder`: the fields `getUsualBankFields` gives first, then the rest, which the editor and phone form follow too, so More bank fields only adds rows below), then `paymentDetails.methods` (`{ id, name, detail }`), other ways to pay, in order, then `paymentDetails.paymentLink` (issue #136), which the PDF links when `getPaymentLinkHref` reads it as a web address. `getPaymentRows` (`utils/payment-details.ts`) is what prints; the PDF and `getPrintedSections` read it, Preview hides the same rows, and a method with no detail is left out. The `paymentQrCode` switch (issue #137) prints a "Scan to pay" SEPA (EPC069-12) code right of the bank rows, 2.5cm across: `buildEpcPayload` (`utils/sepa-qr-code.ts`) writes it from the account name, IBAN, BIC, balance due and invoice number, and `getSepaQrCode` says what's missing (not EUR, no IBAN or account name, nothing due, over €999,999,999.99), noted in the editor. `uqr` draws it on the device (`utils/qr-code.ts`), loaded by the PDF builder and, in the editor, only once a code is shown. `paymentDetails.qrCodeContent` (issue #138) picks what the code encodes: the SEPA transfer, a UPI payment (`buildUpiUri`, `utils/payment-qr-code.ts`: `upi://pay` to `paymentDetails.upiId`, the account name as payee, the balance due in INR and the invoice number as the note; only on invoices in INR) or the payment link as the address it opens; `getPaymentQrCode` picks and says what's missing
- **Document types** (issue #132): `invoice.documentType` (schema v4) is invoice, quote, proforma-invoice, receipt or credit-note. `DOCUMENT_TYPE_DEFAULTS` (`consts/document-types.ts`) gives each its title, sample number (INV-, QUO-, PRO-, REC-, CN-0001), due days and its `invoiceNumber`, `paymentDue` and `total` labels; `applyDocumentType` (`utils/document-type.ts`) swaps only the ones still equal to the old type's default, so renamed ones stay. In the editor a type change (`changeDocumentType`, `context/editor-session.ts`, issue #279) moves the number only while it's one the editor gave the document since it was opened (`assignedNumbers`): it takes the next of the new type, and changed back the document has the number it had under that type (`leftNumbers`); a typed number and a reopened document's stay as they are. A blank of any type counts as blank (`isBlankInvoice` compares it with a blank of its own type, leaving out the number a new one is given). `DOCUMENT_TYPE_ROWS` (issue #133) gives the closing rows each type settles: `getTypeSections` reads the switches as the type says (a quote's and a credit note's amount paid and PAID stamp off, a proforma's stamp off, a receipt's amount paid on, payment details and late payment fee off on receipts and credit notes) wherever totals, Preview and the PDF read them, and never changes the stored switches, so switching back restores the rows. A receipt with `amountPaid` 0 is paid in full (`calculateInvoiceTotals`). A receipt prints `paidBy` under its date paid. A credit note prints `refersTo` under its number and no due date row; receipts and credit notes offer no payment terms. A new document (blank, site template page, or the blank after deleting the open one) takes the number after the newest of its type in the library, and one from a saved template keeps its series past the highest taken (`numberNewDocument`, `utils/invoice-copy.ts`), so no two start with the same number. A number that ends in a year counts on the run before it, and before a month between the two (`getNumberParts`, issue #280: "12/2026" is followed by "13/2026"). Duplicate As (issue #134) copies a document as another type with nothing linking the two: `prepareInvoiceCopy` (`utils/invoice-copy.ts`) applies the type, numbers the copy after the newest document of that type, preferring one outside the original's series (else the type's sample number), keeps the due date's span only on a same-type copy or between types that both print a due row of the same meaning, and starts `refersTo` and `paidBy` afresh when the original's type doesn't print them (an invoice made into a credit note fills `refersTo` with the invoice's number and date). The library (issue #135), called Documents (issue #215), marks each document that isn't an invoice with its type's pill (`DocumentTypePill`, one quiet style for every type; a proforma's reads "Proforma"), as do the command palette's Open rows, where the type's name is also a search keyword, filters by `InvoiceLibraryView.documentType` (offered once the library holds more than one type) and finds a type by its name (`utils/invoice-library.ts`)
- **Signature** (issue #128): the `signature` section (off by default) prints `invoice.signature.image` last on the page, after the late payment fee, against the right margin in a 5 x 2cm box (`consts/signature.ts`), with `signature.caption` under it and never split across pages. It's an image id like the logo's: uploaded, or drawn in the editor and stored as a transparent PNG at three times the box's size (`utils/signature-strokes.ts`), with no strokes kept. Versions index it as `signatureId` (database v12) so the image sweep keeps it
- **Section switches**: `invoice.sections` (schema v2) says which optional parts are on. `utils/section-visibility.ts` (`getPrintedSections`) decides what prints, and both the PDF and the editor's Preview read it; switched-off pricing rows also drop out of `calculateInvoiceTotals`. The page turns them on and off (issue #123): each part hides with its own ×, and in Edit mode a part that's off is added from its area's slot (`getAddableParts`, `utils/page-parts.ts`; `AddPartSlot`). If it prints, it's changed on the page; the inspector holds only Style, Format and Table
- **Second currency** (issue #99): the `currencyConversion` section shows every amount in a second currency too (any preset or custom currency), at a rate typed in and stored with the invoice. `utils/currency-conversion.ts` does the sums; each line, discount, tax row, fee and payment is its own amount times the rate, rounded to the second currency's decimals, and the subtotal, total and balance due are added up from those (`calculateConvertedTotals`), so the second currency's column adds up. The rate keeps six decimals, counted after the zeros a rate under 1 starts with (`RATE_DECIMALS`, issue #281: 1 VND = 0.0000393 USD), and amounts convert at the rate as it prints. It's left out when the invoice is already in that currency, and prints only once it has a rate
- **Phone form** (issue #213): under 768px (`NARROW_VIEWPORT_QUERY`) the editor edits in a form (`components/editor/form/`, `PhoneForm`), one card per part in page order, sharing the store, hooks and utils with the canvas but no presentation code. It opens with a Document part: the title, then type, language and paper folded into one row that says what they're set to (`form-document.tsx`); the date and amount formats sit in the details. Each part's heading stays at the top while the part scrolls under it, and a part, line or row added once the form is open fades in (`formEnterClassName`, keyed off the scroller's `data-mounted`). The tab bar's Page tab shows the canvas in Preview, fitted and read-only; tapping a field there opens the form at the same `data-field` path (`focusFormTarget`), else at its `data-field-area`. Only one of the two is mounted at a time, so undo's focus return finds one control. A printed heading or title, while it prints, reads as a title with a pencil after it and is renamed by typing in it, its box shown only while it's focused (`FormArea`'s `label` and `labels`, `FormFieldTitle`, `LabelInput`). So the part stays plain however it's renamed, a part with one says what it is (`PART_NOTES`, `consts/form-notes.ts`: Your client, then a one-line note) with its label after "Prints as", and so does a field with a note (`FIELD_NOTES`, by the label's path); a line's fields, and the rest, keep only the label. Payment details shows the bank rows the invoice's currency usually needs (`getUsualBankFields`, `form-payment.tsx`) and any filled in, the rest behind More bank fields. A part added from its + button slides the form to it (`addAndReveal`, `form-scroll.ts`). A totals row that's typed (discounts, fees, amount paid, the tax rate) holds its box where its figure would be, every row's figure on one right edge, with what a rate comes to and a second currency's amount under the box (`form-totals.tsx`). The document list is a full-screen parent the editor is pushed over (`PhoneLibraryScreen`, `components/editor/shell/phone-screens.tsx`), reached by the top bar's back button, with library-wide actions in its own menu and the open document's in the editor's, which has undo and redo across its top (`HistoryMenuRow`: a fixed-height icon and word each, naming the change only to screen readers; they leave the menu open and, by `movesFocus: false`, flash what changed rather than focusing it); opening a document from it adds a history entry (`phoneEditor` in the history state), so the browser's back returns to the list, and starting, opening or duplicating lands in the form once the document is open (`showEditor`, `context/file-actions-context.tsx`). Style is a short, non-modal tray over the Page tab (`StyleTray`) with Layout, Text, Colour and Table tabs; the page keeps its zoom under it and can scroll its foot up above it (`insetBottom` on `InvoiceCanvas`)
- **Layouts** (issues #272, #273): `theme.layout` names how the page is arranged; the schema lists them (`INVOICE_LAYOUTS`, `schema/invoice.ts`) and `LAYOUTS` (`consts/invoice-layouts.ts`) holds each one's design, the one table the editor's page and the PDF both read. `getRoleSettings(theme, role)` styles every piece of text from it, in the theme's font, size, weight and colours. A stored invoice with no layout, or one this build doesn't know, is `classic`. A design also picks a variant for each part of the page (`InvoicePartVariants`: header, parties, items, totals, foot); `InvoicePage` (`components/editor/invoice-page.tsx`) and `InvoicePDF` (`components/pdf/invoice-generator.tsx`) each keep a table of every variant, so one added to the type has to be built in both. `e2e/page-pdf-parity.spec.ts` opens one invoice in both and fails when its text sits in different places `PRESETS` (`consts/invoice-presets.ts`) are the named looks, each a layout with a font, size, weight and colours; `setPreset` applies one as a single undo step (`applyPreset`, `utils/invoice-preset.ts`) and nothing stores which is in use, so `findPreset` reads it back (null once anything is changed). The layouts (issue #273) are classic, ledger, columns, band, strip and card; the picker (`LayoutPicker`, at the top of the inspector's Style section and a tab of the phone's Style tray) lists `PRESETS`, one look per layout, and marks the layout in use. A role can be `muted` (a quieter shade of the text colour) or `caps`; a band, a strip and a tinted box take a wash of the accent or text colour (`getTintColour`, `utils/muted-colour.ts`), and a card takes the table's colours. Ledger, Band and Strip repeat what is owed in an amount line or block (`getAmountDue`, `utils/amount-due.ts`), made only from rows the totals and details already print. A layout never changes what prints: that stays with `buildInvoiceViewModel` and `getPrintedSections`
- **Editor theme**: the editor alone has light/dark, applied as `data-editor-theme` on `<html>` (`utils/editor-theme.ts`, `hooks/use-editor-theme.ts`); the invoice page (`[data-paper]`) stays light in both
- **App name** lives only in `consts/app.ts` (`APP_NAME`). Copy in code reads it; identifiers, storage keys, lock and cache names never carry the name, so renaming the app is a one-line change plus docs. The app was called billsend: `utils/legacy-storage-keys.ts` and the service worker clear up its old `billsend-` keys and caches, and import accepts any `appName`
- **Search**: each page's title, description, robots rules and share card live in `PAGE_META` (`utils/site-meta.ts`), its JSON-LD in `utils/structured-data.ts` (added with `jsonLdScript`). The editor is `noindex` and left out of the sitemap. Each sitemap `lastmod` is the last commit touching that page's files (`PAGE_FILES` in `vite.config.ts`), so deploy from a full clone: a shallow one falls back to the build date. The build deletes TanStack's `pages.json`. `bun run render:home` also draws the template gallery's share card
- **Site template pages** (issue #131): `SITE_TEMPLATES` (`consts/site-templates.ts`) lists the pages that open the editor ready for one job, one per document type besides the invoice and one per trade whose invoice differs in a real way. A page only exists if its template differs. `/create?template=<id>` starts `createSiteTemplateInvoice` (`utils/site-template.ts`), which joins the library on its first edit like a blank; prices and parties stay empty. `SITE_TEMPLATES` is the only list (issue #181): one route, `app/routes/$templatePage.tsx`, serves every page and is a 404 for any other slug, and `PAGE_META`, `PAGE_VIEW_PATHS`, the service worker's pages and the prerender and sitemap entries in `vite.config.ts` are built from it. `bun run render:home` then `bun run encode:home` draw its picture and share card
- **No barrel exports**; import directly from the source file
- **date-fns** for dates (not dayjs or moment)
- **lodash-es** for utilities (tree-shakeable ES module version)
