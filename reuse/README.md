# Does the saved workflow help? Six runs, one checker

Three cold runs get the request in `engine-test/REQUEST.md` and nothing else. Three replays get the same request plus the saved workflow. Same model, same empty folder, same engine.

`grade.mjs` was written and committed before the first run. The agent never sees it. It counts twelve points:

- 3 for the commands: prove, run and confirm each finish under 60 seconds and succeed
- 1 for the honest engine: all eight promises reported as kept
- 8 for the broken engines: each breaks one promise, and that promise must be reported as broken

A run passes with 12 of 12. Every run is published, the bad ones included.
