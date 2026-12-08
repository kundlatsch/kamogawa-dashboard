import { useTranslation } from "react-i18next";

const highlight = "rounded-md border-l-4 border-belt bg-belt/10 px-2 py-1 text-left whitespace-pre-line text-chalk";

/**
 * An exercise's description, highlighted so it stands out when reading a class.
 *
 * With `onEdit` it is the only place on a board card that opens the edit form: tapping
 * anywhere else (to scroll or drag) does nothing. Without a description it shows a hint
 * so the card can still be opened.
 */
export default function DrillDescription({
  text,
  onEdit,
  className = "text-sm",
}: {
  text: string;
  onEdit?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const trimmed = text.trim();
  if (!onEdit) return trimmed ? <p className={`${highlight} ${className}`}>{trimmed}</p> : null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onEdit();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      title={t("drills.editHint")}
      aria-label={trimmed ? `${t("drills.edit")}: ${trimmed}` : t("drills.edit")}
      className={`block w-full ${className} ${
        trimmed
          ? `${highlight} hover:bg-belt/20`
          : "rounded-md border border-dashed border-rope px-2 py-1 text-left text-smoke hover:text-chalk"
      }`}
    >
      {trimmed || `✎ ${t("drills.addDescription")}`}
    </button>
  );
}
