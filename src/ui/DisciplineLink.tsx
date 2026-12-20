// The discipline name in the left menu. Clicking the name opens the discipline
// page; the arrow before it is the <summary> marker and still expands or
// collapses the calculator list. The click on the name does not toggle the
// list, so the two actions stay separate.
import { LABELS } from "./labels";

export function DisciplineLink({
  name,
  current,
  onOpen,
}: {
  name: string;
  current: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="disc-link"
      aria-current={current ? "page" : undefined}
      title={LABELS.discipline.openPage(name)}
      onClick={(e) => {
        // The summary would otherwise expand or collapse the list under it.
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
    >
      {name}
    </button>
  );
}
