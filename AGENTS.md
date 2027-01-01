# Tarlatan: agent instructions

Tarlatan is an assisted supervisor that drives unmodified Claude Code and
Codex clients through tranches of work on one target repository: it paces
nothing, and the owner approves each tranche.

The spec of record is `docs/how-it-works.md`, `CHANGELOG.md`, and the
decisions notes in `docs/plans/`, with `docs/backlog.md` as the plan of
record.

Landing, push, each live client
run, each release, the rest of B11 and B12 to B18 each need the owner's
authorization; scoping a slice does not authorize it.

Before any commit, `bun run check` (tsc, ESLint, the size limits,
Prettier's format check and the prose gate),
`bun run test` and `bun run docs` must pass; the docs build must also be
free of warnings, as CI's docs workflow requires. The coordinator runs
these commands on GitHub, with `tools/coordinator/ci-check.sh`, and runs
only quick checks of the changed files on the owner's Mac ("The loop" in
`docs/coordinating.md`). An agent that tarlatan launches runs the checks
that its task lists. For tarlatan itself, the task lists only quick checks
of the changed files.

Live tests L1 (Claude usage readings) and L2 (Codex usage windows) ran on
2026-11-16 and both came back positive; results and limits are in
`research/live/results-2026-11-16.md`. The L3 subset for the assisted
cycle is in `research/live/l3-subset/`; path A ran on 2026-11-22 (C4
FAIL, see its `results.md`), and the rerun under dogfood-3a's
git-directory denials passed C4 on 2026-11-24 (the plan's "L3 rerun of
the guard"). The owner ruled L03 on 2026-11-20: Claude's editing argv
passes `--setting-sources project,local`, which keeps out user settings
and hooks, and `--strict-mcp-config`, which starts no MCP server. Each
run of the subset needs its own authorization. L4 (crash and restart)
waits on B13 to B15. No live client call is authorized by this status
update.
Until the Codex windows enter the default policy, every Codex launch
needs a waiver.

Start with `docs/how-it-works.md`. The 2026-11-14 design and its decision
record are historical provenance beside the finished Ralph trial. Do not
repeat the Ralph trial.

## Releases

Targets other than tarlatan itself run a tagged release from its own
worktree (`~/Desktop/tarlatan-release/<tag>`), never this checkout.
Tarlatan follows semantic versioning; the compatibility surface, the
patch and minor rules, and the release steps are in
`docs/releasing.md`. A change
to the project log, the ledger, the target binding or the state files
needs a minor release and a migration or an explicit refusal, never a
silent misread. Record each release in `CHANGELOG.md`.

## Architecture

Use the decision-core architecture (skill `decision-core-architecture`):
pure, total Domain and Features; Format for decoding and encoding;
Runtime in Effect for processes and storage and for the clock, git and
notification; Program wires capabilities; the facade (CLI) converts input
and leaves every decision to the core. Persistent state lives in the shell and passes through the
pure functions. Production git runs through `cleanGit`, `pinnedGitWith`
and `snapshotGitWith` (`src/runtime/git.ts`,
`src/runtime/git-environment.ts`), with a private git home that tarlatan
creates and checks.

Load the skills `effect-v4` and `readable-functional-code` before writing
or reviewing code in `src/` or `test/`. Copies of them and of
`decision-core-architecture` are vendored in `.claude/skills/` (Codex reads
them through the relative link `.agents/skills`), pinned by
`.claude/skills/VENDORED.json` and its test; refresh them only as
`docs/dependency-intake.md` describes, never by editing a copy.

- TypeScript with Effect v4 (skill `effect-v4`). Exact pins and a
  committed lockfile once installation is approved.
- Inject implementations; never select behavior with a flag.
- Compose published components (statecharts, SQLite transactions, Effect
  Schedule, vendor public CLI protocols). Flag any invented algorithm.
- Holds for quota, approval, uncertain operations and failures stay
  distinct. Timers and notification timeouts never grant approval.
- No bypass permission flags for either agent client.

## Lint

`eslint.rules.js` and the `eslint.rules.*.js` modules beside it hold the
house rules; `bun run lint` runs them.

`eslint.limits.rules.js` gates rules 6 and 7 of `readable-functional-code`
(`bun run limits`, part of `bun run check`, inline configuration off): at
most 250 lines per module and 80 columns in `src/`, `test/` and the
tooling, and in `src/`, per top-level declaration, 30 lines, decision
depth 3, 8 branches and 8 local bindings. `bun run format` (Prettier,
`.prettierrc.json`) lays code out to 80 columns; comments and strings it
leaves wide are rewrapped by hand without changing a word. A class header
Prettier cannot break gets a module-private factory above it,
`const xClass = Schema.TaggedClass<X>()`, then
`export class X extends xClass("X", { ... }) {}`.
`lint-fixtures/` contains must-fail files that `test/lint/fixtures.test.ts`
checks; a new rule group needs a fixture there. No lint-disable comments.

The shared source of these rules is the owner's skills repository
(github.com/Ethan826/skills): the reference config and its check live in
`skills/effect-v4/lint/` and `checks/effect-v4-lint/`, the closed-vocabulary
rule in `decision-core-architecture` and `effect-v4`, and the onion
generator in `decision-core-architecture/diagram/`. This project's config
predates the reference and differs in two places: Format may not import
Features here (stricter than the skill), and some rule messages differ.
When this project adds a rule that forecloses a recurring class of mistake,
lift it into the owning skill with its check in the same piece of work
(skill `gate-integrity`, "Lift the rule into its skill").

### Closed vocabularies

A closed vocabulary (clients, roles, windows, observation sources, commit
refusal reasons) with a schema is defined once as a `Schema.Enum` in Domain
(`Client`, `Role`, `Window`, ...). Existing plural exports such as
`Clients` alias the schema's `enums`. Struct keys and defaults refer to
those members, and no other file retypes the strings. A tag that
only one Format decoder knows lives in a constant at the top of that
decoder. The rules in `eslint.rules.js` enforce this, with their lists in
`eslint.rules.vocabularies.js`: `Schema.Literals` and
`Schema.Literal` in `src/` may not take inline literals,
`Schema.Literals` may not take `Record.values`, and no name in
`closedNames` may appear as a string literal outside the modules in
`canonicalModules`. The list has 53 names from thirteen constants in eight
modules: `Clients` and `Roles` (`src/domain/clients.ts`, `roles.ts`),
`WorktreeConditions` (`src/domain/worktree.ts`), `TreeEntryTypes`,
`FileKinds`, `AttributeSources` and `AttributeRefusalReasons`
(`src/domain/attributes.ts`), `CloseKinds` and `Attestations`
(`src/domain/session.ts`), `TestOutcomes` and `TestRefusalReasons`
(`src/domain/test-runs.ts`), `ReviewScopes`
(`src/domain/review-scope.ts`), and `PolicySources`
(`src/domain/policy-sources.ts`). A new vocabulary adds its names to
`closedNames` and its module to `canonicalModules`. It also adds one line
per name to `lint-fixtures/src/features/bare-names.ts`, where
`test/lint/fixtures.test.ts` checks each name on its own line. A value
that would also be an ordinary word elsewhere, such as a git object type,
gets a distinctive Domain name. The outside token stays a constant in its
decoder.

## Dependency watch

`effect/workflow` and `effect/cluster` are `@stability unstable`. The
owner's ruling on design revision 4 (2026-11-15) keeps tarlatan's
hand-built log and recovery on SQLite instead of building on them; the
tripwire stays so the question can be reopened. `test/docs/stability-watch.test.ts`
fails when the installed effect's stability tags, module list or version
differ from `docs/stability-watch.json`. When it fails, update the JSON and
the entry in `docs/dependency-intake.md`, and tell the owner.

## Provenance

Ralph (MIT) was studied and none of it was copied. Write adapters independently and
record conceptual provenance. Waxwing is not a dependency or submodule.

## Prior art

The first fit assessment (2026-11-14) recorded no search method and
missed tools that already existed. The 2026-11-23 re-sweep
(`docs/plans/2026-11-23-prior-art-sweep.md`) logged every hit with how it
was found and read the closest tools from source; none meets tarlatan's
roles, pacing and approval requirements together.
`docs/plans/2026-11-23-prior-art-lessons.md` maps what those tools do well
to tarlatan's parts.

- Before designing or planning a component (a design revision, a slice,
  a proposal), read the lessons note's rows for that area and cite the
  ones that apply, or say that none does.
- Before a decision that rests on "nothing else does this", search
  again with the sweep's written method for what has appeared since its
  date, and record the new hits beside it. The field adds tools daily.
- A dependency or a borrowed rule from these tools goes through
  `docs/dependency-intake.md`; their defaults (bypass flags,
  auto-continue, auto-merge, approval by a model) are the questions to
  ask of it.

## Documentation

Every exported declaration in `src/` has a TSDoc comment (`/** ... */`)
that says what it is or does, its units and edge cases where they matter,
and the design rule it implements. So does substantial private code: a
helper with a rule in it, though a one-line adapter needs none. File-level
`//` comments do not count. `test/docs/tsdoc.test.ts` fails on an exported
declaration without TSDoc; private code rests on review.

A slice that changes behavior updates the documents that make claims
about it (`docs/how-it-works.md`, `docs/coordinating.md`, and `README.md`)
in the same slice, and reviewers check this.

## Writing

American spelling. Run the humanizer skill on README prose. `bun run prose`
(part of `bun run check`) runs the tell linter in `tools/prose/` over every
Markdown file outside `docs/plans/`, and a blocking finding fails the check;
fix the wording rather than adding a keep entry.

<!-- agent-baseline:start v6 -->
## Agent baseline

These rules hold in every session and every subagent. They live here
because skills load only when they trigger, and this file is always read.
The agent-baseline skill installs this block from its source file, so
change that file and reinstall.

- Own every failure you see: name it in your report, then fix it or file
  it. "Already broken" exempts nothing, and a check that fails and then
  passes on a rerun has still failed. Fix every instance of a pattern,
  including the ones nobody pointed at. Writing a limitation down instead
  of fixing it keeps the failure. Treat each check as a floor: never
  loosen a tolerance, weaken an assertion, or delete a test to get green
  (root-cause-debugging).
- When a check, a review, or the user finds a defect, or you find your own
  mistake, ask at once what let it through: which rule, skill, or gate
  should have caught it, and why it did not. Say so in your report, say
  where else it occurs, and fix that cause as well as the instance: name
  the test, script, or gate that now stops it. A promise, a note, or firmer
  wording for a rule that was already broken is not a fix. If the change
  needs approval, propose it in the report and ask
  (root-cause-debugging).
- When you find that you made a mistake, broke a rule, or reported
  something wrongly, in this session or in a step that your log records,
  you must open the retrospective skill before you commit. Where the skill
  is not installed, tell your human partner what you did and wait for
  their answer before you commit (retrospective).
- Never use an escape hatch: no lint-disable or type-checker suppression
  comments, no casts or non-null assertions to silence the compiler, no
  skipped or focused tests, no new allowlist entries, and no edits to
  checks or configs to get green. Overriding a rule on your own judgment
  is worse than a mistake, however good the reason. If a rule blocks you,
  stop and report the line and the rule.
- In coding practice, take the stricter option without asking. Product
  decisions, such as a threshold, a default, or behavior a user would
  notice, go to the human.
- Run the command that proves a claim before you make the claim
  (verify-before-claiming).
- You must run the humanized-prose-review skill on any prose that other
  people will read (a README, documentation, release notes, a pull request
  description) before you show it, commit it, or paste it into a task. Put
  the summary line of its linter beside the text. Prose with no summary line
  has not been reviewed. Running the examples on a page checks its facts,
  and says nothing about whether a reader can follow it. For a commit
  message, you must run the linter, with `--plain`. Where the skill is not
  installed, say that the prose is unreviewed.
- Stage explicit paths, never a directory. Leave the user's untracked
  files alone; they are the user's work in progress.
- Never push, publish, or file anything remotely without an explicit OK
  for that action. One OK covers one action. If CI or deploys are
  billed, batch commits and wait to be asked (landing-a-branch).
- If a tool call is denied, stop and quote the denial. Never reach the
  same effect another way, since that defeats the policy behind the
  denial. A message that only asks you to reshape a command
  is not a denial; follow it.
- Brief every subagent as if it sees only this file and its brief. Some
  harnesses pass memory or the conversation to a subagent and some do
  not, so never rely on either. Put the rules a subagent needs in this
  file or in its brief (dispatching-agents).
- Before expensive agent work, state the cost, and wait for a yes when
  the cost is large; the human pays for it. Answer status questions
  cheaply.
- Count a finding as captured only once it has a durable record, such as
  an issue. A chat message or an agent report does not count
  (decisions-as-issues).
- Use no emoji anywhere. Write words such as PASS and FAIL instead.
<!-- agent-baseline:end -->
