import { deferPart } from "~/utils/deferred-part";

// What the editor's first screen doesn't show, each in a file of its own that
// `useDeferredPart` fetches once the editor is idle (issue #257).

export const CALENDAR = deferPart(() => import("~/components/ui/calendar"));

export const COMMAND_PALETTE = deferPart(
  () => import("~/components/editor/shell/command-palette")
);

export const IMPORT_DATA_DIALOG = deferPart(
  () => import("~/components/dialogs/import-data-dialog")
);

// On a phone this is the first screen, so the editor waits for it there.
export const PHONE_FORM = deferPart(
  () => import("~/components/editor/form/phone-form")
);

export const RENAME_INVOICE_DIALOG = deferPart(
  () => import("~/components/dialogs/rename-invoice-dialog")
);

export const SAVE_TEMPLATE_MODAL = deferPart(
  () => import("~/components/dialogs/save-template-modal")
);

export const VERSION_HISTORY_DIALOG = deferPart(
  () => import("~/components/dialogs/version-history-dialog")
);
