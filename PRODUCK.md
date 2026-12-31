# How Still True was built with Produck

## In the product: one run on the hosted router

For a product outside our own docs, Still True sends [one program](src/chain.ts) to `https://agentic.tryproduck.com/mcp`, through the `execute` tool. Everything below happens inside that run, with `produck.search`, `produck.getRoute` and `produck.call`:

1. It searches for services that can search the web, and reads the routes of the best five.
2. It skips those that need an account or can't do the job, and keeps the reason for the page.
3. It puts a service that can stay on one site first. It learns that from the fields on the route's card. The question is the same for every maker, so today that is Exa each time.
4. It makes two calls at the same time: the maker's docs, and the maker's announcements.
5. A busy or broken service is tried once more. If it still fails, the next service takes over.
6. It sends back only the lines we read. A page of results stays out of our server.

For "An S3 object can be up to 5 TB" on 30 December it looked at five services, skipped three, made two calls and took 5.2 seconds. The statement goes in as data, so it can never become part of the program, and there is [a test for that](test/maker.test.ts).

## Releases and security holes: search, then call

These jobs use Produck's search and call endpoints directly. For each job it does this, every time the answer isn't already in memory:

1. **Search for who can do it.** It sends the job in plain words to Produck's search, such as "find known vulnerabilities for a package version".
2. **Look at what each service offers.** It reads the routes of the best four matches. It drops routes that need an account, and routes that need something we don't know.
3. **Shape the request.** The fields come from the route's own card. Tavily and Exa take different fields for the same web search, and the same code serves both.
4. **Call it through the router.** If a call fails, it tries once more, then moves to the next route.

On 30 December that led to three services in one check: GitHub for the latest release, OSV for security holes, and Tavily or Exa for pages that still repeat an old figure.

The code is short: [the router](src/router.ts), [the jobs](src/checker.ts), and [tests with services that hang, refuse or answer with nothing](test/live.test.ts).

### Five things the real services taught us

- **A 200 from the router can hold a failure.** The service's own status sits inside the reply. We read both.
- **Having no free credits looks like an empty reply inside `execute`.** The run ends well and the call inside it holds only `out_of_credits`. We first took that for "nothing found" and nearly blamed our own rules. Now it is named on the page, and our server reads the maker's own limits page directly instead. We looked for a page reader on Produck first, but on 31 December every one it offered needed an account.
- **"Out of credits" may only mean on hold.** Our balance still showed about 450 when search stopped. Produck's support told us that each instant call holds 25 credits until billing settles, and that failed runs kept theirs for 24 hours. Another team and we reported it, and they shipped a change the same night. They say failed holds now end after 15 minutes and the dashboard shows what is held.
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
