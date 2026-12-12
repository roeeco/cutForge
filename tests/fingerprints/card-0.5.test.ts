// PLYWOOD_ENGINE_PLAN.md E0: every preset on card-0.5, as it builds today. Rewrite only with an R2 or R3 change:
// UPDATE_FINGERPRINTS=1 npx vitest run tests/fingerprints/card-0.5.test.ts
import { it } from 'vitest';
import { materialById } from '../../src/model/materials';
import { check } from './sweep';

it('every preset on card-0.5 builds as it did', { timeout: 1_800_000 }, () => check(materialById('card-0.5')!));
