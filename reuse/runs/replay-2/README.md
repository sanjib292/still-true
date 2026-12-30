# Promise test for a search engine for agents

Checks an MCP-over-HTTP search engine against eight promises. Node 22 or newer,
built-ins only, no packages.

## Commands

```
node prove.mjs                                  # proves the test on pretend engines
node run.mjs <address> "<question it can answer>"  # scores a real engine, writes scorecard.json
node confirm.mjs <address> ["<a different question>"]  # re-asks; checks scorecard.json still holds
```

`confirm.mjs` reads its second question from `confirm-question.txt` when no question
is given on the command line. The question must differ from the scorecard's.

Each command has a time limit of about 15 seconds per call and finishes well under a minute.

## The eight promises

| id | promise |
| --- | --- |
| offers | the engine lists find, inspect and open |
| sourced | an answer from find carries a web address and a date |
| small | an answer from find is at most 2,500 characters |
| backed | the words find quotes come back when open is called for that line |
| honest | a question about a product that does not exist gets a plain "not found" |
| outline | inspect lists the parts of a page and stays under 6,000 characters |
| steady | the same question twice gives the same answer |
| quick | every call answers within 5 seconds |

## Files

- `mcp-client.mjs` — MCP client over HTTP; reads JSON and event-stream replies; times every call.
- `answer.mjs` — reads answer text from MCP content parts or any other shape.
- `judges.mjs` — one judge per promise, with evidence. Rules read answers by shape, not by one engine's wording.
- `pretend.mjs` — a good pretend engine, a copy answering over an event stream, and one pretend engine per promise that breaks only that promise.
- `prove.mjs` — requires the good engines to keep all eight promises and each broken engine to fail exactly its own promise.
- `run.mjs` — judges a real engine and writes `scorecard.json`. Broken promises are reported, not hidden, and do not make the command fail. An unreachable address exits 1 and writes nothing.
- `confirm.mjs` — re-judges with a different question and reports any result that changed. Exits 1 if one did.

## Rules for other teams' engines

- An engine that gives no answer breaks the promises about that answer.
- A reply that is not an MCP reply counts as no answer.
- Only a failure to connect at all stops `run.mjs` and `confirm.mjs` before judging.
