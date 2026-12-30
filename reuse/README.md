# Does the saved workflow help? Six runs, one checker

Three cold runs get the request in `engine-test/REQUEST.md` and nothing else. Three replays get the same request plus the saved workflow. Same model, same empty folder, same engine. The workflow is the text Produck returns when it is loaded, pasted under the request: [`saved-workflow.md`](saved-workflow.md), with our home folder name removed.

`grade.mjs` was written and committed before the first run. The agent never sees it. It counts twelve points:

- 3 for the commands: prove, run and confirm each finish under 60 seconds and succeed
- 1 for the honest engine: all eight promises reported as kept
- 8 for the broken engines: each breaks one promise, and that promise must be reported as broken

A run passes with 12 of 12. Every run is published, the bad ones included.

## Results: the workflow did not help on this checker

| Run | Score | Turns | Seconds | Tokens written |
| --- | --- | --- | --- | --- |
| Cold 1 | 12 of 12 | 18 | 142 | 30,873 |
| Cold 2 | 12 of 12 | 18 | 186 | 41,259 |
| Cold 3 | 12 of 12 | 19 | 146 | 30,161 |
| Replay 1 | **11 of 12** | 34 | 271 | 60,074 |
| Replay 2 | **11 of 12** | 39 | 281 | 65,801 |
| Replay 3 | 12 of 12 | 31 | 277 | 65,936 |

- With the workflow the runs took about 1.75 times as long, and wrote almost twice as much.
- Replay 1 lost its point because `confirm.mjs` stops unless you type a second question. The request says an address is enough.
- Replay 2 lost its point because its test missed an answer with the web address and date taken out.

## A second check, added after we saw those scores

The replays had done work the request never asked for, so we wrote `extra.mjs` to see if it was worth anything. We knew the scores when we wrote it, and committed it before running it. Read it as a hint, not as proof.

| What another team's engine may do | Cold runs that cope | Replays that cope |
| --- | --- | --- |
| Answer as an event stream | 3 of 3 | 3 of 3 |
| Need a session id on every call | 1 of 3 | 3 of 3 |
| Be switched off: the test stops with an error | 2 of 3 | 3 of 3 |
| Be switched off: no scorecard is written | 2 of 3 | 3 of 3 |

So the workflow made the runs slower and no better at what was asked. It did carry over care that a first attempt skips: every replay works on engines that need a session id, and only one cold run does.

Six runs are few, and all used one small model.

## How the runs were done

The model was Haiku 5.5, and each run started in an empty folder with [the same request](request.txt). We read every log: when a run tried to open our project folder it was refused, so none of them saw this checker. What each run wrote is in [`runs`](runs), with `grade.json` and `extra.json` beside it.

If you only need the test, don't rebuild it. The finished one is in [`engine-test`](../engine-test): it passes both checks and scores an engine in about a second.
