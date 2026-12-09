import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api } from "../../api/client";
import { useSessionBlocks, useSessions, useStudents } from "../../api/hooks";
import type { Assignment, User } from "../../api/types";
import Avatar from "../../components/Avatar";
import DrillDescription from "../../components/DrillDescription";
import { KindBadge } from "../../components/SessionBadge";
import { PageHeader } from "../../components/ui";
import { classToTeach, groupClassByBlock, type ClassBlockGroup } from "../../lib/classPlan";
import { addDays, blockStartTime, formatDate, toISODate, todayISO } from "../../lib/dates";

/**
 * The class being taught today: its blocks in the coach's order, each one folding open to
 * the exercises for everyone and then the ones between students, ticked off as they're done.
 * Planning stays on the board; this page is for running the class.
 */
export default function ClassPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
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
  const groups = groupClassByBlock(assignments, blocks);
  const done = assignments.filter((a) => a.done).length;
  const [open, setOpen] = useState<Set<number | null>>(new Set());
  const toggle = (key: number | null) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Ticking is optimistic: the coach is mid-class and shouldn't wait for the network.
  const tick = useMutation({
    mutationFn: async ({ id, value }: { id: number; value: boolean }) =>
      api.patch(`/assignments/${id}/`, { done: value }),
    onMutate: async ({ id, value }) => {
      await queryClient.cancelQueries({ queryKey: assignmentsKey });
      const previous = queryClient.getQueryData<Assignment[]>(assignmentsKey);
      queryClient.setQueryData<Assignment[]>(assignmentsKey, (list = []) =>
        list.map((a) => (a.id === id ? { ...a, done: value } : a)),
      );
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(assignmentsKey, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: assignmentsKey }),
  });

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
            {assignments.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ring" aria-hidden>
                  <div className="h-full bg-glove transition-all" style={{ width: `${(done / assignments.length) * 100}%` }} />
                </div>
                <span className="text-sm text-smoke">{t("class.progress", { done, total: assignments.length })}</span>
              </div>
            )}
            <Link to={`/?session=${session.id}`} className="text-sm text-smoke underline hover:text-chalk">
              {t("class.editPlan")}
            </Link>
          </div>

          {groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-rope p-6 text-center text-smoke">{t("class.empty")}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {groups.map((group) => {
                const key = group.block?.id ?? null;
                return (
                  <BlockSection
                    key={key ?? "none"}
                    group={group}
                    time={group.block?.mode === "COLLECTIVE" ? blockStartTime(session.start_time, group.block.start_offset_minutes) : null}
                    open={open.has(key)}
                    onToggle={() => toggle(key)}
                    studentsById={studentsById}
                    onTick={(assignment) => tick.mutate({ id: assignment.id, value: !assignment.done })}
                  />
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

function BlockSection({
  group,
  time,
  open,
  onToggle,
  studentsById,
  onTick,
}: {
  group: ClassBlockGroup;
  time: string | null;
  open: boolean;
  onToggle: () => void;
  studentsById: Map<number, User>;
  onTick: (assignment: Assignment) => void;
}) {
  const { t } = useTranslation();
  const name = group.block?.name ?? t("board.noBlock");
  const finished = group.done === group.total;
  return (
    <li
      className="overflow-hidden rounded-xl border border-rope bg-canvas"
      style={{ borderLeft: `6px solid ${group.block?.color ?? "#555"}` }}
    >
      <button onClick={onToggle} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 p-4 text-left">
        <span className={`flex-1 font-display text-2xl tracking-wide uppercase ${finished ? "text-smoke line-through" : ""}`}>
          {name}
        </span>
        {time && <span className="text-sm text-smoke">{time}</span>}
        <span className={`text-sm font-semibold ${finished ? "text-belt" : "text-smoke"}`}>
          {finished ? "✓ " : ""}
          {group.done}/{group.total}
        </span>
        <span className="text-smoke" aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-rope p-3">
          {group.general.length > 0 && (
            <ExerciseList title={`📣 ${t("class.general")}`} items={group.general} studentsById={studentsById} onTick={onTick} />
          )}
          {group.partners.length > 0 && (
            <ExerciseList title={`🤝 ${t("class.partners")}`} items={group.partners} studentsById={studentsById} onTick={onTick} />
          )}
        </div>
      )}
    </li>
  );
}

function ExerciseList({
  title,
  items,
  studentsById,
  onTick,
}: {
  title: string;
  items: Assignment[];
  studentsById: Map<number, User>;
  onTick: (assignment: Assignment) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-smoke uppercase">{title}</h3>
      <ul className="flex flex-col gap-2">
        {items.map((assignment) => {
          const drill = assignment.drill_detail;
          const rounds = assignment.rounds ?? drill.default_rounds;
          const minutes = assignment.duration_minutes ?? drill.default_duration_minutes;
          const people = assignment.participants.map((id) => studentsById.get(id)).filter(Boolean) as User[];
          return (
            <li
              key={assignment.id}
              className={`rounded-lg border border-rope bg-ring p-2 transition-opacity ${assignment.done ? "opacity-60" : ""}`}
              style={{ borderLeft: `5px solid ${drill.color}` }}
            >
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={assignment.done}
                  onChange={() => onTick(assignment)}
                  aria-label={t("class.markDone", { name: drill.name })}
                  className="mt-1 h-6 w-6 shrink-0 accent-glove"
                />
                <span className="text-2xl" aria-hidden>
                  {drill.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-semibold ${assignment.done ? "line-through" : ""}`}>{drill.name}</span>
                  <span className="text-xs text-smoke">
                    {[
                      rounds ? t("drills.roundsCount", { count: rounds }) : null,
                      minutes ? t("drills.minutesCount", { count: minutes }) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
              {people.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1 pl-9 text-sm">
                  {people.map((person) => (
                    <span key={person.id} className="rounded-full px-2 py-0.5" style={{ backgroundColor: `${person.color}44` }}>
                      <Avatar person={person} /> {person.display_name}
                    </span>
                  ))}
                </div>
              )}
              {!assignment.done && drill.description && (
                <div className="mt-2 pl-9">
                  <DrillDescription text={drill.description} />
                </div>
              )}
              {!assignment.done && assignment.notes && (
                <p className="mt-2 ml-9 rounded-lg bg-belt/10 p-2 text-sm">📝 {assignment.notes}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
