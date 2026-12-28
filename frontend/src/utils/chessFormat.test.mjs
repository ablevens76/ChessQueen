import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatEval,
  evalToWinPercent,
  computeBoardMaterial,
  computeThreatXRay,
  plyToMoveLabel,
} from './chessFormat.js';

test('formatEval handles mate, zero, and signed centipawns', () => {
  assert.equal(formatEval(0, null), '0.00');
  assert.equal(formatEval(145, null), '+1.45');
  assert.equal(formatEval(-230, null), '-2.30');
  assert.equal(formatEval(10000, 3), 'M3');
  assert.equal(formatEval(-10000, -2), '-M2');
  assert.equal(formatEval(10000, null), 'M');
  assert.equal(formatEval(-10000, null), '-M');
});

test('evalToWinPercent sigmoid is symmetric and bounded', () => {
  assert.equal(Math.round(evalToWinPercent(0, null)), 50);
  assert.ok(evalToWinPercent(300, null) > 70);
  assert.ok(evalToWinPercent(-300, null) < 30);
  assert.equal(evalToWinPercent(0, 1), 100);
  assert.equal(evalToWinPercent(0, -1), 0);
});

test('computeBoardMaterial handles double promoted queens accurately', () => {
  // White has two queens + king, Black has king only (promotion edge case!)
  const fen = '4k3/8/8/8/8/8/QQ6/4K3 w - - 0 1';
  const mat = computeBoardMaterial(fen);
  assert.equal(mat.whiteAdvantage, 18);
  assert.ok(mat.blackCaptured.length >= 0); // never negative crash
});

test('computeThreatXRay detects an undefended hanging knight', () => {
  // Black knight on e4 attacked by White queen on e1, undefended
  const fen = '4k3/8/8/8/4n3/8/8/4Q2K b - - 0 1';
  const threats = computeThreatXRay(fen);
  const knight = threats.find((t) => t.square === 'e4');
  assert.ok(knight);
  assert.equal(knight.kind, 'hanging');
});

test('plyToMoveLabel converts half-moves to full move labels', () => {
  assert.equal(plyToMoveLabel(0), 'start');
  assert.equal(plyToMoveLabel(1), '1.');
  assert.equal(plyToMoveLabel(2), '1...');
  assert.equal(plyToMoveLabel(3), '2.');
});
