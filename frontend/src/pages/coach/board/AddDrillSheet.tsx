import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../../../api/client";
import type { Drill, DrillCategory, SessionBlock, TrainingSession, User } from "../../../api/types";
import Avatar from "../../../components/Avatar";
import DrillCard, { CategoryLabel } from "../../../components/DrillCard";
import { ColorPicker, EmojiPicker } from "../../../components/pickers";
import { Button } from "../../../components/ui";
import { sortByName } from "../../../lib/board";

/** Where a new exercise goes: everyone in the class, or the picked students. */
export interface DrillTargets {
  isBroadcast: boolean;
  students: number[];
}

const DEFAULT_COLOR = "#d62828";

/**
 * One sheet to place an exercise in the class: pick who does it (one student, a pair, a
 * group, or everyone), then tap a library exercise or type a brand-new one. Built for the
 * phone: big targets, no dragging, and it stays open so a whole class can be planned.
 */
export default function AddDrillSheet({
  session,
  blocks,
  activeBlock,
  students,
  drills,
  categories,
  targets,
  onClose,
}: {
  session: TrainingSession;
  blocks: SessionBlock[];
  /** Block shown on the board; new drills land in it unless the coach picks another. */
  activeBlock: number | "none";
  /** Students present in this class: the people an exercise can be given to. */
  students: User[];
  drills: Drill[];
  categories: DrillCategory[];
  /** Targets the sheet opened with (a column tap): `[]` means everyone. */
  targets: DrillTargets;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [broadcast, setBroadcast] = useState(targets.isBroadcast || students.length === 0);
  const [picked, setPicked] = useState<number[]>(targets.students);
  const [block, setBlock] = useState<number | null>(activeBlock === "none" ? null : activeBlock);
  const [mode, setMode] = useState<"library" | "new">("library");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [emoji, setEmoji] = useState("🥊");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [category, setCategory] = useState<number | null>(null);
  const [rounds, setRounds] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const matching = sortByName(
    drills.filter((drill) => drill.name.toLowerCase().includes(search.trim().toLowerCase())),
    i18n.language,
  );

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["assignments", session.id] });
    queryClient.invalidateQueries({ queryKey: ["drills"] });
  };
  const payload = () => ({
    session: session.id,
    is_broadcast: broadcast,
    participants: broadcast ? [] : picked,
    block,
  });

  const place = useMutation({
    mutationFn: async (drill: Drill) => api.post("/assignments/", { ...payload(), drill: drill.id }),
    onSuccess: (_response, drill) => {
      setAdded(drill.name);
      refresh();
    },
  });

  const create = useMutation({
    mutationFn: async () =>
      api.post("/assignments/with-drill/", {
        ...payload(),
        drill: {
          name: name.trim(),
          description: description.trim(),
          emoji,
          color,
          category,
          default_rounds: rounds,
          default_duration_minutes: minutes,
        },
        rounds,
        duration_minutes: minutes,
      }),
    onSuccess: () => {
      setAdded(name.trim());
      setName("");
      setDescription("");
      setRounds(null);
      setMinutes(null);
      refresh();
    },
  });

  const noTarget = !broadcast && picked.length === 0;
  const toggle = (id: number) => {
    setBroadcast(false);
    setPicked((current) => (current.includes(id) ? current.filter((p) => p !== id) : [...current, id]));
  };
  const numberOrNull = (value: string) => (value === "" ? null : Math.max(0, Number(value)));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t("board.add")}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl border border-rope bg-canvas shadow-2xl md:rounded-xl"
      >
        <header className="flex items-center justify-between gap-2 border-b border-rope p-4">
          <h2 className="font-display text-2xl tracking-wide uppercase">{t("board.add")}</h2>
          <button
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded-md px-2 text-2xl text-smoke hover:text-chalk"
          >
            ✕
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <section>
            <p className="mb-1 text-xs font-semibold tracking-wide text-smoke uppercase">{t("board.targets")}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={broadcast}
                onClick={() => {
                  setBroadcast(true);
                  setPicked([]);
                }}
                className={`min-h-10 rounded-full px-3 text-sm font-semibold ${
                  broadcast ? "bg-belt text-ring" : "border border-rope text-smoke hover:text-chalk"
                }`}
              >
                📣 {t("board.broadcast")}
              </button>
              {students.map((student) => (
                <button
                  key={student.id}
                  type="button"
                  aria-pressed={!broadcast && picked.includes(student.id)}
                  onClick={() => toggle(student.id)}
                  className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm ${
                    !broadcast && picked.includes(student.id)
                      ? "border-glove bg-glove text-chalk"
                      : "border-rope text-smoke hover:text-chalk"
                  }`}
                >
                  <Avatar person={student} /> {student.display_name}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-smoke">{t("board.linkHint")}</p>
            {students.length === 0 && <p className="mt-1 text-xs text-belt">{t("board.noStudentsToday")}</p>}
          </section>

          {blocks.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <span className="text-smoke">{t("board.block")}</span>
              <select
                value={block ?? ""}
                onChange={(event) => setBlock(event.target.value === "" ? null : Number(event.target.value))}
                className="min-h-10 flex-1 rounded-md border border-rope bg-ring px-2 text-chalk"
              >
                <option value="">{t("board.noBlockOption")}</option>
                {blocks.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div role="tablist" aria-label={t("board.add")} className="flex rounded-md border border-rope p-0.5 text-sm">
            {(["library", "new"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={`min-h-10 flex-1 rounded px-2 font-semibold ${
                  mode === value ? "bg-glove text-chalk" : "text-smoke hover:text-chalk"
                }`}
              >
                {t(value === "library" ? "board.fromLibrary" : "board.newExercise")}
              </button>
            ))}
          </div>

          {added && !create.isPending && (
            <p role="status" className="rounded-lg bg-belt/15 px-3 py-2 text-sm text-belt">
              ✓ {t("board.added", { name: added })}
            </p>
          )}
          {(place.isError || create.isError) && <p className="text-sm text-glove">{t("board.error")}</p>}

          {mode === "library" ? (
            <>
              <input
                aria-label={t("drills.search")}
                placeholder={t("drills.search")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-h-11 rounded-md border border-rope bg-ring px-3 text-sm"
              />
              <ul className="flex flex-col gap-2">
                {matching.map((drill) => {
                  const drillCategory = drill.category == null ? undefined : categoriesById.get(drill.category);
                  return (
                    <li key={drill.id}>
                      <button
                        type="button"
                        disabled={noTarget || place.isPending}
                        onClick={() => place.mutate(drill)}
                        className="flex w-full items-center gap-2 rounded-lg border border-rope bg-ring p-2 text-left hover:border-smoke disabled:opacity-50"
                        style={{ borderLeft: `4px solid ${drill.color}` }}
                      >
                        <span className="text-2xl" aria-hidden>
                          {drill.emoji}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{drill.name}</span>
                          <span className="flex flex-wrap gap-x-2 text-xs text-smoke">
                            {drillCategory && <CategoryLabel name={drillCategory.name} color={drillCategory.color} />}
                            {drill.default_rounds ? t("drills.roundsCount", { count: drill.default_rounds }) : null}
                            {drill.default_duration_minutes
                              ? t("drills.minutesCount", { count: drill.default_duration_minutes })
                              : null}
                          </span>
                        </span>
                        <span className="text-xl text-glove" aria-hidden>
                          ＋
                        </span>
                      </button>
                    </li>
                  );
                })}
                {matching.length === 0 && <li className="text-sm text-smoke">{t("drills.empty")}</li>}
              </ul>
            </>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) create.mutate();
              }}
            >
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-smoke">{t("drills.name")}</span>
                <input
                  autoFocus
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="min-h-11 rounded-md border border-rope bg-ring px-3 text-chalk outline-none focus:border-glove"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-smoke">{t("drills.description")}</span>
                <textarea
                  rows={3}
                  value={description}
                  placeholder={t("drills.descriptionPlaceholder")}
                  onChange={(event) => setDescription(event.target.value)}
                  className="rounded-md border border-rope bg-ring px-3 py-2 text-chalk outline-none focus:border-glove"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-smoke">{t("drills.rounds")}</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={rounds ?? ""}
                    onChange={(event) => setRounds(numberOrNull(event.target.value))}
                    className="min-h-11 rounded-md border border-rope bg-ring px-3 text-chalk"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-smoke">{t("drills.minutes")}</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={minutes ?? ""}
                    onChange={(event) => setMinutes(numberOrNull(event.target.value))}
                    className="min-h-11 rounded-md border border-rope bg-ring px-3 text-chalk"
                  />
                </label>
              </div>
              <div className="mx-auto w-44">
                <DrillCard
                  drill={{
                    name: name || t("drills.untitled"),
                    emoji,
                    color,
                    thumbnail_url: "",
                    youtube_url: "",
                    default_rounds: rounds,
                    default_duration_minutes: minutes,
                  }}
                  compact
                />
              </div>
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((open) => !open)}
                className="self-start text-xs text-smoke underline hover:text-chalk"
              >
                {more ? "▴" : "▾"} {t("board.moreOptions")}
              </button>
              {more && (
                <>
                  <EmojiPicker value={emoji} onChange={setEmoji} />
                  <ColorPicker value={color} onChange={setColor} />
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="text-smoke">{t("drills.category")}</span>
                    <select
                      value={category ?? ""}
                      onChange={(event) => setCategory(event.target.value ? Number(event.target.value) : null)}
                      className="min-h-11 rounded-md border border-rope bg-ring px-3 text-chalk"
                    >
                      <option value="">{t("drills.noCategory")}</option>
                      {categories.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <Button type="submit" disabled={noTarget || !name.trim() || create.isPending} className="min-h-11">
                {t("board.createAndAdd")}
              </Button>
            </form>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-rope p-4">
          <Button variant="ghost" onClick={onClose} className="min-h-11">
            {t("common.done")}
          </Button>
        </footer>
      </div>
    </div>
  );
}
