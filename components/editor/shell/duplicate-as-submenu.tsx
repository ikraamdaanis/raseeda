import { IconCopyPlus } from "@tabler/icons-react";
import { startCase } from "lodash-es";
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from "~/components/ui/dropdown-menu";
import { DOCUMENT_TYPE_NAMES } from "~/consts/document-types";
import { DOCUMENT_TYPES } from "~/schema/invoice";
import type { DocumentType } from "~/types";

// Copies a document as each type but its own, in every menu that offers it.
export function DuplicateAsSubmenu({
  documentType,
  disabled = false,
  onDuplicate
}: {
  documentType: DocumentType;
  disabled?: boolean;
  onDuplicate: (documentType: DocumentType) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled}>
        <IconCopyPlus aria-hidden="true" />
        Duplicate As
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-44">
        {DOCUMENT_TYPES.filter(otherType => otherType !== documentType).map(
          otherType => (
            <DropdownMenuItem
              key={otherType}
              onClick={() => onDuplicate(otherType)}
              disabled={disabled}
            >
              {startCase(DOCUMENT_TYPE_NAMES[otherType])}
            </DropdownMenuItem>
          )
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
