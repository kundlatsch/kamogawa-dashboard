import type { SessionBlock, TrainingSession } from "../api/types";
import { classToTeach, groupClassByBlock, reorderPending, type ClassItem } from "./classPlan";

const block = (id: number, name: string) =>
  ({ id, name, color: "#fff", archived: false, mode: "COLLECTIVE", start_offset_minutes: null }) as unknown as SessionBlock;
const item = (id: number, over: Partial<ClassItem> = {}) =>
  ({ id, block: 3, isBroadcast: false, order: id, classOrder: null, done: false, ...over }) as ClassItem;
const session = (id: number, date: string, status = "DRAFT", start_time: string | null = "19:00:00") =>
  ({ id, date, status, start_time }) as TrainingSession;

const blocks = [block(1, "Mobility"), block(2, "Warm-up"), block(3, "Boxing school")];
const idsOf = (items: ClassItem[]) => groupClassByBlock(items, blocks)[0].items.map((i) => i.id);

describe("groupClassByBlock", () => {
  it("follows the coach's block order and skips empty blocks", () => {
    const groups = groupClassByBlock([item(1), item(2, { block: 1 })], blocks);
    expect(groups.map((g) => g.block?.name)).toEqual(["Mobility", "Boxing school"]);
  });

  it("follows the plan until someone drags, exercises for everyone first", () => {
    expect(idsOf([item(3), item(1), item(2, { isBroadcast: true })])).toEqual([2, 1, 3]);
  });

  it("follows the dragged order, with exercises added later after it", () => {
    const items = [item(1, { classOrder: 1 }), item(2, { isBroadcast: true }), item(3, { classOrder: 0 })];
    expect(idsOf(items)).toEqual([3, 1, 2]);
  });

  it("moves what is done to the bottom", () => {
    expect(idsOf([item(1, { done: true }), item(2), item(3)])).toEqual([2, 3, 1]);
  });

  it("counts what is done and keeps exercises without a block at the end", () => {
    const groups = groupClassByBlock(
      [item(1, { block: null, done: true }), item(2, { block: 2, done: true }), item(3, { block: 2 })],
      blocks,
    );
    expect(groups.map((g) => [g.block?.name ?? null, g.done, g.total])).toEqual([
      ["Warm-up", 1, 2],
      [null, 1, 1],
    ]);
  });
});

describe("reorderPending", () => {
  it("moves an exercise up or down", () => {
    const items = [item(1), item(2), item(3)];
    expect(reorderPending(items, 3, 1)).toEqual([3, 1, 2]);
    expect(reorderPending(items, 1, 3)).toEqual([2, 3, 1]);
  });

  it("keeps the place of what is done, so unticking puts it back", () => {
    const items = [item(1), item(2, { done: true }), item(3), item(4)];
    expect(reorderPending(items, 4, 1)).toEqual([4, 2, 1, 3]);
  });

  it("ignores a drop on a finished exercise", () => {
    expect(reorderPending([item(1), item(2), item(3, { done: true })], 1, 3)).toEqual([1, 2, 3]);
  });
});

describe("classToTeach", () => {
  it("picks today's class", () => {
    expect(classToTeach([session(2, "2026-12-11"), session(1, "2026-12-09")], "2026-12-09")).toEqual({
      session: session(1, "2026-12-09"),
      isToday: true,
    });
  });

  it("falls back to the next class and skips cancelled ones", () => {
    const result = classToTeach(
      [session(1, "2026-12-08"), session(2, "2026-12-09", "CANCELLED"), session(3, "2026-12-11")],
      "2026-12-09",
    );
    expect(result).toEqual({ session: session(3, "2026-12-11"), isToday: false });
  });

  it("returns null without upcoming classes", () => {
    expect(classToTeach([session(1, "2026-12-01")], "2026-12-09")).toBeNull();
  });
});
