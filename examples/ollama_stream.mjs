const response = await fetch("http://localhost:11434/api/generate", {
  method: "POST",
  body: JSON.stringify({
    model: "llama3.2:1b",
    prompt: "The cat sat on the",
    options: { temperature: 0.8, num_predict: 200 },
  }),
});

let buffer = "";
const decoder = new TextDecoder();
for await (const chunk of response.body) {
  buffer += decoder.decode(chunk, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop();                         // keep the unfinished line
  for (const line of lines.filter(Boolean)) {
    const part = JSON.parse(line);              // one line per token
    process.stdout.write(part.response ?? "");
    if (part.done) console.log("\n\nStopped because:", part.done_reason);
  }
}
