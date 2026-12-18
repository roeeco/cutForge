// One question answered with pictures (LIDS_LINES_PROJECTS_PLAN.md §10.1 rule
// 2): a row of at most four choices, each a small line drawing over its name.
// A choice that cannot be made here is greyed but can still be tapped: it then
// says why, and offers the fix when there is one.
import { useState, type CSSProperties, type ReactNode } from 'react';

export type PictureOption<T extends string> = {
  value: T;
  label: string;
  pic: PicName;
  testId?: string;
  /** Why it cannot be made here (greyed); tapping it shows this. */
  why?: string;
  /** A fix for the reason, shown with it. */
  fix?: { label: string; run: () => void };
};

export function PictureChoice<T extends string>(props: { label: string; value: T | null; options: PictureOption<T>[]; onChange: (v: T) => void; testId?: string; children?: ReactNode; /** the section's heading already says it */ hideLabel?: boolean }) {
  const [asked, setAsked] = useState<T | null>(null);
  const why = props.options.find((o) => o.value === asked && o.why);
  return (
    <div className="field pictures-field">
      {!props.hideLabel && <span className="label">{props.label}</span>}
      {/* an explicit column count: auto-fit columns made Chrome size the rows for one column (twice as tall) */}
      <span className={`pictures n${props.options.length}`} style={{ '--n': props.options.length } as CSSProperties} role="radiogroup" aria-label={props.label} data-testid={props.testId}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === props.value}
            aria-disabled={!!o.why || undefined}
            className={[o.value === props.value ? 'on' : '', o.why ? 'off' : ''].join(' ').trim()}
            title={o.why ?? o.label}
            onClick={() => {
              if (o.why) return setAsked(asked === o.value ? null : o.value);
              setAsked(null);
              if (o.value !== props.value) props.onChange(o.value);
            }}
            data-testid={o.testId}
          >
            <Pic name={o.pic} />
            <span className="pic-label">{o.label}</span>
          </button>
        ))}
      </span>
      {why && (
        <p className="note warn-text" role="status" data-testid={`${props.testId ?? 'pictures'}-why`}>
          {why.why}
          {why.fix && (
            <>
              {' '}
              <button
                className="link"
                onClick={() => {
                  why.fix!.run();
                  setAsked(null);
                }}
                data-testid={`${props.testId ?? 'pictures'}-fix`}
              >
                {why.fix.label}
              </button>
            </>
          )}
        </p>
      )}
      {props.children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The drawings: a box seen from the front and a little above, in a 40 × 32 box.

const BOX = 'M8 14 L32 14 L32 28 L8 28 Z M32 14 L38 9 L38 23 L32 28 M8 14 L14 9 L38 9';
const PICS = {
  /** An open box: its rim open at the top. */
  open: `${BOX} M11 13 L15 10 L36 10`,
  /** A box with a lid lifted off above it. */
  liftoff: `${BOX} M6 8 L12 3 L40 3 L34 8 Z M6 8 L6 10 L34 10 L34 8 M34 10 L40 5 L40 3 M20 13 L20 11`,
  /** A cap: a shallow tray over the box, its rim down its sides (milestone 79). */
  cap: `${BOX} M6 15 L6 9 L34 9 L34 15 M34 9 L40 4 L40 10 M6 9 L12 4 L40 4`,
  /** A Flat lid: one board on the walls, its tabs showing through (milestone 79). */
  flatLid: `${BOX} M6 12 L32 12 L39 7 L13 7 Z M17 10 L19 10 M27 10 L29 10`,
  /** A Drop-in lid: a board down inside the walls, a finger hole in it (milestone 80). */
  dropinLid: `${BOX} M12 17 L30 17 L35 13 L17 13 Z M23 15 m-1.5 0 a1.5 1 0 1 0 3 0 a1.5 1 0 1 0 -3 0`,
  /** A box with its lid hinged open at the back. */
  hinged: `${BOX} M14 9 L38 9 L35 1 L11 1 Z`,
  /** A box with an arched lid. */
  arched: 'M8 18 L32 18 L32 28 L8 28 Z M32 18 L38 13 L38 23 L32 28 M8 18 Q20 4 32 18 M14 13 Q26 0 38 13',
  /** A box shut with its lid joined on. */
  fixed: `M8 14 L32 14 L32 28 L8 28 Z M32 14 L38 9 L38 23 L32 28 M8 14 L14 9 L38 9 L32 14 M8 14 L8 12 L32 12 L32 14 M32 12 L38 7 L38 9 M8 12 L14 7 L38 7`,
  /** A carton: a tall box, its tuck flap at the top. */
  carton: 'M12 9 L26 9 L26 30 L12 30 Z M26 9 L31 5 L31 26 L26 30 M12 9 L17 5 L31 5 M12 9 L10 3 L24 3 L26 9',
  /** A box with a lid on top (the Box action's *With a lid*). */
  lidded: 'M8 15 L32 15 L32 28 L8 28 Z M32 15 L38 10 L38 23 L32 28 M7 15 L7 11 L33 11 L33 15 Z M33 11 L39 6 L39 10 L33 15 M7 11 L13 6 L39 6',
  /** Footprints, from above. */
  footRect: 'M7 6 L35 6 L35 26 L7 26 Z',
  footRegular: 'M21 3 L33.1 10 L33.1 24 L21 31 L8.9 24 L8.9 10 Z',
  footRounded: 'M13 6 L29 6 Q35 6 35 12 L35 20 Q35 26 29 26 L13 26 Q7 26 7 20 L7 12 Q7 6 13 6 Z',
  footRound: 'M21 4 A12 12 0 1 1 20.99 4 Z',
  /** No lid. */
  none: `${BOX} M11 13 L15 10 L36 10`,
  /** A snap-lock bottom, from below: four flaps that lock in turn. */
  snap: 'M6 4 L34 4 L34 28 L6 28 Z M6 4 L20 16 L34 4 M6 28 L20 16 L34 28 M14 22 L26 22',
  /** A tuck bottom, from below: one flap tucked in under the front. */
  tuck: 'M6 4 L34 4 L34 28 L6 28 Z M6 22 L34 22 M10 22 Q20 30 30 22',
  /** Four flaps glued, from below. */
  flaps: 'M6 4 L34 4 L34 28 L6 28 Z M6 16 L34 16 M20 4 L20 28',
  /** Flap shapes on a board's edge (milestone 112): plain, dust, glue, hang tab. */
  flapPlain: 'M6 18 L36 18 L36 30 L6 30 Z M6 18 L12 8 L30 8 L36 18',
  flapDust: 'M6 18 L36 18 L36 30 L6 30 Z M6 18 L9 5 L33 5 L36 18',
  flapGlue: 'M6 18 L36 18 L36 30 L6 30 Z M6 18 L12 10 L30 10 L36 18 M14 14 L28 14',
  flapHang: 'M6 18 L36 18 L36 30 L6 30 Z M14 18 L14 6 Q14 3 17 3 L25 3 Q28 3 28 6 L28 18 M19 8 A2 2 0 1 0 23 8 A2 2 0 1 0 19 8',
  /** Edge endings (milestone 161): a bare edge; a tuck (square ends, round corners); a fold-over, from the side; a lip where two walls meet. */
  endNone: 'M6 18 L36 18 L36 30 L6 30 Z M6 18 L36 18',
  flapTuck: 'M6 18 L36 18 L36 30 L6 30 Z M8 18 L8 9 Q8 6 11 6 L31 6 Q34 6 34 9 L34 18',
  foldOver: 'M6 30 L36 30 M17 30 L17 9 Q17 4 21 4 Q25 4 25 9 L25 26',
  lip: 'M4 12 L22 12 L22 30 L4 30 Z M22 12 L36 6 L36 24 L22 30 M22 14 L17 15.5 L17 27 L22 28',
  /** What grows from an edge (ONE_FRAME_PLAN.md U8): a board standing up from a flat one's back edge; more of the same. */
  edgeWall: 'M4 26 L28 26 L38 18 L14 18 Z M14 18 L14 4 L38 4 L38 18',
  more: 'M10 16 m-2.2 0 a2.2 2.2 0 1 0 4.4 0 a2.2 2.2 0 1 0 -4.4 0 M21 16 m-2.2 0 a2.2 2.2 0 1 0 4.4 0 a2.2 2.2 0 1 0 -4.4 0 M32 16 m-2.2 0 a2.2 2.2 0 1 0 4.4 0 a2.2 2.2 0 1 0 -4.4 0',
  /** Joints, two boards meeting seen face on (U8): fingers; tabs through slots; a slit lock's tongue; a glue flap behind; a fold's score; a living hinge's slits. */
  jointFinger: 'M4 6 L18 6 L18 10 L22 10 L22 14 L18 14 L18 18 L22 18 L22 22 L18 22 L18 26 L4 26 Z M18 6 L38 6 L38 26 L18 26',
  jointTabslot: 'M4 22 L38 22 L38 28 L4 28 Z M12 22 L12 6 L30 6 L30 22 M15 22 L15 25.5 L19 25.5 L19 22 M23 22 L23 25.5 L27 25.5 L27 22',
  jointLock: 'M4 10 L38 10 L38 26 L4 26 Z M13 18 L29 18 M16 18 L16 14 Q21 10 26 14 L26 18',
  jointGlue: 'M4 8 L20 8 L20 28 L4 28 Z M20 8 L25 11 L25 25 L20 28 M23 8 L38 8 L38 28 L23 28',
  jointFold: 'M4 8 L38 8 L38 28 L4 28 Z M21 10 L21 13 M21 16 L21 19 M21 22 L21 25',
  /** Where a lid's lip is (D4 item 2), the lid from above and in front, its hinge at the back (top): on its front edge; on its right side; on its left. */
  lipFar: 'M9 4 L33 4 L33 20 L9 20 Z M12 20 L12 25 Q12 27 14 27 L28 27 Q30 27 30 25 L30 20 M13 4 L13 1 M29 4 L29 1',
  lipRight: 'M8 4 L28 4 L28 26 L8 26 Z M28 7 L33 7 Q35 7 35 9 L35 21 Q35 23 33 23 L28 23 M12 4 L12 1 M24 4 L24 1',
  lipLeft: 'M14 4 L34 4 L34 26 L14 26 Z M14 7 L9 7 Q7 7 7 9 L7 21 Q7 23 9 23 L14 23 M18 4 L18 1 M30 4 L30 1',
  jointLiving: 'M4 8 L38 8 L38 28 L4 28 Z M17 10 L17 17 M17 20 L17 26 M21 8 L21 14 M21 17 L21 23 M25 10 L25 17 M25 20 L25 26',
  /** Boolean diagrams for two selected shapes: Join, A minus B, B minus A, Intersection. */
  combJoin: 'M5 10 H21 V26 H5 Z M21 10 A8 8 0 1 1 21 22',
  combCutA: 'M5 10 H23 V26 H5 Z M23 9 A7.5 7.5 0 1 0 23 23 M23 11 L23 21 M26 12 L26 20 M29 14 L29 18',
  combCutB: 'M7 12 L7 22 M10 12 L10 22 M13 12 L13 22 M25 8 A8 8 0 1 1 25 24 A8 8 0 1 1 25 8 Z',
  combIntersect: 'M15 10 H23 V22 H15 Z M15 10 A8 8 0 0 1 15 22',
  /** Pop-up 90° Stage placement diagrams (32x42): Stand, Raised, Step, Backdrop, Floor. */
  popStand: 'M4 26 H38 M14 26 V8 H28 V26',
  popRaised: 'M4 26 H38 M18 26 V18 M14 18 V4 H28 V18 Z',
  popStep: 'M4 26 H16 V19 H26 V26 H38 M16 19 V6 H26 V19',
  popBackdrop: 'M8 26 V6 H22 V26 M12 10 H18 V22 H12 Z M22 26 H38',
  popFloor: 'M8 6 V26 H38 M16 26 V23 H30 V26',
  /** Pop-up 180° V-Slot destinations: Fold, first page, second page. */
  popVFold: 'M4 22 L21 26 L38 22 M21 26 V10 M14 24 V11 L21 13 L28 11 V24',
  popVFirst: 'M4 22 L21 26 L38 22 M21 26 V12 M8 23 V13 L17 15 V25 Z',
  popVSecond: 'M4 22 L21 26 L38 22 M21 26 V12 M25 25 V15 L34 13 V23 Z',
  /** Waffle crossing slice families. */
  waffle: 'M6 12 L24 7 L36 12 L18 17 Z M9 18 L27 13 M15 21 L33 16 M12 10 V25 M21 13 V27 M30 10 V25',
} as const;

export type PicName = keyof typeof PICS;

export function Pic({ name, size = 40 }: { name: PicName; size?: number }) {
  return (
    <svg className="pic" viewBox="0 0 42 32" width={size} height={(size * 32) / 42} aria-hidden>
      <path d={PICS[name]} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
