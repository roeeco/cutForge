import { MATERIALS } from '../src/model/materials';
/** The four stock materials by name. */
export const [CARD, CORR, CORR4, PLY] = MATERIALS;
/** Card and corrugated on the smaller sheets some counts were measured on (688 × 488 is the default since 24 December 2026). */
export const CARD_500 = { ...CARD, sheetW: 500, sheetH: 300 };
export const CORR_600 = { ...CORR, sheetW: 600, sheetH: 400 };
