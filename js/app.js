/**
 * Autoregressive Loop Simulator: browser UI.
 * Logic lives in js/core.js (ARCore), stories in js/data.js (ARData).
 */
(function () {
  "use strict";
  const C = window.ARCore, D = window.ARData;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pct = (p) => (p > 0 && p < 0.01 ? "<1%" : Math.round(p * 100) + "%");
  const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
  const label = (w) => (w === C.END ? "END" : w);
  const lm = C.train(D.STORIES);
  const dice = C.rng(Date.now());

  /** Turn a row of buttons into a one-of-many switch. */
  function segment(id, onPick) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      for (const o of $(id).children) o.setAttribute("aria-pressed", String(o === b));
      onPick(b.dataset);
    });
  }

  /* ------------------------------------------------------------------ */
  /* The loop                                                            */
  /* ------------------------------------------------------------------ */
  const LIMIT = 24;
  let mode = "top", speed = 750, timer = null, prompt = D.PROMPTS[0];
  let state = C.createLoop(prompt, LIMIT);

  const MODE_NOTES = {
    top: "Same start, same text, every time. This is called greedy decoding.",
    dice: "A word with a 40% chance wins 40% of the time. Start again to get a different text.",
    me: "You are the picker: click a word in step 2 each time.",
  };

  function sayText() {
    const s = state, n = s.words.length;
    if (s.done === "end") return `It picked END, so the loop stops after ${plural(s.log.length, "trip")}.`;
    if (s.done === "limit") return `Stopped by the safety limit of ${LIMIT} new words.`;
    if (s.phase === "read") {
      return s.loop === 1
        ? `The model reads all ${plural(n, "word")} of your starting text.`
        : `Loop ${s.loop}: it reads the text again from the start, now ${plural(n, "word")}.`;
    }
    if (s.phase === "score") {
      return mode === "me" ? "Your turn: click the word you want in step 2." : "It gives possible next words a chance. More blue means more likely.";
    }
    if (s.phase === "pick") return `One word wins: “${label(s.picked)}”. The others are thrown away.`;
    return `“${label(s.picked)}” joins the text. The output is now part of the input.`;
  }

  function renderTape() {
    const s = state, used = C.wordsUsed(lm, s.words), n = s.words.length;
    const showUsed = !s.done && s.phase !== "add";
    $("tape").classList.toggle("reading", s.phase === "read" && !s.done);
    $("tape").innerHTML = s.words.map((w, i) => {
      const cls = ["tk"];
      if (w === C.END) cls.push("end");
      else if (i >= s.promptLength) cls.push("new");
      if (showUsed && i >= n - used) cls.push("used");
      if (s.phase === "add" && i === n - 1) cls.push("just");
      return `<span class="${cls.join(" ")}">${esc(C.display(s.words, i))}</span>`;
    }).join("") + (s.done ? "" : `<span class="tk slot" aria-hidden="true">&nbsp;</span>`);
  }

  function renderSteps() {
    const s = state, at = C.PHASES.indexOf(s.phase), wait = `<p class="wait">Waiting</p>`;
    const read = s.phase === "add" ? s.words.length - 1 : s.words.length;
    document.querySelectorAll("#loop li").forEach((li) => li.classList.toggle("on", li.dataset.ph === s.phase));
    document.querySelectorAll("#codeBox [data-ph]").forEach((l) => l.classList.toggle("on", s.done ? l.dataset.ph === "stop" : l.dataset.ph === s.phase));

    $("pRead").innerHTML = `<p class="big">${plural(read, "word")}</p><p class="mute">Loop ${s.loop}</p>`;

    const choose = mode === "me" && s.phase === "score";
    $("pScore").className = choose ? "choose" : "";
    if (at >= 1) {
      const rows = s.candidates.slice(0, 5);
      const tag = choose ? "button" : "div";
      $("pScore").innerHTML = rows.map((c) =>
        `<${tag} ${choose ? `type="button" data-w="${esc(c.word)}"` : ""} class="b${at >= 2 && c.word === s.picked ? " won" : ""}">` +
        `<span class="w">${esc(label(c.word))}</span><span class="tr"><span class="fill" style="width:${c.prob * 100}%"></span></span>` +
        `<span class="pv">${pct(c.prob)}</span></${tag}>`).join("") +
        (s.candidates.length > 5 ? `<p class="wait">and ${plural(s.candidates.length - 5, "less likely word")}</p>` : "");
    } else $("pScore").innerHTML = wait;

    $("pPick").innerHTML = at >= 2 ? `<p class="big">${esc(label(s.picked))}</p>` : wait;
    $("pAdd").innerHTML = at >= 3 ? `<p class="big">+ ${esc(label(s.picked))}</p><p class="mute">${s.done === "end" ? "Text finished" : `Now ${plural(s.words.length, "word")}`}</p>` : wait;

    $("back").classList.toggle("on", s.phase === "add" && !s.done);
    $("backText").textContent = s.done ? "The loop has stopped" : "Go back to step 1 with the longer text";
  }

  function renderLog() {
    $("codePrompt").textContent = prompt;
    $("log").innerHTML = state.log.length
      ? state.log.map((r) => `<tr><td>${r.loop}</td><td>${r.read}</td><td>${esc(label(r.word))}</td><td>${pct(r.prob)}</td></tr>`).join("")
      : `<tr><td colspan="4" class="mute">Nothing yet. Press Next step or Play at the top.</td></tr>`;
    $("logBox").scrollTop = $("logBox").scrollHeight;
  }

  function render() {
    renderTape();
    renderSteps();
    renderLog();
    $("say").textContent = sayText();
    $("next").disabled = !!state.done || (mode === "me" && state.phase === "score");
    $("play").disabled = !!state.done;
    $("play").textContent = timer ? "Pause" : "Play";
  }

  function stop() { clearTimeout(timer); timer = null; }

  function step(choice) {
    if (mode === "me" && state.phase === "score" && !choice) return;
    const pick = choice ? () => choice : mode === "dice" ? (c) => C.pickRandom(c, dice) : C.pickTop;
    state = C.advance(lm, state, pick);
    if (state.done) stop();
    render();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { step(); if (timer) schedule(); }, speed);
  }

  function restart() { stop(); state = C.createLoop(prompt, LIMIT); render(); }

  $("next").addEventListener("click", () => { stop(); step(); });
  $("play").addEventListener("click", () => { if (timer) stop(); else schedule(); render(); });
  $("reset").addEventListener("click", restart);
  $("pScore").addEventListener("click", (e) => { const b = e.target.closest("button[data-w]"); if (b) step(b.dataset.w); });
  segment("mode", (d) => { mode = d.m; $("modeNote").textContent = MODE_NOTES[mode]; render(); });
  segment("speed", (d) => { speed = +d.s; if (timer) schedule(); });

  const defaultNote = $("promptNote").textContent;
  $("prompts").innerHTML = D.PROMPTS.map((p) => `<option value="${esc(p)}"></option>`).join("");
  $("prompt").value = prompt;
  $("promptForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const words = C.tokenize($("prompt").value);
    if (!words.length) { $("promptNote").textContent = "Type at least one English word to start."; return; }
    prompt = $("prompt").value.trim();
    const unknown = [...new Set(words.filter((w) => !lm.uni.has(w)))];
    $("promptNote").textContent = unknown.length
      ? `This tiny model never saw ${unknown.map((w) => `“${w}”`).join(", ")}, so its guesses may be odd.`
      : defaultNote;
    restart();
  });

  /* ------------------------------------------------------------------ */
  /* Change one word                                                     */
  /* ------------------------------------------------------------------ */
  const PROMPT_LEN = C.tokenize(D.PROMPTS[0]).length;
  const original = C.run(lm, D.PROMPTS[0]).words;
  let sel = PROMPT_LEN, swap = "roof";

  function renderChange() {
    const changed = C.changeWord(lm, original, sel, swap);
    $("cOrig").innerHTML = original.map((w, i) => {
      const t = esc(C.display(original, i));
      return i < PROMPT_LEN || w === C.END
        ? `<span class="tk${w === C.END ? " end" : ""}">${t}</span>`
        : `<button type="button" class="tk${i === sel ? " sel" : ""}" data-i="${i}" aria-pressed="${i === sel}">${t}</button>`;
    }).join("");
    const others = C.predict(lm, original.slice(0, sel)).filter((c) => c.word !== original[sel]).slice(0, 5);
    $("cChoices").innerHTML = others.length
      ? `<span>Swap “${esc(original[sel])}” for</span>` + others.map((c) => `<button type="button" data-w="${esc(c.word)}" aria-pressed="${c.word === swap}"${c.word === swap ? ' class="primary"' : ""}>${esc(label(c.word))}</button>`).join("")
      : `<span>The model is certain about “${esc(original[sel])}” here: it knows no other word that fits. Try another one.</span>`;
    $("cNew").innerHTML = changed.map((w, i) =>
      `<span class="tk${w === C.END ? " end" : i === sel && others.length ? " swap" : i > sel && w !== original[i] ? " diff" : ""}">${esc(C.display(changed, i))}</span>`).join("");
    const rest = changed.slice(sel + 1).filter((w) => w !== C.END && w !== ".").length;
    const differ = changed.filter((w, i) => i > sel && w !== C.END && w !== "." && w !== original[i]).length;
    $("cVerdict").innerHTML = !others.length ? "Nothing to change here."
      : (differ ? (rest === 1 ? "You changed 1 word. The word after it changed too." : `You changed 1 word. ${differ} of the ${rest} words after it changed too.`) : "You changed 1 word. The words after it stayed the same this time.") +
        `<small>Nothing random is happening: the model always takes its most likely word here. Only the text it reads is different.</small>`;
  }
  $("cOrig").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b) return;
    sel = +b.dataset.i;
    const other = C.predict(lm, original.slice(0, sel)).find((c) => c.word !== original[sel]);
    swap = other ? other.word : original[sel];
    renderChange();
    $("cOrig").querySelector(`[data-i="${sel}"]`).focus();
  });
  $("cChoices").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-w]");
    if (!b) return;
    swap = b.dataset.w;
    renderChange();
    [...$("cChoices").querySelectorAll("button")].find((x) => x.dataset.w === swap).focus();
  });

  /* ------------------------------------------------------------------ */
  /* Stopping                                                            */
  /* ------------------------------------------------------------------ */
  const endRun = original.slice(PROMPT_LEN).map((w, k) => {
    const i = PROMPT_LEN + k;
    const c = C.predict(lm, original.slice(0, i)).find((x) => x.word === C.END);
    return { text: C.display(original, i), prob: c ? c.prob : 0 };
  });
  function renderStop() {
    const limit = +$("limit").value;
    $("limitO").textContent = limit;
    $("ends").innerHTML = endRun.map((r, i) => `<div class="ec${i >= limit ? " cut" : ""}"><div class="col">${pct(r.prob)}<i style="height:${r.prob * 86}px"></i></div><span>${esc(r.text)}</span></div>`).join("");
    const kept = original.slice(0, PROMPT_LEN + limit);
    const text = kept.filter((w) => w !== C.END).map((w, i) => (/^[.,!?]$/.test(w) ? "" : i ? " " : "") + C.display(kept, i)).join("");
    $("sVerdict").innerHTML = limit < endRun.length
      ? `Cut off by the limit.<small>“${esc(text)}…” This is why a chatbot's answer sometimes stops in the middle of a sentence.</small>`
      : `It stopped by itself.<small>“${esc(text)}” After the full stop, END had a ${pct(endRun[endRun.length - 1].prob)} chance, so the model picked it.</small>`;
  }
  $("limit").addEventListener("input", renderStop);

  /* ------------------------------------------------------------------ */
  /* Cost                                                                */
  /* ------------------------------------------------------------------ */
  let cached = false;
  function renderCost() {
    const p = +$("cP").value, n = +$("cN").value, c = C.cost(p, n);
    $("cPO").textContent = p;
    $("cNO").textContent = n;
    const W = Math.max(280, $("stairs").clientWidth), H = 340, top = 22, left = 34;
    const max = p + n - 1, ux = (W - left) / max, rh = (H - top) / n, gap = Math.min(2, rh * 0.2);
    $("stairs").setAttribute("viewBox", `0 0 ${W} ${H}`);
    $("stairs").innerHTML = `<text x="0" y="12">Loop</text><text x="${W}" y="12" text-anchor="end">up to ${plural(max, "word")}</text>` + c.rows.map((r, i) => {
      const y = top + i * rh, work = cached ? r.cached : r.total, h = rh - gap;
      const num = i === 0 || i === n - 1 || (rh >= 14 ? true : (i + 1) % 5 === 0 && i < n - 2);
      return (num ? `<text x="0" y="${y + rh / 2 + 4}">${i + 1}</text>` : "") +
        `<rect x="${left}" y="${y}" width="${(r.total - work) * ux}" height="${h}" fill="var(--ac2)"/>` +
        `<rect x="${left + (r.total - work) * ux}" y="${y}" width="${work * ux}" height="${h}" fill="var(--ac)"/>`;
    }).join("");
    const times = c.without / c.with;
    $("costVerdict").innerHTML = cached
      ? `${plural(c.with, "word")} processed.<small>Without the cache it would be ${c.without.toLocaleString()}, or ${times.toFixed(1)} times as many. The model still needs ${n} trips around the loop.</small>`
      : `${plural(c.without, "word")} processed to write ${n}.<small>Every loop starts again from the first word. Now switch on the KV cache.</small>`;
  }
  for (const id of ["cP", "cN"]) $(id).addEventListener("input", renderCost);
  segment("cache", (d) => { cached = d.c === "1"; renderCost(); });
  window.addEventListener("resize", renderCost);

  /* ------------------------------------------------------------------ */
  /* Context window                                                      */
  /* ------------------------------------------------------------------ */
  function renderWindow() {
    const size = +$("wSize").value, fit = C.fitWindow(D.CHAT.map((m) => m.tokens), size);
    $("wSizeO").textContent = size;
    $("chat").innerHTML = D.CHAT.map((m, i) => `<li class="${fit.inside[i] ? "" : "out"}"><b>${m.who}</b><p>${esc(m.text)}</p><span>${fit.inside[i] ? m.tokens : "gone"}</span></li>`).join("");
    $("wVerdict").innerHTML = fit.inside[0]
      ? `Everything fits.<small>All ${fit.total} tokens are read on every trip, so the model still knows about the peanut allergy.</small>`
      : `The peanut allergy is gone.<small>Only ${fit.used} of ${fit.total} tokens fit. The model may suggest peanuts, because it never sees the first message.</small>`;
  }
  $("wSize").addEventListener("input", renderWindow);

  /* ------------------------------------------------------------------ */
  /* Quiz + glossary                                                     */
  /* ------------------------------------------------------------------ */
  // c = index of the right answer
  const QUIZ = [
    { q: "What does the model produce in one trip around the loop?", a: ["The whole answer", "One token (about one word)", "One sentence"], c: 1,
      why: "One trip gives one token. A 100-token answer needs 100 trips." },
    { q: "What does it read before picking word number 10?", a: ["Only your prompt", "Only word number 9", "Your prompt and the 9 words it already wrote"], c: 2,
      why: "Its own output becomes part of its input. That is what “autoregressive” means." },
    { q: "The model wrote a wrong word early on. What happens next?", a: ["It keeps building on the wrong word", "It goes back and deletes it", "The loop restarts"], c: 0,
      why: "The basic loop only adds words. An early mistake stays in the text and affects everything after it." },
    { q: "What normally ends the loop?", a: ["The model planned the length at the start", "The model picks the END token, or a limit is reached", "It runs out of words it knows"], c: 1,
      why: "END is one more option in the list, and a maximum length is there for safety." },
    { q: "What does a KV cache change?", a: ["The words the model picks", "The number of trips around the loop", "How much has to be processed in each trip"], c: 2,
      why: "Same loop, same words, but old text is remembered instead of processed again." },
    { q: "Your chatbot forgets a rule you gave 50 messages ago. What is the likely cause?", a: ["The temperature is too low", "The rule fell out of the context window", "The model picked END too early"], c: 1,
      why: "Text outside the window is never read. Use a larger window, or repeat the rule in recent text." },
    { q: "Users complain about the wait before the first word. What helps most?", a: ["A shorter prompt", "A shorter answer", "A higher temperature"], c: 0,
      why: "The prompt is read before the first token appears. A shorter answer only helps the total time." },
  ];
  let score = 0, answered = 0;
  $("quiz").innerHTML = QUIZ.map((item, qi) =>
    `<li><p>${item.q}</p><div class="opts">${item.a.map((a, ai) => `<button type="button" data-q="${qi}" data-a="${ai}">${a}</button>`).join("")}</div><div class="whyq" id="why${qi}" aria-live="polite"></div></li>`).join("");
  $("quiz").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const qi = +b.dataset.q, item = QUIZ[qi], right = +b.dataset.a === item.c;
    answered++;
    if (right) score++;
    b.parentElement.querySelectorAll("button").forEach((o) => {
      o.disabled = true;
      if (+o.dataset.a === item.c) o.classList.add("right");
      else if (o === b) o.classList.add("wrong");
    });
    $("why" + qi).textContent = (right ? "Correct. " : "Not quite. ") + item.why;
    $("score").textContent = `Score: ${score} / ${answered}` + (answered === QUIZ.length ? ". Reload the page to try again." : "");
  });

  const GLOSSARY = [
    ["Autoregressive", "“Auto” means self, and “regressive” means predicting from earlier values. The model predicts the next word from the words before it, including its own."],
    ["Token", "The piece of text a model reads or writes: a word, part of a word, or punctuation. This page uses whole words to keep it simple."],
    ["Prompt", "The text you give the model to start from."],
    ["Context", "Everything the model can read right now: your prompt plus what it has written so far."],
    ["Greedy decoding", "Always picking the most likely token. Repeatable, but it can get stuck repeating itself."],
    ["Sampling", "Picking at random, weighted by the chances. Gives a different text each time."],
    ["END token", "A special token that means “I'm finished”. Often called EOS, for end of sequence."],
    ["Context window", "The most text a model can read at once, counted in tokens. In Ollama the setting is num_ctx."],
    ["Time to first token", "How long you wait before the answer starts. Mostly the time to read the prompt."],
    ["Streaming", "Showing each token as soon as it is picked, so people don't wait for the whole answer."],
    ["num_predict", "Ollama's limit on new tokens. Other tools call it max_tokens or max_new_tokens."],
    ["KV cache", "Saved work from earlier loops, so the model only has to process the newest token."],
  ];
  $("gloss").innerHTML = GLOSSARY.map(([t, d]) => `<details><summary>${t}</summary><p class="small">${d}</p></details>`).join("");

  /* ------------------------------------------------------------------ */
  $("modeNote").textContent = MODE_NOTES[mode];
  render();
  renderChange();
  renderStop();
  renderCost();
  renderWindow();
})();
