import {
  differenceInDays,
  differenceInHours,
  format,
  startOfISOWeek
} from "date-fns";
import type { InvoiceVersionReason } from "~/types";

// About this many versions are kept per invoice.
export const MAX_VERSIONS_PER_INVOICE = 50;

// How many of them the versions from more than a day ago keep at least, while
// there are that many.
const OLDER_VERSIONS_KEPT = 20;

// Copies taken just before something that's hard to take back.
const SAFETY_REASONS: InvoiceVersionReason[] = [
  "beforeRemoval",
  "beforeRestore"
];

function newestPerBucket<TVersion extends { createdAt: Date }>(
  versions: TVersion[],
  bucketOf: (version: TVersion) => string
): TVersion[] {
  const newest = new Map<string, TVersion>();

  for (const version of versions) {
    const bucket = bucketOf(version);
    const kept = newest.get(bucket);

    if (!kept || version.createdAt > kept.createdAt) {
      newest.set(bucket, version);
    }
  }

  return [...newest.values()];
}

function newestFirst<TVersion extends { createdAt: Date }>(
  versions: TVersion[]
): TVersion[] {
  return [...versions].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );
}

// Which of an invoice's versions to let go: everything from the last 24 hours
// stays, then the newest of each day for 30 days, then the newest of each
// week. Past about 50 the oldest go first, on both sides of a day ago: the
// last day keeps its newest, and always its copies from before a removal or a
// restore, while the days before keep up to OLDER_VERSIONS_KEPT of theirs, so
// a busy day neither loses its own history nor pushes out all that came
// before it.
export function selectVersionsToDelete<
  TVersion extends {
    id: string;
    createdAt: Date;
    reason?: InvoiceVersionReason;
  }
>(versions: TVersion[], now: Date): string[] {
  const lastDay = versions.filter(
    version => differenceInHours(now, version.createdAt) < 24
  );
  const lastMonth = versions.filter(
    version =>
      differenceInHours(now, version.createdAt) >= 24 &&
      differenceInDays(now, version.createdAt) < 30
  );
  const older = versions.filter(
    version => differenceInDays(now, version.createdAt) >= 30
  );
  const daily = newestPerBucket(lastMonth, version =>
    format(version.createdAt, "yyyy-MM-dd")
  );
  const weekly = newestPerBucket(older, version =>
    format(startOfISOWeek(version.createdAt), "yyyy-MM-dd")
  );
  const before = newestFirst([...daily, ...weekly]);
  const safety = lastDay.filter(
    version =>
      version.reason !== undefined && SAFETY_REASONS.includes(version.reason)
  );
  const ordinary = newestFirst(
    lastDay.filter(version => !safety.includes(version))
  );
  const lastDayRoom =
    MAX_VERSIONS_PER_INVOICE - Math.min(before.length, OLDER_VERSIONS_KEPT);
  const recent = [
    ...safety,
    ...ordinary.slice(0, Math.max(1, lastDayRoom - safety.length))
  ];
  const keep = [
    ...recent,
    ...before.slice(
      0,
      Math.max(OLDER_VERSIONS_KEPT, MAX_VERSIONS_PER_INVOICE - recent.length)
    )
  ];
  const keepIds = new Set(keep.map(version => version.id));

  return versions
    .filter(version => !keepIds.has(version.id))
    .map(version => version.id);
}
