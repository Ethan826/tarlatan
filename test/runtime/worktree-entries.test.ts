// The entry reader's adapter carries out the action it is given and
// decides nothing itself (dogfood-18a, the owner's ruling R2 on review
// mx8dflux-faovhs): told to record other, it reports a regular file of
// mode 000 as another kind, where any open would have failed; told to
// open, it reads that same file's bytes once it is readable. That it
// never opens anything else is checked by reading the adapter.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Match } from "effect"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { TextEncoder } from "node:util"
import { OpenRegularFile, RecordOther } from "../../src/domain/entry-action.ts"
import {
  OtherRead,
  readWorktreeEntryWith,
} from "../../src/runtime/worktree-entries.ts"

const actionAlways = (action: OpenRegularFile | RecordOther) => () => action

const actionFollowed = (dir: string) =>
  Effect.gen(function* () {
    const file = `${dir}/secret.txt`
    writeFileSync(file, "Hidden.\n")
    chmodSync(file, 0o000)
    expect(
      yield* readWorktreeEntryWith(actionAlways(new RecordOther()))(file),
    ).toEqual(new OtherRead())
    chmodSync(file, 0o644)
    const opened = yield* readWorktreeEntryWith(
      actionAlways(new OpenRegularFile()),
    )(file)
    const bytes = Match.value(opened).pipe(
      Match.tag("RegularRead", (read) => Array.from(read.bytes)),
      Match.orElse(() => []),
    )
    expect(bytes).toEqual(Array.from(new TextEncoder().encode("Hidden.\n")))
  })

/** Runs `use` with a fresh temporary directory, removed afterwards. */
const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-entries-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("the worktree entry reader's adapter", () => {
  it.effect("carries out the action it is given for the decoded kind", () =>
    withDirectory(actionFollowed),
  )
})
