/**
 * A fake Ollama for tests (no dependencies), using this project's tiny model.
 * It copies how the real server behaves (checked against Ollama's source):
 *  - /api/version, /api/tags, /api/generate, streaming or not
 *  - when the model picks END, the text is empty and NO logprobs are sent
 *  - prompt_eval_cached_count reports what the KV cache already held
 *  - CORS: localhost is allowed, other sites need `allowedOrigins`
 */
const http = require("http");
const C = require("../js/core.js");
const D = require("../js/data.js");

const MODEL = "fake-llama:1b";
const LM = C.train(D.STORIES);
const spaced = (w) => (w === C.END ? "" : /^[.,!?]$/.test(w) ? w : " " + w);

function createFake({ logprobs = true, cacheInfo = true, delay = 0 } = {}) {
  let cache = [];
  /** @returns {object[]} the stream events; the last one has done: true */
  function generate(body) {
    const o = body.options || {}, random = C.rng(o.seed || 1), t = o.temperature ?? 0.8;
    const words = C.tokenize(body.prompt), read = words.length, events = [];
    let cached = 0;
    while (cached < read - 1 && cache[cached] === words[cached]) cached++;
    let reason = "length", n = 0;
    while (n < (o.num_predict || 128)) {
      const c = C.predict(LM, words);
      const hot = c.map((x) => ({ word: x.word, prob: x.prob ** (1 / (t || 1)) }));
      const sum = hot.reduce((a, x) => a + x.prob, 0);
      const w = t > 0 ? C.pickRandom(hot.map((x) => ({ ...x, prob: x.prob / sum })), random) : C.pickTop(c);
      n++;
      if (w === C.END) { reason = "stop"; break; }
      const e = { response: spaced(w), done: false };
      if (logprobs && body.logprobs) {
        e.logprobs = [{ token: spaced(w), logprob: Math.log(c.find((x) => x.word === w).prob) }];
        if (body.top_logprobs) e.logprobs[0].top_logprobs = c.slice(0, body.top_logprobs).map((x) => ({ token: spaced(x.word), logprob: Math.log(x.prob) }));
      }
      events.push(e);
      words.push(w);
    }
    cache = words.slice();
    events.push({ response: "", done: true, done_reason: reason, load_duration: 5e6, total_duration: n * 2e7 + 5e7,
      prompt_eval_count: read, ...(cacheInfo ? { prompt_eval_cached_count: cached } : {}), prompt_eval_duration: (read - cached) * 5e6, eval_count: n, eval_duration: n * 2e7 });
    return events;
  }
  const whole = (events) => {
    const lp = events.flatMap((e) => e.logprobs || []);
    return { ...events[events.length - 1], response: events.map((e) => e.response).join(""), ...(lp.length ? { logprobs: lp } : {}) };
  };
  function route(path, body) {
    if (path === "/api/version") return [200, { version: "0.0.0-fake" }];
    if (path === "/api/tags") return [200, { models: [{ name: MODEL, size: 1.3e9 }] }];
    if (path !== "/api/generate") return [404, { error: "not found" }];
    if (body.model !== MODEL) return [404, { error: `model '${body.model}' not found` }];
    return body.stream === false ? [200, whole(generate(body))] : [200, null, generate(body)];
  }
  return { route, delay };
}

/** fetch() replacement for unit tests. Splits streams at awkward places on purpose. */
function fakeFetch(opts) {
  const fake = createFake(opts);
  return async (url, o = {}) => {
    const [status, obj, events] = fake.route(new URL(url).pathname, o.body ? JSON.parse(o.body) : {});
    if (!events) return { ok: status < 400, status, json: async () => obj };
    return new Response(new ReadableStream({
      start(ctrl) {
        const bytes = new TextEncoder().encode(events.map((e) => JSON.stringify(e)).join("\n") + "\n");
        for (let i = 0; i < bytes.length; i += 37) ctrl.enqueue(bytes.slice(i, i + 37));
        ctrl.close();
      },
    }));
  };
}

/** Real HTTP server for browser tests and the example scripts. */
function startServer({ port = 0, allowedOrigins = [], ...opts } = {}) {
  const fake = createFake(opts);
  const ok = (o) => !o || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || allowedOrigins.includes(o);
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && !ok(origin)) { res.writeHead(403); res.end(); return; }
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", async () => {
      const [status, obj, events] = fake.route(req.url, data ? JSON.parse(data) : {});
      res.writeHead(status, { "Content-Type": events ? "application/x-ndjson" : "application/json" });
      if (!events) { res.end(JSON.stringify(obj)); return; }
      for (const e of events) {
        if (fake.delay) await new Promise((r) => setTimeout(r, fake.delay));
        res.write(JSON.stringify(e) + "\n");
      }
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

module.exports = { MODEL, fakeFetch, startServer };

if (require.main === module) {
  startServer({ port: +(process.argv[2] || 11434), delay: 40 }).then(() => console.log("fake Ollama running"));
}
