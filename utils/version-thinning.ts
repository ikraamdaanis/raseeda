import {
  differenceInDays,
  differenceInHours,
  format,
  startOfISOWeek
} from "date-fns";
import type { InvoiceVersionReason } from "~/types";

// No more than this many versions are kept per invoice.
export const MAX_VERSIONS_PER_INVOICE = 50;

// How many of them the versions from more than a day ago keep at least, while
// there are that many, however busy the last day was.
const OLDER_VERSIONS_KEPT = 20;

// How many of those are weekly ones, from more than 30 days ago, while there
// are that many, so the daily ones don't push out every week before them.
const WEEKLY_VERSIONS_KEPT = 5;

// Copies taken just before something that's hard to take back.
const SAFETY_REASONS: InvoiceVersionReason[] = [
  "beforeRemoval",
  "beforeRestore"
];

// How many of the last day's safety copies are kept whatever else the day
// made. Any more are thinned as the day's other versions are, which keeps the
// most that can ever be kept at MAX_VERSIONS_PER_INVOICE.
const SAFETY_VERSIONS_KEPT = 10;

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
// week. Past 50 the oldest go first, on both sides of a day ago, and a busy
// day is paid for out of older history: the last day keeps its newest 30 (and
// first among them its newest SAFETY_VERSIONS_KEPT copies from before a
// removal or a restore), or more while the days before have fewer than
// OLDER_VERSIONS_KEPT to keep. The days before then drop to their newest
// OLDER_VERSIONS_KEPT, WEEKLY_VERSIONS_KEPT of them weekly, so a day with
// more than 30 versions costs an invoice with months of history its oldest
// days and weeks for good, but never all of them, and never its own work.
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
  const safety = newestFirst(
    lastDay.filter(
      version =>
        version.reason !== undefined && SAFETY_REASONS.includes(version.reason)
    )
  ).slice(0, SAFETY_VERSIONS_KEPT);
  const ordinary = newestFirst(
    lastDay.filter(version => !safety.includes(version))
  );
  const lastDayRoom =
    MAX_VERSIONS_PER_INVOICE -
    Math.min(daily.length + weekly.length, OLDER_VERSIONS_KEPT);
  const recent = [...safety, ...ordinary.slice(0, lastDayRoom - safety.length)];
  const olderRoom = Math.max(
    OLDER_VERSIONS_KEPT,
    MAX_VERSIONS_PER_INVOICE - recent.length
  );
  const weeklyRoom = Math.max(WEEKLY_VERSIONS_KEPT, olderRoom - daily.length);
  const weeklyKept = newestFirst(weekly).slice(0, weeklyRoom);
  const keep = [
    ...recent,
    ...newestFirst(daily).slice(0, olderRoom - weeklyKept.length),
    ...weeklyKept
  ];
  const keepIds = new Set(keep.map(version => version.id));

  return versions
    .filter(version => !keepIds.has(version.id))
    .map(version => version.id);
}
