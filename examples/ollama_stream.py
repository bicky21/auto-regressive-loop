import json, time, urllib.request

body = {
    "model": "llama3.2:1b",
    "prompt": "The cat sat on the",
    "options": {"temperature": 0.8, "num_predict": 200, "num_ctx": 4096},
}
request = urllib.request.Request(
    "http://localhost:11434/api/generate", json.dumps(body).encode(), {"Content-Type": "application/json"})

start, first = time.time(), None
with urllib.request.urlopen(request) as response:
    for line in response:                       # one line per token
        part = json.loads(line)
        if part.get("response"):
            first = first or time.time() - start
            print(part["response"], end="", flush=True)
        if part.get("done"):
            speed = part["eval_count"] / (part["eval_duration"] / 1e9)
            print(f"\n\nFirst token after {first or 0:.2f} s, then {speed:.1f} tokens per second.")
            if part.get("done_reason") == "length":
                print("Cut off by num_predict. Raise it to get the full answer.")
