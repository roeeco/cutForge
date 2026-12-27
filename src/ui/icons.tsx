// Inline SVG icon set: 24px grid, 1.75px round strokes, currentColor.
import type { ReactElement } from 'react';
import type { ConnectionKind } from '../model/types';

const P: Record<string, ReactElement> = {
  // the shape stage (milestone 120, from claude/guided-mode)
  group: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2.5" />
      <rect x="6.5" y="6.5" width="7" height="7" rx="1" />
      <circle cx="15" cy="15" r="3.5" />
    </>
  ),
  ungroup: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <circle cx="16.5" cy="16.5" r="4" />
      <path d="M14 6h6M17 3v6" />
    </>
  ),
  skLine: (
    <>
      <path d="M6.5 17.5 17.5 6.5" />
      <circle cx="6" cy="18" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="18" cy="6" r="1.7" fill="currentColor" stroke="none" />
    </>
  ),
  skArc: (
    <>
      <path d="M5 16.5a9.6 9.6 0 0 1 14 0" />
      <circle cx="5" cy="16.5" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="19" cy="16.5" r="1.7" fill="currentColor" stroke="none" />
    </>
  ),
  skBezier: (
    <>
      <path d="M5 18c0-10 14-2 14-12" />
      <path d="M5 18h6.5M19 6h-6.5" strokeWidth={1.2} />
      <circle cx="12" cy="18" r="1.4" />
      <circle cx="12" cy="6" r="1.4" />
    </>
  ),
  skSmooth: (
    <>
      <path d="M3.5 13c3-8 5.5-8 8.5 0s5.500 8 8.500 0" />
      <circle cx="3.5" cy="13" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="13" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="20.5" cy="13" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  skPoint: (
    <>
      <path d="M4 19 13 10" />
      <circle cx="8.5" cy="14.5" r="2" fill="currentColor" stroke="none" />
      <path d="M17.500 4v7M14 7.500h7" />
    </>
  ),
  hand: <path d="M7 12.5V6.500a1.500 1.500 0 0 1 3 0V11M10 10.500V4.800a1.500 1.500 0 0 1 3 0v5.700M13 10.500V6a1.500 1.500 0 0 1 3 0v5M16 11V8.200a1.500 1.500 0 0 1 3 0v6.300c0 3.600-2.600 6-6 6-2.800 0-4.400-1.200-5.800-3.600l-2.800-4a1.500 1.500 0 0 1 2.600-1.500L8 13" />,
  eraser: <path d="M9 19.500h11M4.500 15 13.500 6l5 5-8.500 8.500H8.500z M9.500 10 14.500 15" />,
  select: <path d="M5 3.5 18.5 12l-6 1.6 3.4 6.4-2.6 1.3-3.3-6.4L5 19z" fill="currentColor" stroke="none" />,
  panel: (
    <>
      <path d="M3 15.5 9.5 8h11.5L14.5 15.5z" />
      <path d="M3 15.5v2h11.5l6.5-7.5V8" />
      <path d="M14.5 15.5v2" />
    </>
  ),
  // a board standing on a base line (the Standing board tool's button)
  panelStanding: (
    <>
      <path d="M3 20h18" />
      <path d="M6.5 18.5V7.5h9v11z" />
      <path d="M6.5 7.5 8.5 5.5h9l-2 2" />
      <path d="M17.5 5.5v11l-2 2" />
    </>
  ),
  // the Round tool: a round board (a disk seen from above at an angle)
  roundBase: (
    <>
      <ellipse cx="12" cy="10.5" rx="8.5" ry="5" />
      <path d="M3.5 10.5v3c0 2.8 3.8 5 8.5 5s8.5-2.2 8.5-5v-3" />
    </>
  ),
  // the Rounded tool: a board with rounded corners
  roundedBase: (
    <>
      <rect x="3.5" y="5" width="17" height="10.5" rx="4" />
      <path d="M3.8 13.2v1.3c0 2.2 1.8 4 4 4h8.4c2.2 0 4-1.8 4-4v-1.3" />
    </>
  ),
  rect: <rect x="4" y="6" width="16" height="12" rx="1" />,
  roundrect: <rect x="4" y="6" width="16" height="12" rx="4" />,
  circle: <circle cx="12" cy="12" r="7.5" />,
  polygon: <path d="M12 3.5 20 9.3 17 19h-10L4 9.3Z" />,
  // editing an outline's points (milestone 140): an open line with a dot at each point, unlike the Sketch pentagon
  outlineEdit: <><path d="M4 17 8 7l8 3 4 9" /><circle cx="4" cy="17" r="2" fill="currentColor" /><circle cx="8" cy="7" r="2" fill="currentColor" /><circle cx="16" cy="10" r="2" fill="currentColor" /><circle cx="20" cy="19" r="2" fill="currentColor" /></>,
  // the Line footprint and its types (milestone 84)
  line: <path d="M4 18 L11 8 L20 12" />,
  'line-cut': <path d="M4 12h16" />,
  'line-crease': <path d="M4 12h16" strokeDasharray="0" />,
  'line-perf': <path d="M4 12h2.5M8.5 12h2.5M13 12h2.5M17.5 12h2.5" />,
  'line-cutcrease': <path d="M4 12h5M11 12h5M18 12h2" />,
  'line-guide': <path d="M4 12h1M7 12h1M10 12h1M13 12h1M16 12h1M19 12h1" />,
  // a regular hexagon (the Shapes tool's Regular footprint)
  ngon: <path d="M12 3.5 19.4 7.75v8.5L12 20.5 4.6 16.25v-8.5Z" />,
  through: <path d="M4 8h16M4 16h16M9 4l-2 16M17 4l-2 16" />,
  text: <path d="M5 6.5V5h14v1.5M12 5v14M9 19h6" />,
  import: <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 14.5V19h15v-4.5" />,
  // a picture (cut and print): a frame, a sun and a hill
  image: <path d="M4.5 5.5h15v13h-15ZM4.5 15.5l4.5-4.5 4 4 2.5-2.5 4 4M15.5 9.25a1.25 1.25 0 1 0 0 .01" />,
  undo: <path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2" />,
  redo: <path d="M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2" />,
  chevDown: <path d="m6 9 6 6 6-6" />,
  chevRight: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  // the standards library's search (STANDARD_LIBRARY_PLAN.md L3)
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  // Guided's top bar and view buttons (milestone 105)
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  above: (
    <>
      <path d="M4 8 12 4l8 4-8 4z" />
      <path d="M12 14v6M9 17l3 3 3-3" />
    </>
  ),
  flip: (
    <>
      <path d="M7 4v13M3.5 13.5 7 17l3.5-3.5" />
      <path d="M17 20V7M13.5 10.5 17 7l3.5 3.5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  fit: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  parts: (
    <>
      <path d="m12 4 8 4-8 4-8-4z" />
      <path d="m4 12 8 4 8-4M4 16l8 4 8-4" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5c1.9 0 3.6.65 5 1.55M21.5 12s-3.5 6.5-9.5 6.5c-1.9 0-3.6-.65-5-1.55" />
      <path d="M4 20 20 4" />
    </>
  ),
  seeThrough: (
    <g>
      <rect x="4" y="8" width="12" height="12" rx="1" />
      <path d="M8 4h11a1 1 0 0 1 1 1v11M4.5 7.5l3.5-3.5M15.5 7.5l4-3.5M15.5 19.5l4-3.5" />
      <path d="M8 4v12h12M8 16l-3.5 3.5" strokeDasharray="1.6 2.2" />
    </g>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  padlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V7.5a4 4 0 0 1 7.6-1.7" />
    </>
  ),
  persp: (
    <>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
    </>
  ),
  ortho: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M4 12h16M12 4v16" />
    </>
  ),
  saved: <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9a4 4 0 0 1 0 8M9.5 14l2 2 3.5-3.5" />,
  saving: <path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9a4 4 0 0 1 0 8M12 12v5" />,
  alert: <path d="M12 4 21 19.5H3zM12 10v4.5M12 17.2v.3" />,
  repack: (
    <>
      <rect x="3.5" y="4" width="8" height="7" rx="1" />
      <rect x="13" y="4" width="7.5" height="4.5" rx="1" />
      <rect x="3.5" y="13" width="5.5" height="7" rx="1" />
      <rect x="11" y="10.5" width="9.5" height="9.5" rx="1" />
    </>
  ),
  solo: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="1.5" />
      <path d="M9 12h6M12 9v6" />
    </>
  ),
  trash: <path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" />,
  pencil: <path d="M4 20l1-4L16 5l3 3L8 19Zm10-13 3 3" />,
  copy: (
    <>
      <rect x="8" y="8" width="11" height="11" rx="1.5" />
      <path d="M5 15V6a1 1 0 0 1 1-1h9" />
    </>
  ),
  file: <path d="M6 3.5h8l4 4v13H6zM14 3.5V8h4" />,
  open: <path d="M3.5 7V5h6l2 2h9v12h-17zM3.5 10h17" />,
  save: <path d="M5 4h11.5L19 6.5V20H5zM8 4v5h7V4M8 20v-6h8v6" />,
  send: <path d="M4 12l16-8-6 16-3-7-7-1z" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="19" cy="12" r="1.3" />
    </>
  ),
  download: <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" />,
  teacher: <path d="M3 9 12 5l9 4-9 4zM7 11v5c3 2 7 2 10 0v-5M21 9v5" />,
  grow: <path d="M12 19V7M7 11l5-5 5 5M5 21h14" />,
  play: <path d="M8 5.5v13l10-6.5z" />,
  pause: <path d="M8 5.5h3v13H8zM13 5.5h3v13h-3z" />,
  magnet: <path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4" />,
  axes: <path d="M12 4v9M12 13l-7 4.5M12 13l7 4.5M9.5 6.5 12 4l2.5 2.5" />,
  grid: <path d="M4 4h16v16H4zM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />,
  curve: <path d="M4 18c3-9 13-9 16 0" />,
  ruler: <path d="M3.5 15.5 15.5 3.5l5 5-12 12zM7 12l2 2M10 9l2 2M13 6l2 2" />,
  material: (
    <>
      <path d="M3 9.5 12 5l9 4.5-9 4.5z" />
      <path d="M3 13.5 12 18l9-4.5M3 9.5v4M21 9.5v4" />
    </>
  ),
  'align-left': <path d="M4 4v16M8 7h10M8 12h6M8 17h12" />,
  'align-hcenter': <path d="M12 4v16M6 7h12M8 12h8M5 17h14" />,
  'align-right': <path d="M20 4v16M6 7h10M10 12h6M4 17h12" />,
  'align-top': <path d="M4 4h16M7 8v10M12 8v6M17 8v12" />,
  'align-vcenter': <path d="M4 12h16M7 6v12M12 8v8M17 5v14" />,
  'align-bottom': <path d="M4 20h16M7 6v10M12 10v6M17 4v12" />,
  // joint kinds
  finger: <path d="M3 8h4v4h4V8h4v4h4V8h2M3 16h18" />,
  tabslot: <path d="M3 9h5v-3h5v3h8M3 15h5v3h5v-3h8" />,
  fold: <path d="M4 18 12 6l8 12M12 6v0" strokeDasharray="2.2 2.2" />,
  glue: <path d="M4 7h16v4H4zM6 11l2 6h8l2-6" />,
  halflap: <path d="M4 12h6V6h4v6h6M10 18v-4h4v4" />,
  pins: <path d="M4 20h11M4 16h11M15 16V4M11 16V4M18 16a3 3 0 1 0 0.01 0M18 18.6v0.8" />,
  lean: <path d="M4 19h16M6 19 16 6M14.5 19V9" />,
  slide: <path d="M4 16h16M8 16V6M12 10l4 0M14 8l2 2-2 2" />,
  butt: <path d="M4 12h7M13 12h7M12 6v12" />,
  key: <path d="M4 12h6l2-3h3v6h-3l-2-3M15 12h5" />,
  lock: <path d="M5 14h14M9 14l1-4h4l1 4M12 10V6" />,
  closure: <path d="M4 8h16M20 8v5M6 8v10h12V8" />,
  laminate: <path d="M4 8h16v4H4zM6 12h12v4H6z" />,
  // Quick build's five actions (milestone 37)
  box: (
    <>
      <path d="M3.5 9.5 12 6l8.5 3.5v7L12 20l-8.5-3.5z" />
      <path d="M3.5 9.5 12 13l8.5-3.5M12 13v7" />
    </>
  ),
  wall: (
    <>
      <path d="M3.5 17.5 12 21l8.5-3.5" />
      <path d="M12 21V10l8.5-3.5v11" />
      <path d="M12 10 9 4" strokeDasharray="2 2" />
    </>
  ),
  divider: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="M10 5v14M10 12h10.5" />
    </>
  ),
  hole: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <circle cx="12" cy="12" r="3.8" />
    </>
  ),
  // the four operations, as pictures of what they do to a board (not colours)
  opAdd: (
    <>
      <rect x="3.5" y="9" width="17" height="11" rx="1" />
      <path d="M9 9V4.5h6V9" />
      <path d="M12 12.5v4M10 14.5h4" />
    </>
  ),
  opCut: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1" />
      <rect x="8" y="9" width="8" height="6" rx="0.5" strokeDasharray="2 1.6" />
    </>
  ),
  opEngrave: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1" />
      <path d="M7.5 15.5l3-6.5 3 6.5M8.6 13.2h3.8M15.5 9.5v6" />
    </>
  ),
  opScore: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1" />
      <path d="M12 6.5v11" strokeDasharray="2 2" />
    </>
  ),
  shapes: (
    <>
      <rect x="3.5" y="11" width="9" height="9" rx="1" />
      <circle cx="16" cy="8" r="4.5" />
    </>
  ),
  gear: <><path d="M18.83 10.47 21.43 10.86 21.43 13.14 18.83 13.53 17.91 15.75 19.47 17.87 17.87 19.47 15.75 17.91 13.53 18.83 13.14 21.43 10.86 21.43 10.47 18.83 8.25 17.91 6.13 19.47 4.53 17.87 6.09 15.75 5.17 13.53 2.57 13.14 2.57 10.86 5.17 10.47 6.09 8.25 4.53 6.13 6.13 4.53 8.25 6.09 10.47 5.17 10.86 2.57 13.14 2.57 13.53 5.17 15.75 6.09 17.87 4.53 19.47 6.13 17.91 8.25Z" /><circle cx="12" cy="12" r="2.6" /></>,
  sticker: <path d="m12 4 2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z" />,
  cellGrid: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <path d="M9.5 7.5 12 6l2.5 1.5v3L12 12l-2.5-1.5z" />
      <path d="M7 12l2.5-1.5L12 12v3l-2.5 1.5L7 15z" />
      <path d="M12 12l2.5-1.5L17 12v3l-2.5 1.5L12 15z" />
    </>
  ),
  shuffle: (
    <>
      <path d="M16 4h4v4M4 20l16-16M16 20h4v-4M15 15l5 5M4 4l5 5" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  section: (
    <>
      <path d="M12 3v18" strokeDasharray="3 2" />
      <rect x="4" y="6" width="5" height="12" rx="1" />
      <path d="M15 6h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-4" />
    </>
  ),
  move: (
    <>
      <path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </>
  ),
  turn: (
    <>
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v5h-5" />
    </>
  ),
  scale: (
    <>
      <rect x="4" y="10" width="10" height="10" rx="1" />
      <path d="M14 10 20 4M15 4h5v5" />
    </>
  ),
  split: (
    <>
      <path d="M12 3v18" strokeDasharray="2.5 2" />
      <rect x="4" y="6" width="5" height="12" rx="1" />
      <rect x="15" y="6" width="5" height="12" rx="1" />
    </>
  ),
  pattern: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <rect x="14" y="14" width="6" height="6" rx="1" />
    </>
  ),
  connect: (
    <>
      <circle cx="7" cy="12" r="3" />
      <circle cx="17" cy="12" r="3" />
      <path d="M10 12h4" />
    </>
  ),
  surface: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1.5" />
      <path d="M4 13l4-4 3 3 3-2 6 4" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="1.8" fill="currentColor" />
      <circle cx="15" cy="12" r="1.8" fill="currentColor" />
      <circle cx="10" cy="17" r="1.8" fill="currentColor" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8 4-8 4-8-4Z" />
      <path d="m4 12 8 4 8-4M4 16l8 4 8-4" />
    </>
  ),
  pickFace: (
    <>
      <path d="M4 9.5 12 5l8 4.5v5L12 19l-8-4.5Z" />
      <path d="m4 9.5 8 4.5 8-4.5" />
      <circle cx="12" cy="9.5" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  stepPlus: (
    <>
      <path d="M4 18h6v-6h6V6" />
      <path d="M17 13v6M14 16h6" />
    </>
  ),
  back: <path d="m15 6-6 6 6 6" />,
  sketch: (
    <>
      <path d="M5 19h4l10-10-4-4L5 15v4Z" />
      <path d="m13 7 4 4" />
    </>
  ),
  faceOpen: (
    <>
      <path d="M4 11.5 12 15.5l8-4V16l-8 4-8-4v-4.5Z" />
      <path d="M4 11.5 12 7.5l8 4" strokeDasharray="2.5 2" />
      <path d="M12 9V3.5M9.5 6 12 3.5 14.5 6" />
    </>
  ),
  faceClose: (
    <>
      <path d="M4 9.5 12 5.5l8 4v6l-8 4-8-4v-6Z" />
      <path d="M4 9.5 12 13.5l8-4M12 13.5v6" />
      <path d="M9.5 9.5h5" />
    </>
  ),
  faceLid: (
    <>
      <path d="M4 13.5 12 17.5l8-4v4L12 21.5l-8-4v-4Z" />
      <path d="M4 13.5 12 9.5l8 4" strokeDasharray="2.2 2" />
      <path d="M12 9.5 6.5 5l8-3 5.5 4.5" />
      <path d="M12 17.5v4" />
    </>
  ),
  pushPull: (
    <>
      <path d="M5 14.5 11.5 11l7.5 3.5L12.5 18 5 14.5Z" />
      <path d="M12 14.5V4M9.5 6.5 12 4l2.5 2.5" />
      <path d="M12 18v3M10 19.5l2 1.5 2-1.5" />
    </>
  ),
  mirrorX: (
    <>
      <path d="M12 3.5v17" strokeDasharray="2.2 2.2" />
      <path d="M9 7 4 17h5V7Z" />
      <path d="m15 7 5 10h-5V7Z" fill="currentColor" fillOpacity={0.22} />
    </>
  ),
  mirrorZ: (
    <>
      <path d="M3.5 12h17" strokeDasharray="2.2 2.2" />
      <path d="M7 9 17 4v5H7Z" />
      <path d="m7 15 10 5v-5H7Z" fill="currentColor" fillOpacity={0.22} />
    </>
  ),
  carry: (
    <>
      <path d="M4 18.5 12 21l8-2.5" />
      <rect x="8.5" y="4" width="7" height="6" rx="1" />
      <path d="M12 10v6.5M9.5 14l2.5 2.5 2.5-2.5" />
    </>
  ),
  alignFaces: (
    <>
      <path d="M12 4v16" />
      <path d="M4 12h5M6.5 9.5 9 12l-2.5 2.5" />
      <path d="M20 12h-5M17.5 9.5 15 12l2.5 2.5" />
    </>
  ),
  resetTurn: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4 9" />
      <path d="M4 4v5h5" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  hull: (
    <>
      <path d="M5 10 10 5h7l3 6-4 8H8l-3-9Z" strokeDasharray="2.5 2" />
      <circle cx="10" cy="11" r="2.2" />
      <rect x="13" y="10" width="4" height="4" rx="0.8" />
    </>
  ),
  intersect: (
    <>
      <rect x="4" y="4" width="11" height="11" rx="1.5" />
      <rect x="9" y="9" width="11" height="11" rx="1.5" />
      <rect x="9" y="9" width="6" height="6" fill="currentColor" fillOpacity={0.28} stroke="none" />
    </>
  ),
  enterGroup: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" strokeDasharray="3 2.5" />
      <path d="M7.5 12h8.5M12.5 8.5 16 12l-3.5 3.5" />
    </>
  ),
};

export function Icon({ name, size }: { name: string; size?: number }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden width={size} height={size} style={size ? { width: size, height: size } : undefined}>
      {P[name] ?? P.select}
    </svg>
  );
}

export const jointIcon = (k: ConnectionKind) => k;

/** CutForge mark (Mockup 1): open two-wall folded isometric box. */
export function Logo() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {/* open bottom floor */}
      <path d="M15.5 16.5 25 22l-9.5 5.5Z" fill="#ebe6dc" />
      {/* back-right inner shaded wall */}
      <path d="M15.5 3.5 25 9v13l-9.5-5.5Z" fill="#d6d0c4" />
      {/* front-left crisp paper wall */}
      <path d="M6 9 15.5 14.5v13L6 22Z" fill="#faf8f4" />
    </svg>
  );
}
