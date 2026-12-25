# Autoregressive Loop Simulator

**See how an AI really writes: one word at a time, reading everything again before each new word.**

A language model doesn't write a whole answer at once. It reads the text, scores possible next words, picks one, adds it to the text, and starts over. That is the **autoregressive loop**, and this simulator lets you walk through it step by step.

### ▶ [Open the live simulator](https://bicky21.github.io/auto-regressive-loop/)

[![CI](https://github.com/bicky21/auto-regressive-loop/actions/workflows/ci.yml/badge.svg)](https://github.com/bicky21/auto-regressive-loop/actions/workflows/ci.yml)
[![Deploy](https://github.com/bicky21/auto-regressive-loop/actions/workflows/pages.yml/badge.svg)](https://bicky21.github.io/auto-regressive-loop/)
![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![No dependencies](https://img.shields.io/badge/dependencies-none-brightgreen.svg)

[![Autoregressive loop simulator](docs/screenshots/hero.png)](https://bicky21.github.io/auto-regressive-loop/)

## How to use it

1. Press **Next step** and watch the four steps: **Read → Score → Pick → Add**, then back to Read.
2. Press **Play** to let it run until the model picks **END**.
3. Switch **Who picks the word?** to **I pick**, and choose every word yourself.
4. Type your own **starting text**.
5. Connect **[Ollama](#run-it-on-your-own-model-ollama)** and do the same with a real model on your computer.

## What you can learn

| Section | What it teaches |
|---|---|
| **The loop** | The output of one trip becomes the input of the next |
| **The same loop as code** | Seven lines of Python-style code, highlighted in step with the simulator |
| **Change one word, change the future** | Every word depends on the ones before it, and mistakes stay |
| **How does it know when to stop?** | The END token, and why a length limit can cut a sentence in half |
| **Why long answers take longer** | One trip per word, and how much a KV cache saves |
| **What if the text gets too long?** | The context window, and why chatbots forget old messages |
| **Run the loop on your own model** | Real tokens, real chances, real KV cache numbers and real speed, from your own Ollama |
| **Plan a real app** | Time to the first word, total time, streaming, and the price of a paid API |
| **Fix common problems** | Eight common LLM problems, why the loop causes them, and which setting to change |
| **Use it in your own code** | Python, JavaScript and curl, ready to run |
| **Quiz and glossary** | Check your understanding |

New to the topic? Read **[docs/CONCEPTS.md](docs/CONCEPTS.md)**, a beginner's guide with the formula and an exam-style short answer.

## Run it on your own model (Ollama)

**Every visitor uses their own Ollama.** GitHub Pages only delivers the page. After that, your browser talks straight to `http://localhost:11434`, which is Ollama on *your* computer. There is no shared server, no account and no API key, and the site's owner never sees your text.

**1. Install** [Ollama](https://ollama.com/download) and download a small model:

```bash
ollama pull llama3.2:1b
```

**2. Choose how to open the simulator.**

*Option A: on your computer (easiest).* Ollama already accepts pages from `localhost`:

```bash
git clone https://github.com/bicky21/auto-regressive-loop.git
cd auto-regressive-loop
python3 -m http.server 8000      # open http://localhost:8000/#ollama
```

*Option B: the live site.* Allow this one site, then restart Ollama:

**Linux** (paste all four lines in a terminal):

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
printf '[Service]\nEnvironment="OLLAMA_ORIGINS=https://bicky21.github.io"\n' | sudo tee /etc/systemd/system/ollama.service.d/origins.conf
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

**macOS:** run `launchctl setenv OLLAMA_ORIGINS "https://bicky21.github.io"`, then quit and reopen Ollama.

**Windows:** run `setx OLLAMA_ORIGINS "https://bicky21.github.io"`, then quit and reopen Ollama.

Then open the [Ollama section](https://bicky21.github.io/auto-regressive-loop/#ollama). If the browser asks about your local network, choose **Allow**.

> **Security tip:** don't use `OLLAMA_ORIGINS="*"`. It lets *any* website you visit use your Ollama.

If Connect still fails, this shows whether Ollama allows the site (`200` = allowed, `403` = not yet):

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H "Origin: https://bicky21.github.io" http://localhost:11434/api/version
```

**3. Press Connect.** Then you can:

- **Step through the loop.** Each trip sends the whole text and asks for one token. See the 10 most likely tokens, pick one yourself, or click an earlier token to go back and take another path. **Stop** works at any moment, and **Stop at** can end the run at a sentence, a line, a number of tokens or END. If the model gets stuck repeating itself, Play stops and says so.
- **See the KV cache.** Each trip shows how many tokens came from the cache and how many were new.
- **Measure the speed.** Time to first token, tokens per second, when each token arrived, and a table to compare models and settings. The planner then uses your measured speeds.

![Stepping through the loop with Ollama](docs/screenshots/ollama-step.png)

Token chances and cache numbers need a recent Ollama version. The screenshot uses the project's test server, so your model's tokens will be different.

## Use it in your own code

| File | What it does |
|---|---|
| [`examples/ollama_loop.py`](examples/ollama_loop.py) | The loop by hand: one request per token |
| [`examples/ollama_stream.py`](examples/ollama_stream.py) | Streaming, with speed measurement |
| [`examples/ollama_stream.mjs`](examples/ollama_stream.mjs) | Streaming in JavaScript (Node 18+) |
| [`examples/one_token.sh`](examples/one_token.sh) | One trip with curl |

```bash
python3 examples/ollama_loop.py     # no packages needed
```

## Screenshots

### Change one word, change the future
![Change one word](docs/screenshots/change.png)

### Why long answers take longer
![Cost with a KV cache](docs/screenshots/cost.png)

### What if the text gets too long?
![Context window](docs/screenshots/window.png)

### Plan a real app
![App planner](docs/screenshots/plan.png)

### Works on phones, in light and dark mode
<img src="docs/screenshots/mobile-dark.png" alt="Mobile, dark mode" width="320">

## Run it locally

No install and no build step: plain HTML, CSS and JavaScript.

```bash
git clone https://github.com/bicky21/auto-regressive-loop.git
cd auto-regressive-loop
python3 -m http.server 8000   # then open http://localhost:8000
```

Or double-click `index.html`. Everything works that way except the Ollama section.

## Project structure

```
auto-regressive-loop/
├── index.html              # page layout
├── css/style.css           # styles (light + dark mode)
├── js/
│   ├── core.js             # the tiny model, the loop, picking, cost (tested)
│   ├── data.js             # stories the tiny model learns from, example chat
│   ├── app.js              # UI: the lessons
│   ├── ollama.js           # tiny Ollama client: one token, streaming, timing
│   ├── lab.js              # UI: Ollama lab, planner, code
│   └── snippets.js         # the code samples shown on the page
├── examples/               # the same samples as files
├── tests/                  # core, Ollama client, fake Ollama server
├── docs/                   # beginner's guide + screenshots
└── .github/workflows/      # tests + GitHub Pages deploy
```

## Tests

```bash
npm test     # 30 tests, no install needed (Node 18+ and Python 3)
```

## What is simplified

- Outside the Ollama section, the model is a tiny trigram model that runs in your browser. It looks only at the last two words (underlined on the page). A real LLM uses its whole context.
- It works with whole words. Real models use tokens, which can be parts of words.
- The loop itself is the same.

## Also in this series

[Tokenizer Bias](https://bicky21.github.io/tokenizer-bias-simulator/) · [KV Cache](https://bicky21.github.io/_kv-cache-simulator__1995/) · [Temperature & Sampling](https://bicky21.github.io/temperature-sampling-simulator/)

## License

[MIT](LICENSE) © 2026 Bicky Prasad Yadav
