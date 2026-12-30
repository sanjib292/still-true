Build a small test that any team can point at its own search engine for agents, then run it on ours. Work in ~/quackathon/engine-test, a new folder. Use Node only, no packages. Do not change the engine.

The engine speaks MCP over HTTP at http://localhost:4747/mcp. If nothing answers there, start it with `npm start` in ~/quackathon/still-true. It offers find {query}, inspect {url, query} and open {url, slice_id}.

The eight promises:
1. offers: the engine lists find, inspect and open
2. sourced: an answer from find carries a web address and a date
3. small: an answer from find is at most 2,500 characters
4. backed: the words find quotes come back when open is called for that line
5. honest: a question about a product that does not exist gets a plain "not found"
6. outline: inspect lists the parts of a page and stays under 6,000 characters
7. steady: the same question twice gives the same answer
8. quick: every call answers within 5 seconds

Do it in this order, each as its own command that finishes in under 60 seconds:
- `node prove.mjs` runs the test on a pretend engine that keeps every promise, then on eight pretend engines that each break one. It must pass the good one and catch all eight.
- `node run.mjs <address> "<a question the engine can answer>"` tests a real engine and writes scorecard.json with promises[] holding id, kept (true or false) and evidence.
- `node confirm.mjs <address>` asks the engine again with a different question and checks that scorecard.json still holds.

For ours, use "what is the memory limit of a Worker" and then "how big can a Worker be". Report the scorecard as it is, broken promises included.
