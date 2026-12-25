# Contributing

Thanks for helping make the autoregressive loop easier to understand!

No build step and no dependencies. Open `index.html` directly, or run `npm start` and visit http://localhost:8000.

- **Logic** → `js/core.js`: the tiny model, the loop, picking, cost. Pure functions, no DOM.
- **Stories** → `js/data.js`: the text the tiny model learns from, one story per line.
- **Ollama** → `js/ollama.js` (client) and `js/lab.js` (UI). Run `node tests/fake-ollama.js` to try them without a model.
- **Code samples** → `js/snippets.js`. Keep `examples/` the same; a test checks this.
- **UI** → `js/app.js`, `css/style.css`, `index.html`.

## Before you open a pull request

1. Add or update tests for any change in `core.js`, and run `npm test`.
2. Check the page in light and dark mode, and at phone width (about 390 px).
3. Keep the language beginner-friendly: short sentences, explain every term once.
