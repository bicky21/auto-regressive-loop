curl -s http://localhost:11434/api/generate -d '{
  "model": "llama3.2:1b",
  "prompt": "The cat sat on the",
  "raw": true,
  "stream": false,
  "logprobs": true,
  "top_logprobs": 5,
  "options": {
    "num_predict": 1,
    "temperature": 0
  }
}'
