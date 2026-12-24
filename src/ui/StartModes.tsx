// The level switch on the welcome screens (the owner, 6 December 2026): Guided, Quick build and Workshop, chosen
// before a design is started. Guided has a welcome screen of its own, so a switch to or from it changes which
// welcome screen shows; the screen stays open either way. Hidden when a class locks the level.
import { useStore, useT } from "../store/store";
import { useMode } from "../easy/features";
import { levels, MODE_HELP, MODE_NAME, setMode } from "../easy/mode";

export function StartModes() {
  const t = useT();
  const mode = useMode();
  const locked = useStore((s) => !!s.viewPrefs.modeLocked);
  // the help without its level's name before it (*Workshop: every tool…*)
  const help = t(MODE_HELP[mode]).replace(/^[^:]+:\s*/, "");
  // one level offered (easy/offered.ts OFFERED_LEVELS): nothing to switch
  if (locked || levels().length < 2) return null;
  return (
    <div className="start-modes" data-testid="start-modes">
      <div
        className="seg mode-seg"
        role="radiogroup"
        aria-label={t("start.mode")}
      >
        {levels().map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={m === mode}
            className={m === mode ? "on" : ""}
            title={t(MODE_HELP[m])}
            onClick={() => {
              if (m === mode) return;
              setMode(m);
              // the welcome screen of the level chosen (Guided's shows over an empty design too)
              useStore.setState({ needsMaterial: true });
            }}
            data-testid={`start-mode-${m}`}
          >
            {t(MODE_NAME[m])}
          </button>
        ))}
      </div>
      <small className="start-mode-help" data-testid="start-mode-help">
        {help.charAt(0).toUpperCase() + help.slice(1)}
      </small>
    </div>
  );
}
