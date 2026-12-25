/**
 * Autoregressive Loop Simulator: the practical half of the page.
 *  - the Ollama lab (step through the loop on a real model, measure speed)
 *  - the app planner and the copy-and-run code
 * Client in js/ollama.js (AROllama), code samples in js/snippets.js (ARSnippets).
 */
(function () {
  "use strict";
  const C = window.ARCore, O = window.AROllama, S = window.ARSnippets;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pct = (p) => (p === null ? "" : p > 0 && p < 0.01 ? "<1%" : Math.round(p * 100) + "%");
  const num = (v, d = 1) => v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
  const secs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${num(ms / 1000, ms < 10000 ? 2 : 1)} s`);
  const show = (t) => t.replace(/^ /, "·").replace(/\n/g, "↵");
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
  function segment(id, onPick) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      for (const o of $(id).children) o.setAttribute("aria-pressed", String(o === b));
      onPick(b.dataset);
    });
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button.copy");
    if (!b) return;
    const was = b.dataset.label || (b.dataset.label = b.textContent);
    try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); b.textContent = "Copied"; }
    catch (err) { b.textContent = "Select the text and copy it"; }
    setTimeout(() => (b.textContent = was), 1600);
  });

  /* ------------------------------------------------------------------ */
  /* Connect                                                             */
  /* ------------------------------------------------------------------ */
  // Ollama accepts pages served from localhost without any setup.
  const filePage = location.protocol === "file:", origin = location.origin;
  const allowed = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  let client = null;
  const model = () => $("olModel").value;

  if (allowed) {
    $("olOriginNote").textContent = "You are running this page on your own computer, so there is usually nothing to do here.";
    $("olCmdBox").hidden = true;
  } else if (filePage) {
    $("olOriginNote").innerHTML = "You opened this page as a file, which Ollama refuses. In this project's folder, run <code>python3 -m http.server 8000</code> and open <code>http://localhost:8000</code> instead.";
    $("olCmdBox").hidden = true;
  } else {
    const cmds = O.originCommands(origin);
    const os = /Win/i.test(navigator.platform) ? "windows" : /Mac/i.test(navigator.platform) ? "mac" : "linux";
    $("olOriginNote").innerHTML = `Ollama blocks websites until you allow them. Paste this in a terminal once. It allows only <b>${esc(origin)}</b>.`;
    $("olTabs").innerHTML = [["linux", "Linux"], ["mac", "macOS"], ["windows", "Windows"], ["once", "Just this once"]]
      .map(([k, l]) => `<button type="button" data-os="${k}" aria-pressed="${k === os}">${l}</button>`).join("");
    $("olCmd").textContent = cmds[os];
    segment("olTabs", (d) => ($("olCmd").textContent = cmds[d.os]));
  }

  const notAllowed = () => `<b>Ollama is running, but it doesn't allow this site yet.</b> Do step 3 above: ` +
    (filePage ? "open the page from <code>http://localhost:8000</code>." : "copy the command, run it on this computer, then press Connect again.");
  function explain(err) {
    const url = esc(O.normalizeUrl($("olUrl").value));
    if (err.status === 403) return notAllowed();
    if (err.status || err.code) return esc(err.message);
    if (!(err instanceof TypeError)) return `Something went wrong: ${esc(err.message)}`;
    return `<b>Couldn't reach Ollama at ${url}.</b> Check that:<ul>` +
      `<li>Ollama is installed and running on <b>this device</b>. <a href="${url}" target="_blank" rel="noopener">Open its address</a>: it should say “Ollama is running”.</li>` +
      (allowed ? "" : `<li>You chose Allow if the browser asked about your local network.</li>`) + `</ul>`;
  }

  async function connect() {
    stopStep(); if (runCtl) runCtl.abort();
    $("olConnect").disabled = true;
    $("olStatus").textContent = "Connecting…";
    $("olReady").hidden = $("olModelBox").hidden = true;
    const c = O.createClient({ baseUrl: $("olUrl").value });
    try {
      const [version, models] = await Promise.all([c.version(), c.listModels()]);
      if (!models.length) {
        $("olStatus").innerHTML = `Connected to Ollama ${esc(version)}, but it has no models yet. Run <code>ollama pull llama3.2:1b</code> in a terminal, then press Connect again.`;
        return;
      }
      client = c;
      $("olModel").innerHTML = models.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}${m.size > 1e7 ? ` (${num(m.size / 1e9)} GB)` : ""}</option>`).join("");
      $("olStatus").innerHTML = `<b>Connected</b> to Ollama ${esc(version)}, with ${plural(models.length, "model")}.`;
      $("olReady").hidden = $("olModelBox").hidden = false;
      $("olSetup").open = false;
      resetStep();
      renderSnippet();
    } catch (err) {
      const refused = err instanceof TypeError && !allowed && (await c.reachable());
      $("olStatus").innerHTML = refused ? notAllowed() : explain(err);
      if (refused || !allowed) $("olSetup").open = true;
    } finally { $("olConnect").disabled = false; }
  }
  $("olConnect").addEventListener("click", connect);
  $("olUrl").addEventListener("keydown", (e) => { if (e.key === "Enter") connect(); });
  $("olModel").addEventListener("change", () => { resetStep(); renderSnippet(); });
  segment("olView", (d) => { stopStep(); renderStep(); $("vStep").hidden = d.v !== "step"; $("vSpeed").hidden = d.v !== "speed"; });

  /* ------------------------------------------------------------------ */
  /* Step through the loop on a real model                               */
  /* ------------------------------------------------------------------ */
  let playFrom = 0, stopped = "", block = 0; // stopped: why Play stopped ("rule", "limit", "user" or "loop")
  // trips: [{token, prob, end, candidates, stats}]   pending: a trip that still needs a pick
  let trips = [], pending = null, busy = false, playing = false, stepCtl = null, sMode = "top", problem = "";
  const startText = () => $("sText").value;
  const textNow = () => startText() + trips.map((t) => t.token).join("");
  const finished = () => trips.length > 0 && trips[trips.length - 1].end;

  function stopStep() { playing = false; if (stepCtl) stepCtl.abort(); stepCtl = null; busy = false; }
  function resetStep() { stopStep(); trips = []; pending = null; problem = stopped = ""; renderStep(); if (sMode === "me") look(); }

  /** Steps 1 and 2: send the text, get the chances. */
  async function look() {
    if (!client || busy || pending || finished()) return;
    if (!startText().trim()) { problem = "Type some starting text first."; renderStep(); return; }
    busy = true; problem = "";
    const ctl = (stepCtl = new AbortController());
    renderStep();
    try {
      const r = await client.nextToken(model(), textNow(), { signal: ctl.signal });
      if (stepCtl === ctl) pending = r;
    } catch (err) {
      if (stepCtl === ctl) { problem = explain(err); playing = false; }
    } finally {
      if (stepCtl === ctl) { busy = false; stepCtl = null; renderStep(); }
    }
  }

  /** Steps 3 and 4: pick a token and add it. */
  function add(c) {
    trips.push({ ...c, candidates: pending.candidates, stats: pending.stats });
    pending = null;
    if (playing) {
      const why = c.end ? "" : O.stopHere(textNow(), trips.length - playFrom, $("sUntil").value);
      block = c.end ? 0 : O.repeating(trips.slice(playFrom).map((t) => t.token));
      if (c.end || why || block) { playing = false; stopped = block ? "loop" : why || ""; }
    }
    renderStep();
  }
  const autoPick = () => O.pickToken(pending.candidates, sMode === "dice" ? Math.max(0.1, +$("sTemp").value || 0.8) : 0);

  async function step() {
    if (!playing) stopped = "";
    if (!pending) await look();
    if (pending && sMode !== "me") add(autoPick());
  }
  async function play() {
    playing = true;
    stopped = "";
    playFrom = trips.length;
    renderStep();
    while (playing && !finished()) {
      await step();
      if (sMode === "me") break;
      await new Promise((r) => setTimeout(r, 60));
    }
    playing = false;
    renderStep();
  }

  function renderStep() {
    const n = trips.length, last = trips[n - 1], cur = pending || last;
    $("sTape").innerHTML = `<span class="tk pre">${esc(startText())}</span>` + trips.map((t, i) => (t.end
      ? `<span class="tk end">END</span>`
      : `<button type="button" class="tk${i === n - 1 && !pending ? " just" : ""}" data-i="${i}" title="${esc(`Chance ${pct(t.prob)}. Click to go back here.`)}">${esc(show(t.token))}</button>`)).join("") +
      (finished() ? "" : `<span class="tk slot" aria-hidden="true">&nbsp;</span>`);

    if (!pending) $("sTape").scrollTop = $("sTape").scrollHeight;

    const choose = !!pending;
    $("sCandH").textContent = !cur ? "Next-token chances" : choose ? `Trip ${n + 1}: choose the next token` : `Trip ${n}: how it chose “${last.end ? "END" : show(last.token)}”`;
    $("sCands").className = choose ? "choose" : "";
    $("sCands").innerHTML = !cur ? `<p class="wait">Press Next token to ask your model.</p>` : cur.candidates.map((c, i) => {
      const won = !choose && c.token === last.token, tag = choose ? "button" : "div";
      return `<${tag} ${choose ? `type="button" data-c="${i}"` : ""} class="b${won ? " won" : ""}"><span class="w">${c.end ? "END" : esc(show(c.token))}</span>` +
        `<span class="tr"><span class="fill" style="width:${(c.prob === null ? 1 : c.prob) * 100}%"></span></span><span class="pv">${c.prob === null ? "top" : pct(c.prob)}</span></${tag}>`;
    }).join("");

    const rows = trips.concat(pending ? [pending] : []).map((t, i) => ({ i, ...t.stats }));
    const max = Math.max(1, ...rows.map((r) => r.read));
    const noCache = rows.length && rows.every((r) => r.cached === null);
    $("sTrips").innerHTML = rows.length ? rows.map((r) => {
      const old = r.cached || 0;
      return `<div class="trip"><span>${r.i + 1}</span><span class="tr"><i style="width:${(old / max) * 100}%"></i><i style="width:${((r.read - old) / max) * 100}%"></i></span><span>${r.cached === null ? `${r.read} tokens` : `${old} + ${r.read - old} new`}</span></div>`;
    }).join("") + (noCache ? `<p class="small mute">Your Ollama version doesn't report its cache. Update it to see the split.</p>` : "") : `<p class="wait">One row per trip appears here.</p>`;
    $("sTrips").scrollTop = $("sTrips").scrollHeight;

    const paused = stopped && !playing && !pending && !busy && n > 0 && !finished();
    const at = { sentence: "the end of a sentence", line: "the end of a line" }[$("sUntil").value];
    let say = "Press Next token for one trip, or Play to keep going.";
    if (problem) say = problem;
    else if (busy) say = n ? "Your model is reading the text…" : "Your model is reading the text. The first time, it also has to load.";
    else if (pending) say = "Your turn: click a token below to add it.";
    else if (finished()) say = `Your model picked END after ${plural(n - 1, "token")}.`;
    else if (paused && stopped === "loop") say = `Stuck in a loop: the same ${plural(block, "token")} came again and again. Click an earlier token to change the path, or try Roll the dice.`;
    else if (paused) say = (stopped === "user" ? `Stopped by you after ${plural(n, "token")}.` : stopped === "rule" && at ? `Stopped at ${at}, after ${plural(n, "token")}.` : `Stopped after ${plural(n, "token")}. The model hasn't picked END yet.`) + " Press Keep going to continue.";
    else if (last) say = `Trip ${n}: read ${plural(last.stats.read, "token")}, added “${esc(show(last.token))}”${last.prob === null ? "" : ` (${pct(last.prob)})`}.`;
    $("sSay").innerHTML = `<span>${say}</span>`;
    const full = finished();
    $("sNext").disabled = busy || playing || full || (sMode === "me" && !!pending);
    $("sPlay").disabled = playing || busy || full || sMode === "me";
    $("sStop").disabled = !playing;
    $("sPlay").textContent = paused ? "Keep going" : "Play";
  }

  $("sNext").addEventListener("click", step);
  $("sPlay").addEventListener("click", play);
  // Stop works at once, even while the model is still busy with a token.
  $("sStop").addEventListener("click", () => { stopStep(); stopped = "user"; renderStep(); $("sPlay").focus({ preventScroll: true }); });
  $("sReset").addEventListener("click", resetStep);
  $("sText").addEventListener("input", () => { resetStepQuiet(); renderSnippet(); });
  $("sText").addEventListener("keydown", (e) => { if (e.key === "Enter" && !$("sNext").disabled) step(); });
  function resetStepQuiet() { stopStep(); trips = []; pending = null; problem = stopped = ""; renderStep(); }
  $("sTape").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    stopStep();
    const i = +b.dataset.i;
    pending = { candidates: trips[i].candidates, stats: trips[i].stats };
    trips = trips.slice(0, i);
    renderStep();
  });
  $("sCands").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-c]");
    if (!b || !pending) return;
    add(pending.candidates[+b.dataset.c]);
    if (sMode === "me") look();
  });
  segment("sMode", (d) => { stopStep(); sMode = d.m; $("sTempBox").hidden = sMode !== "dice"; renderStep(); if (sMode === "me") look(); });

  /* ------------------------------------------------------------------ */
  /* Measure the speed                                                   */
  /* ------------------------------------------------------------------ */
  let runCtl = null;
  const runs = [];
  const field = (id, min, max, dflt) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : dflt; };

  function drawTimeline(times, total) {
    const W = Math.max(280, $("rLine").clientWidth || 600), x = (t) => (t / total) * (W - 2) + 1;
    $("rLine").setAttribute("viewBox", `0 0 ${W} 74`);
    const first = times[0], mid = x(first);
    $("rLine").innerHTML = `<rect x="0" y="22" width="${mid}" height="28" fill="var(--soft)"/>` +
      times.map((t) => `<rect x="${x(t) - 0.75}" y="22" width="1.5" height="28" fill="var(--ac)"/>`).join("") +
      `<text x="0" y="14">Waiting ${secs(first)}, then one line per token</text><text x="0" y="68">0</text><text x="${W}" y="68" text-anchor="end">${secs(total)}</text>`;
  }

  async function measure() {
    if (!$("rPrompt").value.trim()) { $("rSay").textContent = "Type a prompt first."; return; }
    const ctl = (runCtl = new AbortController()), name = model();
    const temperature = field("rTemp", 0, 2, 0), out = $("rOut"), numCtx = Math.floor(field("rCtx", 0, 1e6, 0));
    $("rGo").disabled = true; $("rStop").disabled = false;
    $("rSay").textContent = "Reading the prompt…";
    out.hidden = false; out.textContent = ""; $("rLine").setAttribute("hidden", ""); $("rNums").innerHTML = "";
    let n = 0;
    try {
      const r = await client.stream(name, $("rPrompt").value, {
        chat: $("rChat").checked, temperature, seed: Math.floor(field("rSeed", -1e9, 1e9, 1)), limit: Math.floor(field("rLimit", 1, 2000, 120)),
        numCtx, signal: ctl.signal,
        onToken(t) {
          const span = document.createElement("span");
          span.textContent = t.text;
          if (t.thinking) span.className = "th";
          else if (t.prob !== null && t.prob < 0.5) span.className = "lo";
          if (t.prob !== null) span.title = `Chance ${pct(t.prob)}`;
          const atEnd = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
          out.append(span);
          if (atEnd) out.scrollTop = out.scrollHeight;
          $("rSay").textContent = `${plural(++n, "token")} so far${t.thinking ? " (the model is thinking first)" : ""}…`;
        },
      });
      const s = r.stats, fresh = s.read - (s.cached || 0);
      $("rSay").textContent = s.reason === "length" ? "Cut off by the limit. Raise it to see the full answer." : "The model picked END by itself. Tokens with a blue background had under a 50% chance.";
      if (r.times.length) { $("rLine").removeAttribute("hidden"); drawTimeline(r.times, r.totalMs); }
      $("rNums").innerHTML = [
        [r.firstMs === null ? "none" : secs(r.firstMs), s.loadMs > 300 ? `until the first token (${secs(s.loadMs)} of it loading the model)` : "until the first token"],
        [s.writeSpeed ? num(s.writeSpeed) : "–", "tokens written per second"],
        [s.readSpeed ? num(s.readSpeed, 0) : "–", "prompt tokens read per second"],
        [`${fresh} of ${s.read}`, s.cached ? `prompt tokens processed (${s.cached} came from the cache)` : "prompt tokens processed"],
      ].map(([v, l]) => `<div><b>${v}</b>${l}</div>`).join("");
      runs.unshift({ name, temperature, s, r });
      $("rTableBox").hidden = false;
      $("rTable").innerHTML = runs.slice(0, 8).map((q) => `<tr><td>${esc(q.name)}</td><td>${q.temperature}</td><td>${q.s.read}</td><td>${q.r.firstMs === null ? "–" : secs(q.r.firstMs)}</td><td>${q.s.wrote}</td><td>${q.s.writeSpeed ? num(q.s.writeSpeed) : "–"}</td><td>${secs(q.r.totalMs)}</td><td>${q.s.reason === "length" ? "limit" : "END"}</td></tr>`).join("");
      // Speeds from a handful of tokens are too noisy to plan with.
      const good = [];
      if (s.writeSpeed && s.wrote >= 10) { $("pWrite").value = +s.writeSpeed.toFixed(1); good.push("writing"); }
      if (s.readSpeed && fresh >= 10) { $("pRead").value = Math.max(0.1, +s.readSpeed.toFixed(1)); good.push("reading"); }
      if (good.length) { $("pSource").textContent = `Using the ${good.join(" and ")} speed just measured on ${name}.`; renderPlan(); }
    } catch (err) {
      if (ctl.signal.aborted) $("rSay").textContent = n ? `Stopped by you after ${plural(n, "token")}.` : "Stopped by you.";
      else { $("rSay").innerHTML = `<span>${explain(err)}</span>`; out.hidden = !n; }
    } finally {
      if (runCtl === ctl) { runCtl = null; $("rGo").disabled = false; $("rStop").disabled = true; }
    }
  }
  $("rGo").addEventListener("click", measure);
  $("rStop").addEventListener("click", () => runCtl && runCtl.abort());

  /* ------------------------------------------------------------------ */
  /* Plan an app                                                         */
  /* ------------------------------------------------------------------ */
  const long = (s) => (s < 60 ? `${num(s, s < 10 ? 1 : 0)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
  function renderPlan() {
    const v = { promptTokens: field("pIn", 1, 1e7, 1000), answerTokens: field("pOut", 1, 1e6, 300), readSpeed: field("pRead", 0.1, 1e7, 200), writeSpeed: field("pWrite", 0.1, 1e6, 20) };
    const t = C.estimateTime(v), share = (t.first / t.total) * 100;
    $("pBars").innerHTML =
      `<div>With streaming: words appear after <b>${long(t.first)}</b><div class="ln"><i style="width:${share}%"></i><i style="width:${100 - share}%"></i></div></div>` +
      `<div>Without streaming: nothing until <b>${long(t.total)}</b><div class="ln one"><i style="width:100%"></i></div></div>`;
    $("pVerdict").innerHTML = `${long(t.total)} in total.<small>${long(t.read)} reading the prompt and ${long(t.write)} writing. ${t.write > t.read ? "Writing takes longest, so a shorter answer helps most." : "Reading takes longest, so a shorter prompt helps most."}</small>`;
    const n = field("pReq", 0, 1e9, 0);
    const c = C.estimatePrice({ ...v, requests: n, priceIn: field("pPi", 0, 1e6, 0), priceOut: field("pPo", 0, 1e6, 0) });
    $("pCost").innerHTML = `${num(c.total, 2)} per day, about ${num(c.total * 30, 0)} per month.<small>${num(c.input, 2)} for reading and ${num(c.output, 2)} for writing, in the currency of your prices. The prices are examples, so enter your provider's own.</small>`;
  }
  for (const id of ["pIn", "pOut", "pRead", "pWrite", "pReq", "pPi", "pPo"]) $(id).addEventListener("input", renderPlan);

  /* ------------------------------------------------------------------ */
  /* Code                                                                */
  /* ------------------------------------------------------------------ */
  let snip = S.SNIPPETS[0];
  function renderSnippet() {
    $("snCode").textContent = snip.code({
      model: model() || S.DEFAULTS.model, prompt: startText().trim() ? startText() : S.DEFAULTS.prompt, url: client ? client.baseUrl : S.DEFAULTS.url,
    });
    $("snNote").textContent = snip.note;
    $("snFile").textContent = snip.file;
    $("snRun").textContent = snip.run;
  }
  $("codeTabs").innerHTML = S.SNIPPETS.map((s, i) => `<button type="button" data-n="${i}" aria-pressed="${i === 0}">${s.label}</button>`).join("");
  segment("codeTabs", (d) => { snip = S.SNIPPETS[+d.n]; renderSnippet(); });

  renderStep();
  renderPlan();
  renderSnippet();
})();
