import assert from 'node:assert/strict';
import { parsePromo } from './pendingPromo';

assert.equal(parsePromo('?promo=ab-12cd&utm_source=davra'), 'AB12CD', 'katta harf, defissiz (server bilan bir xil)');
assert.equal(parsePromo('?utm_source=davra'), null);
assert.equal(parsePromo('?promo=<script>'), null, 'begona belgilar rad etiladi');
assert.equal(parsePromo('?promo=abc'), null, 'juda qisqa');
console.log('pendingPromo.test.ts OK');
