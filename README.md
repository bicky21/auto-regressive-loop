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

## What you can learn

| Section | What it teaches |
|---|---|
| **The loop** | The output of one trip becomes the input of the next |
| **The same loop as code** | Seven lines of Python-style code, highlighted in step with the simulator |
| **Change one word, change the future** | Every word depends on the ones before it, and mistakes stay |
| **How does it know when to stop?** | The END token, and why a length limit can cut a sentence in half |
| **Why long answers take longer** | One trip per word, and how much a KV cache saves |
| **Quiz and glossary** | Check your understanding |

New to the topic? Read **[docs/CONCEPTS.md](docs/CONCEPTS.md)**, a beginner's guide with the formula and an exam-style short answer.

## Screenshots

### Change one word, change the future
![Change one word](docs/screenshots/change.png)

### Why long answers take longer
![Cost with a KV cache](docs/screenshots/cost.png)

### Works on phones, in light and dark mode
<img src="docs/screenshots/mobile-dark.png" alt="Mobile, dark mode" width="320">

## Run it locally

No install and no build step: plain HTML, CSS and JavaScript.

```bash
git clone https://github.com/bicky21/auto-regressive-loop.git
cd auto-regressive-loop
python3 -m http.server 8000   # then open http://localhost:8000
```

Or just double-click `index.html`.

## Project structure

```
auto-regressive-loop/
├── index.html              # page layout
├── css/style.css           # styles (light + dark mode)
├── js/
│   ├── core.js             # the tiny model, the loop, picking, cost (tested)
│   ├── data.js             # 36 one-line stories the model learns from
│   └── app.js              # UI
├── tests/core.test.js
├── docs/                   # beginner's guide + screenshots
└── .github/workflows/      # tests + GitHub Pages deploy
```

## Tests

```bash
npm test     # 11 tests, no install needed (Node 18+)
```

## What is simplified

- The model is a tiny trigram model that runs in your browser. It looks only at the last two words (underlined on the page). A real LLM uses its whole context.
- It works with whole words. Real models use tokens, which can be parts of words.
- The loop itself is the same.

## Also in this series

[Tokenizer Bias](https://bicky21.github.io/tokenizer-bias-simulator/) · [KV Cache](https://bicky21.github.io/_kv-cache-simulator__1995/) · [Temperature & Sampling](https://bicky21.github.io/temperature-sampling-simulator/)

## License

[MIT](LICENSE) © 2026 Bicky Prasad Yadav
