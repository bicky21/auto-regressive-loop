/**
 * Autoregressive Loop Simulator: data.
 *  - STORIES: small original stories the in-browser model learns from.
 *    Each line is one story. The model also learns where stories END.
 *  - PROMPTS: starts that work well with this model.
 *  - CHAT: a short conversation for the context-window section.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ARData = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STORIES = `
The cat sat on the mat and watched the rain.
The cat sat on the mat and slept all day.
The cat sat on the mat near the fire.
The cat sat on the wall and looked at the moon.
The cat sat on the roof and waited for the birds.
The cat sat on the sofa and slept near the fire.
The cat looked at the moon and dreamed of fish.
The cat looked at the dog and ran up the tree.
The dog sat on the grass and waited for the ball.
The dog ran to the river and jumped into the water.
The dog ran to the garden and barked at the cat.
The dog ran after the ball and jumped over the wall.
The dog barked at the moon all night.
The birds sat on the roof and sang all morning.
The birds sang in the tall tree near the river.
The old robot walked to the river and looked at the stars.
The old robot walked to the village and found a small cat.
The old robot sat on the hill and looked at the stars.
The old robot found a small garden on the moon.
The old robot dreamed of the stars and smiled.
One day the robot found a small cat in the garden.
One day the robot found a book under the tall tree.
One day the girl found a small robot near the river.
One day the girl walked to the hill and looked at the stars.
One day the dog found a ball in the garden.
The girl opened the book and read about the moon.
The girl opened the book and read all night.
The girl opened the door and the cat ran into the garden.
The girl gave the cat some fish and smiled.
The girl gave the robot a small red ball.
At night the moon was bright and the village was quiet.
At night the cat sat on the roof and looked at the stars.
At night the robot walked home and slept near the fire.
In the morning the birds sang and the girl opened the door.
In the morning the rain stopped and the dog ran to the river.
In the morning the cat was gone.
`.trim().split("\n");

  const PROMPTS = Object.freeze(["The cat sat on the", "The old robot", "One day the", "The girl opened the", "At night the"]);

  /** A short chat for the context-window section. Token counts are rough estimates. */
  const CHAT = Object.freeze([
    { who: "You", text: "Hi! My name is Asha and I am allergic to peanuts.", tokens: 14 },
    { who: "AI", text: "Nice to meet you, Asha. I will keep that in mind.", tokens: 15 },
    { who: "You", text: "Suggest a quick breakfast.", tokens: 7 },
    { who: "AI", text: "Try oats with banana and milk. It takes five minutes and keeps you full until lunch.", tokens: 21 },
    { who: "You", text: "And something for lunch?", tokens: 7 },
    { who: "AI", text: "Rice with dal and a cucumber salad is simple, cheap and filling. Add yogurt on the side.", tokens: 23 },
    { who: "You", text: "Great. Now plan a snack that is safe for me.", tokens: 13 },
  ]);

  return Object.freeze({ STORIES: Object.freeze(STORIES), PROMPTS, CHAT });
});
