// Dogfood-52 part 1 leaves Claude alone: with `TMPPREFIX` and the
// temporary variables planted in tarlatan's own environment, Claude's
// implement and correct, each with and without test commands, pass every
// inherited value on unchanged, so the client's whole environment is
// tarlatan's. Counterexamples: `TMPPREFIX` added, changed or removed for
// Claude; Codex's editing variables applied to Claude. Regression guard;
// holds at 5b7029b.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { correctorEdit, implementerEdit } from "./handoff-steps.ts"
import {
  editingCycle,
  type EditorScripts,
  inheriting,
  over,
  planted,
  type Seen,
} from "./editing-zsh-prefix-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { withTestCommands } from "./test-launch-fixtures.ts"

/** Claude's editing scripts; its launches need no waiver. */
const claudeScripts: EditorScripts = {
  implementer: implementerEdit,
  corrector: correctorEdit,
  waive: false,
}

/** The environment one launch saw. */
const environmentOf = (seen: Seen) => seen.env

/** Tarlatan's environment without test commands. */
const parent = { PATH: "/usr/bin", HOME: "/home/owner", ...planted }

/** Both of Claude's launches without test commands get `parent`. */
const withoutTests = (base: Harness) =>
  Effect.gen(function* () {
    const harness = over(base, inheriting(base.context, parent))
    const seen = yield* editingCycle(harness, claudeScripts)
    expect(seen.map(environmentOf)).toEqual([parent, parent])
  })

/**
 * Both of Claude's launches with test commands get tarlatan's own, with
 * the Bash timeout every launch with test commands sets (Features'
 * `testingEnvironment`), and nothing else.
 */
const withTests = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withTestCommands(base, { environment: planted })
    const inherited = harness.context.capabilities.parentEnvironment
    expect(inherited.TMPPREFIX).toBe(planted.TMPPREFIX)
    const seen = yield* editingCycle(harness, claudeScripts)
    const expected = { ...inherited, BASH_DEFAULT_TIMEOUT_MS: "600000" }
    expect(seen.map(environmentOf)).toEqual([expected, expected])
  })

describe("Claude's editing launches keep an inherited TMPPREFIX", () => {
  it.effect(
    "implement and correct without test commands",
    () => withHarness({ repository: true }, withoutTests),
    repositoryHarnessMillis,
  )
  it.effect(
    "implement and correct with test commands",
    () => withHarness({ repository: true }, withTests),
    repositoryHarnessMillis,
  )
})
