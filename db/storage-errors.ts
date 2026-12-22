interface ErrorWithOptionalFields {
  name?: unknown;
  message?: unknown;
}

function getErrorName(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;

  const { name } = error as ErrorWithOptionalFields;

  return typeof name === "string" && name.length > 0 ? name : null;
}

export function getErrorMessage(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;

  const { message } = error as ErrorWithOptionalFields;

  return typeof message === "string" && message.length > 0 ? message : null;
}

export function isUpgradeError(error: unknown): boolean {
  const name = getErrorName(error);

  if (!name) return false;

  return (
    name === "UpgradeError" || name === "VersionError" || name === "SchemaError"
  );
}

export function getFriendlyIndexedDbErrorMessage(error: unknown): string {
  const name = getErrorName(error);

  if (name === "MissingAPIError") {
    return "Local storage is not available in this browser. Please use a browser that supports IndexedDB.";
  }

  if (name === "SecurityError") {
    return "Local storage is blocked by your browser settings. Please enable site storage/IndexedDB and try again.";
  }

  if (name === "QuotaExceededError") {
    return "Your browser storage is full. Please free up space (or remove saved templates) and try again.";
  }

  if (name === "InvalidStateError") {
    return "Local storage is temporarily unavailable. If you have this app open in another tab, close it and refresh.";
  }

  const message = getErrorMessage(error);

  if (message) return message;

  return "Unable to access local storage. Please check your browser settings and ensure IndexedDB is enabled.";
}

export function createStorageError(
  error: unknown,
  fallbackMessage: string
): Error {
  return new Error(error instanceof Error ? error.message : fallbackMessage, {
    cause: error
  });
}

// Whether a storage failure, or anything it was caused by, is the browser
// running out of room for this site.
export function isStorageFullError(error: unknown): boolean {
  let current: unknown = error;

  for (let depth = 0; current && depth < 5; depth++) {
    const name = getErrorName(current);

    if (name === "QuotaExceededError") return true;

    current =
      (current as { cause?: unknown; inner?: unknown }).cause ??
      (current as { inner?: unknown }).inner;
  }

  return false;
}
