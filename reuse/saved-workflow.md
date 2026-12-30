---
name: produck-agent-search-engine-promise-test
description: "Use when you need to Build a small dependency-free Node test that checks a search engine for agents, reached over MCP on HTTP, against a written list of promises, prove the test on one good and several deliberately broken pretend engines, then run it on a real engine, write a scorecard with evidence and confirm it with a second question"
---

<!-- produck:managed-family -->

# Build a small dependency-free Node test that checks a search engine for agents, reached over MCP on HTTP, against a written list of promises, prove the test on one good and several deliberately broken pretend engines, then run it on a real engine, write a scorecard with evidence and confirm it with a second question

`{{step-N.path}}` is an earlier output; `{{script-N.path}}` is a listed script. Only the declared slots listed below are inputs; other `{{...}}` is literal text.

## Variant 6b2411ae-2570-42cb-baef-eda701c13953 · v1 · unverified · 1 successful runs · recorded in Claude Code

Problem: The user has a list of promises that a search engine for agents should keep and the address of a running engine that speaks MCP over HTTP, and needs an honest scorecard from a test that other teams can also use. The hard part is judging answers of unknown format without tuning to one engine, and showing that the test catches real faults instead of passing or failing everything.

Approach: The live engine is sampled first with curl so the client and answer reader fit real replies, while the rules stay general enough for plain text, JSON and event-stream answers. A package-free Node test is written with one judge per promise, plus pretend engines that each break exactly one promise, and it is trusted only when the good engine passes and each broken one is caught for its planted flaw alone. The test then scores the real engine into a scorecard with evidence, and a second question confirms that every result is unchanged. Unhappy paths such as an unreachable address and an unanswerable question are checked last, with the original scorecard restored.

Follow ~/.produck/workflows/produck-agent-search-engine-promise-test/reports/6b2411ae-2570-42cb-baef-eda701c13953.md: it holds the inputs, the checks to run first, the rules, the phases and how to prove the result.
When reusing a Produck workflow that has a plan, call `produck_generate_workflow` before executing the plan. Use runtime "claude_code_workflow" when the native Workflow tool is available, otherwise use "none". Do not hand-write a Workflow script or substitute a generic workflow-authoring skill. Show the generated report and ask the person before calling Workflow. Fill the declared inputs and pass `from: {"kind":"personal","journeyId":"6b2411ae-2570-42cb-baef-eda701c13953","version":1}` with `inputs` for unchanged reuse, or submit a full `plan` adapted from the report when changes are needed.

## Full saved journey: 6b2411ae-2570-42cb-baef-eda701c13953 · v1

```json
{
  "intent": "Build a small dependency-free Node test that checks a search engine for agents, reached over MCP on HTTP, against a written list of promises, prove the test on one good and several deliberately broken pretend engines, then run it on a real engine, write a scorecard with evidence and confirm it with a second question",
  "problemSummary": "The user has a list of promises that a search engine for agents should keep and the address of a running engine that speaks MCP over HTTP, and needs an honest scorecard from a test that other teams can also use. The hard part is judging answers of unknown format without tuning to one engine, and showing that the test catches real faults instead of passing or failing everything.",
  "approachSummary": "The live engine is sampled first with curl so the client and answer reader fit real replies, while the rules stay general enough for plain text, JSON and event-stream answers. A package-free Node test is written with one judge per promise, plus pretend engines that each break exactly one promise, and it is trusted only when the good engine passes and each broken one is caught for its planted flaw alone. The test then scores the real engine into a scorecard with evidence, and a second question confirms that every result is unchanged. Unhappy paths such as an unreachable address and an unanswerable question are checked last, with the original scorecard restored.",
  "skills": [
    {
      "id": "skill-1",
      "name": "Build, prove and run a promise test for an agent search engine",
      "steps": [
        {
          "id": "step-1",
          "tool": "Bash",
          "instructions": "Look at the working folders and Node version, then send the engine MCP initialize, tools/list and one find call with curl to learn its reply format and tool arguments. Build the command from the engine address and a question the engine can answer, accepting both JSON and event-stream replies.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "engine-look-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Look at folders and the engine's live answers"
            }
          },
          "dependsOn": [],
          "checks": [
            "The engine answers with HTTP 200 and lists its tools.",
            "The find reply shows how quoted words, address, date and line id are presented."
          ]
        },
        {
          "id": "step-2",
          "tool": "Bash",
          "instructions": "Sample the harder replies so the judges fit real behaviour: a second question, a made-up product, open with a valid and an invalid line id, and inspect with a known and an unknown page. Build the command from the engine address and the page address and line id that the earlier find call returned.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "engine-sample-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Sample find, open and inspect answers from the engine"
            }
          },
          "dependsOn": [
            "step-1"
          ],
          "checks": [
            "There is a sample of a not-found answer, an opened line, a page outline and an error reply."
          ]
        },
        {
          "id": "step-3",
          "tool": "Bash",
          "instructions": "Create the new test folder and write, with quoted heredocs, a minimal MCP client (sessions, JSON and event streams, per-call and total time limits), a format-neutral answer reader, one judge per promise with evidence, pretend engines (one good, one per single flaw, one good engine answering JSON over an event stream), the prove, run and confirm commands, and a README. Keep the rules free of any one engine's wording, derive the made-up product name from the question, and count promises about an answer as broken when the engine gives no answer.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "write-files-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Write the test, pretend engines, commands and README"
            }
          },
          "dependsOn": [
            "step-1",
            "step-2"
          ],
          "checks": [
            "All files are in the test folder and import only Node built-ins and each other.",
            "Nothing in the engine's own folder was changed."
          ]
        },
        {
          "id": "step-4",
          "tool": "Bash",
          "instructions": "From the test folder, run the prove command with node and print its exit code, to show the test passes the good pretend engine and catches each broken one. Require exactly the planted flaw for each engine, because a test that fails everything would also appear to catch them all.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "prove-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Prove the test on the pretend engines"
            }
          },
          "dependsOn": [
            "step-3"
          ],
          "checks": [
            "The good engines have nothing broken and each flawed engine is caught for its own promise only.",
            "The command exits with code 0 within its time limit."
          ]
        },
        {
          "id": "step-5",
          "tool": "Bash",
          "instructions": "From the test folder, run the run command with the engine address and a question it can answer, to judge every promise and write the scorecard with id, kept and evidence. Report broken promises as they are; they do not make the command fail.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "run-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Test the real engine and write the scorecard"
            }
          },
          "dependsOn": [
            "step-4"
          ],
          "checks": [
            "The output has one line of evidence per promise and says the scorecard was written.",
            "The command exits with code 0."
          ]
        },
        {
          "id": "step-6",
          "tool": "Bash",
          "instructions": "From the test folder, run the confirm command with the same engine address and a different answerable question, to check that every result in the scorecard still holds.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "confirm-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Confirm the scorecard with the second question"
            }
          },
          "dependsOn": [
            "step-5"
          ],
          "checks": [
            "The output says the scorecard holds and the exit code is 0, or names each promise whose result changed."
          ]
        },
        {
          "id": "step-7",
          "tool": "Bash",
          "instructions": "Check the unhappy paths: confirm without a question, an address where nothing listens, and a question the engine cannot answer. Copy the scorecard to a scratch folder first and restore it afterwards, then print it, list the test folder and show the engine repository's git status.",
          "recommendedArguments": {
            "command": {
              "kind": "slot",
              "slot": {
                "name": "failure-cases-command",
                "type": "text"
              }
            },
            "description": {
              "kind": "value",
              "value": "Check failure cases, then show the final scorecard"
            }
          },
          "dependsOn": [
            "step-5",
            "step-6"
          ],
          "checks": [
            "An unreachable address gives a clear message, a non-zero exit code and no scorecard.",
            "An unanswerable question marks the promises about its answer as broken.",
            "The restored scorecard is the one from the real run."
          ]
        }
      ]
    }
  ],
  "deadEnds": [],
  "logins": [],
  "scripts": [],
  "services": [],
  "discovery": {
    "whenToUse": "Use for requests to build a reusable conformance test for a search engine for agents that speaks MCP over HTTP, starting from a list of promises and a running engine's address. It fits when the test must itself be proven on good and broken pretend engines, and the result wanted is a scorecard with evidence confirmed by a second question.",
    "notFor": "Not for building or fixing the search engine, grading whether its answers are factually right, or load testing. Not for testing an MCP server that offers no search, page outline and open-line tools.",
    "examplePrompts": [
      "Write a no-packages Node test any team can point at their MCP search engine, and give me a scorecard for ours.",
      "Check that our agent search server keeps these promises, and prove the checker works on fake broken engines first.",
      "I have an MCP docs search endpoint and a list of guarantees. Test each one with evidence, then ask a second question to confirm.",
      "Make a small conformance test for find, inspect and open tools over MCP and run it on my local engine."
    ]
  },
  "workflow": {
    "goal": "Leave a package-free test that any team can point at its agent search engine, proven on pretend engines, and an honest, confirmed scorecard for one real engine.",
    "sources": [
      {
        "kind": "recorded"
      }
    ],
    "assumptions": [
      {
        "assumption": "Node 22 or newer is installed.",
        "probe": {
          "id": "check-1",
          "kind": "command",
          "run": "node -v",
          "expect": {
            "exitCode": 0,
            "outputMatches": "^v(2[2-9]|[3-9][0-9])\\."
          }
        }
      },
      {
        "assumption": "The real engine is running and speaks MCP over HTTP, or the user has said how to start it.",
        "probe": {
          "id": "check-2",
          "kind": "judgment",
          "question": "Does the engine's address answer an MCP request, or is there a known start command for it?"
        }
      },
      {
        "assumption": "The promises and two different questions the engine can answer are known.",
        "probe": {
          "id": "check-3",
          "kind": "judgment",
          "question": "Has the user given a list of testable promises and two different questions the engine should be able to answer?"
        }
      }
    ],
    "inputs": [
      {
        "name": "engine-look-command",
        "type": "text",
        "value": null
      },
      {
        "name": "engine-sample-command",
        "type": "text",
        "value": null
      },
      {
        "name": "write-files-command",
        "type": "text",
        "value": null
      },
      {
        "name": "prove-command",
        "type": "text",
        "value": null
      },
      {
        "name": "run-command",
        "type": "text",
        "value": null
      },
      {
        "name": "confirm-command",
        "type": "text",
        "value": null
      },
      {
        "name": "failure-cases-command",
        "type": "text",
        "value": null
      }
    ],
    "scope": {
      "targets": [
        "The new test folder",
        "The real engine, through read-only MCP calls"
      ],
      "never": [
        "Change the engine under test",
        "Touch files outside the test folder, except scratch copies",
        "Commit or publish anything",
        "Hide or soften broken promises in the scorecard"
      ],
      "nonGoals": [
        "Judging whether the engine's answers are factually right",
        "Tuning the rules to one team's engine"
      ]
    },
    "decisions": [
      {
        "decision": "Use Node only, with no packages.",
        "reason": "The user asked for this so any team can run the test."
      },
      {
        "decision": "Keep the rules general and accept text, JSON and event-stream answers.",
        "reason": "The test must work on other teams' engines too."
      },
      {
        "decision": "Prove the test on pretend engines before running it on a real one.",
        "reason": "The user fixed this order, and a scorecard means little until the test is shown to catch faults."
      },
      {
        "decision": "Keep prove, run and confirm as separate commands, each with a total time limit.",
        "reason": "The user asked for each to finish on its own in under a minute."
      }
    ],
    "phases": [
      {
        "id": "phase-1",
        "title": "Learn the engine's replies",
        "objective": "See the real format of successful, not-found, outline and error replies.",
        "fanOut": null,
        "steps": [
          {
            "id": "step-1",
            "tool": "Bash",
            "instructions": "Look at the working folders and Node version, then send the engine MCP initialize, tools/list and one find call with curl to learn its reply format and tool arguments. Build the command from the engine address and a question the engine can answer, accepting both JSON and event-stream replies.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-1"
            },
            "effect": "read",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "engine tool list",
              "sample find answer"
            ]
          },
          {
            "id": "step-2",
            "tool": "Bash",
            "instructions": "Sample the harder replies so the judges fit real behaviour: a second question, a made-up product, open with a valid and an invalid line id, and inspect with a known and an unknown page. Build the command from the engine address and the page address and line id that the earlier find call returned.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-2"
            },
            "effect": "read",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "sample not-found, open, inspect and error replies"
            ]
          }
        ],
        "handoff": {
          "needs": [],
          "returns": "The engine's tool arguments and sample replies of each kind"
        },
        "approval": null,
        "verify": {
          "checks": [
            {
              "id": "check-4",
              "kind": "judgment",
              "question": "Do the samples show the tool list, a sourced answer, a not-found answer, an opened line and a page outline?"
            }
          ],
          "by": "worker",
          "retries": 1,
          "proves": []
        },
        "onFailure": [
          {
            "signal": "Nothing answers at the engine's address",
            "action": "ask_person"
          }
        ]
      },
      {
        "id": "phase-2",
        "title": "Build and prove the test",
        "objective": "Write the test and show that it separates a good engine from engines that each break one promise.",
        "fanOut": null,
        "steps": [
          {
            "id": "step-3",
            "tool": "Bash",
            "instructions": "Create the new test folder and write, with quoted heredocs, a minimal MCP client (sessions, JSON and event streams, per-call and total time limits), a format-neutral answer reader, one judge per promise with evidence, pretend engines (one good, one per single flaw, one good engine answering JSON over an event stream), the prove, run and confirm commands, and a README. Keep the rules free of any one engine's wording, derive the made-up product name from the question, and count promises about an answer as broken when the engine gives no answer.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-3"
            },
            "effect": "repeatable",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "test files",
              "pretend engines",
              "README"
            ]
          },
          {
            "id": "step-4",
            "tool": "Bash",
            "instructions": "From the test folder, run the prove command with node and print its exit code, to show the test passes the good pretend engine and catches each broken one. Require exactly the planted flaw for each engine, because a test that fails everything would also appear to catch them all.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-4"
            },
            "effect": "repeatable",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "proof output"
            ]
          }
        ],
        "handoff": {
          "needs": [
            "phase-1"
          ],
          "returns": "A proven test folder with prove, run and confirm commands"
        },
        "approval": null,
        "verify": {
          "checks": [
            {
              "id": "check-5",
              "kind": "judgment",
              "question": "Does the prove output show the good engines passing, every broken engine caught for exactly its planted flaw, and exit code 0?"
            }
          ],
          "by": "worker",
          "retries": 2,
          "proves": [
            "criterion-1"
          ]
        },
        "onFailure": [
          {
            "signal": "A pretend engine's result is not exactly its planted flaw",
            "action": "retry"
          }
        ]
      },
      {
        "id": "phase-3",
        "title": "Score the real engine",
        "objective": "Judge every promise on the real engine, then confirm the results with a different question.",
        "fanOut": null,
        "steps": [
          {
            "id": "step-5",
            "tool": "Bash",
            "instructions": "From the test folder, run the run command with the engine address and a question it can answer, to judge every promise and write the scorecard with id, kept and evidence. Report broken promises as they are; they do not make the command fail.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-5"
            },
            "effect": "repeatable",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "scorecard with evidence"
            ]
          },
          {
            "id": "step-6",
            "tool": "Bash",
            "instructions": "From the test folder, run the confirm command with the same engine address and a different answerable question, to check that every result in the scorecard still holds.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-6"
            },
            "effect": "read",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "confirmation result"
            ]
          }
        ],
        "handoff": {
          "needs": [
            "phase-2"
          ],
          "returns": "The scorecard and whether it holds for the second question"
        },
        "approval": null,
        "verify": {
          "checks": [
            {
              "id": "check-6",
              "kind": "judgment",
              "question": "Does the scorecard hold every promise with id, kept and evidence, matching the run output?"
            },
            {
              "id": "check-7",
              "kind": "judgment",
              "question": "Does the confirm output say that every result is the same for the second question, or is each changed result reported?"
            }
          ],
          "by": "worker",
          "retries": 1,
          "proves": [
            "criterion-2",
            "criterion-3"
          ]
        },
        "onFailure": [
          {
            "signal": "The command says nothing answers at the engine's address",
            "action": "ask_person"
          }
        ]
      },
      {
        "id": "phase-4",
        "title": "Check unhappy paths",
        "objective": "Show that failure cases are reported clearly and leave the real scorecard intact.",
        "fanOut": null,
        "steps": [
          {
            "id": "step-7",
            "tool": "Bash",
            "instructions": "Check the unhappy paths: confirm without a question, an address where nothing listens, and a question the engine cannot answer. Copy the scorecard to a scratch folder first and restore it afterwards, then print it, list the test folder and show the engine repository's git status.",
            "basis": {
              "kind": "recipe",
              "source": "recorded",
              "stepId": "step-7"
            },
            "effect": "repeatable",
            "doneCheck": null,
            "mode": "guidance",
            "produces": [
              "failure case results",
              "final scorecard"
            ]
          }
        ],
        "handoff": {
          "needs": [
            "phase-3"
          ],
          "returns": "The restored scorecard and the behaviour seen in each failure case"
        },
        "approval": null,
        "verify": {
          "checks": [
            {
              "id": "check-8",
              "kind": "judgment",
              "question": "Did the unreachable address and unanswerable question give clear failures, and is the final scorecard the one from the real run?"
            }
          ],
          "by": "worker",
          "retries": 1,
          "proves": [
            "criterion-4"
          ]
        },
        "onFailure": [
          {
            "signal": "The scorecard on disk is from a failure case",
            "action": "retry"
          }
        ]
      }
    ],
    "victory": [
      {
        "id": "criterion-1",
        "criterion": "The test passes the good pretend engine and catches every broken one for its own flaw.",
        "evidence": "The prove command's output and exit code"
      },
      {
        "id": "criterion-2",
        "criterion": "The scorecard lists every promise for the real engine with kept and evidence.",
        "evidence": "The scorecard file and the run command's output"
      },
      {
        "id": "criterion-3",
        "criterion": "The scorecard was checked against a different question.",
        "evidence": "The confirm command's output and exit code"
      },
      {
        "id": "criterion-4",
        "criterion": "Failure cases are reported clearly and the real scorecard is kept.",
        "evidence": "The failure case output and the final printed scorecard"
      }
    ],
    "gaps": [],
    "unobservedChecks": [
      "check-1"
    ]
  },
  "id": "6b2411ae-2570-42cb-baef-eda701c13953",
  "familyKey": "agent-search-engine-promise-test",
  "version": 1,
  "successfulRuns": 1,
  "status": "unverified",
  "differsBy": [],
  "forkedFrom": null,
  "observedTools": [
    "mcp__ccd_turn__update_plan",
    "Bash",
    "Bash",
    "Skill",
    "Bash",
    "mcp__ccd_turn__update_plan",
    "Bash",
    "mcp__ccd_turn__update_plan",
    "Bash",
    "mcp__ccd_turn__update_plan",
    "Bash",
    "mcp__ccd_turn__update_plan",
    "Bash",
    "Bash",
    "mcp__ccd_turn__update_plan",
    "Bash"
  ],
  "harness": "claude-code"
}
```

## Saved report: 6b2411ae-2570-42cb-baef-eda701c13953 · v1

# Workflow report: Leave a package-free test that any team can point at its agent search engine, proven on pretend engines, and an honest, confirmed scorecard for one real engine.

Runs in this session; no script.
Built on 1 saved workflow. 4 phases.

## Before you start

- `engine-look-command` (text): fill {{engine-look-command}}
- `engine-sample-command` (text): fill {{engine-sample-command}}
- `write-files-command` (text): fill {{write-files-command}}
- `prove-command` (text): fill {{prove-command}}
- `run-command` (text): fill {{run-command}}
- `confirm-command` (text): fill {{confirm-command}}
- `failure-cases-command` (text): fill {{failure-cases-command}}

Access: this workflow uses no outside service.

Run these first; they change nothing. If any line is FAIL, stop: this workflow does not apply.
Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --before` (pass each input as `--input name=value`).
- Node 22 or newer is installed.: check-1 · command · `node -v` · expect exit 0, /^v(2[2-9]|[3-9][0-9])\./
- The real engine is running and speaks MCP over HTTP, or the user has said how to start it.: check-2 · judgment · Does the engine's address answer an MCP request, or is there a known start command for it?
- The promises and two different questions the engine can answer are known.: check-3 · judgment · Has the user given a list of testable promises and two different questions the engine should be able to answer?

## Rules

**Targets:**
- The new test folder
- The real engine, through read-only MCP calls

**Never:**
- Change the engine under test
- Touch files outside the test folder, except scratch copies
- Commit or publish anything
- Hide or soften broken promises in the scorecard

**Not part of this:**
- Judging whether the engine's answers are factually right
- Tuning the rules to one team's engine

**Decided:**
- Use Node only, with no packages. (The user asked for this so any team can run the test.)
- Keep the rules general and accept text, JSON and event-stream answers. (The test must work on other teams' engines too.)
- Prove the test on pretend engines before running it on a real one. (The user fixed this order, and a scorecard means little until the test is shown to catch faults.)
- Keep prove, run and confirm as separate commands, each with a total time limit. (The user asked for each to finish on its own in under a minute.)

## 1. Learn the engine's replies

**Objective:** See the real format of successful, not-found, outline and error replies.
**Runs as:** this session, in order.
**Hands over:** needs no earlier phase. Returns: The engine's tool arguments and sample replies of each kind. Produces: engine tool list; sample find answer; sample not-found, open, inspect and error replies.

| Step | Tool | Service | Do | Basis | Effect | Exact |
| --- | --- | --- | --- | --- | --- | --- |
| step-1 | `Bash` | — | Look at the working folders and Node version, then send the engine MCP initialize, tools/list and one find call with curl to learn its reply format and tool arguments. Build the command from the engine address and a question the engine can answer, accepting both JSON and event-stream replies. | Saved step `step-1` | Changes nothing | Guidance |
| step-2 | `Bash` | — | Sample the harder replies so the judges fit real behaviour: a second question, a made-up product, open with a valid and an invalid line id, and inspect with a known and an unknown page. Build the command from the engine address and the page address and line id that the earlier find call returned. | Saved step `step-2` | Changes nothing | Guidance |

> Saved reference, checks of `step-1`: The engine answers with HTTP 200 and lists its tools.; The find reply shows how quoted words, address, date and line id are presented.
> Saved reference, arguments of `step-1`: {"command":{"kind":"slot","slot":{"name":"engine-look-command","type":"text"}},"description":{"kind":"value","value":"Look at folders and the engine's live answers"}}
> Saved reference, checks of `step-2`: There is a sample of a not-found answer, an opened line, a page outline and an error reply.
> Saved reference, arguments of `step-2`: {"command":{"kind":"slot","slot":{"name":"engine-sample-command","type":"text"}},"description":{"kind":"value","value":"Sample find, open and inspect answers from the engine"}}

**Approval:** None needed
**Verified:** Checked by the phase itself. Up to 1 retry. Proves no criterion.
Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --phase phase-1` (pass each input as `--input name=value`).
- check-4 · judgment · Do the samples show the tool list, a sourced answer, a not-found answer, an opened line and a page outline?
**If it fails:**

| Signal | Then |
| --- | --- |
| Nothing answers at the engine's address | Stop and ask the person |
| Any other failure | Retry, up to 1 time |

**Stop and report:** Stop here and report in at most five lines: what changed, the check lines with their TOTAL, and anything that failed.

## 2. Build and prove the test

**Objective:** Write the test and show that it separates a good engine from engines that each break one promise.
**Runs as:** this session, in order.
**Hands over:** needs phase 1. Returns: A proven test folder with prove, run and confirm commands. Produces: test files; pretend engines; README; proof output.

| Step | Tool | Service | Do | Basis | Effect | Exact |
| --- | --- | --- | --- | --- | --- | --- |
| step-3 | `Bash` | — | Create the new test folder and write, with quoted heredocs, a minimal MCP client (sessions, JSON and event streams, per-call and total time limits), a format-neutral answer reader, one judge per promise with evidence, pretend engines (one good, one per single flaw, one good engine answering JSON over an event stream), the prove, run and confirm commands, and a README. Keep the rules free of any one engine's wording, derive the made-up product name from the question, and count promises about an answer as broken when the engine gives no answer. | Saved step `step-3` | Safe to run again | Guidance |
| step-4 | `Bash` | — | From the test folder, run the prove command with node and print its exit code, to show the test passes the good pretend engine and catches each broken one. Require exactly the planted flaw for each engine, because a test that fails everything would also appear to catch them all. | Saved step `step-4` | Safe to run again | Guidance |

> Saved reference, checks of `step-3`: All files are in the test folder and import only Node built-ins and each other.; Nothing in the engine's own folder was changed.
> Saved reference, arguments of `step-3`: {"command":{"kind":"slot","slot":{"name":"write-files-command","type":"text"}},"description":{"kind":"value","value":"Write the test, pretend engines, commands and README"}}
> Saved reference, checks of `step-4`: The good engines have nothing broken and each flawed engine is caught for its own promise only.; The command exits with code 0 within its time limit.
> Saved reference, arguments of `step-4`: {"command":{"kind":"slot","slot":{"name":"prove-command","type":"text"}},"description":{"kind":"value","value":"Prove the test on the pretend engines"}}

**Approval:** None needed
**Verified:** Checked by the phase itself. Up to 2 retries. Proves criterion-1.
Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --phase phase-2` (pass each input as `--input name=value`).
- check-5 · judgment · Does the prove output show the good engines passing, every broken engine caught for exactly its planted flaw, and exit code 0?
**If it fails:**

| Signal | Then |
| --- | --- |
| A pretend engine's result is not exactly its planted flaw | Retry |
| Any other failure | Retry, up to 2 times |

**Stop and report:** Stop here and report in at most five lines: what changed, the check lines with their TOTAL, and anything that failed.

## 3. Score the real engine

**Objective:** Judge every promise on the real engine, then confirm the results with a different question.
**Runs as:** this session, in order.
**Hands over:** needs phase 2. Returns: The scorecard and whether it holds for the second question. Produces: scorecard with evidence; confirmation result.

| Step | Tool | Service | Do | Basis | Effect | Exact |
| --- | --- | --- | --- | --- | --- | --- |
| step-5 | `Bash` | — | From the test folder, run the run command with the engine address and a question it can answer, to judge every promise and write the scorecard with id, kept and evidence. Report broken promises as they are; they do not make the command fail. | Saved step `step-5` | Safe to run again | Guidance |
| step-6 | `Bash` | — | From the test folder, run the confirm command with the same engine address and a different answerable question, to check that every result in the scorecard still holds. | Saved step `step-6` | Changes nothing | Guidance |

> Saved reference, checks of `step-5`: The output has one line of evidence per promise and says the scorecard was written.; The command exits with code 0.
> Saved reference, arguments of `step-5`: {"command":{"kind":"slot","slot":{"name":"run-command","type":"text"}},"description":{"kind":"value","value":"Test the real engine and write the scorecard"}}
> Saved reference, checks of `step-6`: The output says the scorecard holds and the exit code is 0, or names each promise whose result changed.
> Saved reference, arguments of `step-6`: {"command":{"kind":"slot","slot":{"name":"confirm-command","type":"text"}},"description":{"kind":"value","value":"Confirm the scorecard with the second question"}}

**Approval:** None needed
**Verified:** Checked by the phase itself. Up to 1 retry. Proves criterion-2, criterion-3.
Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --phase phase-3` (pass each input as `--input name=value`).
- check-6 · judgment · Does the scorecard hold every promise with id, kept and evidence, matching the run output?
- check-7 · judgment · Does the confirm output say that every result is the same for the second question, or is each changed result reported?
**If it fails:**

| Signal | Then |
| --- | --- |
| The command says nothing answers at the engine's address | Stop and ask the person |
| Any other failure | Retry, up to 1 time |

**Stop and report:** Stop here and report in at most five lines: what changed, the check lines with their TOTAL, and anything that failed.

## 4. Check unhappy paths

**Objective:** Show that failure cases are reported clearly and leave the real scorecard intact.
**Runs as:** this session, in order.
**Hands over:** needs phase 3. Returns: The restored scorecard and the behaviour seen in each failure case. Produces: failure case results; final scorecard.

| Step | Tool | Service | Do | Basis | Effect | Exact |
| --- | --- | --- | --- | --- | --- | --- |
| step-7 | `Bash` | — | Check the unhappy paths: confirm without a question, an address where nothing listens, and a question the engine cannot answer. Copy the scorecard to a scratch folder first and restore it afterwards, then print it, list the test folder and show the engine repository's git status. | Saved step `step-7` | Safe to run again | Guidance |

> Saved reference, checks of `step-7`: An unreachable address gives a clear message, a non-zero exit code and no scorecard.; An unanswerable question marks the promises about its answer as broken.; The restored scorecard is the one from the real run.
> Saved reference, arguments of `step-7`: {"command":{"kind":"slot","slot":{"name":"failure-cases-command","type":"text"}},"description":{"kind":"value","value":"Check failure cases, then show the final scorecard"}}

**Approval:** None needed
**Verified:** Checked by the phase itself. Up to 1 retry. Proves criterion-4.
Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --phase phase-4` (pass each input as `--input name=value`).
- check-8 · judgment · Did the unreachable address and unanswerable question give clear failures, and is the final scorecard the one from the real run?
**If it fails:**

| Signal | Then |
| --- | --- |
| The scorecard on disk is from a failure case | Retry |
| Any other failure | Retry, up to 1 time |

**Stop and report:** Stop here and report in at most five lines: what changed, the check lines with their TOTAL, and anything that failed.

## Prove it

- criterion-1 The test passes the good pretend engine and catches every broken one for its own flaw.. Evidence: The prove command's output and exit code. Proved by: check-5
- criterion-2 The scorecard lists every promise for the real engine with kept and evidence.. Evidence: The scorecard file and the run command's output. Proved by: check-6, check-7
- criterion-3 The scorecard was checked against a different question.. Evidence: The confirm command's output and exit code. Proved by: check-6, check-7
- criterion-4 Failure cases are reported clearly and the real scorecard is kept.. Evidence: The failure case output and the final printed scorecard. Proved by: check-8

Run: `produck check 6b2411ae-2570-42cb-baef-eda701c13953 --done` (pass each input as `--input name=value`).
The task is done only when these checks exit 0: at least one passed and none failed. Exit 1 means a check failed. Exit 2 means code checked nothing here: confirm each ASK line yourself and tell the person which checks you judged rather than ran.

## Not verified

- check-1 never ran in the recorded run
- criterion-1 is proved only by judgment
- criterion-2 is proved only by judgment
- criterion-3 is proved only by judgment
- criterion-4 is proved only by judgment

## Run

When reusing a Produck workflow that has a plan, call `produck_generate_workflow` before executing the plan. Use runtime "claude_code_workflow" when the native Workflow tool is available, otherwise use "none". Do not hand-write a Workflow script or substitute a generic workflow-authoring skill. Show the generated report and ask the person before calling Workflow. Fill the declared inputs and pass `from: {"kind":"personal","journeyId":"6b2411ae-2570-42cb-baef-eda701c13953","version":1}` with `inputs` for unchanged reuse, or submit a full `plan` adapted from the report when changes are needed. Without native Workflow, follow the generated report in this session. This report permits no tool call by itself.

## Plan data

The stored plan. To adapt it, copy it, name the source it is submitted with in `sources` and in each step's `basis.source`, fill every input value and change steps only where this session lacks a tool.

```json
{
  "goal": "Leave a package-free test that any team can point at its agent search engine, proven on pretend engines, and an honest, confirmed scorecard for one real engine.",
  "sources": [
    {
      "kind": "recorded"
    }
  ],
  "assumptions": [
    {
      "assumption": "Node 22 or newer is installed.",
      "probe": {
        "id": "check-1",
        "kind": "command",
        "run": "node -v",
        "expect": {
          "exitCode": 0,
          "outputMatches": "^v(2[2-9]|[3-9][0-9])\\."
        }
      }
    },
    {
      "assumption": "The real engine is running and speaks MCP over HTTP, or the user has said how to start it.",
      "probe": {
        "id": "check-2",
        "kind": "judgment",
        "question": "Does the engine's address answer an MCP request, or is there a known start command for it?"
      }
    },
    {
      "assumption": "The promises and two different questions the engine can answer are known.",
      "probe": {
        "id": "check-3",
        "kind": "judgment",
        "question": "Has the user given a list of testable promises and two different questions the engine should be able to answer?"
      }
    }
  ],
  "inputs": [
    {
      "name": "engine-look-command",
      "type": "text",
      "value": null
    },
    {
      "name": "engine-sample-command",
      "type": "text",
      "value": null
    },
    {
      "name": "write-files-command",
      "type": "text",
      "value": null
    },
    {
      "name": "prove-command",
      "type": "text",
      "value": null
    },
    {
      "name": "run-command",
      "type": "text",
      "value": null
    },
    {
      "name": "confirm-command",
      "type": "text",
      "value": null
    },
    {
      "name": "failure-cases-command",
      "type": "text",
      "value": null
    }
  ],
  "scope": {
    "targets": [
      "The new test folder",
      "The real engine, through read-only MCP calls"
    ],
    "never": [
      "Change the engine under test",
      "Touch files outside the test folder, except scratch copies",
      "Commit or publish anything",
      "Hide or soften broken promises in the scorecard"
    ],
    "nonGoals": [
      "Judging whether the engine's answers are factually right",
      "Tuning the rules to one team's engine"
    ]
  },
  "decisions": [
    {
      "decision": "Use Node only, with no packages.",
      "reason": "The user asked for this so any team can run the test."
    },
    {
      "decision": "Keep the rules general and accept text, JSON and event-stream answers.",
      "reason": "The test must work on other teams' engines too."
    },
    {
      "decision": "Prove the test on pretend engines before running it on a real one.",
      "reason": "The user fixed this order, and a scorecard means little until the test is shown to catch faults."
    },
    {
      "decision": "Keep prove, run and confirm as separate commands, each with a total time limit.",
      "reason": "The user asked for each to finish on its own in under a minute."
    }
  ],
  "phases": [
    {
      "id": "phase-1",
      "title": "Learn the engine's replies",
      "objective": "See the real format of successful, not-found, outline and error replies.",
      "fanOut": null,
      "steps": [
        {
          "id": "step-1",
          "tool": "Bash",
          "instructions": "Look at the working folders and Node version, then send the engine MCP initialize, tools/list and one find call with curl to learn its reply format and tool arguments. Build the command from the engine address and a question the engine can answer, accepting both JSON and event-stream replies.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-1"
          },
          "effect": "read",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "engine tool list",
            "sample find answer"
          ]
        },
        {
          "id": "step-2",
          "tool": "Bash",
          "instructions": "Sample the harder replies so the judges fit real behaviour: a second question, a made-up product, open with a valid and an invalid line id, and inspect with a known and an unknown page. Build the command from the engine address and the page address and line id that the earlier find call returned.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-2"
          },
          "effect": "read",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "sample not-found, open, inspect and error replies"
          ]
        }
      ],
      "handoff": {
        "needs": [],
        "returns": "The engine's tool arguments and sample replies of each kind"
      },
      "approval": null,
      "verify": {
        "checks": [
          {
            "id": "check-4",
            "kind": "judgment",
            "question": "Do the samples show the tool list, a sourced answer, a not-found answer, an opened line and a page outline?"
          }
        ],
        "by": "worker",
        "retries": 1,
        "proves": []
      },
      "onFailure": [
        {
          "signal": "Nothing answers at the engine's address",
          "action": "ask_person"
        }
      ]
    },
    {
      "id": "phase-2",
      "title": "Build and prove the test",
      "objective": "Write the test and show that it separates a good engine from engines that each break one promise.",
      "fanOut": null,
      "steps": [
        {
          "id": "step-3",
          "tool": "Bash",
          "instructions": "Create the new test folder and write, with quoted heredocs, a minimal MCP client (sessions, JSON and event streams, per-call and total time limits), a format-neutral answer reader, one judge per promise with evidence, pretend engines (one good, one per single flaw, one good engine answering JSON over an event stream), the prove, run and confirm commands, and a README. Keep the rules free of any one engine's wording, derive the made-up product name from the question, and count promises about an answer as broken when the engine gives no answer.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-3"
          },
          "effect": "repeatable",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "test files",
            "pretend engines",
            "README"
          ]
        },
        {
          "id": "step-4",
          "tool": "Bash",
          "instructions": "From the test folder, run the prove command with node and print its exit code, to show the test passes the good pretend engine and catches each broken one. Require exactly the planted flaw for each engine, because a test that fails everything would also appear to catch them all.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-4"
          },
          "effect": "repeatable",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "proof output"
          ]
        }
      ],
      "handoff": {
        "needs": [
          "phase-1"
        ],
        "returns": "A proven test folder with prove, run and confirm commands"
      },
      "approval": null,
      "verify": {
        "checks": [
          {
            "id": "check-5",
            "kind": "judgment",
            "question": "Does the prove output show the good engines passing, every broken engine caught for exactly its planted flaw, and exit code 0?"
          }
        ],
        "by": "worker",
        "retries": 2,
        "proves": [
          "criterion-1"
        ]
      },
      "onFailure": [
        {
          "signal": "A pretend engine's result is not exactly its planted flaw",
          "action": "retry"
        }
      ]
    },
    {
      "id": "phase-3",
      "title": "Score the real engine",
      "objective": "Judge every promise on the real engine, then confirm the results with a different question.",
      "fanOut": null,
      "steps": [
        {
          "id": "step-5",
          "tool": "Bash",
          "instructions": "From the test folder, run the run command with the engine address and a question it can answer, to judge every promise and write the scorecard with id, kept and evidence. Report broken promises as they are; they do not make the command fail.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-5"
          },
          "effect": "repeatable",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "scorecard with evidence"
          ]
        },
        {
          "id": "step-6",
          "tool": "Bash",
          "instructions": "From the test folder, run the confirm command with the same engine address and a different answerable question, to check that every result in the scorecard still holds.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-6"
          },
          "effect": "read",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "confirmation result"
          ]
        }
      ],
      "handoff": {
        "needs": [
          "phase-2"
        ],
        "returns": "The scorecard and whether it holds for the second question"
      },
      "approval": null,
      "verify": {
        "checks": [
          {
            "id": "check-6",
            "kind": "judgment",
            "question": "Does the scorecard hold every promise with id, kept and evidence, matching the run output?"
          },
          {
            "id": "check-7",
            "kind": "judgment",
            "question": "Does the confirm output say that every result is the same for the second question, or is each changed result reported?"
          }
        ],
        "by": "worker",
        "retries": 1,
        "proves": [
          "criterion-2",
          "criterion-3"
        ]
      },
      "onFailure": [
        {
          "signal": "The command says nothing answers at the engine's address",
          "action": "ask_person"
        }
      ]
    },
    {
      "id": "phase-4",
      "title": "Check unhappy paths",
      "objective": "Show that failure cases are reported clearly and leave the real scorecard intact.",
      "fanOut": null,
      "steps": [
        {
          "id": "step-7",
          "tool": "Bash",
          "instructions": "Check the unhappy paths: confirm without a question, an address where nothing listens, and a question the engine cannot answer. Copy the scorecard to a scratch folder first and restore it afterwards, then print it, list the test folder and show the engine repository's git status.",
          "basis": {
            "kind": "recipe",
            "source": "recorded",
            "stepId": "step-7"
          },
          "effect": "repeatable",
          "doneCheck": null,
          "mode": "guidance",
          "produces": [
            "failure case results",
            "final scorecard"
          ]
        }
      ],
      "handoff": {
        "needs": [
          "phase-3"
        ],
        "returns": "The restored scorecard and the behaviour seen in each failure case"
      },
      "approval": null,
      "verify": {
        "checks": [
          {
            "id": "check-8",
            "kind": "judgment",
            "question": "Did the unreachable address and unanswerable question give clear failures, and is the final scorecard the one from the real run?"
          }
        ],
        "by": "worker",
        "retries": 1,
        "proves": [
          "criterion-4"
        ]
      },
      "onFailure": [
        {
          "signal": "The scorecard on disk is from a failure case",
          "action": "retry"
        }
      ]
    }
  ],
  "victory": [
    {
      "id": "criterion-1",
      "criterion": "The test passes the good pretend engine and catches every broken one for its own flaw.",
      "evidence": "The prove command's output and exit code"
    },
    {
      "id": "criterion-2",
      "criterion": "The scorecard lists every promise for the real engine with kept and evidence.",
      "evidence": "The scorecard file and the run command's output"
    },
    {
      "id": "criterion-3",
      "criterion": "The scorecard was checked against a different question.",
      "evidence": "The confirm command's output and exit code"
    },
    {
      "id": "criterion-4",
      "criterion": "Failure cases are reported clearly and the real scorecard is kept.",
      "evidence": "The failure case output and the final printed scorecard"
    }
  ],
  "gaps": []
}
```
