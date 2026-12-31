/** The parts of a row of "What rose and what fell" that both views share. */
import { Mark } from "./mark";
import styles from "./trends.module.css";

/** The width of the arrowhead, as in the stylesheet. */
const HEAD = "0.625rem";

/** One toggle in one place, in the chart or not: focus stays on it. */
export function ChartToggle({
  name,
  slot,
  own,
  full,
  onAdd,
  onRemove,
}: {
  name: string;
  /** The mark of the skill's line; undefined when it is not on the chart. */
  slot: number | undefined;
  /** What the skill's dot says, when it has one. */
  own: string | null;
  full: boolean;
  onAdd: (toggle: Element) => void;
  onRemove: (toggle: Element) => void;
}) {
  const on = slot !== undefined;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${on ? "In chart" : "Add to chart"}: ${name}${own ? `, ${own}` : ""}`}
      disabled={!on && full}
      onClick={(e) => (on ? onRemove : onAdd)(e.currentTarget)}
      className={styles.toggle}
    >
      <span aria-hidden="true" className={styles.box}>
        {on ? <Mark slot={slot} /> : "+"}
      </span>
      <span className="max-lg:hidden">{on ? "In chart" : "Add to chart"}</span>
    </button>
  );
}

/** From then (a ring) to now (an arrowhead) on the scale the whole table shares. */
export function Track({ before, now, top }: { before: number; now: number; top: number }) {
  const up = now > before;
  const at = (share: number) => `${(share / top) * 100}%`;
  return (
    <span aria-hidden="true" className={styles.track}>
      {/* The bar stops at the arrowhead's base, so that only its tip marks the value. */}
      <span
        className={up ? styles.rose : styles.fell}
        style={{
          left: up ? at(before) : `calc(${at(now)} + ${HEAD})`,
          width: `max(0px, calc(${at(Math.abs(now - before))} - ${HEAD}))`,
        }}
      />
      <span className={styles.start} style={{ left: at(before) }} />
      <span className={up ? styles.endUp : styles.endDown} style={{ left: at(now) }} />
    </span>
  );
}
