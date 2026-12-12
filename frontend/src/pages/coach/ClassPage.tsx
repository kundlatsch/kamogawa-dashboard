import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api } from "../../api/client";
import { useSessionBlocks, useSessions, useStudents } from "../../api/hooks";
import { useOptimisticMutation } from "../../api/optimistic";
import type { Assignment, CheckIn } from "../../api/types";
import ClassChecklist, { ClassProgress } from "../../components/ClassChecklist";
import { KindBadge } from "../../components/SessionBadge";
import { PageHeader } from "../../components/ui";
import { outOfClass } from "../../lib/board";
import { assignmentToItem, classToTeach, groupClassByBlock } from "../../lib/classPlan";
import { addDays, formatDate, toISODate, todayISO } from "../../lib/dates";

/**
 * The class being taught today: its blocks in the coach's order, each one folding open to its
 * exercises, ticked off as they're done and dragged into the order the coach wants. Planning
 * stays on the board, and students track the class on their own page: nothing here changes theirs.
 * Exercises for students who aren't checked in stay hidden unless the coach asks to see them.
 */
export default function ClassPage() {
  const { t, i18n } = useTranslation();
  const today = todayISO();
  const { data: sessions, isLoading } = useSessions(today, toISODate(addDays(new Date(), 14)));
  const { data: blocks = [] } = useSessionBlocks();
  const { data: students = [] } = useStudents();
  const studentsById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const target = sessions ? classToTeach(sessions, today) : null;
  const session = target?.session;

  const assignmentsKey = ["assignments", session?.id];
  const { data: assignments = [] } = useQuery({
    queryKey: assignmentsKey,
    enabled: Boolean(session),
    queryFn: async () => (await api.get<Assignment[]>("/assignments/", { params: { session: session!.id } })).data,
  });
  const { data: checkIns } = useQuery({
    queryKey: ["checkins", session?.id],
    enabled: Boolean(session),
    queryFn: async () => (await api.get<CheckIn[]>("/checkins/", { params: { session: session!.id } })).data,
  });
  const [showLeftOut, setShowLeftOut] = useState(false);
  // Until the attendance list loads, nothing is hidden.
  const leftOut = checkIns ? outOfClass(assignments, new Set(checkIns.map((c) => c.student))) : [];
  const visible = showLeftOut ? assignments : assignments.filter((a) => !leftOut.includes(a));
  const groups = groupClassByBlock(
    visible.map((a) => assignmentToItem(a, studentsById)),
    blocks,
  );

  const tick = useOptimisticMutation<Assignment[], { id: number; done: boolean }>(
    assignmentsKey,
    ({ id, done }) => api.patch(`/assignments/${id}/`, { done }),
    (list, { id, done }) => list.map((a) => (a.id === id ? { ...a, done } : a)),
  );
  const reorder = useOptimisticMutation<Assignment[], number[]>(
    assignmentsKey,
    (ids) => api.post("/assignments/class-order/", { session: session!.id, ids }),
    (list, ids) => list.map((a) => (ids.includes(a.id) ? { ...a, class_order: ids.indexOf(a.id) } : a)),
  );

  if (isLoading) return <p className="text-smoke">{t("common.loading")}</p>;

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={t("class.title")} />
      {!session ? (
        <p className="rounded-xl border border-dashed border-rope p-6 text-center text-smoke">{t("class.noClass")}</p>
      ) : (
        <>
          <div className={`flex flex-col gap-2 rounded-xl p-3 ${session.kind === "SPARRING" ? "border border-blood bg-blood/15" : "bg-canvas"}`}>
            {!target.isToday && <p className="text-sm font-semibold text-belt">{t("class.noClassToday")}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <KindBadge kind={session.kind} />
              <span className="font-semibold first-letter:uppercase">
                {formatDate(session.date, i18n.language, { weekday: "long", day: "numeric", month: "long" })}
              </span>
              {session.start_time && <span className="text-smoke">{session.start_time.slice(0, 5)}</span>}
              {session.title && <span>{session.title}</span>}
            </div>
            {session.objective && (
              <p className="text-sm">
                <span className="font-semibold text-belt">🎯 {t("student.weekObjective")}:</span> {session.objective}
              </p>
            )}
            <ClassProgress done={visible.filter((a) => a.done).length} total={visible.length} />
            <Link to={`/?session=${session.id}`} className="text-sm text-smoke underline hover:text-chalk">
              {t("class.editPlan")}
            </Link>
          </div>

          {(tick.isError || reorder.isError) && <p role="alert" className="text-sm text-glove">{t("board.error")}</p>}
          {groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-rope p-6 text-center text-smoke">{t("class.empty")}</p>
          ) : (
            <ClassChecklist
              key={session.id}
              groups={groups}
              startTime={session.start_time}
              onTick={(item) => tick.mutate({ id: item.id, done: !item.done })}
              onReorder={(ids) => reorder.mutate(ids)}
            />
          )}
          {leftOut.length > 0 && (
            <button
              aria-pressed={showLeftOut}
              onClick={() => setShowLeftOut((shown) => !shown)}
              className="rounded-xl border border-dashed border-belt/60 p-3 text-sm text-belt hover:bg-belt/10"
            >
              ⚠ {t("class.leftOut", { count: leftOut.length })} ·{" "}
              <span className="underline">{showLeftOut ? t("class.hideLeftOut") : t("class.showLeftOut")}</span>
            </button>
          )}
        </>
      )}
    </section>
  );
}
