// The keeper of snapshots by ref against real disposable repositories
// (v0.2.0 design, "What is kept"; dogfood-8 owner ruling 5, review B1):
// a kept tree is a commit under the fixed identity `tarlatan
// <tarlatan@invalid>` whose parent is the base, on a ref that must not
// exist, written even in a repository whose config sets no user and sets
// `user.useConfigOnly`; an id that could form a ref name git rejects is
// refused before anything is written; removing a session's refs deletes
// every ref under its prefix and nothing else, a symbolic ref deleted
// itself and never the branch it names; keeping on a symbolic ref fails,
// creating or moving nothing it names (review F2); the listing reads
// every ref under `refs/tarlatan/` with its commit's tree, a ref that
// points at a tree or a blob with none (review F3), and a dangling
// symbolic ref, which git's own listing skips, as unresolved, removed by a
// finished close without creating the ref it names (review 2 F2); a file
// under the prefix whose name is no valid ref name is skipped, failing
// neither the listing nor the removal (review 3 F4); and in a reftable
// repository the listing is marked incomplete, the kept ref is removed,
// and a dangling symbolic ref remains (review 3 F3), even when the
// worktree's config.worktree claims the files backend, since git itself
// is asked which storage it uses. On either backend an alias of the open
// ref that sorts after it is removed although it is dangling by its turn;
// a dangling symbolic ref stored as a symbolic link is listed and removed;
// and names git accepts that hold U+2028 or U+2029 are listed and removed
// (review 3 F3 and F4 re-review). No ref is deleted through a session
// directory linked to `refs/heads` (review F3A); a symbolic ref stored as
// a symbolic link that `for-each-ref` omits is resolved by name and listed
// with its tree (review F3B); and a git that echoes `--show-ref-format`
// leaves the backend to the repository's own config (review F3C). No ref
// is deleted when the worktree's `commondir` file names another ref root
// or the refs directory itself is a symbolic link (review F4A), and a
// dangling symbolic ref is resolved as that exact ref, never expanded to a
// branch named with its whole path (review F4B). No ref is deleted when the
// `commondir` file reaches the common directory through a link and then
// `..` (review F5A) or when the session's reflog directory is a link
// (review F5D); a ref whose object is missing is unresolved and the
// listing goes on (review F5B), and is deleted with its listed id as the
// old value (dogfood-8a4 F1); a symbolic link ref to an annotated tag is
// listed with its commit's tree (review F5C); and a commit whose tree
// object is missing is listed with the tree id it records (dogfood-8a4 F2),
// as is a commit stored in ISO-8859-1 (dogfood-8a4 re-review 2 F1), a
// readable commit whose parent object is missing (dogfood-8a5 F1), and an
// ordinary commit in a repository whose log output encoding is UTF-16LE
// (dogfood-8a5 F2); malformed output of the recorded-tree command fails
// the listing and deletes nothing (dogfood-8a5 F3).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { OpId } from "../../src/domain/ids.ts"
import { isRefSafeId } from "../../src/domain/kept-snapshots.ts"
import {
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
} from "../../src/domain/kept-points.ts"
import {
  KeptRefFailed,
  KeptRefNameRefused,
} from "../../src/domain/kept-ref-errors.ts"
import { SessionId } from "../../src/domain/session.ts"
import { excludePath } from "../../src/runtime/snapshot-refs.ts"
import {
  cleanRun,
  emptyHome,
  git,
  repositoryMillis,
} from "../runtime/git-repo.ts"
import { inSupervisor, type Setting } from "./snapshot-setting.ts"
import { sessionId, keeperOf, refsUnder } from "./snapshot-keeper-fixtures.ts"

/**
 * The SHA-256 of `info/exclude` in the setting's common directory, or of
 * nothing when it is absent.
 */
const excludeSha = (setting: Setting) => {
  const path = excludePath(setting.identity.commonDir)
  return createHash("sha256")
    .update(existsSync(path) ? readFileSync(path) : new Uint8Array())
    .digest("hex")
}

/**
 * Removes the owner repository's user and sets `user.useConfigOnly`, so git can
 * invent no identity.
 */
const withoutIdentity = (owner: string) =>
  Effect.gen(function* () {
    yield* git(owner, "config", "--unset", "user.name")
    yield* git(owner, "config", "--unset", "user.email")
    yield* git(owner, "config", "user.useConfigOnly", "true")
  })

const keptWithoutConfiguredIdentity = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    yield* withoutIdentity(`${dir}/owner`)
    const baseTree = yield* git(
      setting.identity.path,
      "rev-parse",
      `${setting.base}^{tree}`,
    )
    const unnamed = yield* cleanRun(setting.identity.path, [
      "commit-tree",
      baseTree,
      "-p",
      setting.base,
      "-m",
      "x",
    ])
    expect(unnamed.exitCode).not.toBe(0)
    const kept = yield* keeperOf(setting).takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    expect(kept).toMatchObject({
      sessionId,
      point: new KeptAtOpen(),
      ref: "refs/tarlatan/s-1/open",
      excludeDigest: excludeSha(setting),
    })
    expect(kept.tree).toBe(baseTree)
    expect(
      yield* git(
        setting.identity.path,
        "log",
        "-1",
        "--format=%T %P",
        kept.ref,
      ),
    ).toBe(`${kept.tree} ${setting.base}`)
    expect(
      yield* git(
        setting.identity.path,
        "log",
        "-1",
        "--format=%an <%ae>|%cn <%ce>",
        kept.ref,
      ),
    ).toBe("tarlatan <tarlatan@invalid>|tarlatan <tarlatan@invalid>")
    expect(
      yield* git(setting.identity.path, "log", "-1", "--format=%s", kept.ref),
    ).toBe("tarlatan: session s-1, kept at open")
  })

const existingRefFails = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const request = {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-1") }),
      base: setting.base,
    }
    const first = yield* keeper.takeAndKeep(request)
    const commit = yield* git(setting.identity.path, "rev-parse", first.ref)
    const failed = yield* Effect.flip(keeper.keep(first.tree, request))
    expect(failed).toBeInstanceOf(KeptRefFailed)
    const args = Arr.takeRight(
      Schema.is(KeptRefFailed)(failed) ? failed.args : [],
      5,
    )
    expect([args[0], args[1], args[2], args[4]]).toEqual([
      "update-ref",
      "--no-deref",
      first.ref,
      "0".repeat(40),
    ])
    expect(yield* git(setting.identity.path, "rev-parse", first.ref)).toBe(
      commit,
    )
  })

const unsafeIdRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const dotted = SessionId.make("s.lock")
    const refused = yield* Effect.flip(
      keeper.takeAndKeep({
        sessionId: dotted,
        point: new KeptAtOpen(),
        base: setting.base,
      }),
    )
    expect(refused).toEqual(
      new KeptRefNameRefused({ sessionId: dotted, point: new KeptAtOpen() }),
    )
    const point = new KeptAtEnd({ opId: OpId.make("a..b") })
    const alsoRefused = yield* Effect.flip(
      keeper.takeAndKeep({ sessionId, point, base: setting.base }),
    )
    expect(alsoRefused).toEqual(new KeptRefNameRefused({ sessionId, point }))
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

const checkRefFormatAgrees = Effect.gen(function* () {
  const ids = [
    "id-1",
    "mfz3k2-1a2b3c",
    "A_b-9",
    "a..b",
    "a.lock",
    "a.",
    "x.y",
    ".hidden",
  ]
  for (const id of ids) {
    const checked = yield* cleanRun(emptyHome, [
      "check-ref-format",
      `refs/tarlatan/${id}/open`,
    ])
    if (isRefSafeId(id)) expect([id, checked.exitCode]).toEqual([id, 0])
    if (checked.exitCode !== 0)
      expect([id, isRefSafeId(id)]).toEqual([id, false])
  }
  expect(Arr.filter(ids, isRefSafeId)).toEqual([
    "id-1",
    "mfz3k2-1a2b3c",
    "A_b-9",
  ])
})

describe("the keeper of snapshots by ref", () => {
  it.effect(
    "writes the commit under the fixed identity in a repository with no " +
      "user and user.useConfigOnly",
    inSupervisor(keptWithoutConfiguredIdentity),
    repositoryMillis,
  )
  it.effect(
    "fails with KeptRefFailed when the ref exists, leaving it as it was",
    inSupervisor(existingRefFails),
    repositoryMillis,
  )
  it.effect(
    "refuses an id that could form a ref name git rejects, writing nothing",
    inSupervisor(unsafeIdRefused),
    repositoryMillis,
  )
  it.effect(
    "accepts only ids whose ref names git check-ref-format accepts",
    () => checkRefFormatAgrees,
    repositoryMillis,
  )
})
