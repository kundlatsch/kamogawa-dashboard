import type { QueryKey } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api } from "../api/client";
import { useOptimisticMutation } from "../api/optimistic";
import type { MyRoutine, RoutineItem, SessionBlock } from "../api/types";
import { groupClassByBlock, routineToItem } from "../lib/classPlan";
import CheckInButton from "./CheckInButton";
import ClassChecklist, { ClassProgress } from "./ClassChecklist";
import { KindBadge } from "./SessionBadge";

export type MySession = MyRoutine["sessions"][number];

/**
 * A published class as the student follows it: check-in, then their exercises to tick off and
 * reorder. Their ticks and order are theirs alone; what the coach ticks shows here as done.
 * `queryKey` is the cached data holding the session and `mapSession` updates it there.
 */
export default function MyClass<Data>({
  session,
  queryKey,
  mapSession,
}: {
  session: MySession;
  queryKey: QueryKey;
  mapSession: (data: Data, update: (session: MySession) => MySession) => Data;
}) {
  const { t } = useTranslation();
  // The routine already comes in the coach's block order.
  const blocks = new Map<number, SessionBlock>();
  for (const { block } of session.routine) if (block) blocks.set(block.id, block);
  const items = session.routine.map(routineToItem);
  const groups = groupClassByBlock(items, [...blocks.values()]);

  const updateItems = (data: Data, update: (item: RoutineItem) => RoutineItem) =>
    mapSession(data, (s) => (s.id === session.id ? { ...s, routine: s.routine.map(update) } : s));
  const tick = useOptimisticMutation<Data, { id: number; done: boolean }>(
    queryKey,
    ({ id, done }) => api.patch(`/me/sessions/${session.id}/exercises/${id}/`, { done }),
    (data, { id, done }) => updateItems(data, (item) => (item.id === id ? { ...item, done } : item)),
  );
  const reorder = useOptimisticMutation<Data, number[]>(
    queryKey,
    (ids) => api.post(`/me/sessions/${session.id}/order/`, { ids }),
    (data, ids) =>
      updateItems(data, (item) => (ids.includes(item.id) ? { ...item, class_order: ids.indexOf(item.id) } : item)),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className={`flex flex-col gap-2 rounded-xl p-3 ${session.kind === "SPARRING" ? "border border-blood bg-blood/15" : "bg-canvas"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge kind={session.kind} />
          {session.start_time && <span className="font-semibold">{session.start_time.slice(0, 5)}</span>}
          {session.title && <span>{session.title}</span>}
        </div>
        {session.notes && <p className="text-sm text-smoke">{session.notes}</p>}
        <CheckInButton sessionId={session.id} state={session.checkin} />
        {session.objective && (
          <p className="text-sm">
            <span className="font-semibold text-belt">🎯 {t("student.weekObjective")}:</span> {session.objective}
          </p>
        )}
        <ClassProgress done={items.filter((item) => item.done).length} total={items.length} />
        <p className="text-xs text-smoke">{t("class.trackingHint")}</p>
      </div>
      {(tick.isError || reorder.isError) && <p role="alert" className="text-sm text-glove">{t("board.error")}</p>}
      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-rope p-6 text-center text-smoke">{t("student.noDrills")}</p>
      ) : (
        <ClassChecklist
          groups={groups}
          startTime={session.start_time}
          defaultOpen
          onTick={(item) => tick.mutate({ id: item.id, done: !item.done })}
          onReorder={(ids) => reorder.mutate(ids)}
        />
      )}
    </div>
  );
}
