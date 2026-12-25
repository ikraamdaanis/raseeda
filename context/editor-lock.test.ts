import { afterEach, describe, expect, it, vi } from "vitest";

// Each tab is its own copy of the module, as each page load is.
const openTabs: { releaseEditor: () => void }[] = [];

async function openTab() {
  vi.resetModules();

  const lock = await import("~/context/editor-lock");
  const onGranted = vi.fn();
  const onLetGo = vi.fn(() => Promise.resolve());
  const onTaken = vi.fn();

  openTabs.push(lock);

  return {
    ...lock,
    onGranted,
    onLetGo,
    onTaken,
    claim: () => lock.claimEditor({ onGranted, onLetGo, onTaken })
  };
}

function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Which of the tabs have the editor, by their place in the list.
function holders(...tabs: { holdsEditor: () => boolean }[]) {
  return tabs.flatMap((tab, index) => (tab.holdsEditor() ? [index] : []));
}

describe("the editor lock", () => {
  afterEach(() => {
    for (const tab of openTabs.splice(0)) tab.releaseEditor();

    vi.unstubAllGlobals();
  });

  it("gives the editor to one tab, and hands it over with Use here", async () => {
    const first = await openTab();
    const second = await openTab();

    await expect(first.claim()).resolves.toBe(true);
    await expect(second.claim()).resolves.toBe(false);

    expect(first.holdsEditor()).toBe(true);
    expect(second.holdsEditor()).toBe(false);

    second.askForEditor();

    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());

    expect(first.onLetGo).toHaveBeenCalledOnce();
    expect(first.holdsEditor()).toBe(false);
    expect(second.holdsEditor()).toBe(true);
  });

  it("hands over only once the tab letting go is ready", async () => {
    const first = await openTab();
    const second = await openTab();
    let ready = () => {};

    first.onLetGo.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          ready = resolve;
        })
    );
    await first.claim();
    await second.claim();
    second.askForEditor();

    await vi.waitFor(() => expect(first.onLetGo).toHaveBeenCalledOnce());
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(second.onGranted).not.toHaveBeenCalled();

    ready();

    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());
  });

  it("gives the editor back to a tab that let it go once the other closes", async () => {
    const first = await openTab();
    const second = await openTab();

    await first.claim();
    await second.claim();
    second.askForEditor();
    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());

    second.releaseEditor();

    await vi.waitFor(() => expect(first.onGranted).toHaveBeenCalledOnce());

    expect(first.holdsEditor()).toBe(true);
  });

  it("gives the editor to the tab that asked, whichever waited longest", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();
    const fourth = await openTab();

    await first.claim();
    await second.claim();
    await third.claim();
    await fourth.claim();
    third.askForEditor();

    await vi.waitFor(() => expect(third.onGranted).toHaveBeenCalledOnce());
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(first.onLetGo).toHaveBeenCalledOnce();
    expect(second.onGranted).not.toHaveBeenCalled();
    expect(fourth.onGranted).not.toHaveBeenCalled();
    expect(first.holdsEditor()).toBe(false);
    expect(second.holdsEditor()).toBe(false);
    expect(third.holdsEditor()).toBe(true);

    third.releaseEditor();

    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());
  });

  it("asks only once the tab letting go is ready, however often it's asked", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();
    let ready = () => {};

    first.onLetGo.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          ready = resolve;
        })
    );
    await first.claim();
    await second.claim();
    await third.claim();
    third.askForEditor();
    third.askForEditor();

    await vi.waitFor(() => expect(first.onLetGo).toHaveBeenCalledOnce());
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(third.onGranted).not.toHaveBeenCalled();

    ready();

    await vi.waitFor(() => expect(third.onGranted).toHaveBeenCalledOnce());
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(first.onLetGo).toHaveBeenCalledOnce();
    expect(third.onGranted).toHaveBeenCalledOnce();
    expect(third.holdsEditor()).toBe(true);
    expect(second.onGranted).not.toHaveBeenCalled();
  });

  it("hands the editor on when the tab that asked has gone", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();

    await first.claim();
    await second.claim();
    await third.claim();
    third.askForEditor();
    third.releaseEditor();

    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce(), {
      timeout: 3000
    });

    expect(first.holdsEditor()).toBe(false);
    expect(second.holdsEditor()).toBe(true);
  });

  it("leaves an ask nobody answered behind when another tab asks", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();
    let ready = () => {};

    first.onLetGo.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          ready = resolve;
        })
    );
    await first.claim();
    await second.claim();
    await third.claim();

    // The tab with the editor closes before it answers, so the editor goes
    // to the first in line and the third tab's ask is never answered.
    third.askForEditor();
    await vi.waitFor(() => expect(first.onLetGo).toHaveBeenCalledOnce());
    first.releaseEditor();
    ready();
    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());

    const fourth = await openTab();

    await fourth.claim();
    fourth.askForEditor();

    await vi.waitFor(() => expect(fourth.onGranted).toHaveBeenCalledOnce());
    await wait(50);

    expect(third.onGranted).not.toHaveBeenCalled();
    expect(second.onTaken).not.toHaveBeenCalled();
    expect(fourth.onTaken).not.toHaveBeenCalled();
    expect(holders(first, second, third, fourth)).toEqual([3]);
  });

  it("takes the editor only on an answer to its own ask", async () => {
    const first = await openTab();
    const second = await openTab();
    const stranger = new BroadcastChannel("editor");

    await first.claim();
    await second.claim();
    second.askForEditor();
    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());

    // Answers the first tab never asked for: one from a release that named
    // nobody, one to another tab's ask.
    stranger.postMessage("let-go");
    stranger.postMessage({
      type: "let-go",
      ask: "another",
      sentAt: Date.now()
    });
    await wait(50);
    stranger.close();

    expect(first.onGranted).not.toHaveBeenCalled();
    expect(second.onTaken).not.toHaveBeenCalled();
    expect(holders(first, second)).toEqual([1]);
  });

  it("doesn't take the editor on an answer that arrives too late", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();
    const listener = new BroadcastChannel("editor");
    const asks: string[] = [];

    listener.onmessage = (event: MessageEvent<unknown>) => {
      const message = event.data;

      if (
        typeof message === "object" &&
        message !== null &&
        "ask" in message &&
        typeof message.ask === "string"
      ) {
        asks.push(message.ask);
      }
    };
    await first.claim();
    await second.claim();
    await third.claim();

    // The third tab asks while nobody answers (the first tab's answer is
    // held up here), and the editor has since gone to the first in line.
    first.onLetGo.mockImplementation(() => new Promise<void>(() => {}));
    third.askForEditor();
    await vi.waitFor(() => expect(asks).toHaveLength(1));
    first.releaseEditor();
    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());

    listener.postMessage({
      type: "let-go",
      ask: asks[0],
      sentAt: Date.now() - 1000
    });
    await wait(50);
    listener.close();

    expect(third.onGranted).not.toHaveBeenCalled();
    expect(second.onTaken).not.toHaveBeenCalled();
    expect(holders(second, third)).toEqual([0]);
  });

  it("gives the editor to one tab when two ask at once", async () => {
    const first = await openTab();
    const second = await openTab();
    const third = await openTab();

    await first.claim();
    await second.claim();
    await third.claim();
    second.askForEditor();
    third.askForEditor();

    await vi.waitFor(() =>
      expect(
        second.onGranted.mock.calls.length + third.onGranted.mock.calls.length
      ).toBe(1)
    );
    await wait(1200);

    expect(first.onLetGo).toHaveBeenCalledOnce();
    expect(first.onGranted).not.toHaveBeenCalled();
    expect(
      second.onGranted.mock.calls.length + third.onGranted.mock.calls.length
    ).toBe(1);
    expect(second.onTaken).not.toHaveBeenCalled();
    expect(third.onTaken).not.toHaveBeenCalled();
    expect(holders(first, second, third)).toHaveLength(1);
  });

  it("tells a tab the editor was taken from without asking", async () => {
    const first = await openTab();
    const second = await openTab();

    await first.claim();
    await second.claim();

    // Another tab takes the lock outright, as one acting on an answer that
    // was just in time does once the lock has moved on.
    const taken = navigator.locks.request("editor", { steal: true }, () =>
      wait(50)
    );

    await vi.waitFor(() => expect(first.onTaken).toHaveBeenCalledOnce());

    expect(first.onLetGo).not.toHaveBeenCalled();
    expect(first.holdsEditor()).toBe(false);

    // It waits in line again, behind the tab that was already waiting.
    await taken;
    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce());
    second.releaseEditor();
    await vi.waitFor(() => expect(first.onGranted).toHaveBeenCalledOnce());
  });

  it("lets go to the first in line for a release that asks with a word", async () => {
    const first = await openTab();
    const second = await openTab();
    const older = new BroadcastChannel("editor");

    await first.claim();
    await second.claim();
    older.postMessage("use-here");

    await vi.waitFor(() => expect(second.onGranted).toHaveBeenCalledOnce(), {
      timeout: 3000
    });
    older.close();

    expect(first.onLetGo).toHaveBeenCalledOnce();
    expect(first.onTaken).not.toHaveBeenCalled();
    expect(holders(first, second)).toEqual([1]);
  });

  it("stops waiting once the editor closes", async () => {
    const first = await openTab();
    const second = await openTab();

    await first.claim();
    await second.claim();
    second.releaseEditor();
    first.releaseEditor();

    const third = await openTab();

    await expect(third.claim()).resolves.toBe(true);
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(second.onGranted).not.toHaveBeenCalled();
  });

  it("opens the editor unblocked without the Web Locks API", async () => {
    vi.stubGlobal("navigator", {});

    const first = await openTab();
    const second = await openTab();

    await expect(first.claim()).resolves.toBe(true);
    await expect(second.claim()).resolves.toBe(true);

    expect(second.holdsEditor()).toBe(true);
  });
});
