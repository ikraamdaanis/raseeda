import {
  IconDownload,
  IconExternalLink,
  IconFileTypePdf,
  IconPrinter
} from "@tabler/icons-react";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "~/components/ui/popover";
import { formatCurrencyWithCode } from "~/consts/currencies";
import { useEditorUi } from "~/context/editor-ui-context";
import { useFileActions } from "~/context/file-actions-context";
import {
  useDocumentName,
  useInvoiceDocument
} from "~/context/invoice-document-context";
import { getInvoice } from "~/db";
import { useInvoicePdf } from "~/hooks/use-invoice-pdf";
import {
  useCurrencySlice,
  useInvoiceTotal,
  useMoneyFormat,
  usePaperSize
} from "~/stores/invoice-selectors";
import { readLastBackup } from "~/utils/backup-reminder";
import { toPdfFileName } from "~/utils/save-file";

// Download opens a small summary first, like Framer's Publish: what file you
// get, its total, when it was last saved and when everything was last backed
// up (Export Data is the last button), then the PDF itself. On a phone
// it's a plain icon beside undo and redo, as Canva and Figma's apps do it.
export function DownloadPopover() {
  const { isNarrow } = useEditorUi();
  const [open, setOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [lastBackup, setLastBackup] = useState<Date | null>(null);
  const { pending, downloadPdf, openPdf, printPdf, prefetch } = useInvoicePdf();
  const { exportData } = useFileActions();
  const { libraryDocumentId } = useInvoiceDocument();
  const documentName = useDocumentName();
  const total = useInvoiceTotal();
  const { currencyCode } = useCurrencySlice();
  const money = useMoneyFormat();
  const paperSize = usePaperSize();
  const fileName = toPdfFileName(documentName);

  function handleOpenChange(next: boolean) {
    setOpen(next);

    if (!next) return;

    prefetch();
    setSavedAt(null);
    setLastBackup(readLastBackup());

    if (libraryDocumentId) {
      void getInvoice(libraryDocumentId)
        .then(document => setSavedAt(document?.updatedAt ?? null))
        .catch(() => setSavedAt(null));
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        onPointerEnter={prefetch}
        render={
          isNarrow ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Download"
              className="text-foreground pointer-coarse:size-11"
            />
          ) : (
            <Button
              variant="primary"
              size="sm"
              className="h-8 px-3 pointer-coarse:h-11 pointer-coarse:px-4"
            />
          )
        }
      >
        {isNarrow ? <IconDownload aria-hidden="true" /> : "Download"}
      </PopoverTrigger>
      <PopoverContent
        aria-label="Download"
        align="end"
        className="w-72 gap-3 p-3 max-md:w-[min(20rem,calc(100vw-2rem))] max-md:gap-4 max-md:p-4"
      >
        <div className="flex items-center gap-2.5">
          <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
            <IconFileTypePdf aria-hidden="true" className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="text-foreground truncate font-medium max-md:text-base">
              {fileName}
            </span>
            <span className="text-muted-foreground text-xs max-md:text-sm">
              PDF · {paperSize}
            </span>
          </div>
        </div>
        <dl className="border-border flex flex-col gap-1.5 border-y py-2.5 text-[13px] max-md:gap-2 max-md:py-3 max-md:text-base">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Total</dt>
            <dd className="text-foreground tabular-nums">
              {formatCurrencyWithCode(total, money, currencyCode)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Last saved</dt>
            <dd className="text-foreground">
              {libraryDocumentId
                ? savedAt
                  ? formatDistanceToNow(savedAt, { addSuffix: true })
                  : "…"
                : "Saves once you edit it"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">Last backup</dt>
            <dd className="text-foreground">
              {lastBackup
                ? formatDistanceToNow(lastBackup, { addSuffix: true })
                : "Never"}
            </dd>
          </div>
        </dl>
        <div className="flex flex-col gap-1.5 max-md:gap-2 max-md:*:h-11 max-md:*:text-base">
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => {
              downloadPdf();
              setOpen(false);
            }}
          >
            <IconDownload aria-hidden="true" />
            Download PDF
          </Button>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              openPdf();
              setOpen(false);
            }}
          >
            <IconExternalLink aria-hidden="true" />
            Open in a new tab
          </Button>
          {!isNarrow && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                printPdf();
                setOpen(false);
              }}
            >
              <IconPrinter aria-hidden="true" />
              Print
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              exportData();
              setOpen(false);
            }}
          >
            Export Data
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
