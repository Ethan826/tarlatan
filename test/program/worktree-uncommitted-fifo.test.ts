// An untracked FIFO is recorded as other by the production reader, from its
// `lstat` mode (the owner's ruling R2 on review mx8dflux-faovhs). That it is
// never opened is the exhaustive test of `entryActionOf`; the ENXIO probe
// here is a smoke check that cannot see an open and close.
// Split from worktree-uncommitted.test.ts; its full header is in
// worktree-uncommitted-observation.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { constants, lstatSync, mkdtempSync, openSync, rmSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { readUncommittedWith } from "../../src/program/worktree-uncommitted.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { RecordOther } from "../../src/domain/entry-action.ts"
import { entryActionOf } from "../../src/features/entry-action.ts"
import { readWorktreeEntry } from "../../src/program/worktree-entries.ts"
import { entryKindOf } from "../../src/runtime/entry-kind.ts"
import { dirtyStatus, fakeGit, headAnswer } from "./fake-observation.ts"
import {
  home,
  checkedHead,
  identity,
  digestOfManifest,
} from "./worktree-uncommitted-fixtures.ts"

/**
 * Whether a writer opened on `fifo` without blocking finds no reader. A
 * smoke check only: it runs after the reader has returned, so it cannot
 * catch a reader that opened the FIFO and closed it again. That the
 * production reader never opens one rests on `entryActionOf`'s exhaustive
 * test (test/features/entry-action.test.ts), on `entryKindOf`'s
 * (test/runtime/entry-kind.test.ts) and on reading the adapter.
 */
const noReader = (fifo: string) => {
  const opened = Effect.try({
    try: () => openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK),
    catch: (cause) => cause,
  })
  return Effect.match(opened, {
    onFailure: (cause) => String(cause).includes("ENXIO"),
    onSuccess: () => false,
  })
}

const fifoRecordedOther = (dir: string) =>
  Effect.gen(function* () {
    const fifo = `${dir}/fifo`
    expect(
      spawnSync("/usr/bin/mkfifo", [fifo], { encoding: "utf8" }).status,
    ).toBe(0)
    expect(entryActionOf(entryKindOf(lstatSync(fifo).mode))).toEqual(
      new RecordOther(),
    )
    const git = fakeGit({
      status: dirtyStatus,
      diff: new Uint8Array(),
      untracked: "fifo\u0000",
      head: () => headAnswer(checkedHead),
    })
    const reading = yield* readUncommittedWith(
      git.start,
      git.startBytes,
      readWorktreeEntry,
    )(home)({ ...identity, path: dir }, checkedHead)
    expect(yield* noReader(fifo)).toBe(true)
    expect(reading).toEqual(
      digestOfManifest(
        `{"diffSha256":"${sha256Of(new Uint8Array())}",` +
          `"untracked":[["fifo","other"]]}`,
      ),
    )
  })

/** Runs `use` with a fresh temporary directory, removed afterwards. */
const withDirectory = <A, E>(use: (dir: string) => Effect.Effect<A, E>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => mkdtempSync(`${tmpdir()}/tarlatan-fifo-`)),
    use,
    (dir) =>
      Effect.sync(() => {
        rmSync(dir, { recursive: true, force: true })
      }),
  )

describe("an untracked FIFO", () => {
  it.effect(
    "is recorded as other by the production reader, its lstat mode " +
      "deciding other",
    () => withDirectory(fifoRecordedOther),
  )
})
