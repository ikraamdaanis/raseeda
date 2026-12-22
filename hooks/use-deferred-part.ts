import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { DeferredPart } from "~/types";
import { whenIdle } from "~/utils/when-idle";

// A deferred part's module, or null until it's here. It's fetched once the
// editor is idle, so it's there before anyone reaches for it, or at once when
// it's wanted sooner. If that fails, `onFail` puts back whatever asked for it,
// so asking again tries again.
export function useDeferredPart<TPart extends object>(
  deferredPart: DeferredPart<TPart>,
  { isWanted, onFail }: { isWanted: boolean; onFail: () => void }
) {
  const part = useSyncExternalStore(
    deferredPart.subscribe,
    deferredPart.get,
    () => null
  );
  const isMissing = isWanted && part === null;

  const handleFailure = useEffectEvent(() => {
    toast.error("Couldn’t load that. Check your connection and try again.", {
      id: "part-failed"
    });
    onFail();
  });

  useEffect(
    () =>
      whenIdle(() => {
        deferredPart.load().catch(() => {
          // It's fetched again, and the failure shown, once it's wanted.
        });
      }),
    [deferredPart]
  );

  useEffect(() => {
    if (!isMissing) return;

    let isCurrent = true;

    deferredPart.load().catch(() => {
      if (isCurrent) handleFailure();
    });

    return () => {
      isCurrent = false;
    };
  }, [isMissing, deferredPart]);

  return part;
}
