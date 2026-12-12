// PLYWOOD_ENGINE_PLAN.md E0: every preset on corr-1.6, as it builds today. Rewrite only with an R2 or R3 change:
// UPDATE_FINGERPRINTS=1 npx vitest run tests/fingerprints/corr-1.6.test.ts
import { it } from 'vitest';
import { materialById } from '../../src/model/materials';
import { check } from './sweep';

it('every preset on corr-1.6 builds as it did', { timeout: 1_800_000 }, () => check(materialById('corr-1.6')!));
