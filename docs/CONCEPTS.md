# The Autoregressive Loop: A Beginner's Guide

No machine-learning background needed.

## 1. The idea

A language model does **one** small job: given some text, guess the next token (roughly one word). To write a whole answer, a program runs that job in a loop:

```
        ┌────────────────────────────────────────────┐
        ▼                                            │
   1. READ ───► 2. SCORE ───► 3. PICK ───► 4. ADD ───┘
   all text     every next    one word     it to the
   so far       word                       text
```

**Autoregressive** means "predicting from its own earlier values": the output of one trip becomes part of the input of the next.

## 2. One example

| Loop | The model reads | It picks |
|---|---|---|
| 1 | The cat sat on the | mat |
| 2 | The cat sat on the **mat** | and |
| 3 | The cat sat on the mat **and** | slept |

## 3. As code

```python
text = "The cat sat on the"
while True:
    model.read(text)          # 1. read everything
    chances = model.score()   # 2. score next words
    word = pick(chances)      # 3. pick one
    text = text + word        # 4. add it
    if word == END:           # stop, or loop again
        break
```

## 4. As a formula

The chance of a whole text is the chance of each word given all the words before it, multiplied together:

```
P(w1, w2, …, wn) = P(w1) × P(w2 | w1) × P(w3 | w1, w2) × … × P(wn | w1 … wn-1)
```

This is the *chain rule of probability*.

## 5. Picking the word

- **Greedy:** always the most likely word. The same prompt gives the same text.
- **Sampling:** a weighted dice roll. A 40% word wins 40% of the time.

## 6. Mistakes stay

The basic loop only adds words. It never goes back. If an early word is wrong, every later word is built on it.

## 7. Stopping

- The model picks a special **END** token (also called EOS), or
- the program reaches its **maximum length**, which can cut a sentence in half.

## 8. Speed

A 200-token answer needs 200 trips, and the trips can't run at the same time, because each needs the word from the trip before.

Without any memory, a prompt of P words and an answer of N words means processing `P + (P+1) + … + (P+N-1)` words. With a **KV cache** it is only `P + N - 1`. For P = 8 and N = 20 that is 350 against 27.

## 9. What this simulator simplifies

- Its tiny model is a trigram model: it looks only at the last two words. A real LLM uses its whole context.
- It uses whole words. Real models use tokens, which can be parts of words.
- The loop itself is the same.

## Exam-style short answer

> **Q. Explain autoregressive text generation.**
>
> Autoregressive generation produces a sequence one token at a time, where each token is predicted from all the tokens before it. At each step the model (1) reads the current context, (2) gives every token in its vocabulary a probability, (3) selects one by greedy decoding or sampling, and (4) appends it to the context. The process repeats until an end-of-sequence token is selected or a maximum length is reached. It follows the chain rule: P(w1…wn) = ∏ P(wi | w1…wi-1). Its limits are that generation is sequential, so it can't be parallelised across output tokens, and that early errors carry forward. A KV cache reduces the repeated computation.
