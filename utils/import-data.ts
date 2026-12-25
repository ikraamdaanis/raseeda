import { z } from "zod";
import { APP_NAME } from "~/consts/app";
import { CURRENT_EXPORT_VERSION } from "~/consts/export";
import {
  getAllImages,
  getAllInvoices,
  getAllTemplates,
  importDataAtomically
} from "~/db";
import type { StoredImage } from "~/db/database";
import "~/lib/configure-zod";
import {
  CURRENT_INVOICE_SCHEMA_VERSION,
  migrateInvoiceData
} from "~/schema/migrations";
import type {
  ExportFile,
  ImportAnalysis,
  ImportResult,
  InvoiceDocument,
  InvoiceTemplate
} from "~/types";
import { deriveInvoiceName } from "~/utils/invoice-name";

const metaSchema = z.object({
  version: z.number().int().positive(),
  exportedAt: z.string(),
  // The app's name when the file was made, which has changed before.
  appName: z.string()
});

const exportFileSchema = z.object({
  meta: metaSchema,
  templates: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      isDefault: z.boolean(),
      templateData: z.record(z.string(), z.unknown()),
      screenshotUrl: z.string().nullable(),
      schemaVersion: z.number().int().catch(0),
      createdAt: z.string(),
      updatedAt: z.string()
    })
  ),
  invoices: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      nameSource: z.enum(["auto", "user"]).optional().catch(undefined),
      invoiceData: z.record(z.string(), z.unknown()),
      templateId: z.string().nullable(),
      schemaVersion: z.number().int().catch(0),
      createdAt: z.string(),
      updatedAt: z.string()
    })
  ),
  images: z.array(
    z.object({
      id: z.string(),
      data: z.string(),
      type: z.string(),
      createdAt: z.string()
    })
  )
});

// A browser often leaves a dropped file's type empty, so the extension counts
// as much as the type does.
function isJsonFile(file: File): boolean {
  return (
    file.type === "application/json" ||
    file.name.toLowerCase().endsWith(".json")
  );
}

export async function parseExportFile(file: File): Promise<ExportFile> {
  if (!isJsonFile(file)) {
    throw new Error(`"${file.name}" is not a .json export file.`);
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error("Failed to read the selected file.");
  }

  return parseExportText(text);
}

// Parses and validates an export from its text, whether it was read from a
// file or pasted in.
export function parseExportText(text: string): ExportFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("This is not valid JSON.");
  }

  // Check the version stamp before validating the whole body. A newer export may
  // have changed shape; without this, such a file fails the full parse with a
  // misleading "not a valid export" error instead of the accurate "please update"
  // message that the version stamp exists to produce.
  const rawMeta =
    json && typeof json === "object"
      ? (json as Record<string, unknown>).meta
      : undefined;
  const meta = metaSchema.safeParse(rawMeta);

  if (meta.success && meta.data.version > CURRENT_EXPORT_VERSION) {
    throw new Error(
      `This export was made by a newer version of ${APP_NAME} and can't be imported. Please update ${APP_NAME} and try again.`
    );
  }

  const result = exportFileSchema.safeParse(json);
  if (!result.success) {
    const firstError = result.error.issues[0]?.message ?? "Unknown error";

    throw new Error(`This is not a valid ${APP_NAME} export: ${firstError}`);
  }

  return result.data as unknown as ExportFile;
}

export async function analyzeImport(
  parsed: ExportFile
): Promise<ImportAnalysis> {
  const [existingTemplates, existingInvoices, existingImages] =
    await Promise.all([getAllTemplates(), getAllInvoices(), getAllImages()]);

  const resolveTemplateName = createNameResolver(existingTemplates);
  const resolveInvoiceName = createNameResolver(existingInvoices);
  const existingImageIds = new Set(existingImages.map(image => image.id));

  const templateConflicts = parsed.templates
    .filter(template => resolveTemplateName(template.name) !== template.name)
    .map(template => template.name);

  const invoiceConflicts = parsed.invoices
    .filter(
      invoice =>
        !hasAutomaticName(invoice) &&
        resolveInvoiceName(invoice.name) !== invoice.name
    )
    .map(invoice => invoice.name);

  const imageDuplicates = parsed.images.filter(image =>
    existingImageIds.has(image.id)
  ).length;

  // A damaged image is said here, when the file is chosen, rather than once
  // Import is pressed. One the library already has is never read, so it
  // can't turn the file away.
  for (const image of parsed.images) {
    if (!existingImageIds.has(image.id)) readImageBytes(image);
  }

  return {
    templates: {
      total: parsed.templates.length,
      new: parsed.templates.length - templateConflicts.length,
      conflicts: templateConflicts
    },
    invoices: {
      total: parsed.invoices.length,
      new: parsed.invoices.length - invoiceConflicts.length,
      conflicts: invoiceConflicts
    },
    images: {
      total: parsed.images.length,
      new: parsed.images.length - imageDuplicates,
      duplicates: imageDuplicates
    }
  };
}

// Coerces an exported date string into a valid Date. A corrupt or unparseable
// value (e.g. a truncated ISO string, or free text from a hand-edited backup)
// falls back to now, so an Invalid Date can never reach storage and later throw
// when the invoice list formats it or a re-export calls toISOString on it.
function toValidDate(value: string): Date {
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? new Date() : date;
}

// An image's bytes from the text an export keeps them as. Text that isn't
// base64 (a file edited by hand, or cut short) is said in plain words rather
// than with the browser's own error.
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  let binary: string;

  try {
    binary = atob(base64);
  } catch {
    throw new Error(
      "An image in this file is damaged, so nothing was imported."
    );
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// The bytes of each image read so far, kept for as long as its file is, so
// the preview and the import that follows read it once between them.
const imageBytes = new WeakMap<ExportFile["images"][number], ArrayBuffer>();

function readImageBytes(image: ExportFile["images"][number]): ArrayBuffer {
  const bytes = imageBytes.get(image) ?? base64ToArrayBuffer(image.data);

  imageBytes.set(image, bytes);

  return bytes;
}

// Gives each imported record a name nothing else has, in the library or
// earlier in the same file: "Name", then "Name (imported)", "Name (imported 2)"
// and so on.
function createNameResolver(existing: { name: string }[]) {
  const takenNames = new Set(existing.map(({ name }) => name.toLowerCase()));

  return (name: string) => {
    let candidate = name;

    for (let i = 1; takenNames.has(candidate.toLowerCase()); i++) {
      candidate = i === 1 ? `${name} (imported)` : `${name} (imported ${i})`;
    }

    takenNames.add(candidate.toLowerCase());

    return candidate;
  };
}

// A name that follows the content can't clash, so it's never renamed. A file
// from before automatic names has only names that were typed.
function hasAutomaticName(invoice: ExportFile["invoices"][number]) {
  return invoice.nameSource === "auto";
}

export async function executeImport(parsed: ExportFile): Promise<ImportResult> {
  const [existingTemplates, existingInvoices, existingImages] =
    await Promise.all([getAllTemplates(), getAllInvoices(), getAllImages()]);

  const resolveTemplateName = createNameResolver(existingTemplates);
  const resolveInvoiceName = createNameResolver(existingInvoices);
  const existingImageIds = new Set(existingImages.map(image => image.id));

  // Images keep their original id so referential integrity survives (invoice and
  // template records already point at that id, so nothing needs remapping) and a
  // re-import stays idempotent: an id already in the database is the same blob,
  // so we skip it rather than store a fresh copy. This is what analyzeImport
  // reports as "duplicates", keeping the preview honest about what runs here.
  const imagesToStore: StoredImage[] = [];
  for (const imageExport of parsed.images) {
    if (existingImageIds.has(imageExport.id)) continue;

    imagesToStore.push({
      id: imageExport.id,
      data: readImageBytes(imageExport),
      type: imageExport.type,
      createdAt: toValidDate(imageExport.createdAt)
    });
  }

  const templateIdMap = new Map<string, string>();
  const templatesToStore: InvoiceTemplate[] = [];
  for (const templateExport of parsed.templates) {
    const newId = crypto.randomUUID();
    templateIdMap.set(templateExport.id, newId);

    const templateData = migrateInvoiceData(
      structuredClone(templateExport.templateData),
      templateExport.schemaVersion ?? 0
    );

    templatesToStore.push({
      id: newId,
      name: resolveTemplateName(templateExport.name),
      description: templateExport.description,
      isDefault: false,
      templateData,
      screenshotUrl: templateExport.screenshotUrl,
      schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION,
      createdAt: toValidDate(templateExport.createdAt),
      updatedAt: toValidDate(templateExport.updatedAt)
    });
  }

  const invoicesToStore: InvoiceDocument[] = [];
  for (const invoiceExport of parsed.invoices) {
    const newId = crypto.randomUUID();

    const invoiceData = migrateInvoiceData(
      structuredClone(invoiceExport.invoiceData),
      invoiceExport.schemaVersion ?? 0
    );

    const newTemplateId = invoiceExport.templateId
      ? (templateIdMap.get(invoiceExport.templateId) ??
        invoiceExport.templateId)
      : invoiceExport.templateId;

    invoicesToStore.push({
      id: newId,
      name: hasAutomaticName(invoiceExport)
        ? deriveInvoiceName(invoiceData)
        : resolveInvoiceName(invoiceExport.name),
      nameSource: invoiceExport.nameSource ?? "user",
      rev: 1,
      invoiceData,
      templateId: newTemplateId,
      schemaVersion: CURRENT_INVOICE_SCHEMA_VERSION,
      createdAt: toValidDate(invoiceExport.createdAt),
      updatedAt: toValidDate(invoiceExport.updatedAt)
    });
  }

  await importDataAtomically({
    images: imagesToStore,
    templates: templatesToStore,
    invoices: invoicesToStore
  });

  return {
    templatesImported: templatesToStore.length,
    invoicesImported: invoicesToStore.length,
    imagesImported: imagesToStore.length
  };
}
