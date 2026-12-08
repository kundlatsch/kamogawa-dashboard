import { useTranslation } from "react-i18next";

import type { Assignment, CheckIn, User } from "../../../api/types";
import DrillDescription from "../../../components/DrillDescription";
import Avatar from "../../../components/Avatar";
import { Button } from "../../../components/ui";
import { columnAssignments, studentColumn } from "../../../lib/board";
import type { ReactNode } from "react";
import type { DrillTargets } from "./AddDrillSheet";

/**
 * The board on a phone: no dragging, no wide columns. The coach picks a student (or
 * "everyone") and sees that fighter's drills for the block being taught, with big buttons
 * to add an exercise and to link a partner in the same drill.
 */
export default function MobileBoard({
  assignments,
  students,
  studentsById,
  checkInOf,
  traitsOf,
  target,
  onTarget,
  onOpen,
  onRemove,
  onAddPartner,
  onAdd,
}: {
  /** Drills of the block being taught (already filtered). */
  assignments: Assignment[];
  /** Students present in this class. */
  students: User[];
  studentsById: Map<number, User>;
  checkInOf: (studentId: number) => CheckIn | undefined;
  traitsOf: (student: User) => ReactNode;
  /** Selected column: a student id, or `0` for everyone. */
  target: number;
  onTarget: (value: number) => void;
  onOpen: (assignment: Assignment) => void;
  onRemove: (assignment: Assignment) => void;
  onAddPartner: (assignment: Assignment, studentId: number) => void;
  onAdd: (targets: DrillTargets) => void;
}) {
  const { t } = useTranslation();
  const selected = students.find((student) => student.id === target) ?? null;
  const isBroadcast = selected === null;
  const column = isBroadcast ? "broadcast" : studentColumn(selected.id);
  const shown = columnAssignments(assignments, column);
  const checkIn = selected ? checkInOf(selected.id) : undefined;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-smoke">{t("board.mobileHint")}</p>

      <div role="tablist" aria-label={t("board.targets")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button
          role="tab"
          aria-selected={isBroadcast}
          onClick={() => onTarget(0)}
          className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold ${
            isBroadcast ? "bg-belt text-ring" : "border border-rope text-smoke"
          }`}
        >
          📣 {t("board.broadcast")}
        </button>
        {students.map((student) => {
          const studentCheckIn = checkInOf(student.id);
          return (
            <button
              key={student.id}
              role="tab"
              aria-selected={!isBroadcast && student.id === selected?.id}
              onClick={() => onTarget(student.id)}
              className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm ${
                !isBroadcast && student.id === selected?.id
                  ? "border-glove bg-glove text-chalk"
                  : "border-rope text-smoke"
              }`}
            >
              <Avatar person={student} />
              <span className="max-w-32 truncate">{student.display_name}</span>
              {studentCheckIn && (
                <span aria-hidden className={studentCheckIn.has_pain ? "text-blood" : "text-belt"}>
                  {studentCheckIn.has_pain ? "🤕" : "✓"}
                </span>
              )}
            </button>
          );
        })}
        {students.length === 0 && <p className="py-2 text-xs text-smoke">{t("board.noCheckedInStudents")}</p>}
      </div>

      {selected && (
        <div className="rounded-xl border border-rope bg-canvas p-3">
          <div className="flex items-center gap-2">
            <Avatar person={selected} size="md" ring />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{selected.display_name}</p>
              <p className="text-xs text-smoke">
                {checkIn?.has_pain
                  ? t("board.painAlertNoLevel", { location: checkIn.pain_location })
                  : t("board.mobileTargetHint")}
              </p>
            </div>
          </div>
          {traitsOf(selected)}
        </div>
      )}

      <Button onClick={() => onAdd({ isBroadcast, students: isBroadcast ? [] : [selected!.id] })} className="min-h-12">
        ＋ {t("board.add")}
        {selected ? ` · ${selected.display_name}` : ""}
      </Button>

      <ul className="flex flex-col gap-2">
        {shown.length === 0 && (
          <li className="rounded-xl border border-dashed border-rope p-6 text-center text-sm text-smoke">
            {t("board.dropHere")}
          </li>
        )}
        {shown.map((assignment) => {
          const drill = assignment.drill_detail;
          const partners = assignment.participants
            .filter((id) => id !== selected?.id)
            .map((id) => studentsById.get(id))
            .filter(Boolean) as User[];
          const candidates = students.filter(
            (student) => student.id !== selected?.id && !assignment.participants.includes(student.id),
          );
          const rounds = assignment.rounds ?? drill.default_rounds;
          const minutes = assignment.duration_minutes ?? drill.default_duration_minutes;
          return (
            <li
              key={assignment.id}
              className="rounded-xl border border-rope bg-canvas"
              style={{ borderLeft: `5px solid ${drill.color}` }}
            >
              <div className="flex items-start gap-1 p-2">
                <div className="flex min-h-11 min-w-0 flex-1 items-start gap-2 p-1">
                  <span className="text-2xl" aria-hidden>
                    {drill.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{drill.name}</span>
                    <span className="text-xs text-smoke">
                      {[
                        rounds ? t("drills.roundsCount", { count: rounds }) : null,
                        minutes ? t("drills.minutesCount", { count: minutes }) : null,
                        assignment.notes ? "📝" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </div>
                <button
                  aria-label={t("board.removeDrill")}
                  onClick={() => onRemove(assignment)}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-smoke hover:text-glove"
                >
                  ✕
                </button>
              </div>
              <div className="px-2 pb-2">
                <DrillDescription text={drill.description} onEdit={() => onOpen(assignment)} className="min-h-11 text-sm" />
              </div>
              {assignment.participants.length > 1 && (
                <div className="flex flex-wrap items-center gap-1 px-3 pb-2 text-xs">
                  <span className="text-smoke">{t("board.with")}</span>
                  {partners.map((partner) => (
                    <span
                      key={partner.id}
                      className="rounded-full px-1.5 py-0.5 text-chalk"
                      style={{ backgroundColor: `${partner.color}44` }}
                    >
                      <Avatar person={partner} /> {partner.display_name}
                    </span>
                  ))}
                </div>
              )}
              {candidates.length > 0 && (
                <select
                  aria-label={t("board.addPartner")}
                  value=""
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    if (id) onAddPartner(assignment, id);
                  }}
                  className="m-2 min-h-11 w-[calc(100%-1rem)] rounded-lg border border-dashed border-rope bg-ring px-2 text-sm text-smoke"
                >
                  <option value="">🤝 {t("board.addPartner")}</option>
                  {candidates.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.display_name}
                    </option>
                  ))}
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
