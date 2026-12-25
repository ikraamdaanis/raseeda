import { useNavigate, useSearch } from "@tanstack/react-router";
import { upperFirst } from "lodash-es";
import type { ReactNode } from "react";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  useTransition
} from "react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "~/components/dialogs/confirm-delete-dialog";
import { DeleteAllDataDialog } from "~/components/dialogs/delete-all-data-dialog";
import {
  IMPORT_DATA_DIALOG,
  RENAME_INVOICE_DIALOG,
  SAVE_TEMPLATE_MODAL,
  VERSION_HISTORY_DIALOG
} from "~/components/editor/deferred-parts";
import { DOCUMENT_TYPE_NAMES } from "~/consts/document-types";
import { useEditorUi } from "~/context/editor-ui-context";
import {
  DocumentNotFoundError,
  useInvoiceDocument
} from "~/context/invoice-document-context";
import {
  deleteTemplates,
  getAllTemplates,
  renameInvoice,
  renameTemplate
} from "~/db";
import { useDeferredPart } from "~/hooks/use-deferred-part";
import { useDocumentStore } from "~/stores/document-store";
import { selectInvoiceData } from "~/stores/invoice-selectors";
import { useInvoiceStore } from "~/stores/invoice-store";
import type { DocumentType, InvoiceDocument, InvoiceTemplate } from "~/types";
import { exportAllData } from "~/utils/export-data";
import { isBlankInvoice } from "~/utils/invoice-content";
import { hasOpenModal } from "~/utils/open-overlay";
import { hasPrimaryModifier } from "~/utils/shortcut-label";
import { track } from "~/utils/track";

// Everything the editor can do with files: new, open, duplicate, templates,
// version history, import, export and deleting it all. The project menu, the documents panel
// and the command palette all call these, so the dialogs behave the same
// whichever one started the action. Every invoice saves itself, so nothing
// here asks about unsaved changes: switching invoice writes the open one
// first. Whatever uses this re-renders with the provider, every row of the
// documents panel included, so it never subscribes to the invoice: an action
// reads it from the store when it runs.
const FileActionsContext = createContext<{
  pending: boolean;
  newInvoice: () => void;
  // A new quote, receipt and so on: a blank of that type.
  newDocument: (documentType: DocumentType) => void;
  showOpenInvoice: () => void;
  openInvoice: (documentId: string) => void;
  // A copy of the open invoice, as another type when one is given.
  duplicateCurrent: (documentType?: DocumentType) => void;
  showVersionHistory: () => void;
  showOpenTemplate: () => void;
  applyTemplate: (template: InvoiceTemplate) => void;
  saveAsTemplate: () => void;
  exportData: () => void;
  importData: () => void;
  deleteAllData: () => void;
  renameInvoice: (document: InvoiceDocument) => void;
  duplicateInvoice: (
    document: InvoiceDocument,
    documentType?: DocumentType
  ) => void;
  // Asks first, then deletes them all: one row's, or a selection's.
  deleteInvoices: (documents: InvoiceDocument[]) => void;
  renameTemplate: (template: InvoiceTemplate) => void;
  deleteTemplates: (templates: InvoiceTemplate[]) => void;
} | null>(null);

// A saved invoice or template that a row's menu is acting on.
type LibraryTarget =
  | { kind: "invoice"; document: InvoiceDocument }
  | { kind: "template"; template: InvoiceTemplate };

// The saved invoices or templates a delete is asking about.
type DeleteTarget =
  | { kind: "invoice"; documents: InvoiceDocument[] }
  | { kind: "template"; templates: InvoiceTemplate[] };

function targetName(target: LibraryTarget) {
  return target.kind === "invoice"
    ? target.document.name
    : target.template.name;
}

function deleteTargetNames(target: DeleteTarget) {
  return target.kind === "invoice"
    ? target.documents.map(document => document.name)
    : target.templates.map(template => template.name);
}

// What a delete calls what it removes: one document by its type ("this
// quote"), several as documents, and templates as templates.
function deleteTargetSubject(target: DeleteTarget) {
  if (target.kind === "template") return "template";
  if (target.documents.length !== 1) return "document";

  const [onlyDocument] = target.documents;

  return DOCUMENT_TYPE_NAMES[
    onlyDocument.invoiceData.documentType
  ].toLowerCase();
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function FileActionsProvider({ children }: { children: ReactNode }) {
  const {
    currentDocumentId,
    libraryDocumentId,
    isRecord,
    status,
    openInvoice,
    newInvoice,
    newDocument,
    applyTemplate,
    duplicateInvoice,
    duplicateCurrent,
    deleteFromLibrary,
    deleteEverything,
    renameCurrent,
    flushNow,
    dismissBackupReminder
  } = useInvoiceDocument();
  const { open: openRequest } = useSearch({ from: "/create" });
  const navigate = useNavigate();
  const { showLibrary, isNarrow, setPhoneView, showPhoneEditor } =
    useEditorUi();
  const [saveTemplateDialogOpen, setSaveTemplateDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [templates, setTemplates] = useState<InvoiceTemplate[]>([]);
  const [pending, startTransition] = useTransition();
  // The rename and delete dialogs keep their target after closing, so their
  // text doesn't blank out while they fade; opening one replaces it.
  const [renameDialog, setRenameDialog] = useState<{
    target: LibraryTarget | null;
    open: boolean;
  }>({ target: null, open: false });
  const [deleteDialog, setDeleteDialog] = useState<{
    target: DeleteTarget | null;
    open: boolean;
  }>({ target: null, open: false });
  const saveTemplatePart = useDeferredPart(SAVE_TEMPLATE_MODAL, {
    isWanted: saveTemplateDialogOpen,
    onFail: () => setSaveTemplateDialogOpen(false)
  });
  const versionHistoryPart = useDeferredPart(VERSION_HISTORY_DIALOG, {
    isWanted: versionsOpen,
    onFail: () => setVersionsOpen(false)
  });
  const renamePart = useDeferredPart(RENAME_INVOICE_DIALOG, {
    isWanted: renameDialog.open,
    onFail: () => setRenameDialog(prev => ({ ...prev, open: false }))
  });
  const importDataPart = useDeferredPart(IMPORT_DATA_DIALOG, {
    isWanted: importDialogOpen,
    onFail: () => setImportDialogOpen(false)
  });
  const renameTarget = renameDialog.target;
  const deleteTarget = deleteDialog.target;

  // On a phone, starting or opening an invoice lands in the form, ready to
  // edit: from the document list it pushes the editor over the list once the
  // document is open, so it never slides in showing the one before.
  function showEditor() {
    if (!isNarrow) return;

    showPhoneEditor();
    setPhoneView("form");
  }

  // New invoice on a blank invoice nobody has touched goes back to it rather
  // than starting another, so no number is used up.
  function isUntouchedBlankInvoice() {
    const content = selectInvoiceData(useInvoiceStore.getState());

    return (
      !isRecord && content.documentType === "invoice" && isBlankInvoice(content)
    );
  }

  function run(action: () => Promise<unknown>, failure: string) {
    startTransition(async () => {
      try {
        await action();
      } catch (error) {
        toast.error(errorMessage(error, failure));
      }
    });
  }

  function handleOpenInvoice(documentId: string) {
    if (documentId === currentDocumentId) {
      showEditor();

      return;
    }

    run(async () => {
      try {
        await openInvoice(documentId);
        showEditor();
      } catch (error) {
        if (error instanceof DocumentNotFoundError) {
          toast.error("That invoice was deleted");

          return;
        }

        throw error;
      }
    }, "Failed to open invoice");
  }

  // A link to `/create?open=documents` (or the older `?open=invoices`) lands
  // here. The param is cleared so a reload doesn't reopen the list.
  const onOpenRequested = useEffectEvent(() => {
    showLibrary("documents");
    void navigate({
      to: "/create",
      search: previous => ({ ...previous, open: undefined }),
      replace: true
    });
  });

  useEffect(() => {
    if (openRequest === "documents") onOpenRequested();
  }, [openRequest]);

  // ⌘S has nothing to save, since everything already saves itself; it writes
  // whatever is waiting and confirms. A failure shows in the save banner.
  async function handleSaveNow() {
    const { status: currentStatus } = useDocumentStore.getState();

    if (currentStatus !== "editing") return;

    if (await flushNow())
      toast.success("Saved", { id: "save-now", duration: 1500 });
  }

  function handleDuplicateCurrent(documentType?: DocumentType) {
    if (!isRecord || status !== "editing") return;

    showEditor();

    run(async () => {
      const copy = await duplicateCurrent(documentType);

      if (copy) toast.success(`Duplicated as “${copy.name}”`);
    }, "Failed to duplicate invoice");
  }

  // An export is a backup, so the banner suggesting one has been answered.
  function handleExport() {
    run(async () => {
      await exportAllData();
      dismissBackupReminder();
      track("data_exported");
      toast.success("Data exported successfully");
    }, "Failed to export data");
  }

  async function handleDeleteAll() {
    try {
      await deleteEverything();
      setTemplates([]);
      toast.success("All data deleted");
    } catch (error) {
      toast.error(errorMessage(error, "Failed to delete the data"));

      throw error;
    }
  }

  useEffect(() => {
    async function loadTemplates() {
      try {
        setTemplates(await getAllTemplates());
      } catch {
        // The template list stays as it was.
      }
    }
    loadTemplates();
  }, [saveTemplateDialogOpen]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!hasPrimaryModifier(event)) return;

    // Compare case-insensitively: holding Shift reports an uppercase key, so
    // "s" would never match on Cmd+Shift+S without normalising first. Cmd+N is
    // intentionally not bound because Chrome and Safari reserve it for a new
    // browser window and never surface it to the page.
    const key = event.key.toLowerCase();

    if (key !== "o" && key !== "s") return;

    // ⌘S never opens the browser's Save Page, even under a dialog.
    event.preventDefault();

    // A modal dialog owns keyboard focus; file shortcuts stand down under it.
    // A held key repeats; once is enough.
    if (hasOpenModal() || event.repeat) return;

    if (key === "o" && !event.shiftKey) {
      showLibrary("documents");
    } else if (key === "s" && !event.shiftKey) {
      void handleSaveNow();
    } else if (key === "s" && event.shiftKey && !pending) {
      handleDuplicateCurrent();
    }
  });

  useEffect(() => {
    function listener(event: KeyboardEvent) {
      handleKeyDown(event);
    }

    window.addEventListener("keydown", listener);

    return () => window.removeEventListener("keydown", listener);
  }, []);

  // The open invoice is renamed through the editor, which never reads it back
  // from storage; any other is renamed in the library directly.
  async function renameLibraryInvoice(id: string, newName: string) {
    if (id === libraryDocumentId) {
      await renameCurrent(newName);

      return;
    }

    await renameInvoice(id, newName);
  }

  async function handleLibraryRename(newName: string) {
    if (!renameTarget) return;

    if (renameTarget.kind === "invoice") {
      await renameLibraryInvoice(renameTarget.document.id, newName);
      toast.success("Invoice renamed");
    } else {
      await renameTemplate(renameTarget.template.id, newName);
      toast.success("Template renamed");
    }
  }

  async function handleLibraryDelete() {
    if (!deleteTarget) return;

    const count = deleteTargetNames(deleteTarget).length;

    try {
      if (deleteTarget.kind === "invoice") {
        await deleteFromLibrary(
          deleteTarget.documents.map(document => document.id)
        );
        toast.success(
          count === 1
            ? `${upperFirst(deleteTargetSubject(deleteTarget))} deleted`
            : `Deleted ${count} documents`
        );
      } else {
        await deleteTemplates(
          deleteTarget.templates.map(template => template.id)
        );
        toast.success(
          count === 1 ? "Template deleted" : `Deleted ${count} templates`
        );
      }
    } catch (error) {
      toast.error(errorMessage(error, "Failed to delete"));
    }
  }

  function askToDelete(target: DeleteTarget) {
    if (deleteTargetNames(target).length === 0) return;

    setDeleteDialog({ target, open: true });
  }

  function handleDuplicateInvoice(
    document: InvoiceDocument,
    documentType?: DocumentType
  ) {
    run(async () => {
      const copy = await duplicateInvoice(document, documentType);

      toast.success(`Duplicated as “${copy.name}”`);
    }, "Failed to duplicate invoice");
  }

  const value = {
    pending,
    newInvoice: () => {
      if (isUntouchedBlankInvoice()) {
        showEditor();

        return;
      }

      run(async () => {
        await newInvoice();
        showEditor();
      }, "Failed to start a new invoice");
    },
    newDocument: (documentType: DocumentType) => {
      run(async () => {
        await newDocument(documentType);
        showEditor();
      }, `Failed to start a new ${DOCUMENT_TYPE_NAMES[documentType].toLowerCase()}`);
    },
    showOpenInvoice: () => showLibrary("documents"),
    openInvoice: handleOpenInvoice,
    duplicateCurrent: handleDuplicateCurrent,
    showVersionHistory: () => setVersionsOpen(true),
    showOpenTemplate: () => showLibrary("templates"),
    applyTemplate: (template: InvoiceTemplate) => {
      run(async () => {
        await applyTemplate(template);
        showEditor();
      }, "Failed to apply template");
    },
    saveAsTemplate: () => setSaveTemplateDialogOpen(true),
    exportData: handleExport,
    importData: () => setImportDialogOpen(true),
    deleteAllData: () => setDeleteAllOpen(true),
    renameInvoice: (document: InvoiceDocument) =>
      setRenameDialog({ target: { kind: "invoice", document }, open: true }),
    duplicateInvoice: handleDuplicateInvoice,
    deleteInvoices: (documents: InvoiceDocument[]) =>
      askToDelete({ kind: "invoice", documents }),
    renameTemplate: (template: InvoiceTemplate) =>
      setRenameDialog({ target: { kind: "template", template }, open: true }),
    deleteTemplates: (chosen: InvoiceTemplate[]) =>
      askToDelete({ kind: "template", templates: chosen })
  };

  return (
    <FileActionsContext.Provider value={value}>
      {children}
      {saveTemplatePart && (
        <saveTemplatePart.SaveTemplateModal
          open={saveTemplateDialogOpen}
          onOpenChange={setSaveTemplateDialogOpen}
          templates={templates}
        />
      )}
      {versionHistoryPart && (
        <versionHistoryPart.VersionHistoryDialog
          open={versionsOpen}
          onOpenChange={setVersionsOpen}
        />
      )}
      {renamePart && (
        <renamePart.RenameInvoiceDialog
          open={renameDialog.open}
          onOpenChange={open => {
            if (!open) setRenameDialog(prev => ({ ...prev, open: false }));
          }}
          currentName={renameTarget ? targetName(renameTarget) : ""}
          subject={renameTarget?.kind === "template" ? "Template" : "Invoice"}
          onRename={handleLibraryRename}
        />
      )}
      <ConfirmDeleteDialog
        open={deleteDialog.open}
        onOpenChange={open => {
          if (!open) setDeleteDialog(prev => ({ ...prev, open: false }));
        }}
        subject={deleteTarget ? deleteTargetSubject(deleteTarget) : "document"}
        names={deleteTarget ? deleteTargetNames(deleteTarget) : []}
        onConfirm={handleLibraryDelete}
      />
      {importDataPart && (
        <importDataPart.ImportDataDialog
          open={importDialogOpen}
          onOpenChange={setImportDialogOpen}
        />
      )}
      <DeleteAllDataDialog
        open={deleteAllOpen}
        onOpenChange={setDeleteAllOpen}
        onExport={handleExport}
        onConfirm={handleDeleteAll}
      />
    </FileActionsContext.Provider>
  );
}

export function useFileActions() {
  const context = useContext(FileActionsContext);

  if (!context) {
    throw new Error("useFileActions must be used within a FileActionsProvider");
  }

  return context;
}
