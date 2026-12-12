// PLYWOOD_ENGINE_PLAN.md E0: every preset on ply-3, as it builds today. Rewrite only with an R2 or R3 change:
// UPDATE_FINGERPRINTS=1 npx vitest run tests/fingerprints/ply-3.test.ts
import { it } from 'vitest';
import { materialById } from '../../src/model/materials';
import { check } from './sweep';

it('every preset on ply-3 builds as it did', { timeout: 1_800_000 }, () => check(materialById('ply-3')!));
