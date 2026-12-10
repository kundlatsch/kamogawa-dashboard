import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api } from "../../api/client";
import { useOptimisticMutation } from "../../api/optimistic";
import type { MyRoutine, RoutineItem, SessionBlock } from "../../api/types";
import ClassChecklist, { ClassProgress } from "../../components/ClassChecklist";
import { KindBadge } from "../../components/SessionBadge";
import { PageHeader } from "../../components/ui";
import { groupClassByBlock, routineToItem } from "../../lib/classPlan";

type Session = MyRoutine["sessions"][number];

const ROUTINE_KEY = ["me", "routine"];

/**
 * The student's own exercises of today's class, to tick off and reorder as they train. This
 * is their tracking only: the coach's Class page and the other students are not affected.
 */
export default function TodayClassPage() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ROUTINE_KEY,
    queryFn: async () => (await api.get<MyRoutine>("/me/routine/")).data,
    refetchInterval: 60_000,
  });

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={t("class.title")} />
      {isLoading && <p className="text-smoke">{t("common.loading")}</p>}
      {data && data.sessions.length === 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-rope p-6 text-center text-smoke">
          <p>{data.drafts?.length ? t("class.notPublished") : t("class.restDay")}</p>
          <Link to="/upcoming" className="text-sm underline hover:text-chalk">
            {t("class.seeCalendar")}
          </Link>
        </div>
      )}
      {data?.sessions.map((session) => <MyClass key={session.id} session={session} />)}
    </section>
  );
}

function MyClass({ session }: { session: Session }) {
  const { t } = useTranslation();
  // The routine already comes in the coach's block order.
  const blocks = new Map<number, SessionBlock>();
  for (const { block } of session.routine) if (block) blocks.set(block.id, block);
  const groups = groupClassByBlock(session.routine.map(routineToItem), [...blocks.values()]);

  const updateItems = (data: MyRoutine, update: (item: RoutineItem) => RoutineItem): MyRoutine => ({
    ...data,
    sessions: data.sessions.map((s) => (s.id === session.id ? { ...s, routine: s.routine.map(update) } : s)),
  });
  const tick = useOptimisticMutation<MyRoutine, { id: number; done: boolean }>(
    ROUTINE_KEY,
    ({ id, done }) => api.patch(`/me/sessions/${session.id}/exercises/${id}/`, { done }),
    (data, { id, done }) => updateItems(data, (item) => (item.id === id ? { ...item, done } : item)),
  );
  const reorder = useOptimisticMutation<MyRoutine, number[]>(
    ROUTINE_KEY,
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
        <ClassProgress done={session.routine.filter((item) => item.done).length} total={session.routine.length} />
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
