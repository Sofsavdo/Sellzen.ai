import assert from 'node:assert/strict';
import { fullMockAllowed, FREE_FULL_MOCKS } from './fullMockGate';
import type { PlanState } from './entitlement';

const free: PlanState = { plan: {}, planUntil: {} };
const NOW = Date.UTC(2026, 11, 9);
const prem: PlanState = { plan: { exam: true }, planUntil: { exam: NOW + 86_400_000 } };
assert.equal(FREE_FULL_MOCKS, 1);
assert.equal(fullMockAllowed('cefr', free, NOW, 0), true, 'birinchi mock bepul');
assert.equal(fullMockAllowed('cefr', free, NOW, 1), false, 'ikkinchisi — Premium');
assert.equal(fullMockAllowed('sat', prem, NOW, 5), true, 'Premium — cheksiz');
assert.equal(fullMockAllowed('sat', { plan: { exam: true }, planUntil: { exam: NOW - 1 } }, NOW, 1), false, 'muddati tugagan');
console.log('fullMockGate.test: ok');
