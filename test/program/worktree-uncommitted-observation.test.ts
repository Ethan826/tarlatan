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

// The observation of what a worktree holds beyond HEAD (dogfood-18a
// rulings 1, 3 and 5), over a fake git: the tracked diff is hashed by its
// raw bytes, so two diffs one byte apart that a lenient decode would make
// equal give different digests; every command runs through the pinned
// runner, the diff against the revision the worktree check returned; and a
// clean worktree runs `status` and then `rev-parse` and nothing else. The
// FIFO case is in worktree-uncommitted-fifo.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { WorktreeClean } from "../../src/domain/task-review-events.ts"
import { readUncommittedWith } from "../../src/program/worktree-uncommitted.ts"
import {
  headCheckArgs,
  uncommittedStatusArgs,
  untrackedArgs,
} from "../../src/program/uncommitted-args.ts"
import {
  type GitInvocation,
  type StartGit,
} from "../../src/runtime/git-runners.ts"
import { pinnedGitWith } from "../../src/runtime/git-environment.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { RegularRead } from "../../src/runtime/worktree-entries.ts"
import {
  dirtyStatus,
  fakeEntries,
  fakeGit,
  headAnswer,
  ownArgs,
} from "./fake-observation.ts"
import {
  home,
  checkedHead,
  creationBase,
  identity,
  encoder,
  digestOfManifest,
} from "./worktree-uncommitted-fixtures.ts"

/**
 * The reading of a dirty worktree with no untracked file and the tracked diff
 * `diff`.
 */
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

/**
 * The invocation the pinned runner over `home` and `identity` gives for `args`,
 * recorded from a runner that runs nothing.
 */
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
