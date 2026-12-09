import type { Assignment, SessionBlock, TrainingSession } from "../api/types";
import { classToTeach, groupClassByBlock } from "./classPlan";

const block = (id: number, name: string) =>
  ({ id, name, color: "#fff", archived: false, mode: "COLLECTIVE", start_offset_minutes: null }) as unknown as SessionBlock;
const item = (id: number, blockId: number | null, broadcast: boolean, order: number, done = false) =>
  ({ id, block: blockId, is_broadcast: broadcast, participants: broadcast ? [] : [1, 2], order, done }) as Assignment;
const session = (id: number, date: string, status = "DRAFT", start_time: string | null = "19:00:00") =>
  ({ id, date, status, start_time }) as TrainingSession;

describe("groupClassByBlock", () => {
  const blocks = [block(1, "Mobility"), block(2, "Warm-up"), block(3, "Boxing school")];

  it("follows the coach's block order and skips empty blocks", () => {
    const groups = groupClassByBlock([item(1, 3, true, 0), item(2, 1, true, 1)], blocks);
    expect(groups.map((g) => g.block?.name)).toEqual(["Mobility", "Boxing school"]);
  });

  it("puts exercises for everyone before the ones between students", () => {
    const [group] = groupClassByBlock([item(1, 3, false, 0), item(2, 3, true, 1), item(3, 3, false, 2)], blocks);
    expect(group.general.map((a) => a.id)).toEqual([2]);
    expect(group.partners.map((a) => a.id)).toEqual([1, 3]);
  });

  it("counts what is done and keeps exercises without a block at the end", () => {
    const groups = groupClassByBlock([item(1, null, true, 0, true), item(2, 2, true, 1, true), item(3, 2, false, 2)], blocks);
    expect(groups.map((g) => [g.block?.name ?? null, g.done, g.total])).toEqual([
      ["Warm-up", 1, 2],
      [null, 1, 1],
    ]);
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
