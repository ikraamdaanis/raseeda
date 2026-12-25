import { subDays, subHours, subMinutes, subSeconds } from "date-fns";
import { describe, expect, it } from "vitest";
import {
  MAX_VERSIONS_PER_INVOICE,
  selectVersionsToDelete
} from "~/utils/version-thinning";

const NOW = new Date(2026, 9, 17, 12);

function versionsAt(dates: Date[]) {
  return dates.map((createdAt, index) => ({ id: `v${index}`, createdAt }));
}

function keptOf<TVersion extends { id: string; createdAt: Date }>(
  versions: TVersion[]
) {
  const deleted = new Set(selectVersionsToDelete(versions, NOW));

  return versions.filter(version => !deleted.has(version.id));
}

describe("selectVersionsToDelete", () => {
  it("keeps everything from the last 24 hours", () => {
    const versions = versionsAt([
      subMinutes(NOW, 1),
      subMinutes(NOW, 2),
      subHours(NOW, 23)
    ]);

    expect(selectVersionsToDelete(versions, NOW)).toEqual([]);
  });

  it("keeps the newest of each day for 30 days", () => {
    const versions = versionsAt([
      subHours(subDays(NOW, 3), 1),
      subHours(subDays(NOW, 3), 2),
      subDays(NOW, 5)
    ]);

    expect(selectVersionsToDelete(versions, NOW)).toEqual(["v1"]);
  });

  it("keeps the newest of each week after that", () => {
    const versions = versionsAt([
      subDays(NOW, 60),
      subDays(NOW, 61),
      subDays(NOW, 90)
    ]);
    const deleted = selectVersionsToDelete(versions, NOW);

    expect(deleted).not.toContain("v0");
    expect(deleted).not.toContain("v2");
  });

  it("keeps about 50, with the days before still there after a busy day", () => {
    const dates = [
      ...Array.from({ length: 60 }, (_, i) => subMinutes(NOW, i * 10)),
      ...Array.from({ length: 20 }, (_, i) => subDays(NOW, i + 2))
    ];
    const versions = versionsAt(dates);
    const deleted = new Set(selectVersionsToDelete(versions, NOW));
    const kept = versions.filter(version => !deleted.has(version.id));

    expect(kept.length).toBeLessThanOrEqual(MAX_VERSIONS_PER_INVOICE);
    expect(kept.some(version => version.id === "v0")).toBe(true);
    expect(
      kept.filter(version => Number(version.id.slice(1)) >= 60).length
    ).toBe(20);
  });

  it("lets only the oldest go when one more is added in a busy half hour", () => {
    const versions = versionsAt(
      Array.from({ length: 51 }, (_, i) => subSeconds(NOW, 60 + i * 30))
    );

    expect(selectVersionsToDelete(versions, NOW)).toEqual(["v50"]);
  });

  it("keeps the newest 50 of 60 made in three hours", () => {
    const versions = versionsAt(
      Array.from({ length: 60 }, (_, i) => subMinutes(NOW, i * 3))
    );

    expect(keptOf(versions).map(version => version.id)).toEqual(
      Array.from({ length: 50 }, (_, i) => `v${i}`)
    );
  });

  it("keeps today's work when months of daily and weekly versions reach the cap", () => {
    const versions = versionsAt([
      ...Array.from({ length: 10 }, (_, i) => subMinutes(NOW, i * 10)),
      ...Array.from({ length: 29 }, (_, i) =>
        subMinutes(subDays(NOW, i + 1), 5)
      ),
      ...Array.from({ length: 40 }, (_, i) => subDays(NOW, 30 + i * 7))
    ]);
    const kept = keptOf(versions).map(version => version.id);

    expect(kept).toEqual(Array.from({ length: 50 }, (_, i) => `v${i}`));
  });

  it("keeps the newest of the days before when a day is busy", () => {
    const versions = versionsAt([
      ...Array.from({ length: 100 }, (_, i) => subSeconds(NOW, i * 20)),
      ...Array.from({ length: 28 }, (_, i) => subDays(NOW, i + 2))
    ]);
    const kept = keptOf(versions);
    const older = kept.filter(version => Number(version.id.slice(1)) >= 100);

    expect(kept).toHaveLength(MAX_VERSIONS_PER_INVOICE);
    expect(older.map(version => version.id)).toEqual(
      Array.from({ length: 20 }, (_, i) => `v${100 + i}`)
    );
    expect(kept.slice(0, 30).map(version => version.id)).toEqual(
      Array.from({ length: 30 }, (_, i) => `v${i}`)
    );
  });

  it("never lets go of the last day's copies from before a removal or a restore", () => {
    const versions = Array.from({ length: 70 }, (_, i) => ({
      id: `v${i}`,
      createdAt: subMinutes(NOW, i * 5),
      reason: i === 65 ? "beforeRemoval" : i === 69 ? "beforeRestore" : "opened"
    }));
    const kept = keptOf(versions).map(version => version.id);

    expect(kept).toHaveLength(MAX_VERSIONS_PER_INVOICE);
    expect(kept).toContain("v65");
    expect(kept).toContain("v69");
    expect(kept.slice(0, 48)).toEqual(
      Array.from({ length: 48 }, (_, i) => `v${i}`)
    );
  });

  it("keeps a few of the weeks before when a busy day follows months of history (issue #301)", () => {
    const versions = [
      ...Array.from({ length: 35 }, (_, i) => ({
        id: `today${i}`,
        createdAt: subMinutes(NOW, i)
      })),
      ...Array.from({ length: 29 }, (_, i) => ({
        id: `day${i}`,
        createdAt: subMinutes(subDays(NOW, i + 1), 5)
      })),
      ...Array.from({ length: 16 }, (_, i) => ({
        id: `week${i}`,
        createdAt: subDays(NOW, 30 + i * 7)
      }))
    ];
    const kept = keptOf(versions).map(version => version.id);

    expect(kept).toEqual([
      ...Array.from({ length: 30 }, (_, i) => `today${i}`),
      ...Array.from({ length: 15 }, (_, i) => `day${i}`),
      ...Array.from({ length: 5 }, (_, i) => `week${i}`)
    ]);
  });

  it("keeps the newest ten safety copies of a day when it made more (issue #301)", () => {
    const versions = [
      ...Array.from({ length: 60 }, (_, i) => ({
        id: `edit${i}`,
        createdAt: subMinutes(NOW, i),
        reason: "opened" as const
      })),
      ...Array.from({ length: 80 }, (_, i) => ({
        id: `safety${i}`,
        createdAt: subMinutes(NOW, 120 + i),
        reason: "beforeRemoval" as const
      }))
    ];
    const kept = keptOf(versions).map(version => version.id);

    expect(kept).toEqual([
      ...Array.from({ length: 40 }, (_, i) => `edit${i}`),
      ...Array.from({ length: 10 }, (_, i) => `safety${i}`)
    ]);
  });

  it("never keeps more than 50, whatever the day was like", () => {
    const versions = [
      ...Array.from({ length: 80 }, (_, i) => ({
        id: `safety${i}`,
        createdAt: subMinutes(NOW, i),
        reason: "beforeRestore" as const
      })),
      ...Array.from({ length: 28 }, (_, i) => ({
        id: `day${i}`,
        createdAt: subDays(NOW, i + 2)
      }))
    ];
    const kept = keptOf(versions).map(version => version.id);

    expect(kept).toEqual([
      ...Array.from({ length: 30 }, (_, i) => `safety${i}`),
      ...Array.from({ length: 20 }, (_, i) => `day${i}`)
    ]);
  });
});
