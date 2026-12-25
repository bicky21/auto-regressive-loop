// Unit tests for js/core.js. Run with:  npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");
const D = require("../js/data.js");

const lm = C.train(D.STORIES);
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("predicted chances add up to 1 and are sorted", () => {
  for (const text of [...D.PROMPTS, "the", "the cat zebra", "."]) {
    const c = C.predict(lm, C.tokenize(text));
    close(c.reduce((a, x) => a + x.prob, 0), 1);
    for (let i = 1; i < c.length; i++) assert.ok(c[i - 1].prob >= c[i].prob);
  }
});

test("a trip around the loop goes read, score, pick, add, then read again", () => {
  let s = C.createLoop("The cat sat on the");
  const seen = [s.phase];
  for (let i = 0; i < 4; i++) { s = C.advance(lm, s); seen.push(s.phase); }
  assert.deepEqual(seen, ["read", "score", "pick", "add", "read"]);
  assert.equal(s.loop, 2);
});

test("each trip adds exactly one word, and the next trip reads it", () => {
  const s = C.run(lm, "The cat sat on the");
  s.log.forEach((r, i) => assert.equal(r.read, 5 + i));
  assert.equal(s.words.length, 5 + s.log.length);
  assert.deepEqual(s.words.slice(5), s.log.map((r) => r.word));
});

test("advance does not change the old state", () => {
  const a = C.createLoop("The cat");
  const copy = JSON.stringify(a);
  C.advance(lm, a);
  assert.equal(JSON.stringify(a), copy);
});

test("every example prompt stops by itself with END", () => {
  for (const p of D.PROMPTS) {
    const s = C.run(lm, p);
    assert.equal(s.done, "end", p);
    assert.equal(s.words.at(-1), C.END);
  }
});

test("the limit cuts the text off, and a finished loop stays finished", () => {
  const s = C.run(lm, "The cat sat on the", { limit: 3 });
  assert.equal(s.done, "limit");
  assert.equal(s.log.length, 3);
  assert.equal(C.advance(lm, s), s);
});

test("greedy picking repeats exactly; seeded dice repeat with the same seed", () => {
  assert.deepEqual(C.run(lm, "The old robot").words, C.run(lm, "The old robot").words);
  const roll = (seed) => { const r = C.rng(seed); return C.run(lm, "The old robot", { pick: (c) => C.pickRandom(c, r) }).words.join(" "); };
  assert.equal(roll(7), roll(7));
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map(roll)).size > 1);
});

test("dice picks match the chances over many rolls", () => {
  const c = [{ word: "a", prob: 0.7 }, { word: "b", prob: 0.3 }], r = C.rng(1);
  let a = 0;
  for (let i = 0; i < 20000; i++) if (C.pickRandom(c, r) === "a") a++;
  close(a / 20000, 0.7, 0.02);
});

test("changing a word keeps everything before it and rewrites what follows", () => {
  const w = C.run(lm, "The cat sat on the").words;
  const n = C.changeWord(lm, w, 5, "roof");
  assert.deepEqual(n.slice(0, 5), w.slice(0, 5));
  assert.equal(n[5], "roof");
  assert.notDeepEqual(n.slice(6), w.slice(6));
  // putting the same word back gives the same text
  assert.deepEqual(C.changeWord(lm, w, 5, w[5]), w);
});

test("cost: re-reading grows with every word, a cache processes only the new one", () => {
  const c = C.cost(8, 20);
  assert.equal(c.without, 350); // 8 + 9 + ... + 27
  assert.equal(c.with, 27); // 8 + 19 × 1
  assert.deepEqual(c.rows[0], { total: 8, cached: 8 });
});

test("words are shown with capitals at sentence starts, and unknown words don't crash", () => {
  assert.equal(C.display(["the", "cat", ".", "it"], 0), "The");
  assert.equal(C.display(["the", "cat", ".", "it"], 3), "It");
  assert.ok(C.run(lm, "Hello bicky").log.length > 0);
});

test("context window: the newest messages stay, older ones fall out together", () => {
  assert.deepEqual(C.fitWindow([5, 10, 3], 18).inside, [true, true, true]);
  assert.deepEqual(C.fitWindow([5, 10, 3], 17), { inside: [false, true, true], used: 13, total: 18 });
  assert.deepEqual(C.fitWindow([1, 10, 3], 5).inside, [false, false, true]); // no gaps
});

test("time and price estimates", () => {
  const t = C.estimateTime({ promptTokens: 500, answerTokens: 200, readSpeed: 100, writeSpeed: 20 });
  assert.deepEqual([t.read, t.write, t.total], [5, 10, 15]);
  close(t.first, 5.05);
  close(C.estimatePrice({ promptTokens: 1000, answerTokens: 500, requests: 1000, priceIn: 1, priceOut: 4 }).total, 3);
});

test("the example conversation has a token count for every message", () => {
  assert.ok(D.CHAT.length > 4 && D.CHAT.every((m) => m.text && m.tokens > 0));
});
