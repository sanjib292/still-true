# Does the saved workflow help? Six runs, one checker

Three cold runs get the request in `engine-test/REQUEST.md` and nothing else. Three replays get the same request plus the saved workflow. Same model, same empty folder, same engine. The workflow is the text Produck returns when it is loaded, pasted under the request: [`saved-workflow.md`](saved-workflow.md), with our home folder name removed.

`grade.mjs` was written and committed before the first run. The agent never sees it. It counts twelve points:

- 3 for the commands: prove, run and confirm each finish under 60 seconds and succeed
- 1 for the honest engine: all eight promises reported as kept
- 8 for the broken engines: each breaks one promise, and that promise must be reported as broken

A run passes with 12 of 12. Every run is published, the bad ones included.

## Results

| Run | Score | Turns | Seconds | Tokens written |
| --- | --- | --- | --- | --- |
| Cold 1 | 12 of 12 | 18 | 142 | 30,873 |
| Cold 2 | 12 of 12 | 18 | 186 | 41,259 |
| Cold 3 | 12 of 12 | 19 | 146 | 30,161 |
REPLAY_ROWS

All three cold runs already got full marks, so a saved workflow can't raise the score on this job. What it can still change is the time, the turns and the tokens.

The model was Haiku 5.5, and each run started in an empty folder with [the same request](request.txt). During setup all three tried to list the folder our engine lives in. That was refused each time, so none of them saw this checker. What each run wrote is in [`runs`](runs).
