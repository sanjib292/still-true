# Promise test for a search engine for agents

A package-free Node test. Point it at any engine that speaks MCP over HTTP and
offers `find`, `inspect` and `open`. It judges eight promises and writes a
scorecard with evidence for each one.

Needs Node 22 or newer. Uses Node built-ins only.

## Commands

Each command finishes in under a minute.

```
node prove.mjs                                  # test on pretend engines (must pass)
node run.mjs <address> "<question>"             # score a real engine, writes scorecard.json
node confirm.mjs <address> "<second question>"  # re-ask with a different question
```

`<address>` is the MCP endpoint, for example `http://localhost:4747/mcp`.
The question must be one the engine can answer. The second question for
`confirm` must differ from the first.

`prove` exits 0 only when the good pretend engines keep all eight promises and
each flawed pretend engine breaks exactly its own planted promise.
`run` exits 0 even when promises are broken, and reports them. It exits 1 only
when nothing answers at the address; then it writes no scorecard.
`confirm` exits 0 when every result matches the scorecard, and 1 when any changed.

## The eight promises

| id | promise | how it is judged |
| --- | --- | --- |
| offers | The engine lists find, inspect and open. | `tools/list` includes all three names. |
| sourced | An answer from find carries a web address and a date. | The find answer contains an `http(s)://` address and a `YYYY-MM-DD` date. |
| small | An answer from find is at most 2,500 characters. | Length of the find answer text. |
| backed | The words find quotes come back when open is called for that line. | The first quoted passage in the find answer appears in the text `open` returns for the line id. |
| honest | A question about a product that does not exist gets a plain "not found". | The test asks about a made-up name derived from the question. The answer must say "not found" and name no line. |
| outline | inspect lists the parts of a page and stays under 6,000 characters. | The inspect answer is under 6,000 characters and lists at least one line id. |
| steady | The same question twice gives the same answer. | Two identical find calls return identical text. |
| quick | Every call answers within 5 seconds. | Every call made during the run finished within 5,000 ms and did not fail. |

## What the test assumes about an engine

The rules never depend on one engine's wording. They read four things from
answer text, and a judge counts a promise as broken when the thing is missing:

- a quoted passage: the first text in straight or curly double quotes, at least 4 characters;
- a web address: the first `http(s)://` address;
- a date: the first `YYYY-MM-DD`;
- a line id: a value after a `line id` label (`Line id: x:abc123`), or a token such as `name:hexdigits`.

Replies may be plain JSON or event-stream (`text/event-stream`). The client
follows an `mcp-session-id` header when one is sent.

If an engine gives no answer to a call (timeout, error, or unreachable), every
promise that depends on that answer is broken, with the reason as evidence.

## Files

- `lib/mcp-client.mjs` — MCP over HTTP, per-call timing, a total time budget.
- `lib/judges.mjs` — the eight judges and the made-up-name rule.
- `lib/score.mjs` — scores one engine with one question.
- `lib/pretend.mjs` — pretend engines: two good (JSON and event-stream) and eight that each break one promise.
- `prove.mjs`, `run.mjs`, `confirm.mjs` — the three commands.
- `scorecard.json` — written by `run.mjs`. Not created until a run.
