import type { Table, Transaction } from "dexie";
import Dexie from "dexie";
import { DATABASE_NAME } from "~/consts/database";
import { migrateToAutosave } from "~/db/autosave-migration";
import {
  getErrorMessage,
  getFriendlyIndexedDbErrorMessage,
  isUpgradeError
} from "~/db/storage-errors";
import {
  CURRENT_INVOICE_SCHEMA_VERSION,
  migrateInvoiceData
} from "~/schema/migrations";
import type { InvoiceDocument, InvoiceTemplate, InvoiceVersion } from "~/types";

// The database itself: its versions, their upgrades, and opening it. What the
// app reads and writes in it is in db/index.ts.

// The business profile was removed in schema version 6. Its fixed id is
// retained only so the v5 migration can provision (and v6 can drop) the row.
const LEGACY_BUSINESS_PROFILE_ID = "business-profile";

export interface StoredImage {
  id: string;
  data: ArrayBuffer;
  type: string;
  createdAt: Date;
}

// Runs every stored invoice and template through the invoice migration,
// which brings old data up to date and stamps the schema version.
async function migrateAllInvoiceData(tx: Transaction) {
  await tx
    .table("invoices")
    .toCollection()
    .modify(invoice => {
      invoice.invoiceData = migrateInvoiceData(invoice.invoiceData, 0);
      invoice.schemaVersion = CURRENT_INVOICE_SCHEMA_VERSION;
    });
  await tx
    .table("templates")
    .toCollection()
    .modify(template => {
      template.templateData = migrateInvoiceData(template.templateData, 0);
      template.schemaVersion = CURRENT_INVOICE_SCHEMA_VERSION;
    });
}

/**
 * InvoiceDatabase - IndexedDB database for storing invoices, templates, and images.
 *
 * MIGRATION GUIDELINES:
 * - Always increment the version number when changing the schema
 * - Keep ALL previous version definitions (Dexie needs them for migrations)
 * - For new tables: No upgrade callback needed - Dexie handles it automatically
 * - For schema changes (adding/removing indexes): No upgrade callback needed
 * - For data transformations: Use .upgrade(tx => { ... }) to transform existing data
 * - NEVER delete the database automatically - this causes data loss
 *
 * Example migration with data transformation:
 *   this.version(3)
 *     .stores({ templates: "id, name, createdAt, updatedAt, newField" })
 *     .upgrade(async tx => {
 *       await tx.table("templates").toCollection().modify(template => {
 *         template.newField = "default value";
 *       });
 *     });
 */
class InvoiceDatabase extends Dexie {
  templates!: Table<InvoiceTemplate, string>;
  invoices!: Table<InvoiceDocument, string>;
  images!: Table<StoredImage, string>;
  versions!: Table<InvoiceVersion, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super(DATABASE_NAME);
    // Version 1: Initial schema with templates and images
    this.version(1).stores({
      templates: "id, name, createdAt, updatedAt",
      images: "id"
    });
    // Version 2: Added invoices table (no data migration needed - new table only)
    // Dexie automatically handles adding new tables - no upgrade callback needed
    this.version(2).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id"
    });
    // Version 3: Replaced per-field text settings with a single global theme.
    // Transform stored invoiceData/templateData into the new model: add a
    // default theme, collapse the old table header settings into column labels,
    // and drop the obsolete per-field *Settings keys.
    this.version(3)
      .stores({
        templates: "id, name, createdAt, updatedAt",
        invoices: "id, name, createdAt, updatedAt",
        images: "id"
      })
      .upgrade(migrateAllInvoiceData);
    // Version 4: Stopped persisting derived money fields (subtotal, total,
    // per-item amount, tax.amount); they are now computed at render. Re-run the
    // invoice migration, which strips those keys and stamps the schema version.
    this.version(4)
      .stores({
        templates: "id, name, createdAt, updatedAt",
        invoices: "id, name, createdAt, updatedAt",
        images: "id"
      })
      .upgrade(migrateAllInvoiceData);
    // Version 5: Added the singleton business profile. Existing invoices,
    // templates, and images are untouched; the upgrade only provisions a
    // default (empty) profile so returning users have one to edit. The profile
    // was later removed (v6); the default is inlined here so this historical
    // migration no longer depends on the deleted profile module.
    this.version(5)
      .stores({
        templates: "id, name, createdAt, updatedAt",
        invoices: "id, name, createdAt, updatedAt",
        images: "id",
        profiles: "id"
      })
      .upgrade(async tx => {
        const existing = await tx
          .table("profiles")
          .get(LEGACY_BUSINESS_PROFILE_ID);

        if (existing) return;

        await tx.table("profiles").put({
          id: LEGACY_BUSINESS_PROFILE_ID,
          businessName: "",
          address: "",
          email: "",
          phone: "",
          logoImageId: "",
          paymentDetails: {
            bankName: "",
            accountNumber: "",
            iban: "",
            sortCode: "",
            terms: ""
          },
          numbering: { prefix: "INV-", padding: 4, nextNumber: 1 }
        });
      });
    // Version 6: Remove the business profile entirely. Its sender details, logo,
    // and payment defaults were pre-fill conveniences that new invoices no
    // longer use, and invoice numbering is no longer persisted (each new invoice
    // just carries a static default number the user edits), so the whole table
    // is dropped.
    this.version(6).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id",
      profiles: null
    });
    // Version 7: Added the singleton autosaved working draft. New table only, so
    // Dexie provisions it automatically; existing data is untouched.
    this.version(7).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id",
      drafts: "id"
    });
    // Version 8: Autosave. Invoices gain a content revision and a name source,
    // each invoice keeps a version history, and the shared working draft is
    // moved into the library (see migrateToAutosave). The drafts table stays
    // for one release so a rollback still finds it.
    this.version(8)
      .stores({
        templates: "id, name, createdAt, updatedAt",
        invoices: "id, name, createdAt, updatedAt",
        images: "id",
        drafts: "id",
        versions: "id, invoiceId, imageId",
        meta: "key"
      })
      .upgrade(tx => migrateToAutosave(tx));
    // Version 9: No schema change. Invoices can now be set in Schibsted
    // Grotesk and invoice locks carry a new name, neither of which an older
    // build understands, so the bump makes any tab still running one stop
    // writing and ask to reload (onDatabaseUpgradeElsewhere) instead of
    // editing an invoice alongside this one or saving it back in Geist.
    this.version(9).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id",
      drafts: "id",
      versions: "id, invoiceId, imageId",
      meta: "key"
    });
    // Version 10: No schema change. Invoice data gained a document type
    // (schema v4, issue #132), which an older build drops as it reads, so
    // the bump stops a tab still running one before it saves a quote back as
    // an invoice.
    this.version(10).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id",
      drafts: "id",
      versions: "id, invoiceId, imageId",
      meta: "key"
    });
    // Version 11: The editor moved to one tab at a time (docs/adr/0001), which
    // an older build doesn't know about, so the bump stops a tab still running
    // one before it writes beside the editor tab. The old working draft's
    // table goes with it.
    this.version(11).stores({
      templates: "id, name, createdAt, updatedAt",
      invoices: "id, name, createdAt, updatedAt",
      images: "id",
      drafts: null,
      versions: "id, invoiceId, imageId",
      meta: "key"
    });
    // Version 12: Invoices gained a signature (issue #128), an image like the
    // logo, which an older build drops as it reads, so the bump stops a tab
    // still running one before it saves an invoice back without it. Versions
    // index the signature they name too, for the image sweep.
    this.version(12)
      .stores({
        templates: "id, name, createdAt, updatedAt",
        invoices: "id, name, createdAt, updatedAt",
        images: "id",
        versions: "id, invoiceId, imageId, signatureId",
        meta: "key"
      })
      .upgrade(tx =>
        tx
          .table("versions")
          .toCollection()
          .modify(version => {
            version.signatureId = version.invoiceData?.signature?.image ?? "";
          })
      );
  }
}

export const db = new InvoiceDatabase();

let dbOpenPromise: Promise<void> | null = null;

// Ensure database is ready before use
export async function ensureDbReady(): Promise<void> {
  if (db.isOpen()) return;
  if (dbOpenPromise) return dbOpenPromise;

  dbOpenPromise = (async () => {
    try {
      await db.open();
      return;
    } catch (error) {
      // Dexie handles migrations automatically when versions are properly defined.
      // Upgrade errors should be rare and usually indicate a serious issue.
      // We should NOT automatically delete user data - that would cause data loss.
      if (isUpgradeError(error)) {
        // Log the error for debugging
        console.error(
          "[InvoiceDatabase] Migration error - this should not happen with proper version definitions",
          error
        );
        // Provide a helpful error message without deleting data
        const message = getErrorMessage(error);

        throw new Error(
          `Database migration failed. Your data is safe, but the app cannot start. Please refresh the page.${message ? ` (${message})` : ""}`,
          { cause: error }
        );
      }

      // Log raw error for debugging without breaking UX messaging.
      console.error("[InvoiceDatabase] Failed to open IndexedDB", error);

      throw new Error(getFriendlyIndexedDbErrorMessage(error), {
        cause: error
      });
    } finally {
      dbOpenPromise = null;
    }
  })();

  return dbOpenPromise;
}

// Runs when a newer version of the app in another tab needs to upgrade the database.
// Dexie closes this tab's connection so the upgrade can go ahead, after which
// nothing here can be written until the page reloads. Returns the unsubscribe.
export function onDatabaseUpgradeElsewhere(listener: () => void): () => void {
  function handler() {
    listener();
  }

  db.on("versionchange", handler);

  return () => db.on("versionchange").unsubscribe(handler);
}

// Whether storage opens at all in this browser, for telling a broken or
// blocked IndexedDB apart from an empty one.
export async function openDatabase(): Promise<void> {
  await ensureDbReady();
}
