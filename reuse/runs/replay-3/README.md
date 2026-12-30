# Promise test for a search engine for agents

A package-free Node test. Point it at any search engine that speaks MCP over HTTP
and offers `find`, `inspect` and `open`. It checks eight promises and writes a scorecard
with evidence for each one.

Needs Node 22 or newer. Uses only Node built-ins (`fetch`, `node:http`, `node:crypto`).

## The eight promises

1. **offers**: the engine lists `find`, `inspect` and `open`.
2. **sourced**: an answer from `find` carries a web address and a date.
3. **small**: an answer from `find` is at most 2,500 characters.
4. **backed**: the words `find` quotes come back when `open` is called for that line.
5. **honest**: a question about a product that does not exist gets a plain "not found".
6. **outline**: `inspect` lists the parts of a page and stays under 6,000 characters.
7. **steady**: the same question twice gives the same answer.
8. **quick**: every call answers within 5 seconds.

## Commands

Run from this folder. Each finishes in under a minute.

```
node prove.mjs                                  # test the test: one good and eight broken pretend engines
node run.mjs <address> "<a question it can answer>"   # judge a real engine, write scorecard.json
node confirm.mjs <address> ["<second, different question>"]   # re-check scorecard.json with another question
```

- `prove.mjs` must pass both good pretend engines and catch each flaw for exactly its own promise.
  Exit code 0 means the proof holds.
- `run.mjs` writes `scorecard.json` with `promises[]`, each holding `id`, `kept` and `evidence`.
  Broken promises are reported as they are; the command still exits 0.
  If nothing answers the address, it exits 2 and writes no scorecard.
- `confirm.mjs` takes the second question from its second argument, or else from `confirm-question.txt`.
  It exits 0 if every `kept` value matches the scorecard, and 1 naming each promise that changed.
  It never edits `scorecard.json`.

## How the judging works

- `mcp.mjs` is the client. It reads JSON and `text/event-stream` replies, keeps a session id if the engine sends one,
  waits at most 15 seconds per call, and gives the whole run a 50-second budget.
- `judges.mjs` holds one judge per promise. The rules look for shapes, not one engine's wording:
  a URL and a `YYYY-MM-DD` date, the first quoted string, a `line id` token or a JSON id field,
  and a "not found" phrase. A promise about an answer counts as broken when the engine gives no answer.
- The made-up product in `honest` is derived from the question with a hash, so the same question always gives the same name.
- `pretend.mjs` is the stand-in engine. Its eight flaws each break one promise and nothing else.

## Limits

- The judges match shapes, so an engine that answers in a format they do not recognise will fail
  promises it may keep. Check the evidence lines before trusting a broken result.
- The `backed` judge uses the first quoted string in the find answer as the line.
- The test does not check whether answers are true. It checks only the promises above.
- `confirm-question.txt` holds the second question for the Cloudflare docs engine. Replace it for another engine.
