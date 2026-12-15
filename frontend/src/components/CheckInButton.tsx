import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { api } from "../api/client";
import type { CheckInState } from "../api/types";
import { formatDate, toISODate } from "../lib/dates";
import { Button, Input, Modal } from "./ui";

/** How far ahead of class check-in is due, e.g. "2 hours" or "90 minutes". */
function leadTime(t: TFunction, minutes: number): string {
  return minutes % 60 === 0 ? t("checkin.leadHours", { count: minutes / 60 }) : t("checkin.leadMinutes", { count: minutes });
}

/**
 * Student check-in for one class: confirm presence before the deadline, with an optional pain report.
 * Past the deadline and until class starts, a student who hasn't checked in may still do it, as late.
 * Until class starts a student may also cancel their check-in; the coach is notified.
 */
export default function CheckInButton({ sessionId, state }: { sessionId: number; state: CheckInState }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [alreadyIn, setAlreadyIn] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["me"] });
  const cancel = useMutation({
    mutationFn: async () => api.delete(`/me/checkins/${sessionId}/`),
    onSuccess: () => {
      setConfirmingCancel(false);
      setAlreadyIn(false);
      refresh();
    },
  });
  const cancelClosed = isAxiosError(cancel.error) && cancel.error.response?.data?.code === "closed";

  const deadline = new Date(state.deadline);
  const time = deadline.toLocaleTimeString(i18n.language, { hour: "2-digit", minute: "2-digit" });
  const sameDay = toISODate(deadline) === toISODate(new Date());
  const until = sameDay
    ? t("checkin.until", { time })
    : t("checkin.untilDate", { date: formatDate(toISODate(deadline), i18n.language, { day: "numeric", month: "short" }), time });
  const mine = state.mine;
  const lead = leadTime(t, state.deadline_minutes);
  const canCheckInLate = !state.open && state.late_open && !mine;
  const canCancel = Boolean(mine) && state.cancel_open;
  const openForm = () => {
    setEditing(true);
    refresh(); // the coach may have checked the student in since this screen loaded
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {mine ? (
        <span className="rounded-full bg-belt/20 px-3 py-1 font-semibold text-belt">
          ✓ {t("checkin.confirmed")}
          {mine.added_by_coach && <span> · {t("checkin.byCoach")}</span>}
          {mine.has_pain && <span className="text-glove"> · 🤕 {t("checkin.withPain")}</span>}
          {mine.late && <span className="text-belt"> · ⏰ {t("checkin.late")}</span>}
        </span>
      ) : (
        !state.open && !canCheckInLate && <span className="text-smoke">{t("checkin.notCheckedIn")}</span>
      )}
      {state.open ? (
        <>
          <Button
            variant={mine ? "ghost" : "primary"}
            // Comfortable thumb target on phones; compact from md up.
            className="max-md:min-h-11 md:!py-1"
            onClick={() => openForm()}
          >
            {mine ? t("checkin.edit") : `✋ ${t("checkin.confirm")}`}
          </Button>
          <span className="text-xs text-smoke">{until}</span>
        </>
      ) : canCheckInLate ? (
        <>
          <Button className="max-md:min-h-11 md:!py-1" onClick={() => openForm()}>
            ✋ {t("checkin.confirmLate")}
          </Button>
          <span className="w-full text-xs text-belt">{t("checkin.lateWarning", { lead })}</span>
        </>
      ) : (
        !canCancel && <span className="text-xs text-smoke">· {t("checkin.closed")}</span>
      )}
      {canCancel && (
        <button
          className="rounded-md px-2 py-2 text-xs text-smoke underline hover:text-glove md:p-0"
          onClick={() => {
            cancel.reset();
            setConfirmingCancel(true);
          }}
        >
          {t("checkin.cancel")}
        </button>
      )}
      {alreadyIn && mine && !mine.late && (
        <p role="status" className="w-full rounded-md border border-belt/50 bg-belt/10 px-2 py-1 text-xs text-belt">
          {t("checkin.alreadyIn")}
        </p>
      )}
      {mine?.late && (
        <p role="status" className="w-full rounded-md border border-belt/50 bg-belt/10 px-2 py-1 text-xs text-belt">
          ⏰ {t("checkin.lateDone", { lead })}
        </p>
      )}
      {confirmingCancel && (
        <Modal title={t("checkin.cancelTitle")} onClose={() => setConfirmingCancel(false)}>
          <p className="text-sm">{t("checkin.cancelConfirm")}</p>
          {!state.open && <p className="mt-2 text-xs text-belt">⏰ {t("checkin.cancelLateNote")}</p>}
          {cancel.isError && (
            <p className="mt-2 text-sm text-glove">{t(cancelClosed ? "checkin.cancelClosed" : "checkin.cancelError")}</p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setConfirmingCancel(false)}>
              {t("checkin.cancelKeep")}
            </Button>
            <Button type="button" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              {t("checkin.cancelYes")}
            </Button>
          </div>
        </Modal>
      )}
      {editing && (state.open || canCheckInLate) && (
        <CheckInForm
          sessionId={sessionId}
          state={state}
          lateNotice={canCheckInLate ? t("checkin.lateWarning", { lead }) : null}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            refresh();
          }}
          onAlreadyCheckedIn={() => {
            // The coach checked the student in while this screen was out of date: show it instead.
            setEditing(false);
            setAlreadyIn(true);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function CheckInForm({
  sessionId,
  state,
  lateNotice,
  onClose,
  onSaved,
  onAlreadyCheckedIn,
}: {
  sessionId: number;
  state: CheckInState;
  lateNotice: string | null;
  onClose: () => void;
  onSaved: () => void;
  onAlreadyCheckedIn: () => void;
}) {
  const { t } = useTranslation();
  const [hasPain, setHasPain] = useState(state.mine?.has_pain ?? false);
  const [location, setLocation] = useState(state.mine?.pain_location ?? "");
  const [level, setLevel] = useState(state.mine?.pain_level ?? 3);
  const [notes, setNotes] = useState(state.mine?.notes ?? "");
  const save = useMutation({
    mutationFn: async () =>
      api.put(`/me/checkins/${sessionId}/`, {
        has_pain: hasPain,
        pain_location: hasPain ? location.trim() : "",
        pain_level: hasPain ? level : null,
        notes: notes.trim(),
      }),
    onSuccess: onSaved,
    onError: (error) => {
      if (isAxiosError(error) && error.response?.status === 409) onAlreadyCheckedIn();
    },
  });
  const closed = isAxiosError(save.error) && save.error.response?.data?.code === "closed";

  return (
    <Modal title={t("checkin.title")} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {lateNotice && <p className="rounded-md border border-belt/50 bg-belt/10 px-2 py-1 text-xs text-belt">⏰ {lateNotice}</p>}
        <div className="flex gap-2" role="radiogroup">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              role="radio"
              aria-checked={hasPain === value}
              onClick={() => setHasPain(value)}
              className={`flex-1 rounded-md border px-3 py-2 text-sm font-semibold ${
                hasPain === value ? (value ? "border-blood bg-blood/20" : "border-belt bg-belt/15") : "border-rope text-smoke"
              }`}
            >
              {value ? `🤕 ${t("checkin.hasPain")}` : `💪 ${t("checkin.noPain")}`}
            </button>
          ))}
        </div>
        {hasPain && (
          <>
            <Input
              label={t("checkin.painLocation")}
              placeholder={t("checkin.painLocationPlaceholder")}
              value={location}
              maxLength={120}
              onChange={(e) => setLocation(e.target.value)}
              required
            />
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-smoke">{t("checkin.painLevel", { level })}</span>
              <input
                type="range"
                min={0}
                max={10}
                value={level}
                onChange={(e) => setLevel(Number(e.target.value))}
                className="accent-[var(--color-blood)]"
              />
            </label>
          </>
        )}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-smoke">{t("checkin.notes")}</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-md border border-rope bg-ring px-3 py-2 text-chalk outline-none focus:border-glove"
          />
        </label>
        {save.isError && <p className="text-sm text-glove">{t(closed ? "checkin.errorClosed" : "checkin.error")}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {t("checkin.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
