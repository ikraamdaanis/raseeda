import type { DeferredPart } from "~/types";

/**
 * A part of the editor whose code is fetched after the first screen. `load`
 * fetches it once however often it's asked, and again after a failure, and
 * `get` hands it over from then on. React's `lazy` would show its fallback for
 * a moment even once the code is here, which would lose the focus a tap on the
 * phone's page gives the form.
 */
export function deferPart<TPart extends object>(
  fetchPart: () => Promise<TPart>
): DeferredPart<TPart> {
  const listeners = new Set<() => void>();
  let part: TPart | null = null;
  let request: Promise<void> | null = null;

  async function fetchOnce() {
    try {
      part = await fetchPart();
      listeners.forEach(notify => notify());
    } catch (error) {
      request = null;

      throw error;
    }
  }

  return {
    get: () => part,
    load: () => (request ??= fetchOnce()),
    subscribe: listener => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    }
  };
}
