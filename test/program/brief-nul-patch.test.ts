// A patch holding a NUL is shown as a pointer (carried from dogfood-25,
// F1; dogfood-26 ruling 9). git judges a blob binary from its first 8,000
// bytes only, so a file whose NUL lies past them gets a text patch that
// is valid UTF-8, few in lines and small enough to show inline, and a
// brief holding it would be no valid process argument. Through Program
// with a real repository: a real `tl change` of such a file, then the
// review brief that follows names the patch file and holds no NUL.
// Counterexample: inlining the NUL.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ChangeRecorded } from "../../src/domain/change-events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { afterImplement, eventsWhere, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Bytes of text before the NUL: past git's 8,000-byte binary probe. */
const textBeforeNul = 8_100

/** A file of text with one NUL past git's probe, then more text. */
const lateNulText = `${"a".repeat(textBeforeNul)}\u0000tail\n`

const pointedNotInlined = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    writeFileSync(`${harness.worktree.path}/late-nul.txt`, lateNulText)
    yield* changed(harness)
    const change = yield* Effect.fromOption(
      Arr.last(yield* eventsWhere(harness, Schema.is(ChangeRecorded))),
    )
    yield* reviewed(harness, codexReviewClean)
    const brief = yield* briefOf(
      harness,
      yield* launchedAt(harness, Roles.Reviewer, 0),
    )
    expect(brief).toContain(
      `Patch in the session record: \`${change.patchFile}\``,
    )
    expect(brief).not.toContain("\u0000")
    expect(brief).not.toContain("```diff")
    expect(Option.isSome(Arr.findFirst(change.paths, isLateNul))).toBe(true)
  })

/** Whether a changed path is the file with the late NUL. */
const isLateNul = (path: { readonly path: string }) =>
  path.path === "late-nul.txt"

describe("a patch with a NUL past git's binary probe (dogfood-26)", () => {
  it.effect(
    "is a pointer in the review brief after a real tl change",
    () => withHarness({ repository: true }, pointedNotInlined),
    repositoryHarnessMillis,
  )
})
