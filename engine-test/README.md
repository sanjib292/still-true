# Engine test

Point it at any search engine for agents that speaks MCP over HTTP and offers `find {query}`, `inspect {url, query}` and `open {url, slice_id}`. It checks eight promises. It needs Node 22 or newer and no packages.

1. `node prove.mjs` checks the test itself, on a pretend engine that keeps every promise and eight that each break one.
2. `node run.mjs <address> "<a question your engine can answer>"` tests your engine and writes `scorecard.json`.
3. `node confirm.mjs <address> "<another question it can answer>"` asks again and checks that the scorecard still holds. Without a question it rewords the first one.

`run.mjs` ends with code 0 even when promises are broken, because the scorecard is the result. `confirm.mjs` ends with code 1 when a result changed. Both end with code 2 when the engine could not be tested.

## How it judges

- **sourced**: a date inside a web address or inside the quoted words does not count.
- **backed**: only the first quoted line is checked. Case, spacing and quote marks are ignored.
- **honest**: the product name is made up from your question. The answer must open by saying it found nothing; offering a closest page after that is fine.
- **outline**: a list of parts can be a JSON list, lines under a heading such as "Sections:", or at least two bullets, numbers, headings or ids.
- **steady**: the quoted words, address and line id must match. Other wording may differ, and the evidence says so.
- If `find` has no answer to your question, the promises about its answer count as broken, so ask something it can answer.

It does not judge whether an answer is right, only whether the promises are kept.
