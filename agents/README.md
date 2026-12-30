# Does it make an agent more accurate?

Sixteen questions about figures that have changed: every changed figure in our exam, none left out. The questions were committed before any model was asked. Each model got the same questions three ways: alone, told to check the web, and told to check with Still True.

| Model | Way | Right | Gave the old figure | Wrong | Unknown | Seconds | Tokens read |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Opus 5.6 | alone | 6 | 10 | 0 | 0 | 13 | 4,119 |
| Opus 5.6 | web search | 16 | 0 | 0 | 0 | 33 | 247,174 |
| Opus 5.6 | **Still True** | **16** | 0 | 0 | 0 | 17 | 50,227 |
| Sonnet 5.6 | alone | 6 | 10 | 0 | 0 | 8 | 4,464 |
| Sonnet 5.6 | web search | 16 | 0 | 0 | 0 | 32 | 316,230 |
| Sonnet 5.6 | **Still True** | **16** | 0 | 0 | 0 | 12 | 32,535 |
| Haiku 5.5 | alone | 4 | 9 | 0 | 3 | 7 | 4,663 |
| Haiku 5.5 | web search | 12 | 4 | 0 | 0 | 46 | 475,158 |
| Haiku 5.5 | **Still True** | **13** | 0 | 1 | 2 | 12 | 16,427 |

What this shows, and what it doesn't:

- Alone, the models gave the old figure for more than half the questions, and none of them said so.
- With web search the two larger models get everything right too. Still True gets there in about a third to half the time and reads 5 to 29 times less.
- With web search the small model still repeated 4 old figures. With Still True no model repeated any.
- All sixteen answers are in docs we cover, so this says nothing about other products. Some of these figures were also used while building the engine.
- It is one round per way, and answers vary. An earlier round of "alone" and "with Still True" is in `first-run.txt`: Haiku alone had 6 right then, and the "with" scores were the same.
- "Tokens read" counts everything sent to the model on every turn, cached or not.

Every answer is in the `.json` files. To run it again, start the engine and use `node agents/ask.mjs opus with`.
