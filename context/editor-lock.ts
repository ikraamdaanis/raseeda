// The editor lock: one tab has the editor at a time. It holds an app-wide Web
// Lock for as long as the editor is open; any other tab waits in line for it
// and can ask for it with Use here, over a BroadcastChannel. The tab holding
// it gets ready to let go (writing what's pending first) and says so, and the
// tab that asked then takes the lock from it, ahead of any tab that has
// waited longer (`steal`, since the line itself is first come, first served).
// Without the Web Locks API the editor just opens.

const LOCK_NAME = "editor";

const CHANNEL_NAME = "editor";

// A waiting tab asks for the editor.
const USE_HERE_MESSAGE = "use-here";

// The tab with the editor is ready for the one that asked to take it.
const LET_GO_MESSAGE = "let-go";

// How long a tab that let go keeps the lock for the tab that asked. If it
// isn't taken by then (the tab closed, or runs a release from before tabs
// took the lock themselves), the lock goes to the first in line.
const TAKE_TIMEOUT_MS = 1000;

type EditorLockHandlers = {
  // This tab got the editor after waiting for it.
  onGranted: () => void;
  // Another tab asked for the editor: get ready to let go. The lock is
  // handed over once it resolves.
  onLetGo: () => Promise<void>;
};

let handlers: EditorLockHandlers | null = null;
// The lock while this tab has it. `lettingGo` is set once another tab has
// asked for it: the editor is no longer this tab's from then on, though the
// lock is until that tab takes it.
let held: { release: () => void; lettingGo: Promise<void> | null } | null =
  null;
let stopWaiting: AbortController | null = null;
// Whether this tab asked for the editor and hasn't got it yet.
let isAsking = false;
let channel: BroadcastChannel | null = null;

function locksSupported() {
  return typeof navigator !== "undefined" && "locks" in navigator;
}

function openChannel() {
  if (channel || typeof BroadcastChannel === "undefined") return;

  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent) => {
    if (event.data === USE_HERE_MESSAGE) void letGo();
    if (event.data === LET_GO_MESSAGE) take();
  };
}

// Asks for the lock and, if it's given while this tab still `wants` it, holds
// it until it's released or another tab takes it. `onAnswer` hears whether
// this tab has the editor. A tab the lock is taken from gets ready to let go,
// if it hadn't been asked to, and waits in line again.
function requestLock({
  options,
  wants,
  onAnswer
}: {
  options: LockOptions;
  wants: () => boolean;
  onAnswer: (isGranted: boolean) => void;
}): Promise<void> {
  const request: { holding: typeof held } = { holding: null };

  return navigator.locks
    .request(LOCK_NAME, options, lock => {
      if (!lock || !wants()) {
        onAnswer(false);

        return;
      }

      return new Promise<void>(release => {
        request.holding = { release, lettingGo: null };
        held = request.holding;
        isAsking = false;
        onAnswer(true);
      });
    })
    .catch((error: unknown) => {
      const { holding } = request;
      const current = handlers;

      if (!(error instanceof DOMException && error.name === "AbortError")) {
        throw error;
      }

      // This tab stopped waiting, or had already let the lock go.
      if (!holding || held !== holding) return;

      held = null;

      if (!current) return;
      if (!holding.lettingGo) void current.onLetGo().catch(reportNotReady);

      waitInLine();
    });
}

function reportFailure(error: unknown) {
  console.error("[EditorLock] Web Lock failed", error);
}

function reportNotReady(error: unknown) {
  console.error("[EditorLock] Couldn't get ready to let go", error);
}

// Another tab asked for the editor: gets ready, tells it to take the lock,
// and gives the lock to the first in line if it doesn't.
async function letGo() {
  const holding = held;
  const current = handlers;

  if (!holding || !current) return;

  holding.lettingGo ??= current.onLetGo().catch(reportNotReady);

  await holding.lettingGo;

  if (held !== holding) return;

  channel?.postMessage(LET_GO_MESSAGE);
  setTimeout(() => {
    if (held !== holding || !holding.lettingGo) return;

    held = null;
    holding.release();

    if (handlers === current) waitInLine();
  }, TAKE_TIMEOUT_MS);
}

// The tab with the editor is ready: takes the lock from it, if this is the
// tab that asked.
function take() {
  if (!isAsking || !handlers || held) return;

  const current = handlers;

  isAsking = false;
  stopWaiting?.abort();
  stopWaiting = null;
  requestLock({
    options: { steal: true },
    wants: () => handlers === current,
    onAnswer: isGranted => {
      if (isGranted) current.onGranted();
    }
  }).catch(reportFailure);
}

function waitInLine() {
  if (stopWaiting || held) return;

  const abort = new AbortController();

  stopWaiting = abort;
  requestLock({
    options: { signal: abort.signal },
    wants: () => !abort.signal.aborted && handlers !== null,
    onAnswer: isGranted => {
      if (stopWaiting === abort) stopWaiting = null;
      if (isGranted) handlers?.onGranted();
    }
  }).catch((error: unknown) => {
    if (stopWaiting === abort) stopWaiting = null;

    reportFailure(error);
  });
}

// Takes the editor if no other tab has it, and resolves whether it did. When
// another tab has it, this one waits in line, and onGranted runs once it gets
// it.
export function claimEditor(callbacks: EditorLockHandlers): Promise<boolean> {
  handlers = callbacks;

  if (!locksSupported()) return Promise.resolve(true);
  if (holdsEditor()) return Promise.resolve(true);

  openChannel();

  if (stopWaiting || held) return Promise.resolve(false);

  return new Promise(resolve => {
    requestLock({
      options: { ifAvailable: true },
      wants: () => handlers === callbacks,
      onAnswer: isGranted => {
        resolve(isGranted);

        if (!isGranted && handlers === callbacks) waitInLine();
      }
    }).catch((error: unknown) => {
      reportFailure(error);
      resolve(true);
    });
  });
}

// Whether this tab has the editor.
export function holdsEditor(): boolean {
  return !locksSupported() || (held !== null && held.lettingGo === null);
}

// Use here: asks the tab that has the editor to let go of it, so this one
// can take it.
export function askForEditor() {
  isAsking = true;
  channel?.postMessage(USE_HERE_MESSAGE);
}

// The editor closed: lets go of the lock, or stops waiting for it.
export function releaseEditor() {
  handlers = null;
  isAsking = false;
  stopWaiting?.abort();
  stopWaiting = null;
  held?.release();
  held = null;
  channel?.close();
  channel = null;
}
