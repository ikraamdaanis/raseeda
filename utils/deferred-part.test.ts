import { expect, it, vi } from "vitest";
import { deferPart } from "~/utils/deferred-part";

it("fetches a part once and hands it to everyone waiting", async () => {
  const part = { name: "calendar" };
  const fetchPart = vi.fn(() => Promise.resolve(part));
  const deferredPart = deferPart(fetchPart);
  const listener = vi.fn();
  deferredPart.subscribe(listener);

  expect(deferredPart.get()).toBeNull();

  await Promise.all([deferredPart.load(), deferredPart.load()]);
  await deferredPart.load();

  expect(deferredPart.get()).toBe(part);
  expect(fetchPart).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledTimes(1);
});

it("fetches again after a failure", async () => {
  const part = { name: "calendar" };
  const fetchPart = vi
    .fn<() => Promise<typeof part>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(part);
  const deferredPart = deferPart(fetchPart);

  await expect(deferredPart.load()).rejects.toThrow("offline");
  expect(deferredPart.get()).toBeNull();

  await deferredPart.load();
  expect(deferredPart.get()).toBe(part);
});
