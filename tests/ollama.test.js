// Tests for js/ollama.js and the example code, against a fake Ollama. Run with:  npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const C = require("../js/core.js");
const D = require("../js/data.js");
const O = require("../js/ollama.js");
const { SNIPPETS, DEFAULTS } = require("../js/snippets.js");
const { MODEL, fakeFetch, startServer } = require("./fake-ollama.js");

const client = (o) => O.createClient({ fetch: fakeFetch(o) });

test("connects and lists models", async () => {
  assert.equal(await client().version(), "0.0.0-fake");
  assert.deepEqual((await client().listModels()).map((m) => m.name), [MODEL]);
  assert.equal(O.normalizeUrl(" localhost:11434/ "), "http://localhost:11434");
  assert.match(O.originCommands("https://bicky21.github.io").linux, /OLLAMA_ORIGINS=https:\/\/bicky21\.github\.io/);
});

test("stepping token by token gives the same text as letting the model run", async () => {
  const c = client();
  let text = "The cat sat on the";
  for (let i = 0; i < 30; i++) {
    const p = O.pickToken((await c.nextToken(MODEL, text)).candidates, 0);
    if (p.end) break;
    text += p.token;
  }
  let whole = "The cat sat on the";
  const r = await c.stream(MODEL, whole, { onToken: (t) => (whole += t.text) });
  assert.equal(text, whole);
  assert.equal(r.stats.reason, "stop");
});

test("when the model wants to stop, END is on top of the list", async () => {
  const { candidates } = await client().nextToken(MODEL, "The cat sat on the mat near the fire.");
  assert.equal(candidates[0].end, true);
});

test("END can appear next to other options, with its chance", () => {
  const c = O.toCandidates({ top_logprobs: [{ token: "<|eot_id|>", logprob: Math.log(0.5) }, { token: " and", logprob: Math.log(0.3) }, { token: "", logprob: Math.log(0.1) }, { token: "\uFFFD", logprob: Math.log(0.05) }] });
  assert.deepEqual(c.map((x) => [x.token, x.end]), [["", true], [" and", false]]);
  assert.ok(Math.abs(c[0].prob - 0.6) < 1e-9);
});

test("ordinary text is never mistaken for END", () => {
  for (const t of [" end", "end", "\n", " ", "<", "<|user|>", "the"]) assert.equal(O.isEnd(t), false, JSON.stringify(t));
  for (const t of ["", "<|end_of_text|>", "<|eot_id|>", "<|endoftext|>", "<|im_end|>", "</s>", "<eos>", "<end_of_turn>"]) assert.equal(O.isEnd(t), true, t);
});

test("a character made of several tokens is added whole", async () => {
  const answers = [{ response: "", done_reason: "length" }, { response: "🌙 and", done_reason: "length" }];
  const c = O.createClient({ fetch: async () => ({ ok: true, json: async () => answers.shift() }) });
  assert.deepEqual((await c.nextToken("m", "x")).candidates, [{ token: "🌙", prob: null, end: false }]);
});

test("the KV cache shows up in the numbers; older versions report null", async () => {
  const c = client();
  await c.nextToken(MODEL, "The cat sat on the");
  const { stats } = await c.nextToken(MODEL, "The cat sat on the mat");
  assert.deepEqual([stats.read, stats.cached], [6, 5]);
  assert.equal((await client({ cacheInfo: false }).nextToken(MODEL, "The cat")).stats.cached, null);
});

test("picking: temperature 0 takes the top, higher temperatures reach further down", () => {
  const c = [{ token: "a", prob: 0.8 }, { token: "b", prob: 0.2 }], r = C.rng(3);
  assert.equal(O.pickToken(c, 0).token, "a");
  const share = (t) => { let n = 0; for (let i = 0; i < 5000; i++) if (O.pickToken(c, t, r).token === "b") n++; return n / 5000; };
  assert.ok(Math.abs(share(1) - 0.2) < 0.03);
  assert.ok(share(2) > 0.28 && share(0.5) < 0.1);
});

test("streaming reports timing, and the limit cuts it off", async () => {
  let clock = 0;
  const c = O.createClient({ fetch: fakeFetch(), now: () => (clock += 10) });
  const r = await c.stream(MODEL, "The cat sat on the", { limit: 3 });
  assert.equal(r.times.length, 3);
  assert.equal(r.stats.reason, "length");
  assert.ok(r.firstMs > 0 && r.totalMs > r.firstMs);
  assert.ok(Math.abs(r.stats.writeSpeed - 50) < 1e-9);
});

test("clear errors: old Ollama, missing model", async () => {
  await assert.rejects(client({ logprobs: false }).nextToken(MODEL, "The cat"), (e) => e.code === "NO_LOGPROBS");
  await assert.rejects(client().stream("missing:7b", "hi"), /HTTP 404: model 'missing:7b' not found/);
});

test("example files match the code shown on the page", () => {
  for (const s of SNIPPETS) assert.equal(fs.readFileSync(path.join(__dirname, "../examples", s.file), "utf8"), s.code(DEFAULTS), s.file);
});

test("the example code really runs, even with quotes in the prompt", async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, (e, out, err) => (e ? no(new Error(err || e)) : ok(out))));
  const src = (id, prompt = "The cat sat on the") => SNIPPETS.find((s) => s.id === id).code({ model: MODEL, prompt, url });
  assert.match(await run("python3", ["-c", src("loop")]), /loop 1: read 5 tokens, picked ' mat'[\s\S]*picked END[\s\S]*The cat sat on the mat and slept near the fire\./);
  assert.match(await run("python3", ["-c", src("stream")]), /First token after .* tokens per second/);
  assert.match(await run("node", ["--input-type=module", "-e", src("js", 'He said "the cat')]), /Stopped because: (stop|length)/);
  assert.match(await run("sh", ["-c", src("curl", "The cat's \"dog\"")]), /"top_logprobs"/);
});

test("tells a refused site apart from an Ollama that isn't running", async (t) => {
  const server = await startServer();
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await O.createClient({ baseUrl: url }).reachable(), true);
  await new Promise((r) => { server.close(r); server.closeAllConnections(); });
  assert.equal(await O.createClient({ baseUrl: url }).reachable(), false);
});

test("the Linux setup command writes a correct settings file", async () => {
  const printf = O.originCommands("https://bicky21.github.io").linux.split("\n").find((l) => l.startsWith("printf")).split(" | ")[0];
  const out = await new Promise((ok, no) => execFile("sh", ["-c", printf], (e, o) => (e ? no(e) : ok(o))));
  assert.equal(out, '[Service]\nEnvironment="OLLAMA_ORIGINS=https://bicky21.github.io"\n');
});

test("Play stops at the end of a sentence or line, but not at a list number", () => {
  const s = (t, rule, added = 5) => O.stopHere(t, added, rule);
  for (const t of ["It works.", "Really?", 'He said "yes."', "**Done!**", "One.\n"]) assert.equal(s(t, "sentence"), "rule", t);
  for (const t of ["It works", "Tips:\n\n1.", "One.\n2. ", "a, "]) assert.equal(s(t, "sentence"), null, t);
  assert.equal(s("One line\n", "line"), "rule");
  assert.equal(s("One line.", "line"), null);
  assert.deepEqual([s("x", "50", 49), s("x", "50", 50)], [null, "rule"]);
  assert.deepEqual([s("x.", "end", 1999), s("x.", "end", 2000)], [null, "limit"]);
});

test("notices when a model repeats itself", () => {
  const line = "\n The model makes a new image .".split(" ");
  assert.equal(O.repeating([" x", ...line, ...line]), 0); // twice can be a coincidence
  assert.equal(O.repeating([" x", ...line, ...line, ...line]), line.length);
  assert.equal(O.repeating([" x", ...line, ...line, ...line, " Then"]), 0);
  assert.equal(O.repeating([".", ".", "."]), 0);
  assert.equal(O.repeating(Array(12).fill("!")), 1);
  assert.equal(O.repeating("1 . a \n 2 . b \n 3 . c \n 4 . d \n".split(" ")), 0);
});
