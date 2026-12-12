import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  defaultAnimateLayoutChanges,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  type AnimateLayoutChanges,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { reorderPending, type ClassBlockGroup, type ClassItem } from "../lib/classPlan";
import { blockStartTime } from "../lib/dates";
import Avatar from "./Avatar";
import DrillDescription from "./DrillDescription";

/** Cards only move up and down, and never out of their block. */
const insideBlock: Modifier = ({ transform, draggingNodeRect: card, containerNodeRect: list }) => {
  const y = card && list ? Math.min(Math.max(transform.y, list.top - card.top), list.bottom - card.bottom) : transform.y;
  return { ...transform, x: 0, y };
};

// Blocks are short: scroll gently, and only close to the edge, so the card doesn't run away.
const autoScroll = { acceleration: 3, threshold: { x: 0, y: 0.12 } };

// Ticking an exercise off changes the order without a drag: slide the cards to their new place.
const animateLayoutChanges: AnimateLayoutChanges = (args) =>
  args.isSorting || args.wasDragging ? defaultAnimateLayoutChanges(args) : true;

/**
 * The exercises of a class, block by block, to follow while it happens: tap one to tick it
 * off (it moves to the bottom of its block), press and hold it to drag it to another place.
 * Shared by the coach and the student; each page saves to its own tracking.
 */
export default function ClassChecklist({
  groups,
  startTime,
  defaultOpen = false,
  onTick,
  onReorder,
}: {
  groups: ClassBlockGroup[];
  startTime: string | null;
  /** Whether blocks start unfolded. */
  defaultOpen?: boolean;
  onTick: (item: ClassItem) => void;
  /** Ids of one block, in their new order. */
  onReorder: (ids: number[]) => void;
}) {
  const { t } = useTranslation();
  const [toggled, setToggled] = useState<Set<number | null>>(new Set());
  const toggle = (key: number | null) =>
    setToggled((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-smoke">{t("class.howTo")}</p>
      <ol className="flex flex-col gap-3">
        {groups.map((group) => {
          const key = group.block?.id ?? null;
          return (
            <BlockSection
              key={key ?? "none"}
              group={group}
              time={group.block?.mode === "COLLECTIVE" ? blockStartTime(startTime, group.block.start_offset_minutes) : null}
              open={toggled.has(key) !== defaultOpen}
              onToggle={() => toggle(key)}
              onTick={onTick}
              onReorder={onReorder}
            />
          );
        })}
      </ol>
    </div>
  );
}

/** How much of the class is done. */
export function ClassProgress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  if (total === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-ring" aria-hidden>
        <div className="h-full bg-glove transition-all" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <span className="text-sm text-smoke">{t("class.progress", { done, total })}</span>
    </div>
  );
}

function BlockSection({
  group,
  time,
  open,
  onToggle,
  onTick,
  onReorder,
}: {
  group: ClassBlockGroup;
  time: string | null;
  open: boolean;
  onToggle: () => void;
  onTick: (item: ClassItem) => void;
  onReorder: (ids: number[]) => void;
}) {
  const { t } = useTranslation();
  const name = group.block?.name ?? t("board.noBlock");
  const finished = group.done === group.total;
  return (
    <li
      className="rounded-xl border border-rope bg-canvas"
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
      {open && <SortableExercises items={group.items} onTick={onTick} onReorder={onReorder} />}
    </li>
  );
}

function SortableExercises({
  items,
  onTick,
  onReorder,
}: {
  items: ClassItem[];
  onTick: (item: ClassItem) => void;
  onReorder: (ids: number[]) => void;
}) {
  const { t } = useTranslation();
  // Press and hold on both mouse and touch, so a tap still ticks and a swipe still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const pending = new Set(items.filter((item) => !item.done).map((item) => item.id));
  // What is done stays at the bottom: only pending exercises can be dropped on.
  const overPending: CollisionDetection = (args) =>
    closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => pending.has(Number(c.id))) });

  const nameOf = (id: number | string) => items.find((item) => item.id === id)?.drill.name ?? "";
  const placeOf = (id: number | string) => items.findIndex((item) => item.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => t("class.drag.start", { name: nameOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over ? t("class.drag.over", { name: nameOf(active.id), place: placeOf(over.id) }) : undefined,
    onDragEnd: ({ active, over }) =>
      over ? t("class.drag.end", { name: nameOf(active.id), place: placeOf(over.id) }) : undefined,
    onDragCancel: ({ active }) => t("class.drag.cancel", { name: nameOf(active.id) }),
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onReorder(reorderPending(items, Number(active.id), Number(over.id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={overPending}
      modifiers={[insideBlock]}
      autoScroll={autoScroll}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t("class.drag.instructions") } }}
      onDragStart={() => navigator.vibrate?.(30)}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2 border-t border-rope p-3">
          {items.map((item) => (
            <ExerciseCard key={item.id} item={item} onTick={() => onTick(item)} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function ExerciseCard({ item, onTick }: { item: ClassItem; onTick: () => void }) {
  const { t } = useTranslation();
  const { drill, done } = item;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: { draggable: done },
    animateLayoutChanges,
  });
  const details = [
    item.rounds ? t("drills.roundsCount", { count: item.rounds }) : null,
    item.minutes ? t("drills.minutesCount", { count: item.minutes }) : null,
  ].filter(Boolean);

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={`relative rounded-lg border bg-ring p-2 select-none [-webkit-touch-callout:none] ${
        isDragging ? "z-10 border-belt shadow-lg shadow-black" : "border-rope"
      }`}
      style={{ borderLeft: `5px solid ${drill.color}`, transform: CSS.Translate.toString(transform), transition }}
    >
      {/* Fades the content, not the card, so cards sliding under each other stay readable. */}
      <div className={done ? "opacity-60" : ""}>
        <div className="flex items-start gap-1">
          <button
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={t("class.markDone", { name: drill.name })}
            disabled={item.doneByCoach}
            onClick={onTick}
            className="flex min-h-11 min-w-0 flex-1 items-start gap-3 text-left disabled:cursor-default"
          >
            <span
              aria-hidden
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 font-bold ${
                // Ticked by the coach: gold, and the student can't untick it.
                item.doneByCoach
                  ? "border-belt bg-belt text-ring"
                  : done
                    ? "border-glove bg-glove text-chalk"
                    : "border-smoke"
              }`}
            >
              {done ? "✓" : ""}
            </span>
            <span className="text-2xl" aria-hidden>
              {drill.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block font-semibold ${done ? "line-through" : ""}`}>{drill.name}</span>
              <span className="flex flex-wrap gap-x-3 text-xs text-smoke">
                {done && !item.doneByCoach && <span className="font-semibold text-belt">{t("class.done")}</span>}
                {details.length > 0 && <span>{details.join(" · ")}</span>}
                {item.isBroadcast && <span>📣 {t("class.general")}</span>}
              </span>
            </span>
          </button>
          {!done && (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              aria-label={t("class.drag.handle", { name: drill.name })}
              className="flex h-11 w-9 shrink-0 cursor-grab items-center justify-center text-xl text-smoke hover:text-chalk"
            >
              ⠿
            </button>
          )}
        </div>
        {item.people.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-1 pl-10 text-sm">
            {item.people.map((person) => (
              <span key={person.id} className="rounded-full px-2 py-0.5" style={{ backgroundColor: `${person.color}44` }}>
                <Avatar person={person} /> {person.username ?? person.display_name}
              </span>
            ))}
          </div>
        )}
        {!done && drill.description && (
          <div className="mt-2 pl-10">
            <DrillDescription text={drill.description} />
          </div>
        )}
        {!done && item.notes && <p className="mt-2 ml-10 rounded-lg bg-belt/10 p-2 text-sm">📝 {item.notes}</p>}
        {!done && drill.youtube_url && (
          <a
            href={drill.youtube_url}
            target="_blank"
            rel="noreferrer"
            className="mt-2 ml-10 inline-block text-sm text-smoke underline hover:text-chalk"
          >
            🎬 {t("drills.video")}
          </a>
        )}
      </div>
    </li>
  );
}
