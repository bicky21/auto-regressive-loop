import json, math, urllib.request

URL = "http://localhost:11434/api/generate"
MODEL = "llama3.2:1b"
text = "The cat sat on the"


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
