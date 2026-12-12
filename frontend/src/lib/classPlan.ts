import type { Assignment, Drill, PublicUser, RoutineItem, SessionBlock, TrainingSession } from "../api/types";

/** Someone doing an exercise; the coach's lists carry the username, shown instead of the name. */
export type ClassPerson = PublicUser & { username?: string };

/** An exercise in the Class tab, the same for the coach (assignments) and a student (their routine). */
export interface ClassItem {
  id: number;
  drill: Drill;
  block: number | null;
  isBroadcast: boolean;
  /** Who does it: every participant for the coach, only the partners for a student. */
  people: ClassPerson[];
  rounds: number | null;
  minutes: number | null;
  notes: string;
  /** Place in the plan. */
  order: number;
  /** Place chosen by dragging in the Class tab; null follows the plan. */
  classOrder: number | null;
  done: boolean;
  /** For a student: done because the coach ticked it, so only the coach can undo it. */
  doneByCoach?: boolean;
}

export interface ClassBlockGroup {
  /** null holds exercises created before blocks existed. */
  block: SessionBlock | null;
  /** In class order, what is done at the bottom. */
  items: ClassItem[];
  done: number;
  total: number;
}

export function assignmentToItem(assignment: Assignment, studentsById: Map<number, ClassPerson>): ClassItem {
  const drill = assignment.drill_detail;
  return {
    id: assignment.id,
    drill,
    block: assignment.block,
    isBroadcast: assignment.is_broadcast,
    people: assignment.participants.map((id) => studentsById.get(id)).filter((p): p is ClassPerson => Boolean(p)),
    rounds: assignment.rounds ?? drill.default_rounds,
    minutes: assignment.duration_minutes ?? drill.default_duration_minutes,
    notes: assignment.notes,
    order: assignment.order,
    classOrder: assignment.class_order,
    done: assignment.done,
  };
}

export function routineToItem(item: RoutineItem): ClassItem {
  return {
    id: item.id,
    drill: item.drill,
    block: item.block?.id ?? null,
    isBroadcast: item.is_broadcast,
    people: item.partners,
    rounds: item.rounds ?? item.drill.default_rounds,
    minutes: item.duration_minutes ?? item.drill.default_duration_minutes,
    notes: item.notes,
    order: item.order,
    classOrder: item.class_order,
    done: item.done || item.coach_done,
    doneByCoach: item.coach_done,
  };
}

/**
 * Today's class, or the next one when there is none today (cancelled classes are skipped).
 * `isToday` tells the page which of the two it got.
 */
export function classToTeach(
  sessions: TrainingSession[],
  today: string,
): { session: TrainingSession; isToday: boolean } | null {
  const session = sessions
    .filter((s) => s.date >= today && s.status !== "CANCELLED")
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? "").localeCompare(b.start_time ?? ""))[0];
  return session ? { session, isToday: session.date === today } : null;
}

/**
 * Order the exercises are run in, ignoring what is done: the dragged order first (anything
 * added later goes after it), then the plan, with exercises for everyone before the others.
 */
function byClassOrder(a: ClassItem, b: ClassItem): number {
  const place = (item: ClassItem) => item.classOrder ?? Number.MAX_SAFE_INTEGER;
  return (
    place(a) - place(b) ||
    Number(b.isBroadcast) - Number(a.isBroadcast) ||
    a.order - b.order ||
    a.id - b.id
  );
}

/** The class split into its blocks, in the order the coach set them up, keeping only blocks with exercises. */
export function groupClassByBlock(items: ClassItem[], blocks: SessionBlock[]): ClassBlockGroup[] {
  const ordered = [...items].sort(byClassOrder);
  const known = new Set(blocks.map((b) => b.id));
  return [...blocks, null]
    .map((block) => {
      const own = ordered.filter((item) =>
        block ? item.block === block.id : item.block === null || !known.has(item.block),
      );
      const done = own.filter((item) => item.done);
      return { block, items: [...own.filter((item) => !item.done), ...done], done: done.length, total: own.length };
    })
    .filter((group) => group.total > 0);
}

/**
 * Ids of a block after dragging one pending exercise over another. Finished exercises keep
 * their place in the order, so unticking one puts it back where it was.
 */
export function reorderPending(items: ClassItem[], activeId: number, overId: number): number[] {
  const ordered = [...items].sort(byClassOrder);
  const pending = ordered.filter((item) => !item.done).map((item) => item.id);
  const from = pending.indexOf(activeId);
  const to = pending.indexOf(overId);
  if (from >= 0 && to >= 0) pending.splice(to, 0, ...pending.splice(from, 1));
  return ordered.map((item) => (item.done ? item.id : pending.shift()!));
}
