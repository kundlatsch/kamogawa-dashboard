import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { api } from "../../api/client";
import MyClass, { type MySession } from "../../components/MyClass";
import { formatDate } from "../../lib/dates";

/** One published class (also a future one) with the student's exercises to tick off and reorder. */
export default function ClassPage() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().sessionId);
  const key = ["me", "session", id];
  const { data: session, isError } = useQuery({
    queryKey: key,
    // Picks up what the coach ticks off during class, without live updates.
    refetchInterval: 60_000,
    queryFn: async () => (await api.get<MySession>(`/me/sessions/${id}/`)).data,
  });

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6">
      <Link to="/upcoming" className="text-sm text-smoke hover:text-chalk">
        ← {t("nav.upcoming")}
      </Link>
      {isError && <p className="text-glove">{t("studentCalendar.notFound")}</p>}
      {!session && !isError && <p className="text-smoke">{t("common.loading")}</p>}
      {session && (
        <>
          <h1 className="font-display text-3xl tracking-wide uppercase first-letter:uppercase md:text-4xl">
            {formatDate(session.date, i18n.language, { weekday: "long", day: "numeric", month: "long" })}
          </h1>
          <MyClass session={session} queryKey={key} mapSession={(data: MySession, update) => update(data)} />
        </>
      )}
    </section>
  );
}
