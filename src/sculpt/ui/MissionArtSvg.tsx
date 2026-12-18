// Bespoke symbolic origami-math SVG illustrations for all 15 Shapes math missions.
// Strictly WASM-free and text-free (safe for EN/HE RTL and tests/i18n.test.ts).
import type { ReactNode } from 'react';

const INK = '#232b38';
const FOLD = '#0f766e';
const MATH = '#ea580c';
const PAPER = '#fffdf8';
const SHADE = '#ece2d0';
const TEAL = '#d6f1ed';
const AMBER = '#fde68a';
const AMBER_DARK = '#d97706';

const ARTS: Record<string, ReactNode> = {
  // 1. The Rice Cup: open-top prism cup filled with amber grains + dashed fold flaps
  'shapes-rice-cup': (
    <>
      <polygon points="50,36 110,36 102,90 58,90" fill={PAPER} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <polygon points="50,36 110,36 102,48 58,48" fill={AMBER} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <line x1={80} y1={48} x2={80} y2={90} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
      <path d="M52,36 L44,22 L62,28 M108,36 L116,22 L98,28" fill={TEAL} stroke={FOLD} strokeWidth={1.8} strokeDasharray="3 2" strokeLinejoin="round" />
      <circle cx={68} cy={41} r={2} fill={AMBER_DARK} />
      <circle cx={78} cy={39} r={2.2} fill={AMBER_DARK} />
      <circle cx={90} cy={42} r={2} fill={AMBER_DARK} />
      <circle cx={84} cy={44} r={1.8} fill={AMBER_DARK} />
      <path d="M122,36 L122,90 M118,36 L126,36 M118,90 L126,90" stroke={MATH} strokeWidth={2} />
    </>
  ),

  // 2. My Geometric House: house with gable roof unfolding side flaps
  'shapes-geo-house': (
    <>
      <polygon points="36,56 52,56 52,88 36,88" fill={TEAL} stroke={FOLD} strokeWidth={1.8} strokeDasharray="4 3" />
      <polygon points="108,56 124,56 124,88 108,88" fill={TEAL} stroke={FOLD} strokeWidth={1.8} strokeDasharray="4 3" />
      <rect x={52} y={56} width={56} height={32} fill={PAPER} stroke={INK} strokeWidth={2.5} />
      <polygon points="48,56 80,26 112,56" fill={AMBER} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <rect x={72} y={68} width={16} height={20} rx={2} fill={SHADE} stroke={INK} strokeWidth={2} />
      <line x1={52} y1={56} x2={52} y2={88} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
      <line x1={108} y1={56} x2={108} y2={88} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
    </>
  ),

  // 3. Mirror-Twin Sculpture: two mirrored asymmetric halves across a dashed reflection axis
  'shapes-mirror-twins': (
    <>
      <polygon points="30,86 72,86 72,30 52,30 52,56 30,56" fill={PAPER} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <polygon points="130,86 88,86 88,30 108,30 108,56 130,56" fill={TEAL} stroke={FOLD} strokeWidth={2.4} strokeLinejoin="round" />
      <line x1={80} y1={16} x2={80} y2={94} stroke={MATH} strokeWidth={2.2} strokeDasharray="5 4" />
      <path d="M62,22 L76,22 M98,22 L84,22" stroke={MATH} strokeWidth={2} strokeLinecap="round" />
      <polygon points="56,18 56,26 62,22" fill={MATH} />
      <polygon points="104,18 104,26 98,22" fill={MATH} />
    </>
  ),

  // 4. Paper Budget Tower: stacked tapered tower standing stable with height bar
  'shapes-paper-tower': (
    <>
      <line x1={26} y1={92} x2={134} y2={92} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      <polygon points="54,92 106,92 98,64 62,64" fill={PAPER} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <polygon points="62,64 98,64 92,38 68,38" fill={TEAL} stroke={FOLD} strokeWidth={2.2} strokeLinejoin="round" />
      <polygon points="68,38 92,38 80,18" fill={AMBER} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <line x1={80} y1={18} x2={80} y2={92} stroke={FOLD} strokeWidth={1.6} strokeDasharray="3 3" />
      <path d="M122,18 L122,92 M117,18 L127,18 M117,92 L127,92" stroke={MATH} strokeWidth={2} />
    </>
  ),

  // 5. The Slanted Roof: right triangle roof cross-section with right-angle mark & coral hypotenuse
  'shapes-slanted-roof': (
    <>
      <rect x={44} y={64} width={72} height={28} fill={SHADE} stroke={INK} strokeWidth={2.2} />
      <polygon points="38,64 80,24 122,64" fill={PAPER} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={80} y1={24} x2={80} y2={64} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
      <polyline points="80,56 88,56 88,64" fill="none" stroke={FOLD} strokeWidth={1.8} />
      <line x1={80} y1={24} x2={122} y2={64} stroke={MATH} strokeWidth={3.5} strokeLinecap="round" />
      <circle cx={80} cy={24} r={3.5} fill={MATH} />
      <circle cx={122} cy={64} r={3.5} fill={MATH} />
    </>
  ),

  // 6. Two Wedges Make a Box: rectangle sliced diagonally into two nested triangular prisms
  'shapes-two-wedges': (
    <>
      <polygon points="36,84 114,84 36,30" fill={PAPER} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <polygon points="48,22 126,22 126,76" fill={TEAL} stroke={FOLD} strokeWidth={2.4} strokeLinejoin="round" />
      <line x1={40} y1={28} x2={122} y2={82} stroke={MATH} strokeWidth={2.5} strokeDasharray="5 3" strokeLinecap="round" />
      <polyline points="36,74 46,74 46,84" fill="none" stroke={INK} strokeWidth={1.8} />
      <polyline points="116,22 116,32 126,32" fill="none" stroke={FOLD} strokeWidth={1.8} />
    </>
  ),

  // 7. The Paper-Saver Package: compact cube beside flat unfolded sheet saving area
  'shapes-packaging-engineer': (
    <>
      <polygon points="34,54 64,38 94,54 64,70" fill={AMBER} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <polygon points="34,54 64,70 64,96 34,80" fill={PAPER} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <polygon points="94,54 64,70 64,96 94,80" fill={SHADE} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
      <rect x={106} y={40} width={30} height={30} rx={3} fill={TEAL} stroke={FOLD} strokeWidth={2} strokeDasharray="4 2" />
      <path d="M110,55 L118,62 L132,46" fill="none" stroke={FOLD} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),

  // 8. The Ribbon Shortcut: unfolded adjacent faces with straight coral diagonal across fold crease
  'shapes-ribbon-shortcut': (
    <>
      <rect x={28} y={32} width={52} height={48} fill={PAPER} stroke={INK} strokeWidth={2.4} />
      <rect x={80} y={32} width={52} height={48} fill={TEAL} stroke={INK} strokeWidth={2.4} />
      <line x1={80} y1={32} x2={80} y2={80} stroke={FOLD} strokeWidth={2.5} strokeDasharray="5 3" />
      <polyline points="28,80 132,80 132,32" fill="none" stroke={INK} strokeWidth={1.2} strokeOpacity={0.35} />
      <line x1={28} y1={80} x2={132} y2={32} stroke={MATH} strokeWidth={3.4} strokeLinecap="round" />
      <circle cx={28} cy={80} r={4} fill={MATH} />
      <circle cx={132} cy={32} r={4} fill={MATH} />
    </>
  ),

  // 9. Exact Half-Liter (More): clean 3D box prism with liquid level line
  'shapes-half-liter': (
    <>
      <polygon points="44,44 80,26 116,44 80,62" fill={AMBER} stroke={INK} strokeWidth={2.3} strokeLinejoin="round" />
      <polygon points="44,44 80,62 80,92 44,74" fill={TEAL} stroke={INK} strokeWidth={2.3} strokeLinejoin="round" />
      <polygon points="116,44 80,62 80,92 116,74" fill={PAPER} stroke={INK} strokeWidth={2.3} strokeLinejoin="round" />
      <line x1={44} y1={60} x2={80} y2={78} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
      <line x1={80} y1={78} x2={116} y2={60} stroke={FOLD} strokeWidth={2} strokeDasharray="4 3" />
    </>
  ),

  // 10. Weight Budget (More): balance scale weighing a solid block
  'shapes-weight-budget': (
    <>
      <line x1={80} y1={24} x2={80} y2={92} stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <line x1={58} y1={92} x2={102} y2={92} stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <line x1={34} y1={42} x2={126} y2={34} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      <rect x={30} y={54} width={28} height={20} rx={2} fill={AMBER} stroke={INK} strokeWidth={2} />
      <line x1={44} y1={42} x2={44} y2={54} stroke={FOLD} strokeWidth={2} />
      <rect x={102} y={46} width={28} height={18} rx={9} fill={TEAL} stroke={FOLD} strokeWidth={2} />
      <line x1={116} y1={35} x2={116} y2={46} stroke={FOLD} strokeWidth={2} />
      <circle cx={80} cy={38} r={4} fill={MATH} />
    </>
  ),

  // 11. Carve Out the Core (More): block with concentric dashed hole carved inside
  'shapes-carve-core': (
    <>
      <rect x={36} y={24} width={88} height={62} rx={4} fill={PAPER} stroke={INK} strokeWidth={2.5} />
      <rect x={58} y={38} width={44} height={34} rx={3} fill={AMBER} stroke={MATH} strokeWidth={2.4} strokeDasharray="5 3" />
      <line x1={58} y1={38} x2={102} y2={72} stroke={MATH} strokeWidth={1.6} strokeDasharray="3 3" />
      <line x1={102} y1={38} x2={58} y2={72} stroke={MATH} strokeWidth={1.6} strokeDasharray="3 3" />
    </>
  ),

  // 12. Bridge & Tunnel (More): arched/tunneled bridge spanning two piers
  'shapes-bridge-tunnel': (
    <>
      <line x1={18} y1={88} x2={142} y2={88} stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <path d="M26,88 L26,38 L134,38 L134,88 L104,88 L104,64 A24,24 0 0 0 56,64 L56,88 Z" fill={PAPER} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <rect x={68} y={44} width={24} height={10} rx={2} fill={TEAL} stroke={FOLD} strokeWidth={1.8} strokeDasharray="3 2" />
      <line x1={26} y1={26} x2={134} y2={26} stroke={MATH} strokeWidth={2.2} />
      <line x1={26} y1={21} x2={26} y2={31} stroke={MATH} strokeWidth={2} />
      <line x1={134} y1={21} x2={134} y2={31} stroke={MATH} strokeWidth={2} />
    </>
  ),

  // 13. Space Diagonal (More): wireframe 3D box with glowing coral corner-to-corner diagonal
  'shapes-space-diagonal': (
    <>
      <polygon points="44,44 96,44 96,88 44,88" fill="none" stroke={INK} strokeWidth={2.2} />
      <polygon points="66,24 118,24 118,68 66,68" fill="none" stroke={FOLD} strokeWidth={1.8} strokeDasharray="4 3" />
      <line x1={44} y1={44} x2={66} y2={24} stroke={INK} strokeWidth={2} />
      <line x1={96} y1={44} x2={118} y2={24} stroke={INK} strokeWidth={2} />
      <line x1={96} y1={88} x2={118} y2={68} stroke={INK} strokeWidth={2} />
      <line x1={44} y1={88} x2={66} y2={68} stroke={FOLD} strokeWidth={1.8} strokeDasharray="4 3" />
      <line x1={44} y1={88} x2={118} y2={24} stroke={MATH} strokeWidth={3.4} strokeLinecap="round" />
      <circle cx={44} cy={88} r={4} fill={MATH} />
      <circle cx={118} cy={24} r={4} fill={MATH} />
    </>
  ),

  // 14. Folded Slant (More): square pyramid with highlighted slant edge & base square
  'shapes-folded-slant': (
    <>
      <polygon points="80,20 40,78 96,90" fill={PAPER} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <polygon points="80,20 96,90 124,68" fill={SHADE} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <line x1={80} y1={20} x2={80} y2={76} stroke={FOLD} strokeWidth={1.8} strokeDasharray="3 3" />
      <line x1={80} y1={20} x2={124} y2={68} stroke={MATH} strokeWidth={3.4} strokeLinecap="round" />
      <circle cx={80} cy={20} r={4} fill={MATH} />
      <circle cx={124} cy={68} r={4} fill={MATH} />
    </>
  ),

  // 15. One-Sheet Showcase (More): combined shapes inside a single dashed cut sheet
  'shapes-one-sheet-showcase': (
    <>
      <rect x={24} y={18} width={112} height={74} rx={6} fill={PAPER} stroke={FOLD} strokeWidth={2} strokeDasharray="5 3" />
      <rect x={38} y={44} width={44} height={34} rx={2} fill={AMBER} stroke={INK} strokeWidth={2.2} />
      <circle cx={102} cy={52} r={18} fill={TEAL} stroke={INK} strokeWidth={2.2} />
      <line x1={38} y1={84} x2={82} y2={84} stroke={MATH} strokeWidth={3} strokeLinecap="round" />
      <circle cx={38} cy={84} r={2.8} fill={MATH} />
      <circle cx={82} cy={84} r={2.8} fill={MATH} />
    </>
  ),
};

export const MISSION_ART_IDS: ReadonlySet<string> = new Set(Object.keys(ARTS));

export function MissionArtSvg({ id, className }: { id: string; className?: string }) {
  const body = ARTS[id] ?? ARTS['shapes-half-liter'];
  return (
    <svg
      className={className ? `mission-art-svg ${className}` : 'mission-art-svg'}
      viewBox="0 0 160 110"
      role="img"
      aria-hidden="true"
      data-mission-svg={id}
    >
      <rect x={2} y={2} width={156} height={106} rx={12} fill="#faf5ec" stroke="rgba(35,43,56,0.08)" strokeWidth={1.5} />
      {body}
    </svg>
  );
}
