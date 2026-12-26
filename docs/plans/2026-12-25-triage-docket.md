# Triage docket: every parked decision and open item

Date: 2026-12-25. Status: ruled. On 2026-12-26 the owner adopted every
recommendation in this docket as written (see Rulings at the end).

This docket puts every parked decision and every open roadmap item in front of
the owner once. Its bias is to kill by default: an item earns its place by
evidence, such as lost work, a recurrence, or a containment gap. The owner
records a ruling by marking each line. Survivors enter `docs/backlog.md` under
its cap of 20. Everything else is killed or goes to Someday. A killed item can
return when new evidence does.

Q1 to Q9 are the items already in the queue. N1 to N4 are the new ones this
docket proposes, which would bring the queue to 13:

- N1: deny both clients' agents reads of the owner's credential files.
- N2: record the holder's exit or signal, and check the Node version
  before `tl check` starts.
- N3: refuse a Codex launch whose permission profile or approval policy
  the machine's managed requirements replace.
- N4: correct the brief's "Keep it" remark, the `session open` line that
  reads as a warning, and the untrue refund sentence
  `src/format/incomplete-notice.ts:51` prints after a back-up.

Lines cited as L plus a number are lines of
`docs/plans/2026-11-24-robustness-roadmap.md` at fb8b8e6. Claims about the code
come from reading it today; no test, client, or `tl` command was run.

One fact changes how decisions 1 to 4 read. The drafts say that nothing in
them is approved, but the roadmap records that on 2026-12-11 the owner
approved them as recommended, with four questions held back (L1407 to L1421).
A kill or Someday in those four entries therefore reverses an approval. Most
of that work was never built; the test commands of decision 2 were.

## Section 1: Decisions

### 1. What becomes of the accepted-set dossier?

`docs/plans/2026-12-11-accepted-set-dossier.md` found that the accepted set is
ordinary graph reachability and that the code computes it. It found two faults
in what the briefs say about logged changes. In K1, the brief says a change
"is on no chain of logged changes" when an ordinary reading would find it on
one. In K2, the brief says "This tree holds this change. Keep it." of a change
the tree no longer contains. Both sentences are still in
`src/format/brief-changes-words.ts:44-73`. The dossier records no agent that
was misled by either.

Recommendation: adopt with a wording fix, as N4. The held remark says that the
change is on a logged path to this tree, and that the corrector must look at
the tree before keeping or redoing it. The introductions drop "do not undo
them" for the same reason. The other remarks say "not held" without the claim
about chains. Approve the holding rule as written, ask for no proof, and drop
the content comparison that the 2026-12-11 plan ordered (L1492 to L1498).

The cost is one small patch: a few strings, their tests, and the brief
goldens. The content comparison would cost a design note and one tree
comparison per change at every launch. Doing nothing leaves an instruction
that can tell a corrector to keep something that is not there.

### 2. Does the agent command-set design go ahead?

`docs/plans/2026-12-11-agent-command-set-design.md` proposes tests for
tarlatan's own editors, brief wording on refused shell shapes, three read-only
git commands for the Claude reviewer, and `denyRead` for credential paths. The
first has happened without it: dogfood-50's task holds the `testCommands`
entry, and dogfood-51's record shows `tl-test` runs that passed. Test
commands, `rg`, and the denial rules shipped in 0.3.0, and running a test file
as its package shipped in 0.3.6. The design's own count found that pipes,
`grep`, and `head` mostly run already. It also found that no reviewer denial
in its tally ended a review. Only `denyRead` closes a containment gap, and
`src/` still has none.

Recommendation: kill the design and queue `denyRead` alone, as N1. That costs
one small slice, since a probe already passed six of the paths (L1473 to
L1476). Building the rest would cost two or three slices and two paid probe
launches, to save single refused calls rather than rounds.

### 3. Does the shared phase table join the 0.4.0 window?

`docs/plans/2026-12-11-shared-phase-table-design.md` would give each command
and `tl next` one shared order of checks. It needs seven slices, after an
adversarial review that has not happened. Dogfood-28 closed the known gaps
that made `next` answer wrongly where it could tell. The design lists seven
that remain. In most of them, both sides refuse and `next` only words it
differently. The seventh, found by reading, refuses a Codex editing step that
the command would allow; the roadmap records no target that has met it.

Recommendation: Someday. Bring it back when a target reports a wrong verdict
from `next`, and then start with slice 1, the parity test, which ships alone.
Q1 and Q2 change the same admission rules, so a refactor of them in the same
window would delay 0.4.0 and be partly redone. Waiting costs an occasional
misleading refusal. It also reverses the plan to put this in v0.4, which
`AGENTS.md` and the 0.3.0 changelog both announce, so the 0.4.0 notes must say
it did not come.

### 4. Is the mutation-testing harness built?

`docs/plans/2026-12-11-mutation-testing-design.md` proposes two repository
commands, `bun run mutants` and `bun run base-run`, and a later trial of
StrykerJS. Neither command exists. The design measured 16 and 17 minutes of
verifier time per session by hand. The practice it would automate has faded
here: among the task files dated 2026-12-20 or later, only dogfood-46's
mentions a mutant, and there in passing. Heald did run 93 and then 46 mutants
by hand (L1669 to L1672, L2155), but the design keeps the commands out of
`tl`, so they would not have helped.

Recommendation: kill it, the StrykerJS trial included; the trial was one of
the questions the 2026-12-11 approval held back, so killing it reverses no
approval. Q2 aims at the cause of the weak tests, which is histories that
production never writes. Building the
harness costs two slices and a new manifest format. Killing it costs a quarter
of an hour in any session that still wants a mutant list.

### 5. Is the implementation panel adopted?

The owner approved drafting
`docs/plans/2026-12-16-implementation-panel-proposal.md` and never the
proposal itself. No commit holds the file yet. It would run 20 finished tasks
again through both clients. By its own estimate that takes 32 to 44 hours of
model time, about $330 to $450 of Claude at list price, about $50 of Codex,
and a new sandbox built first. It says that at this size the panel "is not a
ranking". The study it extends has finished its draws
(`docs/plans/2026-12-25-dogfood-52-task.md:3-5`).

Recommendation: kill the proposal and fold its intent into the final report
(decision 9): a section by target and kind of work, with each explanation
labeled as a hypothesis and tied to named cases. That costs one section.
Adopting the panel costs the figures above and a signed amendment, for results
that could not settle which client is better.

### 6. Does the holder-death diagnosis stay open?

`docs/plans/2026-12-09-holder-death-diagnosis.md` asks for five pieces of data
from the owner's work machine before any fix. None had arrived when two more
deaths were reported on 2026-12-10 (L1138 to L1146), and GitHub #5 is still
open. Every reported Node 26 death ended in a waived check, so the failure
disables a gate.

Recommendation: keep the diagnosis dormant, and queue the two changes that do
not depend on the cause, as N2. Dormancy costs nothing. N2 is one small slice,
and it makes the next death explain itself, which five manual steps have not.
Its new log field ships in 0.4.0, so that logs change format once. Killing the
item would leave an unexplained failure in the check gate.

### 7. Which client takes which role in Pinnule's G3 and Fourth Out's V02?

The default schedule has Claude implement and correct, Codex review first and
at the gate, and Claude review the rounds between. Heald's records support the
Codex gate: eight of eight extra rounds followed a Codex whole-tree review
that found problems after a clean Claude review (L2118 to L2121). That
evidence is confounded, because client, scope, and position changed together
(L2006 to L2009). No document this docket could read describes either task, so
nothing about them was checked.

Recommendation: use the default schedule for both. It costs nothing to
configure and gives each task a second vendor's review. A different
assignment is a role-policy change, which happens at a release train on
recorded evidence (docs/coordinating.md, "Planning sessions"); the study's
draws are over, so varying roles now would teach little.

### 8. Does train 1 ship as release 0.3.17?

The Unreleased section of `CHANGELOG.md` holds two slices: dogfood-52, two
fixes for editing launches lost to the sandbox, and dogfood-53, the findings
section of `tl account`. No on-disk format, configuration key, or command
changes, so it qualifies as a patch. Dogfood-53's record says that its full
suite ran on Linux only.

Recommendation: yes. Release 0.3.17 with both slices and this reform's
documents, then switch the wrapper of every target that has no open session,
in one batch. Run the full suite once on macOS before tagging, because the
targets run there. The cost is one release and one sitting of wrapper edits.
Holding the slices for 0.4.0 would leave targets exposed to a launch loss that
has already cost $5.79 once (L187).

### 9. Is the study's final report written next?

The study's draws are finished, and its paired reviews were closed on
2026-12-23 (commit 42310ae). Until the report exists, role choices rest on
separate notes from sessions. The thresholds of Q2 (41b) were ruled on
2026-12-25, from the older sessions
(`docs/plans/2026-12-25-dogfood-41-decisions.md`), so the report can test them
and Q2 does not wait for it.

Recommendation: yes, write it next. Its scope is descriptive. It names all
eight recorded deviations and makes no production recommendation. The count of
eight comes from the coordinator; the documents read here cite only the
seventh. The report costs a writing session and the owner's review. Leaving it
unwritten wastes data already paid for and keeps the panel question alive.

### 10. Is the AGENTS.md amendment adopted?

The amendment shrinks the status block to pointers, adds a rule that a change
and its documents land in one commit, and moves the pointer to the versioning
rules. The diff is prepared separately and was not read for this docket. The
need is plain in the file: its status is dated 2026-12-08 and names v0.3.1 as
the next work, while the latest release is 0.3.16. Its "Releases" section
sends readers to the roadmap, which is being archived.

Recommendation: adopt it, after reading the diff. It costs one short review,
and then the discipline of the same-commit rule. Without it, every agent
starts from a status 16 patch releases old. The opening of `CHANGELOG.md`
points to the same roadmap section and must move in the same commit.

## Section 2: The roadmap's open items

The table covers what the roadmap leaves open, including items it never marked
done that look shipped. Entries that ask for the same thing share a row that
lists every origin. Items the roadmap itself marks as done are left out.
"Kill" on a test-strength row means that no one tracks that instance; Q2
covers the class. The versions given for "done?" are sections of
`CHANGELOG.md`.

| Item | Origin | Class | Recommendation | Reason |
|---|---|---|---|---|
| T1. General allowance for a target's Git attribute sources | A1, 2026-11-24 (L19) | feature | kill | Stale since November; the roadmap records no later refusal. |
| T2. Support submodules, nested repositories, and SHA-256 repositories | A1, 2026-11-24 (L20) | feature | kill | Stale since November; no target has one, as far as the roadmap shows. |
| T3. Sandbox probe for every new target | A1, 2026-11-24 (L21) | other | kill | The owner's `probe.sh` does this at onboarding. |
| T4. Pace launches from both clients' usage readings | A2, 2026-11-24; again 12-06 (L27, L353, L457, L1859) | feature | someday | Parked by D4-B. |
| T5. Tarlatan commits and moves branches itself | A2, 2026-11-24 (L28) | feature | someday | Serves unattended operation, which D4-B parks. |
| T6. Tarlatan runs the target's checks and shows the results | A2, 2026-11-24; targets 11-28 (L29, L340, L346, L401) | feature | done? | 0.3.0, "Checks" and "Checks on this tree". |
| T7. Owner rulings reach the reviewer's brief | A2, 2026-11-24 (L30, L361) | feature | done? | 0.2.0, `ruling add`. |
| T8. More correction rounds when a session needs them | A2, 2026-11-24 (L31, L338) | feature | done? | 0.2.0, `rounds grant`. |
| T9. Deny agents reads of the owner's credential files | A3, 2026-11-24; again 12-07 and 12-11 (L37, L869, L1473) | feature | queue (new item N1) | Containment gap raised three times; `src/` has no `denyRead`. |
| T10. Isolate the Codex reviewer from the owner's configuration | A3, 2026-11-24; ruled 11-29 (L38, L357) | feature | done? | 0.2.0, the controlled reviewer environment. |
| T11. Protect nested protected names from sandboxed code | A3, 2026-11-24 (L39) | feature | done? | 0.3.0, "Protected paths", at any depth. |
| T12. Checks run on a fresh export of the tree | A3, 2026-11-24 (L40) | feature | done? | 0.3.0, `tl check`. |
| T13. Stop Claude saving resumable sessions to disk | A3, 2026-11-24 (L41) | feature | kill | Stale since November; no harm recorded. |
| T14. Tarlatan ends hung steps and recovers at startup | A4, 2026-11-24 (L47) | feature | someday | B12 and B14 belong to unattended operation, parked by D4-B. |
| T15. Cheap compatibility check before a client pin moves | A5, 2026-11-24 (L53) | feature | kill | For Codex the probe row below covers it; stale for Claude. |
| T16. The launch loop with its requests and phone alerts | Section B, 2026-11-24 (L55, L458) | feature | someday | Unattended operation, parked by D4-B. |
| T17. Give tarlatan's own configuration a `checks` block | Owner, 2026-12-18; from dogfood-27 (L80, L1802) | other | kill | Already in use: dogfood-49b2's and 51's records show `tl check` runs. |
| T18. Codex editors run Bun checks on the Skills target | Skills, 2026-12-20 (L125) | other | kill | A `testCommands` entry in that target's configuration does it. |
| T19. Drop the re-export in `snapshot-refs.ts` | Dogfood-49b1, 2026-12-21 (L132) | refactor | kill | Cosmetic, and outside Q7's and Q8's modules. |
| T20. Correct the `spawnSync` types used by two tests | Dogfood-49b2, 2026-12-22 (L138) | test-strength | kill | No failure came from it. |
| T21. Name two inline callbacks | Dogfood-52, 2026-12-25 (L145) | refactor | kill | Style only; fix it when the file is next edited. |
| T22. Check on GitHub's runners, away from this Mac's load | Coordinator, 2026-12-25; timeouts 12-10 and 12-11 (L152, L1508, L1749) | CI | queue (joins Q9) | Load failed two full checks; results are recorded as waivers today. |
| T23. Two test histories that production never writes | Dogfood-53 F1 and F2, 2026-12-25 (L160) | test-strength | queue (joins Q2) | The newest instances of the class Q2 fixes at its root. |
| T24. A test that the two check workflows agree | Waxwing, 2026-12-25 (L172) | CI | queue (joins Q6) | This is Q6 itself; listed for completeness. |
| T25. Closing a session removes refs a landing might read | Skills, 2026-12-21 (L193) | other | kill | Documented behavior; the commit id works. |
| T26. `session open` prints the policy it resolved | Skills, 2026-12-21 (L197) | feature | kill | `status` shows the policy and its sources since 0.3.0. |
| T27. First write in `writeThrough` runs early | Dogfood-49b1, 2026-12-21 (L202) | refactor | kill | No caller is known to be affected. |
| T28. Retry a step and back up to an earlier one | Waxwing-1, 2026-11-24 (L265, L339) | feature | done? | 0.2.0, `retry` and `back-up`. |
| T29. Keep the client's event stream off stdout | Waxwing-1, 2026-11-24; Pinnule 11-30 (L266, L354, L392) | feature | done? | 0.3.0, with `--follow` and `tl await`. |
| T30. Task review and structured rulings inside `tl` | Waxwing-1, 2026-11-24 (L268, L343, L573) | feature | done? | 0.3.0, `task review` and `task ruling add`. |
| T31. The owner overrules a finding at close | Waxwing-1, 2026-11-24 (L269, L336, L360) | feature | done? | 0.2.0, `overrule`. |
| T32. The pin selects the client binary to run | Waxwing-1, 2026-11-24 (L270) | feature | kill | The wrapper's `PATH` entry works, and a mismatch still refuses. |
| T33. Agents run named test files | Waxwing-1, 2026-11-24 (L271, L348) | feature | done? | 0.3.0, "Agent-run tests". |
| T34. Refuse a worktree whose check commands cannot start | Dogfood-5, 2026-11-25 (L294) | feature | kill | No recurrence; `tl check` has its own `setup`. |
| T35. Claude editors can delete files in the worktree | Dogfood-9b, 11-30; Pinnule, Skills, and 40b1 (L304, L408, L1586, L1625) | feature | someday | It recurs, but the owner ruled on 12-03 that agents do not delete, and `tl change` covers it. |
| T36. Allow `sed` and `awk` in the editing profile | durable-effect, 2026-11-25 (L319, L760) | feature | kill | Decision 2: plain read-only commands mostly run already. |
| T37. Free probe, `tl init`, and `tl config check` | durable-effect, 2026-11-25 (L322) | feature | kill | Onboarding is rare; stale since November. |
| T38. Log an owner's edit and show it to the reviewer | Waxwing-2 and 3, 2026-11-28 (L341, L358) | feature | done? | 0.3.0, `tl change`. |
| T39. Check commands and rulings for conflicts at open | durable-effect and Waxwing-3, 2026-11-28 (L344, L391) | feature | kill | No recurrence; task review now lists risky paths. |
| T40. Approve a loop once, with the acting party logged | durable-effect and coordinator, 2026-11-28 (L345, L352) | feature | someday | Standing authorizations work; it matters most for unattended runs. |
| T41. Show each step's cost in `status` | Waxwing-2, 2026-11-28 (L347) | feature | done? | 0.3.0, `costs`. |
| T42. Task review asks if checks support a task's claims | durable-effect, 2026-11-28 (L350, L359) | docs | kill | Stale since November. |
| T43. Findings record scope and proof, and urgency too | durable-effect 21, 2026-11-28; owner 12-12; heald 12-14 (L351, L355, L395, L1679) | feature | someday | Decision B5 of 2026-12-25 already postponed it. |
| T44. Onboarding notes on caches and logins | Pinnule, 2026-11-30; fourth-out 12-03 (L390, L421) | docs | kill | No repeat since 12-03; write it when a new target joins. |
| T45. The probe script takes the release as an argument | Pinnule, 2026-11-30 (L389) | other | kill | The owner's script, outside this repository. |
| T46. The reviewer can run the project's checks | Pinnule, 2026-11-30; GitHub #7 (L393, L414, L1156, L1222) | feature | done? | 0.3.3, the temporary directory and tool caches. |
| T47. Name the checks a reviewer cannot run | Pinnule, 2026-11-30 (L394) | docs | kill | 0.3.3 tells the reviewer to report such a check and go on. |
| T48. A log of each step's commands for later steps | Pinnule, 2026-12-01 (L396) | feature | kill | Checks and changes already reach later briefs. |
| T49. Review brief notes the owner's newer commits | Pinnule, 2026-11-30 (L398) | docs | kill | Reported once. |
| T50. A quota refusal gives its reset time and way on | Pinnule, 2026-12-01; durable-effect 12-11 (L399) | feature | queue (joins Q3) | It cost failed launches; Q3 removes the refusal. |
| T51. Editors see the tail of long check output | Pinnule, 2026-12-01 (L400) | feature | kill | `tl-test` prints a tail, and plain pipes mostly run. |
| T52. Say whether a refused shell command means stop | Pinnule, 2026-12-01 (L403, L599) | docs | done? | 0.3.0, "Denials". |
| T53. Name a Codex usage limit as its own outcome | Pinnule, 2026-12-02 (L404, L616) | feature | done? | 0.3.0, `RateLimited` for Codex. |
| T54. Record the full report over a late short reply | Pinnule, 2026-12-02 (L405, L406) | other | kill | Never reproduced. |
| T55. Pinnule's formatter and slow tests run inside steps | Pinnule, 2026-12-03 (L407) | other | kill | This is the target's own configuration. |
| T56. Try a task review without raising the log's format | Pinnule, 2026-12-03 (L410) | feature | kill | Moot once a target runs 0.3. |
| T57. Scan every brief against a private denylist | Pinnule, 2026-12-03 (L411) | feature | kill | One request, with no leak recorded. |
| T58. A moved HEAD makes a task review stale | Pinnule, 2026-12-03 (L412) | feature | kill | No recurrence; the review records the HEAD it read. |
| T59. Label include files as the drafter's claims | Pinnule, 2026-12-03 (L413) | docs | done? | 0.3.0, the task-review brief. |
| T60. Choose a model for each role, smaller ones included | Pinnule's owner, 2026-12-03; owner 12-14 (L415, L2096) | feature | someday | Wait for the study's report. |
| T61. Tarlatan verifies its own files at startup | fourth-out, 2026-12-03 (L425) | feature | kill | `tl --version` marks a changed checkout since 0.3.13. |
| T62. A command to rebind a target that moved | fourth-out, 2026-12-03 (L426) | feature | kill | Happened once and was repaired by hand. |
| T63. Agent launches on Linux with tests in a sandbox | Owner, 2026-11-30 (L441) | feature | someday | No target needs it. |
| T64. Typed tools for coordinators (MCP) and a plugin | Version map, 2026-11-29 (L442, L456) | feature | someday | No coordinator has asked for it. |
| T65. Judge test patterns by meaning; map lookup failures | Dogfood-11, 2026-12-01 (L465) | feature | kill | No recurrence. |
| T66. Network access for agent-run tests | Owner, 2026-12-01 (L478) | feature | someday | Blocked until the sandbox can shut off the keychain. |
| T67. Restrict the characters in finding ids | Owner, 2026-12-01 (L504) | feature | kill | Needs a hostile reviewer; none has appeared. |
| T68. Eleven architecture drift checks and their moves | Audit, 2026-12-09 (L517) | refactor | someday | The owner placed it after 1.0; Q7 and Q8 come first. |
| T69. Task review's record of uncommitted changes | Dogfood-17, 2026-12-02 (L627) | feature | done? | 0.3.0, dogfood-18a's entry. |
| T70. Three weak task-review tests | Dogfood-18a, 2026-12-03 (L636) | test-strength | kill | Q2 covers the class. |
| T71. Refuse at open a task whose rulings overflow a brief | Dogfood-18a, 2026-12-04 (L649) | feature | kill | No recurrence. |
| T72. Lint for variadic functions passed as callbacks | Dogfood-18, 2026-12-04 (L672) | refactor | kill | One instance, already fixed. |
| T73. Reports on cost and rounds by model over time | Owner, 2026-12-04 and 12-05 (L676, L708) | feature | someday | The study's report comes first. |
| T74. Weak tests of launches and recorded costs | Dogfood-19, 20, and 21, 2026-12-05 (L732, L741, L747) | test-strength | kill | Q2 covers the class; no defect followed. |
| T75. Evaluate `effect/cli` for argument parsing | Coordinator, 2026-12-05 (L771) | refactor | kill | Unstable upstream; the hand parser works, and Q7 splits it. |
| T76. `next` suggests when to start a fresh coordinator | Coordinator, 2026-12-05 (L784) | feature | someday | Only a convenience. |
| T77. Weak model tests and stale comments | Dogfood-22, 2026-12-06 (L797) | test-strength | kill | Stale; Q2 covers the class. |
| T78. Restore coverage and two README sentences | Dogfood-23, 2026-12-06 (L814) | test-strength | kill | Stale; no recurrence. |
| T79. Four gate findings on `next`, flags, and status | Dogfood-24, 2026-12-07 (L826) | test-strength | kill | Stale; no recurrence. |
| T80. Since-last reviewers report rulings still unmet | Dogfood-24, 2026-12-07 (L841) | docs | done? | 0.3.0, the `since-last` brief. |
| T81. Codex implements and corrects | Owner, 2026-12-07 (L847) | feature | done? | 0.3.0, "Codex as implementer and corrector". |
| T82. Turn off web search for the Codex reviewer | Pre-work, 2026-12-07 (L858) | feature | done? | 0.3.0, the review argv. |
| T83. Held-check property and findings-copy order | Dogfood-25, 2026-12-07 (L891) | test-strength | kill | The roadmap calls the order harmless, and a real rerun covers the check. |
| T84. Parse the reviewer's marker with a real parser | Dogfood-26, 2026-12-08 (L897) | feature | done? | 0.3.0, markdown-it. |
| T85. Status reads checks and state from one log position | Dogfood-26, 2026-12-08 (L907) | feature | done? | 0.3.0, dogfood-27's entry, with `--follow`'s scan. |
| T86. Check cleanup and follow wiring lack tests | Dogfood-26, 2026-12-08 (L910) | test-strength | kill | Q2 covers the class. |
| T87. Lint against conditionals that build Effect types | Owner, 2026-12-08 (L947) | refactor | someday | Approved but unbuilt; 246 sites to change, and no defect behind it. |
| T88. Idiom audit each release, and a pass over the skills | Owner, 2026-12-08 (L995) | refactor | kill | Open-ended work with no defect behind it. |
| T89. A re-gate scoped to the changes since the gate | Owner, 2026-12-09 (L1015) | feature | someday | Measure Q2's budget first. |
| T90. Severity exit and round budget for task review | Owner, 2026-12-10 (L1021) | feature | someday | Take it up if Q2's rules work for sessions. |
| T91. Close rules that end the loop and the back-up trap | Owner, 2026-12-09; found 12-13 (L1002, L1610) | feature | queue (joins Q2) | A session can close over an open major today. |
| T92. Cause tags, class-sweep reviews, and a readout | Owner, 2026-12-08 (L1032, L1499, L1621) | feature | kill | The reform fixes recurring classes at the root, by rule. |
| T93. One phase order for `next` and the commands | Owner, 2026-12-08 (L1059, L1501) | refactor | someday | Decision 3. |
| T94. Configurable Codex model | GitHub #1, 2026-12-08 (L1091) | feature | done? | 0.3.2, `models.codex`; close the issue. |
| T95. Managed requirements replace the Codex profile | GitHub #2, 2026-12-08; again 12-14 (L1102, L1978) | feature | queue (new item N3) | An editor ran under an unverified profile, and `Success` was recorded. |
| T96. Bundle external sources with a task | GitHub #3, 2026-12-08 (L1111) | feature | kill | One report; copying the files in worked. |
| T97. Protect `.agents` from editing agents | GitHub #4, 2026-12-08 (L1118) | feature | done? | 0.3.1, dogfood-30; close the issue. |
| T98. A logged way to install a reviewed skill | GitHub #4 and #6, 2026-12-08 (L1122) | feature | kill | `tl change` records it. |
| T99. Find the cause of the `tl check` holder deaths | GitHub #5, 2026-12-08 and 12-10 (L1130) | other | someday | Decision 6: dormant until data arrives. |
| T100. Record the holder's exit; check the Node version | GitHub #5, 2026-12-08 (L1134, L1213) | feature | queue (new item N2) | Three deaths under Node 26 disabled a gate without a reason. |
| T101. Review again after an owner's change to a passing tree | GitHub #6, 2026-12-08; model 12-13 (L1147, L1619) | feature | someday | Close lists such changes; one report. |
| T102. Pass a test file as its Go package | GitHub #8, 2026-12-09 (L1171) | feature | done? | 0.3.6, `passAs`; close the issue. |
| T103. Ambiguous pattern hint and a weak launch-file test | Dogfood-32, 2026-12-09 (L1247) | test-strength | kill | Cosmetic, and Q2 covers the class. |
| T104. An incomplete review as its own outcome | Owner, 2026-12-09 (L1257) | feature | kill | 0.3.3 and 0.3.4 already keep and use its findings. |
| T105. A refused Codex model as its own outcome | Owner, 2026-12-09 (L1264) | feature | kill | 0.3.2 prints the cause and the fix. |
| T106. `tl codex probe` | Owner, 2026-12-08; dogfood-44 (L1271, L1508) | feature | someday | Renumbered again and again and never started; accepted pins work. |
| T107. A wider command set for editors and reviewers | Dogfood-33 and Waxwing-10, 2026-12-09 (L1322, L1396, L1477, L1488) | feature | kill | Decision 2. |
| T108. Bun's `node` shim fails in the review sandbox | Dogfood-33, 2026-12-09 (L1328) | other | kill | Reviewers report it and continue; editors avoid it. |
| T109. Clean up after Ctrl-C and sweep scratch directories | Dogfood-33, 2026-12-09 (L1331, L1768) | feature | kill | Leftovers are named on stderr; no harm recorded. |
| T110. `incompleteReview` needs a readable findings block | Dogfood-33, 2026-12-09 (L1333) | feature | kill | The launch notice already covers it. |
| T111. Two task-review findings and a live scratch check | Dogfood-33, 2026-12-09 (L1335, L1346) | test-strength | kill | No recurrence. |
| T112. `next` before a session: no open line, wrong client | durable-effect and work machine, 2026-12-09 (L1338, L1339) | feature | someday | Return with decision 3, or on a second report. |
| T113. Build a git-aware tree for `tl check` | Waxwing, 2026-12-09 (L1349) | feature | kill | One target needs it, and its setup script works. |
| T114. Ship `tl watch` | Owner, 2026-12-09 (L1362) | feature | someday | `--follow` covers most of it; the work machine lacks the script. |
| T115. A timed-out check does not satisfy the gate | Waxwing-10, 2026-12-10 (L1380) | feature | done? | 0.3.5, dogfood-35. |
| T116. `AlreadyChecked` does not name `check --again` | Waxwing-10, 2026-12-10 (L1400) | docs | kill | `docs/coordinating.md` explains it. |
| T117. Two misleading messages: "Keep it" and "no usable review" | Dossier, 2026-12-11; Waxwing 12-10; Pinnule 12-12; heald 12-14 (L1402, L1492, L1579, L1677) | feature | queue (new item N4) | Three targets reported the second; decision 1 covers the first. |
| T118. Say what file `correct --findings` takes | Waxwing-10, 2026-12-10 (L1404) | docs | done? | 0.3.11 defines the file and refuses any other. |
| T119. Mutation and base-run commands, and a `tl mutant` step | Owner, 2026-12-11; heald 12-14 (L1484, L1656, L1669) | test-strength | kill | Decision 4. |
| T120. Bind a project id to one log | Audit F2, 2026-12-11 (L1534) | feature | kill | No configuration on the owner's Mac shares an id. |
| T121. Run the docs build in CI before landing | Audit F4, 2026-12-11 (L1539) | CI | done? | 0.3.10, `check.yml`. |
| T122. Leftover audit suspicions: iCloud and `.streaming` files | Audit, 2026-12-11 (L1541, L1546) | other | kill | Never observed; 0.3.9 and 0.3.10 settled the others. |
| T123. Codex home created with the wrong modes | Skills, 2026-12-11 (L1548) | other | kill | The modes came from a manual step. |
| T124. A hand edit settles the finding it fixes | Pinnule, 2026-12-12; heald 12-14 (L1568, L1636) | feature | queue (joins Q1) | Two targets had to record a fix as an overrule. |
| T125. `WrongState` names what blocks, briefly | Pinnule, 2026-12-12 (L1574) | feature | someday | `next` already names it; one report. |
| T126. A re-gate brief cites an older check | Pinnule, 2026-12-10 (L1577) | feature | kill | Reported once, on v0.3.9, and never traced or reproduced; a recurrence with its brief revives it. |
| T127. Task review by either client | Pinnule, 2026-12-10 (L1582) | feature | done? | 0.3.13, `--client`. |
| T128. A guide sentence on refunds after a back-up | Dogfood-41, 2026-12-13 (L1617) | docs | kill | Corrected in `docs/how-it-works.md` by this reform; the runtime message that still prints it is N4's. |
| T129. `tl account` credits work from an earlier session | Dogfood-40b2, 2026-12-14 (L1627) | feature | kill | The rows already read "prior work". |
| T130. Settle input handling by one strict rule early | heald, 2026-12-14 and 12-15 (L1640, L2118, L2129) | docs | kill | The reform's root-cause rule says this. |
| T131. Gate-client reviews between rounds; minor-round grants | heald, 2026-12-14; again 12-15 (L1663, L2124) | feature | kill | Rulings B2 and B3 of 2026-12-25 settle both. |
| T132. The reviewer's brief says who removes its scratch copy | heald, 2026-12-14 (L1673) | docs | kill | Reported once; harmless. |
| T133. `task review` refuses `--waive` | heald, 2026-12-14 (L1675) | feature | kill | Q3 removes the waiver ceremony. |
| T134. A blank findings file is refused at the wrong line | Dogfood-40a, 2026-12-13 (L1685) | feature | kill | It is refused either way. |
| T135. Findings refusals share one test case | Dogfood-40a, 2026-12-13 (L1689) | test-strength | kill | Q2 covers the class. |
| T136. Quadratic scan for findings blocks | Dogfood-39, 2026-12-13 (L1702) | refactor | kill | The roadmap says it has no practical cost. |
| T137. The golden brief generator hides a failed run | Dogfood-37 and 39, 2026-12-11 and 12-13 (L1707, L1737) | test-strength | kill | Used only by hand; fix it when a golden next changes. |
| T138. A weak test of a failed directory flush | Dogfood-38, 2026-12-12 (L1723) | test-strength | kill | One surviving mutant; no defect. |
| T139. Which flush Apple's SQLite issues per commit | Dogfood-38, 2026-12-12 (L1729) | other | kill | Needs root to answer; the changelog says it is unverified. |
| T140. Back-up test gap; implementer brief lists no changes | Dogfood-37, 2026-12-11 (L1744) | test-strength | kill | The second is a stated non-goal. |
| T141. Two test gaps in `next`'s parity | Dogfood-28, 2026-12-08 (L1778) | test-strength | kill | They return with decision 3. |
| T142. Old-format log fixtures and a permission test | Dogfood-27, 2026-12-08 (L1791) | test-strength | kill | Stale; a production-shaped history under Q2 can replace them. |
| T143. Blocking reads of findings copies; an unused export | Dogfood-27, 2026-12-08 (L1796) | refactor | kill | No hang recorded. |
| T144. Upgrade the Mac's global Bun | Dogfood-27, 2026-12-08 (L1805) | other | kill | This is upkeep of the machine. |
| T145. Claude reviews between rounds, on the changes only | Owner, 2026-12-06 (L1856, L1857) | feature | done? | 0.3.0, the default review schedule. |
| T146. A cheap document sweep before review | Owner, 2026-12-06 (L1855) | docs | kill | The same-commit docs rule (decision 10) replaces it. |
| T147. Turn check failures into findings without a review | Owner, 2026-12-06 (L1858) | feature | kill | No recurrence. |
| T148. Measure how many Codex rounds were mechanical | Owner, 2026-12-06 (L1860) | other | kill | The study's report (decision 9) is the place for it. |
| T149. Deny editors the client's outward tools | Probe, 2026-12-06 (L1862) | feature | done? | 0.3.0, Claude's editing profile. |
| T150. Two sessions at once on one target | Owner through heald, 2026-12-14 (L1925) | feature | someday | Wanted "eventually"; a large change to the lock and the log. |
| T151. Show which release is running | GitHub #9, 2026-12-14 (L1943) | feature | done? | 0.3.13, `tl --version`. |
| T152. `tl account` misreads two unusual lines | Dogfood-40b2, 2026-12-14 (L1958, L1972) | feature | kill | Needs a line separator in a path, or a summary that opens with `File: `. |
| T153. `tl account` indexes rejected duplicate changes | Dogfood-40b2, 2026-12-14 (L1967) | feature | kill | The owner overruled it; the account already exits 3. |
| T154. The file-system guard test misses some reads | Dogfood-40b2, 2026-12-14 (L1961, L1975) | test-strength | kill | Q2 covers the class. |
| T155. Name `--to`'s argument as a commit id | Dogfood-40b2, 2026-12-14 (L1965) | docs | done? | 0.3.12 documents `--to <commit id>`. |
| T156. Further measurement of clients by role | Owner, 2026-12-14 (L2001) | other | kill | The study ends with its report; decisions 5 and 9. |
| T157. A weak test that `--version` reads nothing | Issue 9, 2026-12-14 (L2110) | test-strength | kill | Q2 covers the class. |
| T158. Try the next task's first step before opening | heald, 2026-12-16 (L2164) | docs | someday | It found four defects once; adopt it on a second case. |
| T159. The coordinator enters its own findings | heald, 2026-12-16 (L2167) | feature | someday | One case, which cost one review. |
| T160. Rulings that record a pass do not count to the limit | heald, 2026-12-16 (L2171) | feature | kill | One session; `tl check` records passes. |

Count for this section: 160 rows, of which 89 are kill, 27 someday, 10 queue,
and 34 done?.

## Summary

Section 2 recommends 89 kills, 27 somedays, 10 queues, and 34 done?s.
Section 1 adds no further queue items; its survivors are rows of the table.

## Rulings

On 2026-12-26 the owner adopted all ten recommendations of section 1 as
written, in one sitting, knowing that decisions 2 to 4 partly reverse
his approvals of 2026-12-11. He also adopted section 2's table as
written: 89 kills, 27 somedays, 10 queue rows, and 34 done?s. In
particular:

1. The dossier is adopted; its wording fix is queued as N4.
2. The agent command-set design is killed; `denyRead` is queued as N1.
3. The shared phase table goes to Someday.
4. The mutation-testing harness is killed, the StrykerJS trial included.
5. The implementation panel is killed; its intent folds into the study's
   final report. Committing the owner's proposal file here (ac2a2e0) is
   ratified.
6. The holder-death diagnosis stays dormant; N2 is queued.
7. Pinnule's G3 and Fourth Out's V02 run on the default schedule.
8. Train 1 ships as release 0.3.17, after one full macOS suite run.
9. The study's final report is written next, naming deviations 1 to 8.
10. The AGENTS.md amendment is adopted (committed as b95daab).

N1 to N4 entered `docs/backlog.md` as Q10 to Q13, bringing the Queue to
13 of 20. The ruling was given through the coordinator's decision
interview of 2026-12-26; the owner chose the recommended option on each
of its four questions (AGENTS.md, the docket, landing with Train 1, and
running the macOS suite at once).
