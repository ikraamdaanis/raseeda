// The editor lock: one tab has the editor at a time. It holds an app-wide Web
// Lock for as long as the editor is open; any other tab waits in line for it
// and can ask for it with Use here, over a BroadcastChannel. The tab holding
// it gets ready to let go (writing what's pending first) and says so, and the
// tab that asked then takes the lock from it, ahead of any tab that has
// waited longer (`steal`, since the line itself is first come, first served).
// Every ask has its own id and the answer names the ask it's for, so only
// that tab takes the lock, and an ask nobody answered can't take it later.
// Without the Web Locks API the editor just opens.

const LOCK_NAME = "editor";

const CHANNEL_NAME = "editor";

// A waiting tab asks for the editor: `{ type, ask }`, with the ask's id. A
// release from before tabs took the lock themselves sends, and listens for,
// only the word itself, so an ask sends that too, after its own; a tab that
// hears only the word has nobody to name, and lets go to the first in line.
const USE_HERE_MESSAGE = "use-here";

// The tab with the editor is ready for the one that asked to take it:
// `{ type, ask, sentAt }`, naming the last ask it heard.
const LET_GO_MESSAGE = "let-go";

// How long a tab that let go keeps the lock for the tab that asked. If it
// isn't taken by then (the tab closed or froze, or runs a release from
// before tabs took the lock themselves), the lock goes to the first in line,
// and the answer is too old to act on.
const TAKE_TIMEOUT_MS = 1000;

type EditorLockHandlers = {
  // This tab got the editor after waiting for it.
  onGranted: () => void;
  // Another tab asked for the editor: get ready to let go. The lock is
  // handed over once it resolves.
  onLetGo: () => Promise<void>;
  // Another tab took the editor without this one having been asked, so it
  // already has it: stop writing now.
  onTaken: () => void;
};

let handlers: EditorLockHandlers | null = null;
// The lock while this tab has it. `lettingGo` is set once another tab has
// asked for it: the editor is no longer this tab's from then on, though the
// lock is until that tab takes it. `ask` is the last ask heard, the one the
// answer names.
let held: {
  release: () => void;
  lettingGo: Promise<void> | null;
  ask: string | null;
} | null = null;
let stopWaiting: AbortController | null = null;
// The id of this tab's ask for the editor, until it's answered.
let asking: string | null = null;
let channel: BroadcastChannel | null = null;

function locksSupported() {
  return typeof navigator !== "undefined" && "locks" in navigator;
}

function openChannel() {
  if (channel || typeof BroadcastChannel === "undefined") return;

  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = event.data;

    if (message === USE_HERE_MESSAGE) void letGo(null);
    if (typeof message !== "object" || message === null) return;
    if (!("type" in message) || !("ask" in message)) return;
    if (typeof message.ask !== "string") return;
    if (message.type === USE_HERE_MESSAGE) void letGo(message.ask);

    if (
      message.type === LET_GO_MESSAGE &&
      "sentAt" in message &&
      typeof message.sentAt === "number"
    ) {
      take(message.ask, message.sentAt);
    }
  };
}

// Asks for the lock and, if it's given while this tab still `wants` it, holds
// it until it's released or another tab takes it. `onAnswer` hears whether
// this tab has the editor. A tab the lock is taken from waits in line again;
// one that hadn't been asked to let go is told it was taken.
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
        request.holding = { release, lettingGo: null, ask: null };
        held = request.holding;
        asking = null;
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
      if (!holding.lettingGo) current.onTaken();

      waitInLine();
    });
}

function reportFailure(error: unknown) {
  console.error("[EditorLock] Web Lock failed", error);
}

function reportNotReady(error: unknown) {
  console.error("[EditorLock] Couldn't get ready to let go", error);
}

// Another tab asked for the editor: gets ready, tells the last tab that asked
// to take the lock, and gives the lock to the first in line if it doesn't.
async function letGo(ask: string | null) {
  const holding = held;
  const current = handlers;

  if (!holding || !current) return;

  holding.ask = ask ?? holding.ask;

  // Already getting ready, or ready: the one answer names the last ask
  // heard before it's sent.
  if (holding.lettingGo) return;

  holding.lettingGo = current.onLetGo().catch(reportNotReady);

  await holding.lettingGo;

  if (held !== holding) return;

  // With nobody to name, the tab that asked is waiting in line. It gets the
  // lock no sooner, so every tab has heard the ask before the lock moves and
  // none takes it for an ask to let go of the lock it was just given.
  if (holding.ask) {
    channel?.postMessage({
      type: LET_GO_MESSAGE,
      ask: holding.ask,
      sentAt: Date.now()
    });
  }

  setTimeout(() => {
    if (held !== holding) return;

    held = null;
    holding.release();

    if (handlers === current) waitInLine();
  }, TAKE_TIMEOUT_MS);
}

// The tab with the editor is ready for the tab whose ask it names: takes the
// lock from it if that's this tab's. An answer to another tab's ask means
// this tab's was passed over, and one that took too long to arrive is for a
// lock that has since gone to the first in line; either ends this tab's ask.
function take(ask: string, sentAt: number) {
  if (!asking || !handlers || held) return;

  const isMine = asking === ask;

  asking = null;

  if (!isMine || Date.now() - sentAt >= TAKE_TIMEOUT_MS) return;

  const current = handlers;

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
  if (!channel || !handlers || held) return;

  asking = crypto.randomUUID();
  channel.postMessage({ type: USE_HERE_MESSAGE, ask: asking });
  channel.postMessage(USE_HERE_MESSAGE);
}

// The editor closed: lets go of the lock, or stops waiting for it.
export function releaseEditor() {
  handlers = null;
  asking = null;
  stopWaiting?.abort();
  stopWaiting = null;
  held?.release();
  held = null;
  channel?.close();
  channel = null;
}
