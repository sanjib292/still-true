# Still True

**Still True is a search engine for coding agents that answers one question: is what I already believe still true?**

Your agent learned the docs a year ago. This tells it what has changed since. Say "an S3 object can be up to 5 TB" and one run on [Produck](https://agentic.tryproduck.com)'s hosted router finds a service that can search the web, keeps it to AWS's own site, and comes back with 50 TB, since 2 December 2025. It can ask about 67 makers this way, from AWS to Stripe. For releases it uses GitHub, and for security holes Produck's search leads it to OSV. For five sets of docs it also holds every edit since January 2025.

Paste what an agent just told you. Every sentence is checked, wrong figures are corrected in place, and each correction comes with the line, the date and a link. If our docs don't speak for something, you get no verdict instead of a guess.

![Four sentences checked, all four corrected](docs/still-true.png)

**Live demo:** https://still-true-docs.vercel.app
**Video:** coming.

## What Produck does here

Produck is how Still True finds out what is true today. The code that reads a maker's site names no service.

1. **One run, several services.** We send [a short program](src/chain.ts) to the `execute` tool of Produck's hosted MCP router. Inside that one run it asks `search` who can search the web, reads what each service offers, and picks one.
2. **It takes one that can stay on the maker's own site.** It sees that from the fields on the service's card, so a service with a site filter goes first. A service that needs an account, or can't search the web, is skipped, and the page says so. The question is the same for every maker, so today it leads to Exa each time, with Tavily as the backup.
3. **Two questions at once.** It reads the maker's docs for the figure today, and its announcements for the day it changed.
4. **Our rules decide, not the service.** Pages from anyone else are thrown away. Then [the same kind of rules as for our own docs](src/makerdocs.ts) look for a line that settles it. If none does, you get no verdict and the pages to read yourself.

**And when the search is down?** Then our server reads the maker's own limits page directly. Many makers now publish those as plain text for agents, and we keep [a list for 20 of them](src/pages.ts). This isn't Produck's work, and the page says so each time. We built it after our own testing used up the free search credits, and it kept the site answering.

Both models we asked to write test statements believed that a Lambda function runs for at most 15 minutes. AWS raised that to 30 on 19 November 2026, and Still True told us.

**How well it does.** Two models wrote [80 statements](exam/live.json) about other makers' products, half of them false, and we committed them before the first run. Our free credits for web search ran out during that run, so 26 were never read. The 54 that were read cover 18 makers, and with the later rules 12 of those got at least one answer. The other makers on the list were not part of this test.

| Of the 54 that were read | [First and only blind run](exam/live-first-run.txt) | Same pages, after later rules (not blind) |
| --- | --- | --- |
| Right | 19 | 34 |
| Wrong | 2 | 0 |
| No verdict | 33 | 20 |

We changed the rules after seeing the first run, so only the first column is a fair test. With the makers' pages read directly as well, all 80 give 38 right, 0 wrong and 42 without a verdict, also not blind. On [52 more](exam/direct.json) that we wrote ourselves, those pages alone gave 14 right and 2 wrong the first time. We then fixed the rules behind those 2. It says nothing more often than it answers, and that is on purpose.

## Three numbers

| | |
| --- | --- |
| **6 to 16** | right answers out of 16 when Claude Opus 5.6 is asked about figures that have changed, alone and then with Still True. Alone, it gave the old figure for the other 10. Web search also reaches 16, but reads about 5 times more, and an agent only searches when it has a doubt. Opus never said it was unsure. All 16 answers are in docs we cover, and some were used while building. [Three models, every answer](agents/README.md) |
| **0 of 200** | old figures passed as still true, using real edits from the docs' own history. It called 173 out of date and showed the new line for 171 of them. It gave no verdict on 25, and said "careful" on 2 where the docs still give the old figure somewhere. Looking for the figure on the right page, the obvious way to check, passes 28. |
| **120 of 120** | trick statements about other products left without a verdict. Two other models wrote them after the code was fixed, and they were run once. |

## What a reviewer broke, and what we changed

On 30 December a reviewer typed facts about other products and got confident wrong verdicts. "An S3 object can be up to 5 TB" was marked wrong because of a Cloudflare page about a copy tool. We wrote down [the score before the fix](exam/outside-before.txt), then changed three rules: no verdict on products these docs don't speak for, no "no" unless the statement names the product, and a removed line is not a correction.

| Statements our docs don't speak for | Before | After |
| --- | --- | --- |
| Our own 80, used while fixing it or written beside it | 65 left alone | 80 |
| First blind set of 120, written by two models | 97 | [107 on its only blind run](exam/strangers-first-run.txt), 114 after the later rules |
| Second blind set of 120, 10 of them repeats | not run | [120 on its only run](exam/strangers-second-run.txt) |

The 6 still judged in the first blind set are true facts called true, such as the 63 character limit of a DNS label.

**Statements that do name our products** are harder. The same reviewer then broke it there too: right figures on the wrong plan, per minute instead of per day, "does not", and true facts called wrong. We matched plans, periods, minimums and defaults, and made it look for a line that agrees before it says no. Then two models wrote 120 new statements, half of them false in those ways, and we ran them once.

| 120 statements about the five products | [First and only blind run](exam/covered.json) | Today, after later rules |
| --- | --- | --- |
| True, and confirmed | 35 of 60 | 32 |
| True, but called wrong | 0 | 0 |
| False, and called wrong | 6 | 6 |
| False, and left without a verdict | 47 | 51 |
| False, but called true | 7 | 3 |

So a "no" was right every time, and about 1 "yes" in 6 was not. Today that is 1 in 12. The usual cause is the right number on a line about something next to it, such as 5 GB of bandwidth for 5 GB of storage. True and false are what the writers believed. Three right answers quoted the wrong line. [Earlier sets and their misses](exam/named.json).

The price is more doubt: 165 of 200 current figures are confirmed, down from 187. In our first exam of 41 statements no old or wrong figure passes as true, before or after. Of its 24 set aside, 20 were right [the first time](exam/held-first-run.txt), 21 after the plan rules, and 19 today.

**Then the live site was tried as a judge would try it.** "React 19 removed hooks" came back as still true, because a page mentions React 19. A version only says which React you mean, so a statement whose only number is a version now gets the closest line and no verdict. The reviewer also moved real figures to the setting next door, such as the size of a KV value given to its key, and got 11 wrong yeses out of 36. A "yes" now needs nearly as much of the statement on the line as a "no", and 3 of those 11 are left. Both rules cost right answers, as the table shows, and we kept them. The same round taught it everyday wording, such as "lodash 4.17.20 has no security issues".

## A real example

Ask web search how large a paid Cloudflare Worker can be, and pages still say 10 MB. The docs changed that to 64 MiB on 4 September 2026. Still True shows both lines, the commit that changed it, and who is still repeating the old one.

## How it works

1. **Limits, defaults and prices** come from the docs' own history: 3,431 pages from Cloudflare, Docker, Next.js, React and Supabase, with every edit since January 2025. Each line knows when it arrived and what it replaced.
2. **Other makers' limits** come from their own sites, live, as described above.
3. **Latest releases and security holes** come from live services. For each job it searches Produck's router, skips services that need an account, picks a route it can fill in from what it knows, and calls it. The release job asks for GitHub by name. The security and web jobs only describe what they need, and today Produck's search leads them to OSV and Tavily.
4. **Who still repeats it.** For every corrected figure it searches the live web, through Tavily or Exa, and names the pages that still give the old one.
5. **When a service fails** the verdict is never "safe" by silence: the table below says what happens instead. For well known packages, the npm registry is asked directly as a backup, and the page says so. For nine example statements we ship [the real answers we got](data/recorded.json), with their time. They show when a service doesn't answer, and when the page first opens, so that visits don't use up the search credits. They always say they are saved, and one click asks live. Four of the nine came from a test run that kept no time of its own, so their time says "about" and is right to the minute.

| When this happens | It does this |
| --- | --- |
| A service needs an account | Skips it, says so on the page, and takes the next one |
| Busy (429, or a 403 from the service) or a fault (5xx) | Waits as long as it's told, up to 2.5 seconds, and tries once more |
| Web search credits are used up, or the lines it found settle nothing | Reads the maker's own limits page directly if it's on our list, and says that this didn't go through Produck. If not, it says why there is no verdict |
| No answer in 8 seconds, or 24 for a whole run | Tries once more, then the next service |
| A refusal (other 4xx, or a wrong key) | Doesn't try the same request again |
| Every service fails | Uses its last good answer from that day, marked with the time, or says "not checked" |
| Our own Produck key | Read from the server's environment, sent only to Produck, and never sent to the page |

No AI model decides what is true. The rules are in the code: [the docs check](src/engine.ts), [the live check](src/checker.ts), [the makers' sites](src/makerdocs.ts), [the backup pages](src/pages.ts), [the router](src/router.ts).

## Give it to your agent

It speaks MCP and needs no account.

```bash
claude mcp add --transport http still-true https://still-true-docs.vercel.app/mcp
```

| Tool | What it does |
| --- | --- |
| `check` | Is this statement still true? What is true now? |
| `find` | The one line that answers a question |
| `inspect` | What is on a page, without reading it |
| `open` | One part of a page |

A typical answer is under 100 tokens. The page it came from is often several thousand.

## Run it yourself

You need Node 22.18 or newer. It has no runtime packages.

```bash
npm start
```

Open http://localhost:4747. The docs checks work straight away. For the live checks, get a free key from [Produck](https://agentic.tryproduck.com/quickstart) and start it with `PRODUCK_API_KEY` set.

```bash
npm ci && npm test
```

73 tests, including services that hang, refuse, or have nothing. To repeat the numbers above:

```bash
node exam/run.ts held
node exam/replay.ts 200 2026
node exam/outside.ts opus2
node exam/covered.ts
```

`node exam/live.ts 5` asks the first five live statements. It needs a key and spends about 2 credits each.

`npm run fetch && npm run index` reads the docs again. `npm run build` makes a deploy package and uploads nothing.

## Does the saved workflow help?

Six runs of the same job, three without the saved workflow and three with it, scored by a checker written before the first run.

- **On that checker it did not help.** Without it: 12, 12 and 12 of 12. With it: 11, 11 and 12, in about 1.75 times the time.
- **It did carry over care.** In a second check, added after we saw those scores, all three runs with the workflow could test engines that need a session id. Only one of the three without it could.

Every run, the lost points and both checkers are in [`reuse`](reuse/README.md).

## What it can't do

- It holds the history of five sets of docs. For the other 67 makers it only sees short extracts from their sites today, and often they don't settle it.
- The makers are a list we wrote by hand. A product that isn't on it gets "we can't find this" and pages to read yourself.
- It can be wrong, most often when it says yes to a figure that belongs to something close by. Read the line it quotes: that is why it always shows one.
- It compares figures, not meaning. A statement without a number, one whose only number is a version, or one that says something is not so gets no verdict.
- It dates a change by the day the docs were edited, not the day the product changed.
- 35 of 200 current figures were not confirmed. It leans towards doubt.
- Other products are recognised from a list of names we wrote by hand. A name that isn't on it can still be matched to the wrong page.
- "Still repeating" means the page gives the old figure and never the new one, in the text the search service returned. Read the page before you blame it.
- Web search through Produck costs credits. When they are used up, it can only read the limits pages on our list, so it answers less and can't tell when a figure changed. Releases and security holes still work.
- Live checks have a daily cap, so visitors can't use up the credits. On serverless hosting each running copy counts for itself, so the real total can be higher than the number we set.
- GitHub limits calls without an account, and that limit is shared. When it is used up you see "not checked", or the last good answer with its time.

## Credits

Built for the Quackathon, December 2026. [How it was built with Produck](PRODUCK.md). Code under the [MIT licence](LICENSE); [whose words are in the data](NOTICE.md).
