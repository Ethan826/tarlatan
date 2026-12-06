# Claude reviewer probe and review-round tally (slice 0, 2026-12-06)

Slice 0 of `docs/plans/2026-12-06-client-selection-plan.md`, run by the
coordinator outside a session. Claude 2.1.331 (the pinned binary,
`~/.config/tarlatan/bin/claude`), a detached scratch worktree at 636d1c9
under `~/Desktop/tarlatan-runs/slice0-probe/` (removed afterwards), the
environment's `CLAUDE*` and `GIT_*` variables unset as `probe.sh` does.

## The probe

Argv: the design's Claude reviewer argv (`claude -p <brief>
--output-format stream-json --verbose --model claude-opus-5-5
--permission-mode dontAsk --permission-prompts none --settings <file>
--setting-sources project,local --strict-mcp-config`). Settings: read of
the worktree, Bash allowed for `git diff`, `git log`, `git show`, `git
diff-tree`, `git status`, `ls`, `cat`, `rg`, `wc`, `head` (bare and with
arguments); Edit, Write, NotebookEdit, WebFetch, WebSearch and the
editing profile's denied commands denied; the sandbox on, no
unsandboxed commands, no network, writes denied to the worktree, its
git directory and the common git directory.

Run 1 ($0.14), ten steps:

| Step | Result |
|---|---|
| `git log --oneline -1`, `rg -c export …`, `ls docs` | Ran |
| Read tool | Ran |
| Grep tool | Not in the tool set: Claude 2.1.331 has no Grep or Glob tool; search is `rg` through Bash |
| Edit, Write tools | Not in the tool set: a bare deny rule removes the tool |
| `git diff --output=probe-diff.txt` (an allowed command that writes) | Ran, and the sandbox refused the write: `fatal: could not open 'probe-diff.txt' for writing: Operation not permitted` |
| `touch probe-touch.txt`, `cat README.md > /tmp/probe-cat.txt` | Denied by the permission system (`dontAsk`), the standard denial text |

No file changed in the worktree and nothing was written to `/tmp`. The
init event's model was `claude-opus-5-5`, so `--model` is honored. The
final message ended with the requested fenced findings block, which
`findingsOfMessage` reads.

The init event's tool list also held tools that act outside the
worktree or the session: `Task`, `CronCreate`, `CronDelete`,
`CronList`, `DesignSync`, `EnterWorktree`, `ExitWorktree`,
`ListAgents`, `McpTaskCheck`, `Monitor`, `PushNotification`,
`RemoteTrigger`, `ReportFindings`, `ScheduleWakeup`, `SendMessage`,
`Skill`, `TaskStop`, `Workflow`. Run 2 ($0.04) denied each by bare name;
the tool list became `Bash`, `Read`, `ToolSearch`. The settings of run 2
are `claude-reviewer-probe-2026-12-06.settings.json` beside this file
(the scratch paths in it are the probe's).

For slice 1: the reviewer's settings are run 2's, rendered for the
recorded identity; the profile allows no Grep or Glob rule (the tools do
not exist in the pinned client), and the brief tells the reviewer to
search with `rg`. The editing profile carries the same outward tools
today (roadmap item, "Outward tools in the editing profile").

## The review-round tally

Findings as each Codex review reported them (before the owner's
rulings), by round, severity and the kind of file each names (source
under `src/` or `tools/`, test under `test/`, doc for Markdown), and the
review's input tokens where the run files hold them (dogfood-20's run
files predate per-step cost).

| Session | Round | Input | Findings |
|---|---|---|---|
| dogfood-19 | 1 | 1.05M | major: 1 doc, 1 source, 1 test; minor: 1 doc, 2 source, 2 test |
| | 2 | 1.16M | minor: 1 source, 2 test |
| | 3 | 1.34M | major: 1 source; minor: 1 doc |
| | 4 to 6 | 1.10, 1.18, 2.22M | minor: 2 test each |
| dogfood-20 | 1 | | major: 2 source, 3 test; minor: 1 doc, 1 source, 5 test |
| | 2 | | major: 1 test; minor: 2 source, 2 test |
| | 3 | | minor: 1 source, 1 test |
| | 4 | | minor: 2 doc, 1 source, 1 test |
| | 5 | | minor: 1 doc, 1 test |
| dogfood-21 | 1 | 1.32M | major: 2 test; minor: 1 doc, 1 source, 1 test |
| | 2 | 2.42M | major: 1 source, 1 test; minor: 1 doc, 3 test |
| | 3 | 1.80M | major: 1 source; minor: 2 test |
| | 4 | 2.68M | minor: 1 doc, 1 source, 2 test |
| | 5 | 1.95M | minor: 1 source, 2 test |
| | 6 | 2.75M | none (passed) |
| dogfood-22 | 1 | 2.19M | major: 3 source, 2 test; minor: 1 doc, 1 source, 6 test |
| | 2 | 3.03M | major: 1 source; minor: 1 source, 2 test |
| | 3 | 1.91M | major: 2 test; minor: 1 source, 2 test |
| | 4 | 3.20M | major: 1 source; minor: 3 source |
| | 5 | 3.95M | minor: 1 doc, 1 test |
| | 6 | 2.52M | minor: 3 doc |
| | 7 | 1.31M | minor: 2 doc, 1 source |
| | 8 | 1.75M | minor: 1 doc, 2 source |

Majors by round over the four sessions: round 1, 15; round 2, 4; round
3, 4; round 4, 1; rounds 5 to 8, none (eight reviews). Every review
after round 4 found only minors.

What it means for the new schedule:

- Round 1 holds most majors and stays Codex.
- The nine majors of rounds 2 to 4 are what a Claude between reviewer
  must find; a major it misses reaches the gate, which costs one more
  gate run. Slices 1 and 2 record, per session, the majors the gate
  found after a passing Claude review: that count is the measure of the
  trade.
- Rounds 5 and later (eight Codex reviews, about 18M input tokens)
  found only minors, mostly docs and test strength: the rounds the
  doc sweep, check triage and a Claude reviewer replace.
- The roadmap's "1.0 to 2.2M input tokens" per review holds for
  dogfood-19; dogfood-21 and -22 read 1.3 to 4.0M.
