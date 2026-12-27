import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bubbles } from './bubbles.ts';

const view = { width: 1400, height: 800, scroll: 1000, margin: 160 };
const run = (bubbles: Bubbles, seconds: number, pointer: { x: number; y: number } | null = null) => {
  for (let t = 0; t < seconds; t += 1 / 60) bubbles.step(1 / 60, view, pointer);
};

test('les bulles isolées restent dans les marges et peu nombreuses', () => {
  const bubbles = new Bubbles();
  for (let i = 0; i < 60; i++) {
    run(bubbles, 1);
    assert.ok(bubbles.items.length <= 2);
    for (const b of bubbles.items) assert.ok(b.x < view.margin || b.x > view.width - view.margin);
  }
});

test('une bulle éclate au contact du pointeur, puis ses gouttes disparaissent', () => {
  const bubbles = new Bubbles();
  bubbles.items.push({ x: 80, y: 1400, r: 15, speed: 0, phase: 0, ambient: true });
  bubbles.step(1 / 60, view, { x: 300, y: 1400 });
  assert.equal(bubbles.items.length, 1);
  bubbles.step(1 / 60, view, { x: 85, y: 1400 });
  assert.equal(bubbles.items.length, 0);
  assert.ok(bubbles.drops.length > 0);
  run(bubbles, 1);
  assert.equal(bubbles.drops.length, 0);
});

test('les bulles du coffre finissent par quitter la vue', () => {
  const bubbles = new Bubbles();
  bubbles.release(300, 1700, 10);
  assert.equal(bubbles.items.length, 10);
  run(bubbles, 20);
  assert.equal(bubbles.items.filter((b) => !b.ambient).length, 0);
});
