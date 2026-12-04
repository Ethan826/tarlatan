// The observation of what a worktree holds beyond HEAD (dogfood-18a
// rulings 1, 3 and 5), over a fake git: the tracked diff is hashed by its
// raw bytes, so two diffs one byte apart that a lenient decode would make
// equal give different digests; every command runs through the pinned
// runner, the diff against the revision the worktree check returned; a
// clean worktree runs `status` and then `rev-parse` and nothing else; and
// a FIFO the listing names is recorded as `other` by the production
// reader. That it is never opened is the exhaustive test of
// `entryActionOf` (the owner's ruling R2 on review mx8dflux-faovhs); the
// ENXIO probe here is a smoke check that cannot see an open and close.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { constants, lstatSync, mkdtempSync, openSync, rmSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { TextEncoder } from "node:util"
import { Revision } from "../../src/domain/ids.ts"
import {
  WorktreeClean,
  WorktreeUncommitted,
} from "../../src/domain/task-review-events.ts"
import { Sha256 } from "../../src/domain/session.ts"
import {
  headCheckArgs,
  readUncommittedWith,
  uncommittedStatusArgs,
  untrackedArgs,
} from "../../src/program/worktree-uncommitted.ts"
import {
  type GitInvocation,
  pinnedGitWith,
  type StartGit,
} from "../../src/runtime/git.ts"
import { sha256Of } from "../../src/runtime/state-files.ts"
import { RecordOther } from "../../src/domain/entry-action.ts"
import { entryActionOf } from "../../src/features/entry-action.ts"
import { readWorktreeEntry } from "../../src/program/worktree-entries.ts"
import { entryKindOf } from "../../src/runtime/entry-kind.ts"
import { RegularRead } from "../../src/runtime/worktree-entries.ts"
import {
  dirtyStatus,
  fakeEntries,
  fakeGit,
  headAnswer,
  ownArgs,
} from "./fake-observation.ts"

const home = "/tmp/empty-git-home"
const checkedHead = Revision.make("c".repeat(40))
const creationBase = Revision.make("b".repeat(40))
const identity = {
  path: "/work/tree",
  gitDir: "/repo/.git/worktrees/tree",
  commonDir: "/repo/.git",
  base: creationBase,
}

const encoder = new TextEncoder()

/** The digest a dirty worktree records for the manifest text `manifest`. */
const digestOfManifest = (manifest: string) =>
  new WorktreeUncommitted({
    changesSha256: Sha256.make(sha256Of(encoder.encode(manifest))),
  })

/** The reading of a dirty worktree with no untracked file and the tracked diff `diff`. */
const readingWithDiff = (diff: Uint8Array) => {
  const git = fakeGit({
    status: dirtyStatus,
    diff,
    untracked: "",
    head: () => headAnswer(checkedHead),
  })
  return readUncommittedWith(
    git.start,
    git.startBytes,
    fakeEntries({}).readEntry,
  )(home)(identity, checkedHead)
}

const rawDiffHashed = Effect.gen(function* () {
  const withFe = Uint8Array.from([0x2b, 0xfe, 0x0a])
  const withFf = Uint8Array.from([0x2b, 0xff, 0x0a])
  const fe = yield* readingWithDiff(withFe)
  const ff = yield* readingWithDiff(withFf)
  expect(fe).not.toEqual(ff)
  expect(fe).toEqual(
    digestOfManifest(`{"diffSha256":"${sha256Of(withFe)}","untracked":[]}`),
  )
  expect(ff).toEqual(
    digestOfManifest(`{"diffSha256":"${sha256Of(withFf)}","untracked":[]}`),
  )
})

/** The invocation the pinned runner over `home` and `identity` gives for `args`, recorded from a runner that runs nothing. */
const pinnedInvocation = (args: ReadonlyArray<string>) => {
  const seen: Array<GitInvocation> = []
  const recording: StartGit = (invocation) =>
    Effect.sync(() => {
      seen.push(invocation)
      return { exitCode: 0, stdout: "", stderr: "" }
    })
  return Effect.map(
    pinnedGitWith(recording)(home)(identity)(identity.path, args),
    () => seen[0],
  )
}

/**
 * The tracked diff's arguments against the checked revision, written out
 * here rather than built with production's `trackedDiffArgs`, so a change
 * to them, such as a dropped `--no-ext-diff`, fails this test (dogfood-18
 * ruling 9, a follow-up of dogfood-18a's review 6).
 */
const expectedDiffArgs = [
  "--no-optional-locks",
  "diff",
  "--binary",
  "--no-renames",
  "--no-ext-diff",
  "--no-textconv",
  "--no-color",
  checkedHead,
  "--",
]

const pinnedCommands = Effect.gen(function* () {
  const git = fakeGit({
    status: dirtyStatus,
    diff: new Uint8Array(),
    untracked: "notes.txt\u0000",
    head: () => headAnswer(checkedHead),
  })
  const entries = fakeEntries({
    "notes.txt": new RegularRead({
      bytes: encoder.encode("One.\n"),
      executable: false,
    }),
  })
  yield* readUncommittedWith(
    git.start,
    git.startBytes,
    entries.readEntry,
  )(home)(identity, checkedHead)
  const commands = [
    uncommittedStatusArgs,
    expectedDiffArgs,
    untrackedArgs,
    headCheckArgs,
  ]
  expect(git.invocations).toEqual(
    yield* Effect.forEach(commands, pinnedInvocation),
  )
  const diff = ownArgs(git.invocations[1] ?? { cwd: "", args: [], env: {} })
  expect(diff).toContain(checkedHead)
  expect(diff).not.toContain(creationBase)
  expect(diff).not.toContain("HEAD")
  expect(ownArgs(git.invocations[3] ?? { cwd: "", args: [], env: {} })).toEqual(
    ["rev-parse", "--verify", "HEAD"],
  )
})

const cleanTrace = Effect.gen(function* () {
  const git = fakeGit({
    status: "",
    diff: new Uint8Array(),
    untracked: "",
    head: () => headAnswer(checkedHead),
  })
  const reading = yield* readUncommittedWith(
    git.start,
    git.startBytes,
    fakeEntries({}).readEntry,
  )(home)(identity, checkedHead)
  expect(reading).toEqual(new WorktreeClean())
  expect(git.invocations.map(ownArgs)).toEqual([
    uncommittedStatusArgs,
    headCheckArgs,
  ])
})

describe("the observation of a worktree's uncommitted changes", () => {
  it.effect(
    "hashes the tracked diff by its bytes, so 0xFE and 0xFF differ",
    () => rawDiffHashed,
  )
  it.effect(
    "runs each command pinned, the diff against the checked revision",
    () => pinnedCommands,
  )
  it.effect(
    "runs status and then rev-parse on a clean worktree, and nothing else",
    () => cleanTrace,
  )
})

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
        `{"diffSha256":"${sha256Of(new Uint8Array())}","untracked":[["fifo","other"]]}`,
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
    "is recorded as other by the production reader, its lstat mode deciding other",
    () => withDirectory(fifoRecordedOther),
  )
})
