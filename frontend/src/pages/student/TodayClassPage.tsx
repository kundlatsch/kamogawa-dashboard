import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api } from "../../api/client";
import type { MyRoutine, SessionSummary } from "../../api/types";
import MyClass, { type MySession } from "../../components/MyClass";
import { PageHeader } from "../../components/ui";
import { formatDate } from "../../lib/dates";

const ROUTINE_KEY = ["me", "routine"];

/**
 * The student's own exercises of today's class, or of the next published one when there is
 * none today, to tick off and reorder as they train.
 */
export default function TodayClassPage() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ROUTINE_KEY,
    queryFn: async () => (await api.get<MyRoutine>("/me/routine/")).data,
    refetchInterval: 60_000,
  });
  const noClassToday = Boolean(data && data.sessions.length === 0 && !data.drafts?.length);

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={t("class.title")} />
      {isLoading && <p className="text-smoke">{t("common.loading")}</p>}
      {data && data.sessions.length === 0 && data.drafts?.length ? (
        <Empty text={t("class.notPublished")} />
      ) : null}
      {noClassToday && <NextClass />}
      {data?.sessions.map((session) => (
        <MyClass
          key={session.id}
          session={session}
          queryKey={ROUTINE_KEY}
          mapSession={(routine: MyRoutine, update) => ({ ...routine, sessions: routine.sessions.map(update) })}
        />
      ))}
    </section>
  );
}

/** No class today: the next published one, ready to tick off when it comes. */
function NextClass() {
  const { t, i18n } = useTranslation();
  const { data: upcoming, isLoading } = useQuery({
    queryKey: ["me", "upcoming"],
    queryFn: async () => (await api.get<SessionSummary[]>("/me/upcoming/")).data,
  });
  const next = upcoming?.[0];
  const key = ["me", "session", next?.id];
  const { data: session } = useQuery({
    queryKey: key,
    enabled: Boolean(next),
    // Picks up what the coach ticks off during class, without live updates.
    refetchInterval: 60_000,
    queryFn: async () => (await api.get<MySession>(`/me/sessions/${next!.id}/`)).data,
  });

  if (isLoading) return null;
  if (!next) return <Empty text={t("class.restDay")} />;
  if (!session) return <p className="text-smoke">{t("common.loading")}</p>;
  return (
    <>
      <p className="text-sm font-semibold text-belt first-letter:uppercase">
        {t("class.noClassToday")} {formatDate(session.date, i18n.language, { weekday: "long", day: "numeric", month: "long" })}
      </p>
      <MyClass session={session} queryKey={key} mapSession={(data: MySession, update) => update(data)} />
    </>
  );
}

function Empty({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-rope p-6 text-center text-smoke">
      <p>{text}</p>
      <Link to="/upcoming" className="text-sm underline hover:text-chalk">
        {t("class.seeCalendar")}
      </Link>
    </div>
  );
}
