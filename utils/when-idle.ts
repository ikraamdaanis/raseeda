// Runs work once the browser has nothing better to do, or after a few seconds
// if it never has. Safari has no requestIdleCallback, so there a timeout
// stands in. Returns a function that calls it off.
export function whenIdle(work: () => void) {
  if (typeof requestIdleCallback === "undefined") {
    const timeout = setTimeout(work, 2000);

    return () => clearTimeout(timeout);
  }

  const idleCallback = requestIdleCallback(work, { timeout: 5000 });

  return () => cancelIdleCallback(idleCallback);
}
