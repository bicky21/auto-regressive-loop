/**
 * Autoregressive Loop Simulator: core logic.
 *
 * Pure functions only (no DOM), tested with `npm test`.
 *  - a tiny word-level language model that also learns when to stop
 *  - the autoregressive loop as a small state machine:
 *      read -> score -> pick -> add -> (read again, or done)
 *  - the "change one word" experiment
 *  - how much reading the loop needs, with and without a KV cache
 *  - planning helpers: context window, answer time, API price
 *
 * Browser: global `ARCore`.  Node: require("./js/core.js").
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ARCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /** The special "stop" token. Real models have one too, e.g. <|endoftext|>. */
  const END = "<end>";
  const PHASES = Object.freeze(["read", "score", "pick", "add"]);

  /* ---------------------------------------------------------------- */
  /* Text                                                              */
  /* ---------------------------------------------------------------- */

  /** Words and punctuation, lower-cased. */
  const tokenize = (text) => String(text).toLowerCase().match(/[a-z0-9']+|[.,!?]/g) || [];

  /** The word at position i as a reader expects it: capital letter at the start of a sentence. */
  function display(words, i) {
    const w = words[i];
    if (w === END) return "END";
    const starts = i === 0 || /^[.!?]$/.test(words[i - 1]);
    return starts || w === "i" ? w[0].toUpperCase() + w.slice(1) : w;
  }

  /* ---------------------------------------------------------------- */
  /* Tiny language model                                               */
  /* ---------------------------------------------------------------- */

  function bump(map, key, word) {
    if (!map.has(key)) map.set(key, new Map());
    const m = map.get(key);
    m.set(word, (m.get(word) || 0) + 1);
  }

  /** Count which word follows each word, and each pair of words. END follows every story. */
  function train(stories) {
    const uni = new Map(), bi = new Map(), tri = new Map();
    let total = 0;
    for (const story of stories) {
      const t = [...tokenize(story), END];
      t.forEach((w, i) => {
        uni.set(w, (uni.get(w) || 0) + 1);
        total++;
        if (i >= 1) bump(bi, t[i - 1], w);
        if (i >= 2) bump(tri, t[i - 2] + " " + t[i - 1], w);
      });
    }
    return { uni, bi, tri, total };
  }

  const shares = (m) => {
    const n = [...m.values()].reduce((a, b) => a + b, 0);
    return new Map([...m].map(([w, c]) => [w, c / n]));
  };

  /**
   * Next-word probabilities, most likely first: [{word, prob}].
   * 90% from the last two words, 10% from the last word. If the model has
   * never seen the last word, it falls back to how common each word is.
   */
  function predict(lm, words) {
    const b = words[words.length - 1], a = words[words.length - 2];
    const two = lm.tri.get(a + " " + b), one = lm.bi.get(b);
    const parts = two && one ? [[0.9, two], [0.1, one]] : [[1, one || lm.uni]];
    const probs = new Map();
    for (const [weight, m] of parts) {
      for (const [w, p] of shares(m)) probs.set(w, (probs.get(w) || 0) + weight * p);
    }
    return [...probs].map(([word, prob]) => ({ word, prob }))
      .sort((x, y) => y.prob - x.prob || (x.word < y.word ? -1 : 1));
  }

  /** How many of the last words this tiny model really uses for the next prediction. */
  function wordsUsed(lm, words) {
    const b = words[words.length - 1], a = words[words.length - 2];
    if (lm.tri.has(a + " " + b)) return 2;
    return lm.bi.has(b) ? 1 : 0;
  }

  /* ---------------------------------------------------------------- */
  /* Picking                                                           */
  /* ---------------------------------------------------------------- */

  /** mulberry32: small seeded random numbers in [0, 1). Same seed, same numbers. */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Always the most likely word ("greedy decoding"). */
  const pickTop = (candidates) => candidates[0].word;

  /** A weighted dice roll: a word with 40% wins 40% of the time ("sampling"). */
  function pickRandom(candidates, random) {
    let r = random();
    for (const c of candidates) if ((r -= c.prob) < 0) return c.word;
    return candidates[candidates.length - 1].word; // floating-point safety
  }

  /* ---------------------------------------------------------------- */
  /* The autoregressive loop                                           */
  /* ---------------------------------------------------------------- */

  /** A new loop, ready to read the prompt. `limit` = the most words it may add. */
  function createLoop(prompt, limit = 24) {
    const words = tokenize(prompt);
    return { words, promptLength: words.length, phase: "read", loop: 1, limit, candidates: null, picked: null, done: null, log: [] };
  }

  /**
   * Move one step forward and return the new state (the old one is unchanged).
   * `pick(candidates)` chooses the word when moving from "score" to "pick".
   * `done` becomes "end" (the model picked END) or "limit" (no words left).
   */
  function advance(lm, state, pick = pickTop) {
    if (state.done) return state;
    const s = { ...state };
    if (s.phase === "read") {
      s.candidates = predict(lm, s.words);
      s.phase = "score";
    } else if (s.phase === "score") {
      s.picked = pick(s.candidates);
      s.phase = "pick";
    } else if (s.phase === "pick") {
      const c = s.candidates.find((x) => x.word === s.picked);
      s.log = [...s.log, { loop: s.loop, read: s.words.length, word: s.picked, prob: c ? c.prob : 0, top: s.candidates.slice(0, 5) }];
      s.words = [...s.words, s.picked]; // the output becomes part of the next input
      s.phase = "add";
      if (s.picked === END) s.done = "end";
      else if (s.log.length >= s.limit) s.done = "limit";
    } else {
      s.phase = "read";
      s.loop++;
      s.candidates = null;
      s.picked = null;
    }
    return s;
  }

  /** Run the loop until it stops. */
  function run(lm, prompt, { limit = 24, pick = pickTop } = {}) {
    let s = createLoop(prompt, limit);
    while (!s.done) s = advance(lm, s, pick);
    return s;
  }

  /**
   * Swap the word at `index` for `word`, throw away everything after it,
   * and let the loop write the rest again.
   */
  function changeWord(lm, words, index, word, { limit = 24, pick = pickTop } = {}) {
    const start = [...words.slice(0, index), word];
    if (word === END) return start;
    let s = { ...createLoop("", limit), words: start, promptLength: start.length };
    while (!s.done) s = advance(lm, s, pick);
    return s.words;
  }

  /* ---------------------------------------------------------------- */
  /* Cost                                                              */
  /* ---------------------------------------------------------------- */

  /**
   * Words the model must process in each loop.
   *  - without a cache: the whole text, again, every time
   *  - with a KV cache: the prompt once, then only the newest word
   */
  function cost(promptLength, newWords) {
    const rows = Array.from({ length: newWords }, (_, i) => ({ total: promptLength + i, cached: i === 0 ? promptLength : 1 }));
    const add = (k) => rows.reduce((a, r) => a + r[k], 0);
    return { rows, without: add("total"), with: add("cached") };
  }

  /* ---------------------------------------------------------------- */
  /* Practical planning                                                */
  /* ---------------------------------------------------------------- */

  /**
   * Which messages still fit in the context window? Counts from the newest
   * message backwards; the first one that doesn't fit, and everything older,
   * is out. @returns {{inside:boolean[], used:number, total:number}}
   */
  function fitWindow(tokenCounts, size) {
    const inside = tokenCounts.map(() => false);
    let used = 0;
    for (let i = tokenCounts.length - 1; i >= 0 && used + tokenCounts[i] <= size; i--) {
      inside[i] = true;
      used += tokenCounts[i];
    }
    return { inside, used, total: tokenCounts.reduce((a, b) => a + b, 0) };
  }

  /** Seconds until the first token and until the last one. Speeds are tokens per second. */
  function estimateTime({ promptTokens, answerTokens, readSpeed, writeSpeed }) {
    const read = promptTokens / readSpeed, write = answerTokens / writeSpeed;
    return { read, write, first: read + 1 / writeSpeed, total: read + write };
  }

  /** Price of many requests to a paid API. Prices are per million tokens. */
  function estimatePrice({ promptTokens, answerTokens, requests, priceIn, priceOut }) {
    const input = (promptTokens * requests * priceIn) / 1e6, output = (answerTokens * requests * priceOut) / 1e6;
    return { input, output, total: input + output };
  }

  return Object.freeze({
    fitWindow, estimateTime, estimatePrice,
    END, PHASES, tokenize, display, train, predict, wordsUsed, rng, pickTop, pickRandom,
    createLoop, advance, run, changeWord, cost,
  });
});
