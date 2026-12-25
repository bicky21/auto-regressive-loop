/**
 * Autoregressive Loop Simulator: code people can copy and run.
 * The files in examples/ are these snippets with the default values
 * (a test keeps them the same, and runs the Python and JavaScript ones).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ARSnippets = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DEFAULTS = Object.freeze({ model: "llama3.2:1b", prompt: "The cat sat on the", url: "http://localhost:11434" });
  const q = JSON.stringify; // a valid string in Python and JavaScript too

  const SNIPPETS = [
    { id: "loop", label: "Python: the loop by hand", file: "ollama_loop.py", run: "python3 ollama_loop.py",
      note: "Runs the loop in your own code: one request per token, so you can see and change every pick. No packages needed.",
      code: ({ model, prompt, url }) => `import json, math, urllib.request

URL = ${q(url + "/api/generate")}
MODEL = ${q(model)}
text = ${q(prompt)}


def next_token(text):
    """One trip around the loop: send all the text, get one token back."""
    body = {
        "model": MODEL, "prompt": text, "raw": True, "stream": False,
        "logprobs": True, "top_logprobs": 5,
        "options": {"num_predict": 1, "temperature": 0},
    }
    request = urllib.request.Request(
        URL, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


for loop in range(1, 21):                       # safety limit: 20 tokens
    answer = next_token(text)                   # 1. read  2. score  3. pick
    token = answer["response"]
    if not token:                               # nothing came back: the END token
        print("The model picked END.")
        break
    top = answer["logprobs"][0]["top_logprobs"]
    chances = ", ".join(f"{t['token']!r} {math.exp(t['logprob']):.0%}" for t in top)
    print(f"loop {loop}: read {answer['prompt_eval_count']} tokens, picked {token!r} from {chances}")
    text += token                               # 4. add, then go around again

print(text)
` },
    { id: "stream", label: "Python: streaming", file: "ollama_stream.py", run: "python3 ollama_stream.py",
      note: "What a real app does: Ollama runs the loop and sends each token as soon as it is ready. Prints the speed at the end.",
      code: ({ model, prompt, url }) => `import json, time, urllib.request

body = {
    "model": ${q(model)},
    "prompt": ${q(prompt)},
    "options": {"temperature": 0.8, "num_predict": 200, "num_ctx": 4096},
}
request = urllib.request.Request(
    ${q(url + "/api/generate")}, json.dumps(body).encode(), {"Content-Type": "application/json"})

start, first = time.time(), None
with urllib.request.urlopen(request) as response:
    for line in response:                       # one line per token
        part = json.loads(line)
        if part.get("response"):
            first = first or time.time() - start
            print(part["response"], end="", flush=True)
        if part.get("done"):
            speed = part["eval_count"] / (part["eval_duration"] / 1e9)
            print(f"\\n\\nFirst token after {first or 0:.2f} s, then {speed:.1f} tokens per second.")
            if part.get("done_reason") == "length":
                print("Cut off by num_predict. Raise it to get the full answer.")
` },
    { id: "js", label: "JavaScript", file: "ollama_stream.mjs", run: "node ollama_stream.mjs",
      note: "Streaming with plain fetch. Works in Node 18+.",
      code: ({ model, prompt, url }) => `const response = await fetch(${q(url + "/api/generate")}, {
  method: "POST",
  body: JSON.stringify({
    model: ${q(model)},
    prompt: ${q(prompt)},
    options: { temperature: 0.8, num_predict: 200 },
  }),
});

let buffer = "";
const decoder = new TextDecoder();
for await (const chunk of response.body) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split("\\n");
  buffer = lines.pop();                         // keep the unfinished line
  for (const line of lines.filter(Boolean)) {
    const part = JSON.parse(line);              // one line per token
    process.stdout.write(part.response ?? "");
    if (part.done) console.log("\\n\\nStopped because:", part.done_reason);
  }
}
` },
    { id: "curl", label: "curl (Linux, macOS)", file: "one_token.sh", run: "sh one_token.sh",
      note: "One trip around the loop from the terminal: the next token and its 5 most likely options.",
      code: ({ model, prompt, url }) => `curl -s ${url}/api/generate -d '${JSON.stringify({
        model, prompt, raw: true, stream: false, logprobs: true, top_logprobs: 5, options: { num_predict: 1, temperature: 0 },
      }, null, 2).replace(/'/g, "'\\''")}'
` },
  ];
  return Object.freeze({ DEFAULTS, SNIPPETS });
});
