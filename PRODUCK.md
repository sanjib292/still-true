# How Still True was built with Produck

## In the product: search, then call

Still True doesn't come with a list of services to call. For each live job it does this, every time the answer isn't already in memory:

1. **Search for who can do it.** It sends the job in plain words to Produck's search, such as "find known vulnerabilities for a package version".
2. **Look at what each service offers.** It reads the routes of the best four matches. It drops routes that need an account, and routes that need something we don't know.
3. **Shape the request.** The fields come from the route's own card. Tavily and Exa take different fields for the same web search, and the same code serves both.
4. **Call it through the router.** If a call fails, it tries once more, then moves to the next route.

On 30 December that led to three services in one check: GitHub for the latest release, OSV for security holes, and Tavily or Exa for pages that still repeat an old figure.

The code is short: [the router](src/router.ts), [the jobs](src/checker.ts), and [tests with services that hang, refuse or answer with nothing](test/live.test.ts).

### Four things the real services taught us

- **A 200 from the router can hold a failure.** The service's own status sits inside the reply. We read both.
- **An empty answer isn't good news.** OSV sends the same empty list for a safe package and for a name that doesn't exist. So a clean result needs a name we can confirm. If we can't, the verdict is "not checked".
- **Names carry versions.** Looking up Docker Compose 5.8.1 under its old Go name raised two false alarms. The name has to end in `/v5`.
- **Free limits are shared.** GitHub calls without an account ran out several times while we built this. That is why there is a second try, a last good answer with its time, and npm as a backup.

## In the build: a workflow other teams can reuse

The recorded job builds a test for **any** search engine for agents that speaks MCP. It checks eight promises, such as "the words it quotes are really on the page" and "a made up product gets a plain not found". It first proves itself on pretend engines: good ones that must pass, and eight that each break one promise. Nothing in it depends on our engine. The finished test is in [`engine-test`](engine-test).

It was recorded and saved on 30 December as `produck-agent-search-engine-promise-test`: four phases, seven steps, and rules such as "never hide or soften broken promises in the scorecard". The first Save window closed before the person saw it. The second one was answered by the person.

What Produck could not verify: its four finish checks are questions for an agent to judge, so its own check command reports 0 passed and 0 failed. The proof that runs as code is the test's own `prove` command and [our separate checker](reuse/grade.mjs). The recorded build scores 12 of 12 on that checker. You can read [the saved workflow](reuse/saved-workflow.md) as Produck returns it.

## Does saving it help?

Six runs of the same job, three without the saved workflow and three with it, scored by a checker written before the first run.

- **On that checker it did not help.** Without it: 12, 12 and 12 of 12. With it: 11, 11 and 12, in about 1.75 times the time.
- **It did carry over care.** In a second check, added after we saw those scores, all three runs with the workflow could test engines that need a session id. Only one of the three without it could.

Every run, the lost points and both checkers are in [`reuse`](reuse/README.md).

## What to know about how it was made

- The theme was drawn on 30 December 2026 after the start: "Build a search engine for agents". The first commit came after that.
- We practised the night before, on 29 December, with the same theme. None of that code or its tests is used here. Still True is a different product, started in an empty folder.
- It was built with Claude Code. The person chose the direction and made every decision about publishing. Claude wrote the code and the tests.
- The checker for the six runs and the sixteen agent questions were each committed before anything was run. The git history shows the order.
