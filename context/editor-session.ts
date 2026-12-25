import { isEqual } from "lodash-es";
import { toast } from "sonner";
import { APP_NAME } from "~/consts/app";
import { claimEditor, holdsEditor, releaseEditor } from "~/context/editor-lock";
import { createSaveController } from "~/context/save-controller";
import {
  addInvoiceVersion,
  cleanupOrphanedImages,
  countInvoices,
  createInvoice,
  deleteAllData,
  deleteInvoices,
  getAllInvoices,
  getInvoice,
  getLastOpenedInvoiceId,
  renameInvoice,
  setLastOpenedInvoiceId,
  updateInvoiceContent
} from "~/db";
import { onDatabaseUpgradeElsewhere, openDatabase } from "~/db/database";
import { isStorageFullError } from "~/db/storage-errors";
import { getChangeOrigin, runWithOrigin } from "~/stores/change-origin";
import { useDocumentStore } from "~/stores/document-store";
import {
  clearInvoiceHistory,
  recordHistoryAction,
  setInvoiceHistoryEnabled,
  startInvoiceHistory
} from "~/stores/invoice-history";
import {
  INVOICE_DATA_KEYS,
  selectInvoiceData
} from "~/stores/invoice-selectors";
import type { InvoiceStore } from "~/stores/invoice-store";
import {
  createBlankDocument,
  createBlankInvoice,
  invoiceDefault,
  useInvoiceStore
} from "~/stores/invoice-store";
import type {
  DocumentType,
  Invoice,
  InvoiceDocument,
  InvoiceFont,
  InvoiceNameSource,
  InvoiceTemplate,
  InvoiceVersion,
  InvoiceVersionReason,
  SiteTemplateId
} from "~/types";
import {
  BACKUP_REMINDER_KEY,
  getBackupReminder,
  readLastBackup,
  readStoredDate,
  writeStoredDate
} from "~/utils/backup-reminder";
import { ensureRowIds } from "~/utils/ensure-row-ids";
import { downloadBackupFile } from "~/utils/export-data";
import { isBlankInvoice, isLargeRemoval } from "~/utils/invoice-content";
import {
  describeCopy,
  isInSampleSeries,
  isSameNumber,
  nextNumberOfType,
  numberNewDocument,
  prepareInvoiceCopy,
  prepareTemplateInvoice
} from "~/utils/invoice-copy";
import { deriveInvoiceName } from "~/utils/invoice-name";
import { createSiteTemplateInvoice } from "~/utils/site-template";
import { trackInvoice } from "~/utils/track";

// The editor session (docs/adr/0001): which invoice is open, saving it as
// it's edited. One tab has the editor at a time (context/editor-lock), and
// only that tab opens the database, so nothing else writes the open invoice:
// - each open invoice gets its own save controller, which creates it on its
//   first real edit and after that updates its content;
// - a failed write is shown, kept in memory and retried;
// - an invoice with an automatic name edited back to blank is deleted when
//   it's left;
// - the invoice keeps a version history: when opened, after a pause in
//   editing, before a restore and before a change that removes most of it.

// A pause this long after an edit keeps a version, at most this often.
const VERSION_IDLE_MS = 30_000;

const VERSION_MIN_INTERVAL_MS = 10 * 60_000;

// Per tab: which invoice this tab has open, so a reload reopens it.
const OPEN_INVOICE_KEY = "open-invoice";

// Thrown when an invoice that's being opened no longer exists.
export class DocumentNotFoundError extends Error {
  constructor() {
    super("That invoice no longer exists.");
    this.name = "DocumentNotFoundError";
  }
}

type DocumentStatus = ReturnType<typeof useDocumentStore.getState>["status"];

type Session = {
  id: string;
  // Whether the invoice is in the library yet.
  isRecord: boolean;
  name: string;
  nameSource: InvoiceNameSource;
  templateId: string | null;
  // For a new invoice, what it started as (a blank, or a template). Until the
  // content differs from it, nothing has been edited.
  pristine: Invoice | null;
  // The number the editor itself gave the document under each type it has
  // been while open (a new document's, a copy's, a type change's), never one
  // that was typed or came with a reopened document. While the document is
  // still on it, a type change moves it to the new type's series
  // (`changeDocumentType`).
  assignedNumbers: Partial<Record<DocumentType, string>>;
  // The number the document had under each type it has left while open, by
  // a type change or by undoing or redoing one (`onInvoiceChange`), which it
  // gets back when it's changed to that type again.
  leftNumbers: Partial<Record<DocumentType, string>>;
  status: DocumentStatus;
  controller: ReturnType<typeof createSaveController<Invoice>>;
  failure: unknown;
  failureEpisode: number;
  idleVersionTimer: ReturnType<typeof setTimeout> | null;
  lastVersionAt: number;
  // This tab is deleting the invoice, so nothing more is written to it.
  deleting: boolean;
  disposed: boolean;
};

let current: Session | null = null;
let failureEpisodes = 0;
let hydrated = false;
let hydrationPromise: Promise<void> | null = null;
let persistenceRequested = false;
let storageUnavailable = false;

// Session operations run one at a time, so two can never interleave.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<TResult>(operation: () => Promise<TResult>): Promise<TResult> {
  const result = queue.then(operation);

  queue = result.catch(() => {});

  return result;
}

const lockCallbacks = {
  onGranted: () => void enqueue(editorGranted),
  onLetGo: () => enqueue(letEditorGo),
  onTaken: editorTaken
};

function isActive(session: Session) {
  return session === current && !session.disposed;
}

function liveContent(): Invoice {
  return selectInvoiceData(useInvoiceStore.getState());
}

function displayName(session: Session, content: Invoice = liveContent()) {
  return session.nameSource === "user"
    ? session.name
    : deriveInvoiceName(content);
}

export function failureMessage(failure: unknown): string {
  if (isStorageFullError(failure)) {
    return `Browser storage is full, so your latest changes aren't saved. They're kept in this tab while ${APP_NAME} tries again.`;
  }

  return `Your latest changes couldn't be saved. They're kept in this tab while ${APP_NAME} tries again.`;
}

function publish(session: Session) {
  if (session !== current) return;

  useDocumentStore.setState({
    documentId: session.id,
    isRecord: session.isRecord,
    documentName: session.name,
    nameSource: session.nameSource,
    status: session.status,
    saveFailure: session.failure
      ? {
          message: failureMessage(session.failure),
          storageFull: isStorageFullError(session.failure),
          episode: session.failureEpisode
        }
      : null
  });
  setInvoiceHistoryEnabled(
    session.status === "editing" || session.status === "unavailable"
  );
}

function readStorage(
  area: "sessionStorage" | "localStorage",
  key: string
): string | null {
  try {
    return typeof window === "undefined" ? null : window[area].getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(
  area: "sessionStorage" | "localStorage",
  key: string,
  value: string
) {
  try {
    if (typeof window !== "undefined") window[area].setItem(key, value);
  } catch {
    // Storage full or blocked: nothing depends on it landing.
  }
}

// Whether the content has anything in it worth keeping.
function hasEdits(session: Session, content: Invoice) {
  return session.pristine
    ? !isEqual(content, session.pristine)
    : !isBlankInvoice(content);
}

async function keepVersion(
  session: Session,
  content: Invoice,
  reason: InvoiceVersionReason
): Promise<void> {
  if (!session.isRecord) return;

  const added = await addInvoiceVersion({
    invoiceId: session.id,
    name: displayName(session, content),
    invoiceData: structuredClone(content),
    reason
  });

  if (added) session.lastVersionAt = Date.now();
}

function keepVersionQuietly(
  session: Session,
  content: Invoice,
  reason: InvoiceVersionReason
) {
  keepVersion(session, content, reason).catch((error: unknown) =>
    console.error("[EditorSession] Failed to keep a version", error)
  );
}

// Asks the browser to keep the app's storage once an invoice exists, then
// suggests a backup when one is due (see getBackupReminder).
async function requestPersistentStorage() {
  if (persistenceRequested) return;

  persistenceRequested = true;

  if (typeof navigator === "undefined" || !("storage" in navigator)) return;

  const kept = await keepStorage();
  const documentCount = await countInvoices().catch(() => 0);
  const reminder = getBackupReminder({
    now: new Date(),
    lastBackup: readLastBackup(),
    lastReminder: readStoredDate(BACKUP_REMINDER_KEY),
    documentCount,
    storageMayBeCleared: kept === false && navigator.vendor.startsWith("Apple")
  });

  if (reminder) useDocumentStore.setState({ backupReminder: reminder });
}

// Whether the browser agreed to keep the app's storage; null when it can't
// say. Safari is the one that clears storage on its own.
async function keepStorage(): Promise<boolean | null> {
  try {
    if (await navigator.storage.persisted()) return true;

    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

function dismissCopyReview() {
  useDocumentStore.setState({ copyReview: null });
}

// The backup suggestion was dismissed or acted on: it stays away for a month.
function dismissBackupReminder() {
  writeStoredDate(BACKUP_REMINDER_KEY);
  useDocumentStore.setState({ backupReminder: null });
}

// Adds a new invoice to the library, and counts it.
async function joinLibrary(
  session: Session,
  content: Invoice,
  { name, nameSource }: { name: string; nameSource: InvoiceNameSource }
) {
  const now = new Date();

  await createInvoice({
    id: session.id,
    name,
    nameSource,
    invoiceData: content,
    templateId: session.templateId,
    rev: 1,
    createdAt: now,
    updatedAt: now
  });
  session.isRecord = true;
  publish(session);
  void setLastOpenedInvoiceId(session.id);
  void requestPersistentStorage();
  trackInvoice("invoice_saved", content);
}

// The one write path: creates the invoice on its first real edit, then
// updates its content. A tab without the editor writes nothing, so its edits
// stay unwritten until it gets the editor back.
async function writeContent(session: Session, content: Invoice): Promise<void> {
  if (session.deleting) return;

  if (session.status !== "editing") {
    throw session.failure ?? new Error("This tab doesn't have the editor.");
  }

  if (!session.isRecord) {
    if (!hasEdits(session, content)) return;

    await joinLibrary(session, content, {
      name: displayName(session, content),
      nameSource: session.nameSource
    });

    return;
  }

  const outcome = await updateInvoiceContent({
    id: session.id,
    invoiceData: content
  });

  if (outcome === "missing" && !isBeingDeleted(session)) markDeleted(session);
}

// Read through a call, since an await may have changed it.
function isBeingDeleted(session: Session) {
  return session.deleting;
}

function isEditing(session: Session) {
  return session.status === "editing";
}

function markDeleted(session: Session) {
  session.status = "deleted";
  session.controller.stop();
  clearInvoiceHistory();
  publish(session);
}

function clearIdleVersion(session: Session) {
  if (session.idleVersionTimer) clearTimeout(session.idleVersionTimer);

  session.idleVersionTimer = null;
}

function dispose(session: Session) {
  clearIdleVersion(session);
  session.disposed = true;
  session.controller.stop();
}

function createSession({
  id,
  isRecord,
  name,
  nameSource,
  templateId,
  pristine,
  assignedNumbers = {}
}: {
  id: string;
  isRecord: boolean;
  name: string;
  nameSource: InvoiceNameSource;
  templateId: string | null;
  pristine: Invoice | null;
  assignedNumbers?: Session["assignedNumbers"];
}): Session {
  const session: Session = {
    id,
    isRecord,
    name,
    nameSource,
    templateId,
    pristine,
    assignedNumbers,
    leftNumbers: {},
    status: storageUnavailable ? "unavailable" : "editing",
    failure: null,
    failureEpisode: 0,
    idleVersionTimer: null,
    lastVersionAt: 0,
    deleting: false,
    disposed: false,
    controller: createSaveController<Invoice>({
      write: latest => writeContent(session, latest),
      onChange: ({ failure }) => {
        if (failure && !session.failure) {
          session.failureEpisode = ++failureEpisodes;
        }

        session.failure = failure;
        publish(session);
      }
    })
  };

  return session;
}

function sessionFromDocument(
  document: InvoiceDocument,
  assignedNumbers?: Session["assignedNumbers"]
): Session {
  return createSession({
    id: document.id,
    isRecord: true,
    name: document.name,
    nameSource: document.nameSource,
    templateId: document.templateId,
    pristine: null,
    assignedNumbers
  });
}

function newSession(
  content: Invoice,
  {
    templateId = null,
    pristine = true
  }: { templateId?: string | null; pristine?: boolean } = {}
): Session {
  return createSession({
    id: crypto.randomUUID(),
    isRecord: false,
    name: "",
    nameSource: "auto",
    templateId,
    pristine: pristine ? content : null,
    // A new document's number is one it was given; what a deleted document
    // showed keeps the number it had.
    assignedNumbers: pristine ? { [content.documentType]: content.number } : {}
  });
}

function setContent(content: Invoice) {
  runWithOrigin("load", () => {
    useInvoiceStore
      .getState()
      .setInvoice(ensureRowIds(structuredClone(content)));
  });
  clearInvoiceHistory();
}

// Puts a session's content in the editor and makes it the open invoice. A
// load whose read failed leaves the tab pointing at the invoice it couldn't
// read, so a later reload opens it again.
function show(session: Session, content: Invoice, keepPointer = false) {
  current = session;
  setContent(content);

  if (session.pristine) session.pristine = liveContent();
  if (!keepPointer)
    writeStorage("sessionStorage", OPEN_INVOICE_KEY, session.id);

  publish(session);
}

function switchTo(session: Session, content: Invoice) {
  show(session, content);

  if (session.isRecord && session.status === "editing") {
    void setLastOpenedInvoiceId(session.id);
    keepVersionQuietly(session, liveContent(), "opened");
    void requestPersistentStorage();
  }
}

// Leaves the open invoice: writes what's pending, and deletes it when it has
// an automatic name and was edited back to blank. Resolves false when it
// can't be left, in which case it stays open.
async function leaveCurrent(): Promise<boolean> {
  const session = current;

  if (!session || session.status === "elsewhere") return false;

  const wasEditing = session.status === "editing";
  const saved = !wasEditing || (await session.controller.flush());

  if (session.status === "reloadRequired") {
    toast.error("Reload the page to open another invoice", {
      description: `${APP_NAME} was updated in another tab.`
    });

    return false;
  }

  // Nothing here can be written, so moving on would lose this invoice.
  if (session.status === "unavailable" && hasEdits(session, liveContent())) {
    toast.error("This invoice can't be saved in this browser", {
      description: "Download a backup to keep it before starting another."
    });

    return false;
  }

  if (wasEditing && !saved) {
    toast.error("This invoice couldn't be saved, so it stays open", {
      description: "Try again, or download a backup to keep a copy."
    });

    return false;
  }

  if (wasEditing) await deleteIfBlank(session);

  dispose(session);

  return true;
}

// Deletes the open invoice when it has an automatic name and was edited back
// to blank. Resolves whether it did.
async function deleteIfBlank(session: Session): Promise<boolean> {
  if (!session.isRecord || session.nameSource !== "auto") return false;
  if (hasEdits(session, liveContent())) return false;

  session.deleting = true;

  try {
    await deleteInvoices([session.id]);

    return true;
  } catch (error) {
    console.error("[EditorSession] Failed to delete a blank invoice", error);

    return false;
  } finally {
    session.deleting = false;
  }
}

function openInvoice(documentId: string): Promise<void> {
  return enqueue(async () => {
    if (current?.id === documentId && !current.disposed) return;

    const document = await getInvoice(documentId);

    if (!document) throw new DocumentNotFoundError();
    if (!(await leaveCurrent())) return;

    // Read again: the invoice may have changed while this one was saved. The
    // open one is already left, so a read that fails here falls back to the
    // first rather than leaving the editor on an invoice that saves nothing.
    const latest =
      (await getInvoice(documentId).catch(() => undefined)) ?? document;

    switchTo(sessionFromDocument(latest), latest.invoiceData);
  });
}

// The numbers a new number must follow: every library document's, and the
// open document's while it's new and not in the library yet, since it joins
// on its first edit with the number it has.
function numberedLibrary(
  library: InvoiceDocument[],
  { withOpen = true }: { withOpen?: boolean } = {}
) {
  const numbered = library.map(document => ({
    number: document.invoiceData.number,
    documentType: document.invoiceData.documentType,
    createdAt: document.createdAt
  }));
  const session = current;

  if (!withOpen || !session || session.disposed || session.isRecord) {
    return numbered;
  }

  const open = liveContent();

  return [
    ...numbered,
    {
      number: open.number,
      documentType: open.documentType,
      createdAt: new Date()
    }
  ];
}

// A new document's number, after the ones the library has
// (`numberNewDocument`). Read once the open invoice has been left, so its
// number counts and a blank deleted on the way out doesn't. Where the library
// can't be read, the number stays as it is.
async function withNewNumber(
  content: Invoice,
  isFromTemplate = false
): Promise<Invoice> {
  if (storageUnavailable) return content;

  try {
    const library = await getAllInvoices();

    return numberNewDocument({
      invoice: content,
      isFromTemplate,
      library: numberedLibrary(library)
    });
  } catch (error) {
    console.error("[EditorSession] Failed to number a new invoice", error);

    return content;
  }
}

// Whether a type change may take the number along to the new type's series:
// one the editor gave the document and nobody has typed over, or one still
// in its type's sample series ("INV-0007" on an invoice), which a stored
// document's can be told by. A number given another shape was typed, so it
// stays.
function isMovableNumber(
  session: Session,
  { number, documentType }: { number: string; documentType: DocumentType }
) {
  return (
    session.assignedNumbers[documentType] === number ||
    isInSampleSeries(number, documentType)
  );
}

// Changes the open document's type, and its number with it where the number
// isn't one of the user's own (`isMovableNumber`): it moves to the next of
// the new type, as a new document of that type would take, so INV-0001 made
// a quote is QUO-0001 and never "Quote No. INV-0001". Changed back, the
// document has the number it had under that type before, unless another
// document has taken it since. Queued like every action, so two changes in
// a row each start from what the one before left.
function changeDocumentType(documentType: DocumentType): Promise<void> {
  return enqueue(async () => {
    const session = current;
    const before = useInvoiceStore.getState();

    if (!session || before.documentType === documentType) {
      before.setDocumentType(documentType, before.number);

      return;
    }

    const earlier = session.leftNumbers[documentType];
    const isMovable =
      isMovableNumber(session, before) ||
      (earlier !== undefined &&
        isMovableNumber(session, { number: earlier, documentType }));
    // Read for the number to take next, and for the earlier one, which may
    // have been taken since.
    const library =
      (isMovable || earlier !== undefined) && !storageUnavailable
        ? await getAllInvoices().catch(() => null)
        : null;

    // Another document opened while the library was read keeps its own type.
    if (current !== session) return;

    const state = useInvoiceStore.getState();

    // Changed while the library was read: the type still changes, and the
    // number stays as it is now, since what was worked out was for the old
    // one.
    if (
      state.number !== before.number ||
      state.documentType !== before.documentType
    ) {
      state.setDocumentType(documentType, state.number);

      return;
    }

    const others = numberedLibrary(
      (library ?? []).filter(document => document.id !== session.id),
      { withOpen: false }
    );
    const isEarlierFree =
      earlier !== undefined &&
      !others.some(
        other =>
          other.documentType === documentType &&
          isSameNumber(other.number, earlier)
      );
    const number =
      earlier !== undefined && isEarlierFree
        ? earlier
        : isMovable
          ? nextNumberOfType({ documentType, library: others })
          : state.number;

    if (isMovable) session.assignedNumbers[documentType] = number;

    state.setDocumentType(documentType, number);
  });
}

// Starts something new in place of the open invoice, once it's been left.
async function replaceCurrent(
  create: () => { content: Invoice; templateId?: string | null }
) {
  if (!(await leaveCurrent())) return;

  const { content: created, templateId = null } = create();
  const content = await withNewNumber(created, templateId !== null);

  switchTo(newSession(content, { templateId }), content);
}

function startNew(
  create: () => { content: Invoice; templateId?: string | null }
): Promise<void> {
  return enqueue(() => replaceCurrent(create));
}

// Starts a new, blank document of the type given. It joins the library on
// its first edit.
function newDocument(documentType: DocumentType): Promise<void> {
  return startNew(() => ({ content: createBlankDocument(documentType) }));
}

function newInvoice(): Promise<void> {
  return newDocument("invoice");
}

// Starts a new invoice from a template, dated today (prepareTemplateInvoice).
// Like a blank, it joins the library once it's edited.
function applyTemplate(template: InvoiceTemplate): Promise<void> {
  return startNew(() => ({
    content: prepareTemplateInvoice(
      ensureRowIds(structuredClone(template.templateData)),
      new Date()
    ),
    templateId: template.id
  }));
}

// Starts what a site template page offers, leaving the open one in the
// library.
function startSiteTemplate(id: SiteTemplateId): Promise<void> {
  return startNew(() => ({ content: createSiteTemplateInvoice(id) }));
}

// "Name copy", or "Name copy 2" and so on when that's taken.
function nextCopyName(name: string, takenNames: string[]) {
  const taken = new Set(takenNames.map(takenName => takenName.toLowerCase()));
  let candidate = `${name} copy`;

  for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
    candidate = `${name} copy ${i}`;
  }

  return candidate;
}

// Copies a library invoice as the next one of `documentType`
// (utils/invoice-copy.ts). A copy of an invoice with an automatic name keeps
// an automatic name; a named one becomes "Name copy".
async function copyInvoice(
  document: InvoiceDocument,
  documentType: DocumentType
): Promise<InvoiceDocument> {
  const now = new Date();
  const library = await getAllInvoices();
  const invoiceData = prepareInvoiceCopy({
    invoice: ensureRowIds(structuredClone(document.invoiceData)),
    documentType,
    library: numberedLibrary(library),
    today: now
  });
  const copy: InvoiceDocument = {
    id: crypto.randomUUID(),
    name:
      document.nameSource === "user"
        ? nextCopyName(
            document.name,
            library.map(invoice => invoice.name)
          )
        : deriveInvoiceName(invoiceData),
    nameSource: document.nameSource,
    invoiceData,
    templateId: document.templateId,
    rev: 1,
    createdAt: now,
    updatedAt: now
  };

  await createInvoice(copy);
  trackInvoice("invoice_saved", copy.invoiceData);

  return copy;
}

// Duplicates a library invoice, as `documentType` or else as its own type.
// The open one is written first, so its edits still in the save delay come
// along, and a copy's number counts it.
function duplicateInvoice(
  document: InvoiceDocument,
  documentType?: DocumentType
): Promise<InvoiceDocument> {
  return enqueue(async () => {
    const session = current;

    if (session?.status === "editing") {
      const saved = await session.controller.flush();

      if (!saved && session.id === document.id) {
        throw new Error(
          "This invoice couldn't be saved, so it can't be duplicated yet."
        );
      }
    }

    const stored =
      session?.id === document.id
        ? ((await getInvoice(document.id)) ?? document)
        : document;

    return copyInvoice(stored, documentType ?? stored.invoiceData.documentType);
  });
}

// Duplicates the open invoice and opens the copy, which starts with its own
// undo history.
function duplicateCurrent(
  documentType?: DocumentType
): Promise<InvoiceDocument | null> {
  return enqueue(async () => {
    const session = current;

    if (!session || session.status !== "editing") return null;

    if (!(await session.controller.flush())) {
      toast.error(
        "This invoice couldn't be saved, so it can't be duplicated yet"
      );

      return null;
    }

    if (!session.isRecord) return null;

    const document = await getInvoice(session.id);

    if (!document) return null;

    const copy = await copyInvoice(
      document,
      documentType ?? document.invoiceData.documentType
    );

    if (!(await leaveCurrent())) return copy;

    const { number, documentType: copyType } = copy.invoiceData;

    // The copy's number is one the editor gave it, unless it had no digits
    // to move on and kept the original's.
    switchTo(
      sessionFromDocument(
        copy,
        number === document.invoiceData.number ? {} : { [copyType]: number }
      ),
      copy.invoiceData
    );
    useDocumentStore.setState({
      copyReview: {
        documentId: copy.id,
        message: describeCopy({
          original: document.invoiceData.number.trim() || document.name,
          copy: copy.invoiceData,
          originalType: document.invoiceData.documentType
        })
      }
    });

    return copy;
  });
}

// Names the open invoice. One that isn't in the library yet joins it under
// that name.
function renameCurrent(name: string): Promise<void> {
  return enqueue(async () => {
    const session = current;
    const trimmed = name.trim();

    if (!session || !trimmed) return;

    if (session.status === "editing") {
      await session.controller.flush();

      if (session.isRecord) {
        await renameInvoice(session.id, trimmed);
      } else {
        await joinLibrary(session, liveContent(), {
          name: trimmed,
          nameSource: "user"
        });
      }
    } else if (session.status !== "unavailable") {
      throw new Error("This invoice can't be renamed in this tab.");
    }

    session.name = trimmed;
    session.nameSource = "user";
    publish(session);
  });
}

// Deletes invoices from the library, or everything this browser stores.
// Deleting the open one starts a new blank invoice in its place; its pending
// edits are written first, so no write lands after the delete.
function deleteAndStartBlank(
  includesOpen: (session: Session) => boolean,
  remove: () => Promise<void>
): Promise<void> {
  return enqueue(async () => {
    const session = current;

    if (session?.status === "elsewhere") {
      throw new Error(`${APP_NAME} is open in another tab.`);
    }

    const open = session && includesOpen(session) ? session : null;

    if (open) {
      if (open.status === "editing") await open.controller.flush();

      open.deleting = true;
    }

    try {
      await remove();
    } catch (error) {
      if (open) open.deleting = false;

      throw error;
    }

    if (!open) return;

    dispose(open);

    const blank = await withNewNumber(createBlankInvoice());

    switchTo(newSession(blank), blank);
  });
}

function deleteFromLibrary(ids: string[]): Promise<void> {
  return deleteAndStartBlank(
    session => ids.includes(session.id),
    () => deleteInvoices(ids)
  );
}

function deleteEverything(): Promise<void> {
  return deleteAndStartBlank(() => true, deleteAllData);
}

// Keeps what a deleted invoice shows as a new invoice.
function keepDeletedCopy(): Promise<void> {
  return enqueue(() => {
    const session = current;

    if (!session || session.status !== "deleted") return Promise.resolve();

    const content = liveContent();

    dispose(session);

    const copy = newSession(content, { pristine: false });

    if (session.nameSource === "user") {
      copy.name = session.name;
      copy.nameSource = "user";
    }

    switchTo(copy, content);
    copy.controller.schedule(liveContent());

    return Promise.resolve();
  });
}

// ⌘S: writes everything now. Resolves whether it all landed.
async function flushNow(): Promise<boolean> {
  const session = current;

  if (!session || session.status !== "editing") return true;

  return session.controller.flush();
}

function retrySave(): Promise<boolean> {
  return current ? current.controller.retry() : Promise.resolve(true);
}

// Puts a version back. The invoice as it is now is kept as a version first,
// and the restore is one undo step.
function restoreVersion(version: InvoiceVersion): Promise<void> {
  return enqueue(async () => {
    const session = current;

    if (
      !session ||
      session.status !== "editing" ||
      session.id !== version.invoiceId
    ) {
      return;
    }

    await keepVersion(session, liveContent(), "beforeRestore");
    recordHistoryAction("Restore version", "page", () => {
      useInvoiceStore
        .getState()
        .setInvoice(ensureRowIds(structuredClone(version.invoiceData)));
    });
  });
}

// Saves a file with everything in this browser plus the open invoice as it
// is in memory, which may be ahead of storage. A new one nobody has edited
// isn't in the library, so it isn't in the backup either.
async function downloadBackup(): Promise<void> {
  const session = current;

  await downloadBackupFile(
    session && !isUntouchedBlank(session)
      ? {
          id: session.id,
          name: displayName(session),
          nameSource: session.nameSource,
          templateId: session.templateId,
          invoiceData: liveContent()
        }
      : null
  );
}

// A new invoice nobody has edited yet, so not in the library either.
function isUntouchedBlank(session: Session) {
  return (
    !session.isRecord &&
    session.pristine !== null &&
    isEqual(liveContent(), session.pristine)
  );
}

// Sets the font on a new invoice nobody has edited yet. It isn't an edit: the
// invoice still starts from that font.
function applyStartingFont(font: InvoiceFont): void {
  const session = current;

  if (!session || !isUntouchedBlank(session)) return;
  if (liveContent().theme.font === font) return;

  runWithOrigin("load", () => {
    useInvoiceStore.getState().setTheme(theme => ({ ...theme, font }));
  });
  session.pristine = liveContent();
}

// A blank invoice, whatever font an earlier link gave it.
function isBlankInAnyFont(invoice: Invoice) {
  return isBlankInvoice({
    ...invoice,
    theme: { ...invoice.theme, font: invoiceDefault.theme.font }
  });
}

// Starts a new invoice in a font, leaving the open one in the library. An
// untouched blank invoice takes the font instead, so following a link twice
// never leaves a spare blank behind.
function startInFont(font: InvoiceFont): Promise<void> {
  return enqueue(async () => {
    if (
      current &&
      !current.disposed &&
      current.templateId === null &&
      liveContent().documentType === "invoice" &&
      isBlankInAnyFont(liveContent()) &&
      isUntouchedBlank(current)
    ) {
      applyStartingFont(font);

      return;
    }

    await replaceCurrent(() => {
      const content = createBlankInvoice();

      content.theme.font = font;

      return { content };
    });
  });
}

function scheduleIdleVersion(session: Session) {
  clearIdleVersion(session);
  session.idleVersionTimer = setTimeout(() => {
    session.idleVersionTimer = null;

    if (!isActive(session) || !isEditing(session)) return;
    if (session.deleting) return;
    if (Date.now() - session.lastVersionAt < VERSION_MIN_INTERVAL_MS) return;

    keepVersionQuietly(session, liveContent(), "idle");
  }, VERSION_IDLE_MS);
}

function onInvoiceChange(state: InvoiceStore, previous: InvoiceStore) {
  const session = current;

  if (!session || session.disposed || getChangeOrigin() === "load") return;

  // The number the document leaves a type with, whether the type was changed,
  // or a change of type undone or redone: undoing back past what was typed
  // under a type leaves it with the number from before the typing.
  if (state.documentType !== previous.documentType) {
    session.leftNumbers[previous.documentType] = previous.number;
  }

  if (session.status !== "editing") return;
  if (INVOICE_DATA_KEYS.every(key => state[key] === previous[key])) return;

  const content = selectInvoiceData(state);
  const previousContent = selectInvoiceData(previous);

  if (session.isRecord && isLargeRemoval(previousContent, content)) {
    keepVersionQuietly(session, previousContent, "beforeRemoval");
  }

  session.controller.schedule(content);
  scheduleIdleVersion(session);
}

// Hiding the page writes what's pending at once.
function onPageHidden() {
  if (current?.status === "editing") void current.controller.flush();
}

function onVisibilityChange() {
  if (document.visibilityState === "hidden") onPageHidden();
}

// The browser asks before closing the page while an edit is unwritten or
// failing, and while storage is unavailable and the invoice has edits.
function onBeforeUnload(event: BeforeUnloadEvent) {
  const session = current;

  if (!session) return;

  const unwritten =
    session.controller.isPending() ||
    session.controller.hasFailed() ||
    (session.status === "unavailable" && hasEdits(session, liveContent()));

  if (!unwritten) return;

  onPageHidden();
  event.preventDefault();
  // Older browsers need returnValue set to ask.
  event.returnValue = "";
}

// Another tab upgraded the database, so nothing more can be written here
// until a reload. Edits still unwritten stay as a failed write.
function onUpgradeElsewhere() {
  storageUnavailable = true;

  if (!current) return;

  current.status = "reloadRequired";
  publish(current);
}

function startListeners() {
  if (typeof window === "undefined") return;

  window.addEventListener("pagehide", onPageHidden);
  window.addEventListener("beforeunload", onBeforeUnload);
  document.addEventListener("visibilitychange", onVisibilityChange);
}

// This tab doesn't have the editor: show "open in another tab".
function goElsewhere() {
  const session = current;

  if (!session) {
    useDocumentStore.setState({ status: "elsewhere" });

    return;
  }

  if (session.status === "reloadRequired") return;

  session.status = "elsewhere";
  clearIdleVersion(session);
  clearInvoiceHistory();
  publish(session);
}

// Another tab asked for the editor: write what's pending, then let go. A
// write that fails doesn't hold the other tab up; its edits stay here.
async function letEditorGo() {
  if (current?.status === "editing") await current.controller.flush();

  goElsewhere();
}

// Another tab took the editor without asking, so it may already be writing:
// this tab stops writing at once, without the write letEditorGo makes, which
// would land over the other tab's. Its unwritten edits stay in memory, as a
// failed write's do. An operation under way may have opened another invoice
// by the time it ends, so the queue's next step checks again.
function editorTaken() {
  goElsewhere();
  void enqueue(() => {
    if (!holdsEditor()) goElsewhere();

    return Promise.resolve();
  });
}

// This tab has the editor (again). It writes the edits it couldn't, or
// otherwise reads the invoice afresh, since another tab may have written it.
async function editorGranted() {
  const session = current;

  if (!session) {
    await load();

    return;
  }

  if (session.disposed || session.status === "deleted") return;
  if (session.status === "reloadRequired") return;

  session.status = storageUnavailable ? "unavailable" : "editing";
  publish(session);

  if (session.status === "unavailable") return;

  if (session.controller.isPending() || session.controller.hasFailed()) {
    void session.controller.retry();

    return;
  }

  if (!session.isRecord) {
    await renumberUntouched(session);

    return;
  }

  try {
    const document = await getInvoice(session.id);

    if (!isActive(session) || !isEditing(session)) return;

    if (!document) {
      markDeleted(session);

      return;
    }

    session.name = document.name;
    session.nameSource = document.nameSource;

    if (!isEqual(liveContent(), document.invoiceData)) {
      setContent(document.invoiceData);
    }

    publish(session);
  } catch (error) {
    console.error("[EditorSession] Failed to read the invoice", error);
  }
}

// A new document not in the library yet joins it with the number it was
// given, so one left untouched while another tab had the editor takes its
// number afresh: that tab may have given the same number to one of its own.
async function renumberUntouched(session: Session) {
  if (storageUnavailable) return;

  try {
    const library = await getAllInvoices();

    if (!isActive(session) || !isEditing(session) || session.isRecord) return;

    const content = liveContent();

    if (hasEdits(session, content)) return;

    const renumbered = numberNewDocument({
      invoice: content,
      isFromTemplate: session.templateId !== null,
      library: numberedLibrary(library, { withOpen: false })
    });

    if (renumbered.number === content.number) return;

    setContent(renumbered);
    session.assignedNumbers[renumbered.documentType] = renumbered.number;

    if (session.pristine) session.pristine = liveContent();
  } catch (error) {
    console.error("[EditorSession] Failed to renumber a new invoice", error);
  }
}

// The library gained documents the session didn't make (an import): the open
// document, when it's a new one nobody has touched, takes its number afresh,
// since one of them may have the number it was given.
function renumberNewDocument(): Promise<void> {
  return enqueue(async () => {
    if (current) await renumberUntouched(current);
  });
}

// Opens the database, sweeps the logos nothing references (nothing in memory
// can point at one yet), then opens the invoice this tab had open, or the last
// one opened, or else a blank.
async function load() {
  try {
    await openDatabase();
  } catch (error) {
    console.error("[EditorSession] Storage is unavailable", error);
    storageUnavailable = true;
  }

  let document: InvoiceDocument | undefined;
  let readFailed = storageUnavailable;

  if (!storageUnavailable) {
    await cleanupOrphanedImages();

    try {
      const openId =
        readStorage("sessionStorage", OPEN_INVOICE_KEY) ??
        (await getLastOpenedInvoiceId());

      document = openId ? await getInvoice(openId) : undefined;
    } catch (error) {
      console.error("[EditorSession] Failed to open the last invoice", error);
      readFailed = true;
    }
  }

  const content =
    document?.invoiceData ?? (await withNewNumber(createBlankInvoice()));
  const session = document
    ? sessionFromDocument(document)
    : newSession(content);

  show(session, content, readFailed);
  useInvoiceStore.subscribe(onInvoiceChange);
  startInvoiceHistory();

  if (!storageUnavailable) onDatabaseUpgradeElsewhere(onUpgradeElsewhere);

  if (document && session.status === "editing") {
    keepVersionQuietly(session, liveContent(), "opened");
    void requestPersistentStorage();
  }
}

// Takes the editor, then opens the database. A tab that doesn't get the
// editor opens nothing, and waits in line for it.
async function runHydration(): Promise<void> {
  startListeners();

  if (await claimEditor(lockCallbacks)) {
    await load();
  } else {
    goElsewhere();
  }

  hydrated = true;
}

export function hydrateDocument(): Promise<void> {
  hydrationPromise ??= enqueue(runHydration);

  return hydrationPromise;
}

// Whether hydration has already completed. Lets the provider seed its gate
// state synchronously on remount.
export function isDocumentHydrated(): boolean {
  return hydrated;
}

// The editor mounted: take the editor, or wait in line for it.
export function attachEditor(): Promise<void> {
  return enqueue(async () => {
    if (holdsEditor()) return;

    if (await claimEditor(lockCallbacks)) {
      await editorGranted();
    } else {
      goElsewhere();
    }
  });
}

// The editor unmounted: write what's pending, drop an invoice edited back to
// blank, and let another tab have the editor.
export function detachEditor(): Promise<void> {
  return enqueue(async () => {
    const session = current;

    if (session && !session.disposed && session.status === "editing") {
      await session.controller.flush();

      if (await deleteIfBlank(session)) session.isRecord = false;

      clearIdleVersion(session);
    }

    releaseEditor();

    // Without the lock, a failed write's retries would write over the tab that
    // takes the editor next, so they wait until this tab has it back.
    if (session?.status === "editing" && !holdsEditor()) {
      session.status = "elsewhere";
    }
  });
}

export const documentActions = {
  openInvoice,
  newInvoice,
  newDocument,
  applyTemplate,
  duplicateInvoice,
  duplicateCurrent,
  renameCurrent,
  changeDocumentType,
  renumberNewDocument,
  deleteFromLibrary,
  deleteEverything,
  keepDeletedCopy,
  flushNow,
  retrySave,
  restoreVersion,
  downloadBackup,
  dismissBackupReminder,
  dismissCopyReview,
  applyStartingFont,
  startInFont,
  startSiteTemplate
} as const;
