# Does it make an agent more accurate?

Sixteen questions about figures that have changed: every changed figure in our exam, none left out. The questions were committed before any model was asked. Each model got the same questions three ways: alone, told to check the web, and told to check with Still True.

| Model | Way | Right | Gave the old figure | Wrong | Unknown | Seconds | Tokens read |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Opus 5.6 | alone | 6 | 10 | 0 | 0 | 13 | 4,119 |
| Opus 5.6 | web search | 16 | 0 | 0 | 0 | 33 | 247,174 |
| Opus 5.6 | **Still True** | **16** | 0 | 0 | 0 | 18 | 50,991 |
| Sonnet 5.6 | alone | 6 | 10 | 0 | 0 | 8 | 4,464 |
| Sonnet 5.6 | web search | 16 | 0 | 0 | 0 | 32 | 316,230 |
| Sonnet 5.6 | **Still True** | **16** | 0 | 0 | 0 | 17 | 61,699 |
| Haiku 5.5 | alone | 4 | 9 | 0 | 3 | 7 | 4,663 |
| Haiku 5.5 | web search | 12 | 4 | 0 | 0 | 46 | 475,158 |
| Haiku 5.5 | **Still True** | **15** | 0 | 1 | 0 | 21 | 85,761 |

What this shows, and what it doesn't:

- Alone, the models gave the old figure for more than half the questions, and none of them said so.
- With web search the two larger models get everything right too. Still True reads about 5 times less in the latest round, and up to 10 times less in earlier ones. It was usually quicker, but in the fifth round Opus took as long as it did with web search.
- With web search the small model still repeated 4 old figures. With Still True no model repeated any.
- All sixteen answers are in docs we cover, so this says nothing about other products. Some of these figures were also used while building the engine.
- It is one round per way, and answers vary. The "Still True" rows are the sixth round, asked again each time the checker changed that evening. Opus and Sonnet had 16 in all six. Haiku had 13, 13, 16, 14, 14 and 15, and never gave an old figure. Haiku alone had 6 in the first round and 4 in the second. The first round is in `first-run.txt`, the second in the git history.
- "Tokens read" counts everything sent to the model on every turn, cached or not.

Every answer is in the `.json` files. To run it again, start the engine and use `node agents/ask.mjs opus with`.
