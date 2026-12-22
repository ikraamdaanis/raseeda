import { liveQuery } from "dexie";
import { isEqual } from "lodash-es";
import { LAST_OPENED_INVOICE_KEY } from "~/db/autosave-migration";
import type { StoredImage } from "~/db/database";
import { db, ensureDbReady } from "~/db/database";
import { createStorageError } from "~/db/storage-errors";
import {
  CURRENT_INVOICE_SCHEMA_VERSION,
  migrateInvoiceData
} from "~/schema/migrations";
import type {
  Invoice,
  InvoiceDocument,
  InvoiceTemplate,
  InvoiceVersion
} from "~/types";
import { deriveInvoiceName } from "~/utils/invoice-name";
import { selectOrphanedImageIds } from "~/utils/select-orphaned-images";
import { selectVersionsToDelete } from "~/utils/version-thinning";

// An invoice as stored. Records from before autosave have no revision or name
// source until the version 8 upgrade has run over them.
type StoredInvoice = Omit<InvoiceDocument, "rev" | "nameSource"> &
  Partial<Pick<InvoiceDocument, "rev" | "nameSource">>;

// Validate + migrate stored data on the way out, stamping the current schema
// version. Old records (no version) are treated as v0 and brought fully current.
function migrateStoredInvoice(document: StoredInvoice): InvoiceDocument {
  return {
    ...document,
    nameSource: document.nameSource ?? "user",
    rev: document.rev ?? 1,
    invoiceData: migrateInvoiceData(
      document.invoiceData,
      document.schemaVersion ?? 0
    ),
    schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
  };
}

function migrateStoredVersion(version: InvoiceVersion): InvoiceVersion {
  return {
    ...version,
    invoiceData: migrateInvoiceData(
      version.invoiceData,
      version.schemaVersion ?? 0
    ),
    schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
  };
}

function migrateStoredTemplate(template: InvoiceTemplate): InvoiceTemplate {
  return {
    ...template,
    templateData: migrateInvoiceData(
      template.templateData,
      template.schemaVersion ?? 0
    ),
    schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
  };
}

export async function getAllTemplates(): Promise<InvoiceTemplate[]> {
  try {
    await ensureDbReady();
    return (await db.templates.toArray()).map(migrateStoredTemplate);
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to load templates from local storage."
    );
  }
}

export async function saveTemplate(template: InvoiceTemplate): Promise<string> {
  try {
    await ensureDbReady();
    return await db.templates.put({
      ...template,
      schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
    });
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to save template to local storage."
    );
  }
}

// Deletes several templates in one transaction, so a failure part way leaves
// them all in place.
export async function deleteTemplates(ids: string[]): Promise<void> {
  try {
    await ensureDbReady();
    await db.templates.bulkDelete(ids);
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to delete templates from local storage."
    );
  }
}

// Changes only a template's name (and when it was edited), so content saved
// from another tab since the list was read is kept.
export async function renameTemplate(id: string, name: string): Promise<void> {
  try {
    await ensureDbReady();
    const updated = await db.templates.update(id, {
      name,
      updatedAt: new Date()
    });

    if (updated === 0) throw new Error("That template no longer exists.");
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to rename template in local storage."
    );
  }
}

// Keeps a listener in step with a table: called with the current rows, then
// again whenever they change, in this tab or another (Dexie's live queries).
// The database is opened first, outside the live query, which may only await
// Dexie calls. Returns the unsubscribe.
function watchTable<TRow>(
  read: () => Promise<TRow[]>,
  onChange: (rows: TRow[]) => void,
  onError: (error: Error) => void
): () => void {
  let subscription: { unsubscribe: () => void } | null = null;
  let stopped = false;

  ensureDbReady()
    .then(() => {
      if (stopped) return;

      subscription = liveQuery(read).subscribe({
        next: onChange,
        error: (error: unknown) =>
          onError(createStorageError(error, "Failed to load from storage."))
      });
    })
    .catch((error: unknown) =>
      onError(error instanceof Error ? error : new Error(String(error)))
    );

  return () => {
    stopped = true;
    subscription?.unsubscribe();
  };
}

export function watchInvoices(
  onChange: (invoices: InvoiceDocument[]) => void,
  onError: (error: Error) => void
): () => void {
  return watchTable(
    async () => (await db.invoices.toArray()).map(migrateStoredInvoice),
    onChange,
    onError
  );
}

export function watchTemplates(
  onChange: (templates: InvoiceTemplate[]) => void,
  onError: (error: Error) => void
): () => void {
  return watchTable(
    async () => (await db.templates.toArray()).map(migrateStoredTemplate),
    onChange,
    onError
  );
}

export async function getAllInvoices(): Promise<InvoiceDocument[]> {
  try {
    await ensureDbReady();
    return (await db.invoices.toArray()).map(migrateStoredInvoice);
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to load invoices from local storage."
    );
  }
}

export async function countInvoices(): Promise<number> {
  try {
    await ensureDbReady();
    return await db.invoices.count();
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to count invoices in local storage."
    );
  }
}

// Writes a whole invoice record as given, for seeding and tests. The editor
// writes through createInvoice and updateInvoiceContent instead.
export async function saveInvoice(invoice: InvoiceDocument): Promise<string> {
  try {
    await ensureDbReady();
    return await db.invoices.put({
      ...invoice,
      schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
    });
  } catch (error) {
    throw createStorageError(error, "Failed to save invoice to local storage.");
  }
}

// Adds a new invoice to the library. Fails rather than replacing one that
// already has its id.
export async function createInvoice(invoice: InvoiceDocument): Promise<void> {
  try {
    await ensureDbReady();
    await db.invoices.add({
      ...invoice,
      schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION
    });
  } catch (error) {
    throw createStorageError(error, "Failed to save invoice to local storage.");
  }
}

// Writes an invoice's content and when it was edited, and its name while
// that's the automatic one (read in the same transaction, so a rename always
// wins). The editor tab is the only writer, so there's no revision check, and
// the revision is left as it is. Resolves "missing" when the row is gone.
export async function updateInvoiceContent({
  id,
  invoiceData
}: {
  id: string;
  invoiceData: Invoice;
}): Promise<"saved" | "missing"> {
  try {
    await ensureDbReady();

    return await db.transaction("rw", db.invoices, async () => {
      const stored: StoredInvoice | undefined = await db.invoices.get(id);

      if (!stored) return "missing";

      await db.invoices.update(id, {
        invoiceData,
        updatedAt: new Date(),
        schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION,
        ...(stored.nameSource === "auto"
          ? { name: deriveInvoiceName(invoiceData) }
          : {})
      });

      return "saved";
    });
  } catch (error) {
    throw createStorageError(error, "Failed to save invoice to local storage.");
  }
}

export async function getInvoice(
  id: string
): Promise<InvoiceDocument | undefined> {
  try {
    await ensureDbReady();
    const document = await db.invoices.get(id);

    return document ? migrateStoredInvoice(document) : undefined;
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to load invoice from local storage."
    );
  }
}

// Deletes several invoices and their version histories in one transaction, so
// a failure part way leaves them all in place.
export async function deleteInvoices(ids: string[]): Promise<void> {
  try {
    await ensureDbReady();
    await db.transaction("rw", db.invoices, db.versions, async () => {
      await db.invoices.bulkDelete(ids);
      await db.versions.where("invoiceId").anyOf(ids).delete();
    });
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to delete invoices from local storage."
    );
  }
}

// Changes only an invoice's name (and when it was edited), so content saved
// from another tab since the list was read is kept. A name given this way is
// the invoice's own from then on: it no longer follows the content.
export async function renameInvoice(id: string, name: string): Promise<void> {
  try {
    await ensureDbReady();
    const updated = await db.invoices.update(id, {
      name,
      nameSource: "user",
      updatedAt: new Date()
    });

    if (updated === 0) throw new Error("That invoice no longer exists.");
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to rename invoice in local storage."
    );
  }
}

// Keeps a copy of an invoice in its version history, unless it's the same as
// the newest one there, then lets old versions go (see selectVersionsToDelete).
// Resolves whether a version was added.
export async function addInvoiceVersion(
  version: Omit<
    InvoiceVersion,
    "id" | "createdAt" | "schemaVersion" | "imageId" | "signatureId"
  >
): Promise<boolean> {
  try {
    await ensureDbReady();

    return await db.transaction("rw", db.versions, async () => {
      const existing = await db.versions
        .where("invoiceId")
        .equals(version.invoiceId)
        .toArray();
      const newest = existing.reduce<InvoiceVersion | null>(
        (latest, candidate) =>
          !latest || candidate.createdAt > latest.createdAt
            ? candidate
            : latest,
        null
      );

      if (
        newest &&
        isEqual(migrateStoredVersion(newest).invoiceData, version.invoiceData)
      ) {
        return false;
      }

      const now = new Date();
      const added: InvoiceVersion = {
        ...version,
        imageId: version.invoiceData.image,
        signatureId: version.invoiceData.signature.image,
        id: crypto.randomUUID(),
        schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION,
        createdAt: now
      };

      await db.versions.add(added);

      const toDelete = selectVersionsToDelete([...existing, added], now);

      if (toDelete.length > 0) await db.versions.bulkDelete(toDelete);

      return true;
    });
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to keep a version in local storage."
    );
  }
}

// An invoice's version history, newest first.
export async function getInvoiceVersions(
  invoiceId: string
): Promise<InvoiceVersion[]> {
  try {
    await ensureDbReady();
    const versions = await db.versions
      .where("invoiceId")
      .equals(invoiceId)
      .toArray();

    return versions
      .map(migrateStoredVersion)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to load version history from local storage."
    );
  }
}

// The invoice a new tab opens: the one opened or created most recently in any
// tab. Resolves null when there isn't one or it can't be read.
export async function getLastOpenedInvoiceId(): Promise<string | null> {
  await ensureDbReady();
  const row = await db.meta.get(LAST_OPENED_INVOICE_KEY);

  return typeof row?.value === "string" ? row.value : null;
}

export async function setLastOpenedInvoiceId(id: string): Promise<void> {
  try {
    await ensureDbReady();
    await db.meta.put({ key: LAST_OPENED_INVOICE_KEY, value: id });
  } catch (error) {
    console.error(
      "[InvoiceDatabase] Failed to remember the open invoice",
      error
    );
  }
}

export async function saveImage(
  id: string,
  blob: Blob,
  type: string
): Promise<string> {
  try {
    await ensureDbReady();
    // Convert blob to ArrayBuffer for reliable storage
    const arrayBuffer = await blob.arrayBuffer();
    const image: StoredImage = {
      id,
      data: arrayBuffer,
      type,
      createdAt: new Date()
    };
    await db.images.put(image);
    // Verify save worked
    const verify = await db.images.get(id);
    if (!verify) {
      throw new Error(
        "Failed to save image. The image may be too large or your browser storage may be full."
      );
    }
    return id;
  } catch (error) {
    throw createStorageError(error, "Failed to save image to local storage.");
  }
}

// Writes a whole backup (images, templates, invoices) in one read-write
// transaction so it either fully applies or fully rolls back. If any put fails
// partway (e.g. a quota error), Dexie aborts the transaction and the database is
// left exactly as it was, which also stops a retry from duplicating records that
// a partial commit would otherwise have left behind. Callers must decode/prepare
// every record before calling this; the callback does only Dexie work so the
// transaction never commits early on a foreign await.
export async function importDataAtomically(records: {
  images: StoredImage[];
  templates: InvoiceTemplate[];
  invoices: InvoiceDocument[];
}): Promise<void> {
  try {
    await ensureDbReady();
    await db.transaction(
      "rw",
      db.images,
      db.templates,
      db.invoices,
      async () => {
        await db.images.bulkPut(records.images);
        await db.templates.bulkPut(records.templates);
        await db.invoices.bulkPut(records.invoices);
      }
    );
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to import data into local storage."
    );
  }
}

// Empties every table: invoices and their versions, templates, logos and the
// last-opened marker. One transaction, so a failure leaves everything as it
// was.
export async function deleteAllData(): Promise<void> {
  try {
    await ensureDbReady();
    await db.transaction(
      "rw",
      [db.invoices, db.versions, db.templates, db.images, db.meta],
      async () => {
        await Promise.all([
          db.invoices.clear(),
          db.versions.clear(),
          db.templates.clear(),
          db.images.clear(),
          db.meta.clear()
        ]);
      }
    );
  } catch (error) {
    throw createStorageError(error, "Failed to delete the stored data.");
  }
}

export async function getAllImages(): Promise<StoredImage[]> {
  try {
    await ensureDbReady();
    return await db.images.toArray();
  } catch (error) {
    throw createStorageError(
      error,
      "Failed to load images from local storage."
    );
  }
}

// How long an image nothing saved references is kept before the sweep
// deletes it.
const IMAGE_SWEEP_GRACE_MS = 24 * 60 * 60 * 1000;

// The signature a stored invoice or template names. Records are read as
// stored, so one saved before signatures existed has none.
function readSignatureImage(data: Partial<Pick<Invoice, "signature">>) {
  return data.signature?.image ?? "";
}

/**
 * Delete image blobs that no saved invoice, template or version references.
 * The editor runs it once as it opens, after taking the editor lock and
 * before loading anything. An image stored in the past day is kept even so:
 * another tab that handed the editor over while its writes were failing still
 * holds edits pointing at its new logo or signature, and writes them once it
 * has the editor back.
 *
 * Best-effort: failures are logged but never thrown, since this is background
 * garbage collection that must not keep the editor from opening.
 */
export async function cleanupOrphanedImages(): Promise<void> {
  try {
    await ensureDbReady();

    const [invoices, templates, versionImageIds, versionSignatureIds, images] =
      await Promise.all([
        db.invoices.toArray(),
        db.templates.toArray(),
        db.versions.orderBy("imageId").uniqueKeys(),
        db.versions.orderBy("signatureId").uniqueKeys(),
        db.images.toArray()
      ]);
    const referencedImageIds = [
      ...invoices.flatMap(invoice => [
        invoice.invoiceData.image,
        readSignatureImage(invoice.invoiceData)
      ]),
      ...templates.flatMap(template => [
        template.templateData.image,
        readSignatureImage(template.templateData)
      ]),
      ...versionImageIds.map(String),
      ...versionSignatureIds.map(String)
    ];
    const sweepBefore = Date.now() - IMAGE_SWEEP_GRACE_MS;
    const orphanedImageIds = selectOrphanedImageIds(
      images
        .filter(image => image.createdAt.getTime() <= sweepBefore)
        .map(image => image.id),
      referencedImageIds
    );

    if (orphanedImageIds.length === 0) return;

    await db.images.bulkDelete(orphanedImageIds);
  } catch (error) {
    console.error(
      "[InvoiceDatabase] Failed to clean up orphaned images",
      error
    );
  }
}

export async function getImageBlob(id: string): Promise<Blob | null> {
  try {
    await ensureDbReady();
    const image = await db.images.get(id);
    if (!image) {
      return null;
    }
    // Convert ArrayBuffer back to Blob
    return new Blob([image.data], { type: image.type });
  } catch (error) {
    throw createStorageError(error, "Failed to load image from local storage.");
  }
}
