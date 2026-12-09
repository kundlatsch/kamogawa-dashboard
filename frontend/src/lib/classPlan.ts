import type { Assignment, SessionBlock, TrainingSession } from "../api/types";

export interface ClassBlockGroup {
  /** null holds exercises created before blocks existed. */
  block: SessionBlock | null;
  /** Exercises for everyone, in class order. */
  general: Assignment[];
  /** Exercises for one student, a pair or a group, in class order. */
  partners: Assignment[];
  done: number;
  total: number;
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
 * The class split into its blocks, in the order the coach set them up, keeping only blocks
 * that have exercises. Inside a block, exercises for everyone come first, then the ones
 * between students.
 */
export function groupClassByBlock(assignments: Assignment[], blocks: SessionBlock[]): ClassBlockGroup[] {
  const ordered = [...assignments].sort((a, b) => a.order - b.order || a.id - b.id);
  const known = new Set(blocks.map((b) => b.id));
  const groups = [...blocks.map((block) => ({ block, key: block.id as number | null })), { block: null, key: null }];
  return groups
    .map(({ block, key }) => {
      const items = ordered.filter((a) => (key === null ? a.block === null || !known.has(a.block) : a.block === key));
      return {
        block,
        general: items.filter((a) => a.is_broadcast),
        partners: items.filter((a) => !a.is_broadcast),
        done: items.filter((a) => a.done).length,
        total: items.length,
      };
    })
    .filter((group) => group.total > 0);
}
