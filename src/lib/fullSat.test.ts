import assert from 'node:assert/strict';
import { SAT_MODULES, pickModules } from './fullSat';
import { SAT_MATH, SAT_RW } from '../content/satPractice';

let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const p = pickModules(rand);
for (const m of SAT_MODULES) assert.equal(p[m.id]!.length, m.questions, `${m.id}: savollar soni`);
const rw = [...p.rw1!, ...p.rw2!], mt = [...p.m1!, ...p.m2!];
assert.equal(new Set(rw).size, rw.length, 'R&W savollari takrorlanmasin');
assert.equal(new Set(mt).size, mt.length, 'Math savollari takrorlanmasin');
assert.ok(rw.every((i) => i >= 0 && i < SAT_RW.length) && mt.every((i) => i >= 0 && i < SAT_MATH.length));
assert.ok(SAT_RW.length >= 54 && SAT_MATH.length >= 44, 'bank to‘liq imtihon uchun yetarli');
const domains = (ids: number[], bank: { domain: string }[]) => new Set(ids.map((i) => bank[i]!.domain)).size;
assert.ok(domains(p.rw1!, SAT_RW) >= 3, 'modulda mavzular aralash');
console.log('fullSat.test: OK');
