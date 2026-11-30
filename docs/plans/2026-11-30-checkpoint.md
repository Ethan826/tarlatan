# Checkpoint (2026-11-30)

Start here in a new session, after AGENTS.md. The execution record with
every ruling is `docs/plans/2026-11-19-assisted-cycle-plan.md` (read its
tail). The roadmap, with the version map, is
`docs/plans/2026-11-24-robustness-roadmap.md` ("Version map (proposed
2026-11-29)" and "Feedback from the targets").

## Where things stand

- v0.2.0 is released: `main` = the tag `v0.2.0` (pushed), Linux CI and
  the docs deploy green, release worktree
  `~/Desktop/tarlatan-release/v0.2.0` with `node_modules`. It holds
  findings in the log, `ruling add`, `overrule`, re-review, `rounds
  grant`, `session close --unconverged`, snapshots kept by ref, the
  restore, the session line, `retry`, `back-up`, and the controlled
  reviewer environment (its own `HOME`, `CODEX_HOME` and login under
  `<stateDir>/codex-home`, `gpt-6.2-sol` at `medium`, no user
  configuration, rollouts recorded). The CHANGELOG has the upgrade
  steps.
- tarlatan.org is live (GitHub Pages from `web/` and the TypeDoc in
  `site/api/`; DNS at Porkbun, set through its API with the keys in the
  gitignored `.env`). The license is MIT. The project is public and in
  pre-release.
- The reviewer is signed in for tarlatan's own state directory
  (`~/Desktop/tarlatan-state`). Waxwing and durable-effect were told
  about v0.2.0 on 2026-11-30 by message (the sessions named
  "waxwing-ff" and "Continuing previous work"); each switches its
  wrapper (`~/.config/tarlatan/tl-waxwing`, `tl-durable`) to the v0.2.0
  release worktree between sessions and prompts the owner for that
  target's reviewer login at its stopping point.
- Supervisor worktree `~/Desktop/tarlatan-wt/dogfood` at `main`, clean,
  `NoSession`, `node_modules` present. Vendored skills in
  `.claude/skills/`, reached by Codex through `.agents/skills`.
- `~/.claude/settings.json`: every `cc-status` hook has `"timeout": 3`.

## Standing authorizations (owner)

- After the owner approves a task and its rulings: session open, waived
  implement, the owner's check (`~/.config/tarlatan/check.sh`, run by
  the coordinator), and waived review and correct rounds to a review
  with no findings, every launch's output in files. Stop for product
  decisions, before `session close --finished`, and before landing or
  pushing.
- When corrections run out with only minor findings: `rounds grant 1`
  without asking, at most twice a session; beyond that, or with any
  major finding, ask. A launch lost to a client's usage limit: retry
  now exists (v0.2.0), so `retry` instead of a new session.
- The coordinator records its own rulings with `tl ruling add` and may
  overrule a finding with a ruling, telling the owner, who may reverse
  it.
- Git experiments only with `git -C <absolute scratch path>`. Chain
  every commit to the gates' exit codes (`&&`), never to a `grep` of
  their output.

## Next: v0.3.0, first tranche

The owner ruled (2026-11-29) that agent-run tests come soon, in v0.3.0,
with their own sandbox design. The next tranche is that design, not
code: a design note (`docs/plans/<date>-agent-run-tests-design.md`) for
letting the implementer and the corrector run named test files inside
their sandbox. It must settle, with the owner: which commands the
editing profile may run (`bun run test <files>`, `bun run check`,
`bun run docs`), how the Claude settings file's allowlist and the
sandbox's write and network rules change, what the tests may touch
(temporary directories, real git in disposable repositories, child
processes), how a hanging test is bounded, how results reach the
handoff and the reviewer, and the threat model (an agent running
arbitrary code through a test file). Read the prior-art lessons note's
rows for this area first (AGENTS.md "Prior art"). Then the
design-brainstorming, adversarial review and implementation-planning
skills, and dogfood cycles on the plan.

The rest of v0.3.0 (the version map): the delegation event with the
acting principal recorded, owner acts gated on a TTY, a machine output
mode with `await`, `tl next`, a `tl check` step with results attached,
a logged owner or coordinator change, per-step cost in `status`. A
v0.2.1 patch for the `ps -A` stall (list only tarlatan's process
groups) may come first if a target hits it.

## Open items for the owner

- The reviewer's tool list includes Codex's agent tools (`spawn_agent`,
  `send_message` and others); whether to disable them
  (`research/live/codex-discovery-2026-11-29.md`).
- AGENTS.md's opening still says "small personal supervisor". The
  website agent proposed: "Tarlatan is a supervisor for coding agents,
  in pre-release. It drives unmodified Claude Code and Codex clients
  through tranches of work on one target repository: Claude implements,
  Codex reviews, Claude corrects, and the owner approves before the next
  tranche. It paces launches against the owner's subscription windows,
  renews context with every step, and keeps durable checkpoints. Its
  website, https://tarlatan.org, is built from `web/` by `bun run
  docs`, beside the API reference in `site/api/`."
- The `tl-coordinator` skill draft in `~/Desktop/skills/skills/tl-coordinator/`,
  uncommitted, for the owner's review.
