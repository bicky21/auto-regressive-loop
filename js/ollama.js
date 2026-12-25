/**
 * Autoregressive Loop Simulator: tiny Ollama client.
 *
 *  - nextToken(): ONE trip around the loop on a real model. Returns the
 *    model's top next tokens with their real chances, plus how much of the
 *    text came from the KV cache.
 *  - stream(): let Ollama run the whole loop, and time every token.
 *  - pickToken(): choose from the list (most likely, or a weighted dice roll).
 *
 * `fetch` is injected so tests can use a fake Ollama.
 * Browser: global `AROllama`.  Node: require("./js/ollama.js").
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AROllama = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DEFAULT_URL = "http://localhost:11434";

  function normalizeUrl(url) {
    let u = String(url || "").trim() || DEFAULT_URL;
    if (!/^https?:\/\//i.test(u)) u = "http://" + u;
    return u.replace(/\/+$/, "");
  }

  /** Shell commands that let a website's origin call Ollama, per OS. */
  function originCommands(o) {
    return {
      linux: `sudo mkdir -p /etc/systemd/system/ollama.service.d
printf '[Service]\\nEnvironment="OLLAMA_ORIGINS=${o}"\\n' | sudo tee /etc/systemd/system/ollama.service.d/origins.conf
sudo systemctl daemon-reload
sudo systemctl restart ollama`,
      mac: `launchctl setenv OLLAMA_ORIGINS "${o}"\n# then quit Ollama from the menu bar and open it again`,
      windows: `setx OLLAMA_ORIGINS "${o}"\n# then quit Ollama from the system tray and open it again`,
      once: `# First quit the Ollama app, then:\n\n# Linux / macOS\nOLLAMA_ORIGINS="${o}" ollama serve\n\n# Windows (PowerShell)\n$env:OLLAMA_ORIGINS="${o}"; ollama serve`,
    };
  }

  /** Stop tokens as they may appear in a list of candidates (some versions send them as empty text). */
  const isEnd = (t) => t === "" || /^(<\|[^|]*(end|eot|eos|eom)[^|]*\|>|<\/s>|<eos>|<end_of_turn>|<turn\|>|\[EOS\])$/i.test(t);

  /** A piece of a character (e.g. half an emoji) can't be added to text on its own. */
  const isPartial = (t) => t.includes("\uFFFD");

  /** Ollama's top_logprobs → [{token, prob, end}], most likely first. */
  function toCandidates(entry) {
    const merged = new Map();
    for (const t of (entry && entry.top_logprobs) || []) {
      if (isPartial(t.token)) continue;
      const end = isEnd(t.token), key = end ? "" : t.token;
      const c = merged.get(key) || { token: key, prob: 0, end };
      c.prob += Math.exp(t.logprob);
      merged.set(key, c);
    }
    return [...merged.values()].sort((a, b) => b.prob - a.prob);
  }

  /**
   * Choose one candidate. Temperature 0 = always the most likely. Otherwise a
   * weighted dice roll over the list, with the chances reshaped by temperature.
   */
  function pickToken(candidates, temperature, random = Math.random) {
    if (!(temperature > 0)) return candidates[0];
    const top = candidates[0].prob;
    const w = candidates.map((c) => Math.pow(c.prob / top, 1 / temperature));
    let r = random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return candidates[i];
    return candidates[candidates.length - 1];
  }

  /**
   * Should Play stop here? `text` is everything so far, `added` how many tokens
   * this Play has added. Rules: "sentence", "line", "end", or a number of tokens.
   * A safety limit applies to every rule, because a model may never pick END.
   * @returns {"rule"|"limit"|null}
   */
  function stopHere(text, added, rule, safety = 2000) {
    if (rule === "sentence") {
      const listNumber = /(^|\n)\s*\d+\.\s*$/.test(text); // "1." starts a list item
      if (!listNumber && /[.!?。।！？]["'”’)*]*\s*$/.test(text)) return "rule";
    } else if (rule === "line") {
      if (/\n\s*$/.test(text)) return "rule";
    } else if (rule !== "end" && added >= +rule) return "rule";
    return added >= safety ? "limit" : null;
  }

  /**
   * Is the model stuck? True when the text ends with the same block of tokens
   * at least 3 times in a row (and at least 12 tokens, so "..." is fine).
   * @returns {number} the length of the repeated block, or 0
   */
  function repeating(tokens, longest = 80) {
    const n = tokens.length;
    for (let len = 1; len <= longest && len * 3 <= n; len++) {
      const span = len * Math.max(3, Math.ceil(12 / len));
      if (span > n) continue;
      let same = true;
      for (let i = n - 1; same && i >= n - span + len; i--) same = tokens[i] === tokens[i - len];
      if (same) return len;
    }
    return 0;
  }

  /** Durations arrive in nanoseconds. `cached` is null on Ollama versions that don't report it. */
  function toStats(r) {
    const ms = (n) => (n || 0) / 1e6;
    const read = r.prompt_eval_count || 0, wrote = r.eval_count || 0;
    const cached = Number.isInteger(r.prompt_eval_cached_count) ? r.prompt_eval_cached_count : null;
    const readMs = ms(r.prompt_eval_duration), writeMs = ms(r.eval_duration), fresh = read - (cached || 0);
    return {
      read, cached, wrote, readMs, writeMs, loadMs: ms(r.load_duration), totalMs: ms(r.total_duration),
      readSpeed: fresh > 0 && readMs > 0 ? fresh / (readMs / 1000) : null,
      writeSpeed: wrote > 1 && writeMs > 0 ? wrote / (writeMs / 1000) : null,
      reason: r.done_reason || null,
    };
  }

  function createClient({ baseUrl = DEFAULT_URL, fetch: fetchFn, now } = {}) {
    const f = fetchFn || fetch.bind(globalThis);
    const clock = now || (() => performance.now());
    const base = normalizeUrl(baseUrl);

    async function open(path, body, signal) {
      const res = await f(base + path, body === undefined ? { signal } : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try { const j = await res.json(); if (j && j.error) msg += `: ${j.error}`; } catch (e) { /* not JSON */ }
        throw Object.assign(new Error(msg), { status: res.status });
      }
      return res;
    }
    const call = async (path, body, signal) => (await open(path, body, signal)).json();

    return {
      baseUrl: base,
      /**
       * Is something answering at this address, even if it refuses this page?
       * Browsers hide a refusal, so a "no-cors" request is the way to tell
       * "not running" from "running, but this site isn't allowed yet".
       */
      async reachable() {
        try { await f(base + "/", { mode: "no-cors", cache: "no-store" }); return true; } catch (e) { return false; }
      },

      async version() { return (await call("/api/version")).version || "unknown"; },

      async listModels() {
        const r = await call("/api/tags");
        return (r.models || []).map((m) => ({ name: m.name || m.model, size: m.size || 0 })).sort((a, b) => a.size - b.size);
      },

      /**
       * One trip around the loop: send all the text, ask for ONE token.
       * @returns {{candidates:{token,prob,end}[], stats}}  most likely first
       */
      async nextToken(model, text, { topN = 10, numCtx, signal } = {}) {
        const ask = (options) => call("/api/generate", {
          model, prompt: text, raw: true, stream: false, logprobs: true, top_logprobs: topN,
          options: { num_predict: 1, temperature: 0, repeat_penalty: 1, ...(numCtx ? { num_ctx: numCtx } : {}), ...options },
        }, signal);
        const first = await ask({});
        const stats = toStats(first);
        let candidates = toCandidates(first.logprobs && first.logprobs[0]);

        if (!candidates.length && !first.response && first.done_reason === "stop") {
          // The model's top choice is to stop, and then Ollama sends no list.
          // The chances don't depend on temperature, so a hot retry that lands
          // on another token shows the same list, with END in it.
          for (let seed = 1; seed <= 3 && !candidates.length; seed++) {
            const retry = await ask({ temperature: 2, top_k: 0, top_p: 1, min_p: 0, seed });
            candidates = toCandidates(retry.logprobs && retry.logprobs[0]);
          }
          if (!candidates.length) candidates = [{ token: "", prob: null, end: true }];
          else if (!candidates[0].end) candidates = [{ token: "", prob: null, end: true }, ...candidates.filter((c) => !c.end)];
        } else if (!candidates.length && !first.response) {
          // One character (often an emoji) made of several tokens: take the whole character.
          const more = await ask({ num_predict: 8 });
          const ch = Array.from(more.response || "")[0];
          candidates = [ch ? { token: ch, prob: null, end: false } : { token: "", prob: null, end: true }];
        } else if (!candidates.length) {
          throw Object.assign(new Error("This Ollama version doesn't send token chances. Update Ollama to step through the loop."), { code: "NO_LOGPROBS" });
        }
        return { candidates, stats };
      },

      /**
       * Let Ollama run the whole loop, streaming.
       * onToken({text, thinking, prob, at}) runs for every piece; `at` = ms since the request.
       * @returns {Promise<{stats, firstMs, totalMs, times:number[]}>}
       */
      async stream(model, prompt, { chat = false, temperature = 0, seed = 1, limit = 100, numCtx, signal, onToken = () => {} } = {}) {
        const t0 = clock();
        const res = await open("/api/generate", {
          model, prompt, raw: !chat, stream: true, logprobs: true,
          options: { temperature, seed, num_predict: limit, ...(numCtx ? { num_ctx: numCtx } : {}) },
        }, signal);
        const reader = res.body.getReader(), dec = new TextDecoder(), times = [];
        let buf = "", last = null;
        const line = (l) => {
          if (!l.trim()) return;
          const j = JSON.parse(l);
          if (j.error) throw new Error(j.error);
          if (j.response || j.thinking) {
            const at = clock() - t0, lp = j.logprobs && j.logprobs[0];
            times.push(at);
            onToken({ text: j.response || j.thinking, thinking: !j.response, prob: lp ? Math.exp(lp.logprob) : null, at });
          }
          if (j.done) last = j;
        };
        for (;;) {
          const { done, value } = await reader.read();
          buf += done ? dec.decode() : dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop();
          lines.forEach(line);
          if (done) { line(buf); break; }
        }
        if (!last) throw new Error("The answer stopped before it was finished.");
        return { stats: toStats(last), firstMs: times.length ? times[0] : null, totalMs: clock() - t0, times };
      },
    };
  }

  return Object.freeze({ DEFAULT_URL, normalizeUrl, originCommands, isEnd, toCandidates, pickToken, stopHere, repeating, toStats, createClient });
});
