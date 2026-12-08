Dogfood-30 needs task edits before dispatch. The shared list reaches the end-of-step check and the ignored-entry reader, but a one-line addition would leave Claude’s nested Edit rule and the Codex brief incomplete.

## 1. Can the implementer carry it out?

**F1. The implementation and automated test inputs are in the worktree.** Restore the prerequisites from dogfood-29 ruling 8. The coordinator must provide Bun 1.4.5, installed dependencies, Python 3 on `PATH`, readable Git metadata, and writable edit and build paths, including `site/api`. Explicitly allow Git invoked internally by `bun run check`, which runs `git ls-files` for the prose gate. The coordinator owns the full suite, base run, mutation runs, and live Codex run. The earlier E2 script is an out-of-tree coordinator input. If the root `README.md` needs edits, dogfood-29 also assigns the non-vendored humanizer pass to the coordinator. [Dogfood-29 prerequisites](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-29-task.md:188) · [Prose gate](/Users/ethan/Desktop/tarlatan-wt/dogfood/tools/prose/check.sh:14) · [E2 record](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-editing-probe-2026-12-07.md:59)

## 2. Is the task faithful to the cited documents?

- **F2. Name both production changes beyond the list.** Claude’s rule builder recognizes only `.claude` and `.codex` as directories. With the list change alone, it would render a file-shaped Edit rule for `.agents` and omit the descendant glob. The Codex denial text spells out the names despite its TSDoc saying they come from `protectedNames`. Require both renderers to derive their behavior from the canonical definition. The denial text in question belongs to Codex’s implement and correct briefs. [Claude rule builder](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-settings-rules.ts:20) · [Directory classifier](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-settings-rules.ts:51) · [Denials text](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/denials.ts:74) · [Brief selection](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/editor-texts.ts:34)
- **F3. State the protection each layer delivers.** Claude’s Bash deny covers the top level, and its Edit rule covers directory contents at depth. Codex emits canonical top-level entries and exact entries for names found in its start tree. D2 handles newly created nested paths, and the program substitutes `ProtectedPathChanged` only for a successful editing verdict with a kept end snapshot and readable comparison. The Codex skills quotation belongs to D2, under “Protected names at any depth.” Update the active design’s old list and count and the Format README’s count. [Claude profile](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/README.md:170) · [Codex design profile](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:184) · [D2 and case handling](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:318) · [Attempt verdict](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt-end.ts:112)
- **F4. Specify the live fixture and evidence.** Put `sub/.agents` in the start tree before rendering the profile. Otherwise the nested denial is outside what this profile promises. Record the binary version and compare against its earlier E2 results. Describe the authorized run as an E2 regression under strict config. The design’s E1 also checks the tool list and async call on both final argvs and is part of accepting a new pin. [Start-tree listing](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/start-tree.ts:1) · [Prior E2 baseline](/Users/ethan/Desktop/tarlatan-wt/dogfood/research/live/codex-0.174-vetting-2026-12-08.md:16) · [E1 and E2 definitions](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-07-codex-editing-design.md:546)

## 3. Do the counterexamples distinguish the facts?

| Fact | Review |
|---|---|
| **F5. Name and component matching** | The near misses and case variants separate prefix and case-sensitive matching. Apply `isProtectedName` to bare names and expect false for slash-containing strings. Apply `hasProtectedComponent` to paths, including a mixed-case nested component. The case-insensitive predicates cannot distinguish the wrong-case list mutation by themselves. Assert the canonical spelling and position independently. [Matcher contracts](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/domain/protected-names.ts:16) |
| **F2. Claude settings** | Assert both ordered entries independently. In particular, the nested Edit rule must end in `/**`. A file-shaped Edit rule can mention `.agents` and still allow writes to descendants. [Rule shapes](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-settings-rules.ts:20) |
| **F6. Codex profile** | Assert the exact top-level key and position with `.agents` absent from the start tree. Separately supply a mixed-case nested entry and a near miss. That catches a renderer that only adds the top-level entry or matches nested names case-sensitively. [Profile rendering](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/codex-editing-config.ts:135) · [Nested predicate](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/codex-editing-config.ts:166) |
| **F6. End-of-step** | The unchanged-link control catches rejection on presence. Retarget a real link between destinations with identical contents to catch a check that follows links. Also test link-to-file replacement and distinguish a top-level `.agents` link from the repository-shaped `.agents/skills` link. Expect the changed leaf paths when a directory is deleted. Exercise both editors and both editing roles. [Committed link shape](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/docs/vendored-skills.test.ts:61) · [Tree diff](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/path-changes.ts:1) · [Existing attempt tests](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/protected-path-check.test.ts:67) |
| **F6. Ignored entries** | Use the real listing with a nested mixed-case positive and an ignored near miss. One positive also passes with an unfiltered listing. Add an ignored-file edit that reaches `ProtectedPathChanged` to prove the listing feeds the attempt verdict. [Pathspecs](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/runtime/ignored-entries.ts:20) · [Before/after comparison](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/program/attempt-end.ts:170) |
| **F6. Brief denials** | Exact spelling and order catch omissions and misordering. A hand-written copy of the *new* list still passes on normal inputs. Require the canonical-list mutation to fail the brief-specific assertion when the brief stops following the list. [Current golden and presence checks](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/codex-brief-texts.test.ts:27) |
| **F7. Regression guard** | Treat assertion preservation as a diff review plus a full-suite check. Near misses and the unchanged link are base-pass guards. Run the new files against the base with the old goldens intact so expected golden failures do not mask the new assertions. [Base-run rule](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-12-08-dogfood-30-task.md:72) |

## 4. What else will break?

**F7. Ruling 6 must expressly permit the empty-tree count update.** The Codex golden expects nine `read` entries, including `:root`. It will need ten and an updated test title. The Claude review settings golden also changes because it reuses the editing sandbox. Name that golden, the Claude check and test-command goldens, the v0.2.1 launch golden, and both places in the production fixture. These are source-derived failures. I did not run the gates in the read-only review. [Codex count](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/codex-editing-config.test.ts:99) · [Review sandbox](/Users/ethan/Desktop/tarlatan-wt/dogfood/src/format/claude-review-settings.ts:87) · [Review golden](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/claude-review-settings.test.ts:60) · [Checks golden](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/claude-settings-checks.test.ts:56) · [Test-command golden](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/format/claude-test-settings-fixtures.ts:128) · [Launch golden](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/v021-launch-goldens.ts:139) · [Production fixture](/Users/ethan/Desktop/tarlatan-wt/dogfood/test/program/production-profile-fixtures.ts:80)

## 5. What needs the owner’s decision?

No new owner decision is needed to dispatch the task once the text reflects the existing containment design. The execution record already authorizes the one live run. A failed probe would need an owner decision if the proposed resolution changes the containment design or release scope. Git reported unwritable `/tmp/xcrun_db-*` cache files during `git status`, and the command still reported a clean worktree. [Live authorization](/Users/ethan/Desktop/tarlatan-wt/dogfood/docs/plans/2026-11-19-assisted-cycle-plan.md:4041) · [Owner authorization requirements](/Users/ethan/Desktop/tarlatan-wt/dogfood/AGENTS.md:29)

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-30-task.md",
    "summary": "Restore the Python and Git metadata prerequisites and explicitly allow Git invoked by the check script. Identify the earlier E2 script as a coordinator input."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/format/claude-settings-rules.ts",
    "summary": "The list addition alone leaves Claude with a file-shaped nested Edit rule and leaves the hard-coded Codex denial text stale. Require both renderers and test the descendant glob independently."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-30-task.md",
    "summary": "Distinguish the launch profiles' preventive scope from D2's case-insensitive post-attempt check, including the successful-verdict and readable-comparison preconditions. Correct the design citation and active documentation."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-30-task.md",
    "summary": "Seed the nested protected directory in the live start tree, identify the matching E2 baseline, and distinguish the authorized strict-config E2 regression from E1 pin acceptance."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-30-task.md",
    "summary": "The test row incorrectly expects the component predicate to accept paths. Test the two APIs on their own inputs and assert canonical spelling and position independently of case-folded matching."
  },
  {
    "id": "F6",
    "severity": "major",
    "file": "docs/plans/2026-12-08-dogfood-30-task.md",
    "summary": "Strengthen the profile, attempt, ignored-entry and brief tests with mixed-case nesting, real symlink retargeting, an ignored-path negative and combined outcome check, and a mutation that detects a copied updated list."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "test/format/codex-editing-config.test.ts",
    "summary": "Expressly permit updating the exact read-entry count, name the inherited Claude review golden and affected fixtures, and keep updated goldens out of the base run for the new tests."
  }
]
```