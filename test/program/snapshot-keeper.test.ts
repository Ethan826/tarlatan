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
import { Array as Arr, Effect, Exit, Option, Ref, Schema, String } from "effect"
import { Hex } from "effect/encoding"
import { createHash } from "node:crypto"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { noAttributeAllowance } from "../../src/domain/attributes.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import {
  isRefSafeId,
  KeptAtEnd,
  KeptAtOpen,
  KeptAtStart,
  type KeptRefEntry,
  KeptRefFailed,
  type KeptRefListing,
  KeptRefNameRefused,
  ListedRef,
  UnresolvedRef,
} from "../../src/domain/kept-snapshots.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  listKeptRefsWith,
  snapshotKeeperWith,
} from "../../src/program/snapshot-keeper.ts"
import { startGit, type StartGit } from "../../src/runtime/git.ts"
import { excludePath } from "../../src/runtime/snapshot-refs.ts"
import {
  cleanRun,
  emptyHome,
  git,
  repositoryMillis,
  withRepo,
} from "../runtime/git-repo.ts"
import {
  inSupervisor,
  reftableSetting,
  reftableWithFilesWorktreeConfig,
  type Setting,
} from "./snapshot-setting.ts"

const sessionId = SessionId.make("s-1")

/** The number of hex digits in a SHA-1 object id. */
const objectIdLength = 40

/** The keeper over the real process call for the setting's worktree. */
const keeperOf = (setting: Setting) =>
  snapshotKeeperWith(startGit, noAttributeAllowance)(emptyHome, setting.state)(
    setting.identity,
  )

/** A complete listing of `entries`, as the files backend gives (review 3 F3). */
const complete = (entries: ReadonlyArray<KeptRefEntry>): KeptRefListing => ({
  entries,
  incomplete: Option.none(),
})

/** The refs under `prefix`, one name per element. */
const refsUnder = (setting: Setting, prefix: string) =>
  Effect.map(
    git(setting.identity.path, "for-each-ref", "--format=%(refname)", prefix),
    (text) => Arr.filter(String.split(text, "\n"), String.isNonEmpty),
  )

/** The SHA-256 of `info/exclude` in the setting's common directory, or of nothing when it is absent. */
const excludeSha = (setting: Setting) => {
  const path = excludePath(setting.identity.commonDir)
  return createHash("sha256")
    .update(existsSync(path) ? readFileSync(path) : new Uint8Array())
    .digest("hex")
}

/** Removes the owner repository's user and sets `user.useConfigOnly`, so git can invent no identity. */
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

const removedAndListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const other = SessionId.make("s-2")
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const start = yield* keeper.keep(open.tree, {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-1") }),
      base: setting.base,
    })
    const otherOpen = yield* keeper.keep(open.tree, {
      sessionId: other,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-9/end",
      setting.base,
    )
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    const commitOf = (ref: string) =>
      Effect.map(git(setting.identity.path, "rev-parse", ref), (id) =>
        Revision.make(id),
      )
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(listed).toEqual(
      complete([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/start",
          object: yield* commitOf(start.ref),
          tree: Option.some(start.tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-9/end",
          object: setting.base,
          tree: Option.some(baseTree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: yield* commitOf(open.ref),
          tree: Option.some(open.tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-2/open",
          object: yield* commitOf(otherOpen.ref),
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      "refs/tarlatan/s-2/open",
    ])
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

/** The supervisor branch of every setting (`snapshot-setting.ts`). */
const supervisorBranch = "refs/heads/tarlatan/t"

const nonCommitListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const blob = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}:a.txt`),
    )
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-7/end",
      baseTree,
    )
    yield* git(
      setting.identity.path,
      "update-ref",
      "refs/tarlatan/s-1/op-8/end",
      blob,
    )
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-7/end",
          object: baseTree,
          tree: Option.none(),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-8/end",
          object: blob,
          tree: Option.none(),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

const symbolicRefDeletedAlone = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const symbolic = "refs/tarlatan/s-1/op-1/end"
    yield* git(
      setting.identity.path,
      "symbolic-ref",
      symbolic,
      supervisorBranch,
    )
    expect(yield* refsUnder(setting, "refs/tarlatan/s-1/")).toEqual([
      symbolic,
      "refs/tarlatan/s-1/open",
    ])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* refsUnder(setting, supervisorBranch)).toEqual([
      supervisorBranch,
    ])
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

const symbolicRefNotFollowedOnCreate = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const dangling = "refs/tarlatan/s-1/op-2/start"
    const elsewhere = "refs/heads/elsewhere"
    yield* git(setting.identity.path, "symbolic-ref", dangling, elsewhere)
    const request = {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-2") }),
      base: setting.base,
    }
    expect(yield* Effect.flip(keeper.takeAndKeep(request))).toBeInstanceOf(
      KeptRefFailed,
    )
    expect(yield* refsUnder(setting, elsewhere)).toEqual([])
    expect(yield* git(setting.identity.path, "symbolic-ref", dangling)).toBe(
      elsewhere,
    )
    const toBranch = "refs/tarlatan/s-1/op-3/start"
    yield* git(
      setting.identity.path,
      "symbolic-ref",
      toBranch,
      supervisorBranch,
    )
    const onBranch = {
      sessionId,
      point: new KeptAtStart({ opId: OpId.make("op-3") }),
      base: setting.base,
    }
    expect(yield* Effect.flip(keeper.takeAndKeep(onBranch))).toBeInstanceOf(
      KeptRefFailed,
    )
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
    expect(yield* git(setting.identity.path, "symbolic-ref", toBranch)).toBe(
      supervisorBranch,
    )
  })

/** A ref that exists nowhere, for a dangling symbolic ref to name. */
const nowhere = "refs/heads/nowhere"

/** Whether `ref` is still a symbolic ref, dangling or not: `symbolic-ref --quiet` exits 0. */
const isSymbolic = (setting: Setting, ref: string) =>
  Effect.map(
    cleanRun(setting.identity.path, ["symbolic-ref", "--quiet", ref]),
    (run) => run.exitCode === 0,
  )

const danglingListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    const otherDangling = "refs/tarlatan/s-2/open"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "symbolic-ref", otherDangling, nowhere)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      "refs/tarlatan/s-1/open",
    ])
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(open.tree),
        }),
        new UnresolvedRef({ ref: otherDangling }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* isSymbolic(setting, otherDangling)).toBe(true)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([new UnresolvedRef({ ref: otherDangling })]))
    expect(yield* git(setting.identity.path, "rev-parse", "HEAD")).toBe(
      setting.base,
    )
  })

/** A file under the session's prefix whose name holds a newline: no valid ref name, so no ref. */
const newlineName = "bad\nname"

const nonRefFileSkipped = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    const nonRef = `${setting.identity.commonDir}/refs/tarlatan/s-1/${newlineName}`
    writeFileSync(nonRef, `${setting.base}\n`)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(existsSync(nonRef)).toBe(true)
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * An alias of the session's `open` that sorts after it, `z-alias`: `open`
 * is deleted first, the alias is then dangling, and it must still be
 * deleted, since git refuses an old value for a dangling symbolic ref
 * (review 3 F3 re-review). Run on both backends.
 */
const aliasRemovedAfterItsTarget = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const tree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const open = yield* keeper.keep(tree, {
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const alias = "refs/tarlatan/s-1/z-alias"
    yield* git(setting.identity.path, "symbolic-ref", alias, open.ref)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      (yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)).entries,
    ).toEqual([
      new ListedRef({ ref: open.ref, object: commit, tree: Option.some(tree) }),
      new ListedRef({ ref: alias, object: commit, tree: Option.some(tree) }),
    ])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, alias)).toBe(false)
    expect(
      (yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)).entries,
    ).toEqual([])
  })

/** Whether an entry exists at `path` itself, a dangling symbolic link included. */
const presentAt = (path: string) =>
  Effect.map(
    Effect.exit(
      Effect.try({ try: () => lstatSync(path), catch: (cause) => cause }),
    ),
    Exit.isSuccess,
  )

/**
 * A dangling symbolic ref stored as a symbolic link, the files backend's
 * form under `core.preferSymlinkRefs`: git reads it as a symbolic ref,
 * `for-each-ref` skips it, and the listing still finds it as unresolved;
 * removing the session's refs deletes the link and creates nothing it
 * names (review 3 F3 re-review).
 */
const symlinkRefListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const linked = "refs/tarlatan/s-1/op-5/end"
    const link = `${setting.identity.commonDir}/${linked}`
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-5`)
    symlinkSync(nowhere, link)
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(
      yield* git(setting.identity.path, "symbolic-ref", "--quiet", linked),
    ).toBe(nowhere)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: linked }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * Ref names git accepts that hold U+2028 and U+2029 (review 3 F4
 * re-review): a dangling symbolic ref named with one is listed as
 * unresolved, a resolved ref named with the other is listed by git without
 * failing the listing, and removing the session's refs deletes both.
 */
const unicodeNamesListedAndRemoved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/line sep"
    const resolved = "refs/tarlatan/s-1/para sep"
    expect(
      (yield* cleanRun(emptyHome, ["check-ref-format", dangling])).exitCode,
    ).toBe(0)
    expect(
      (yield* cleanRun(emptyHome, ["check-ref-format", resolved])).exitCode,
    ).toBe(0)
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "update-ref", resolved, setting.base)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
        new ListedRef({
          ref: resolved,
          object: setting.base,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * In a reftable repository holding a kept ref and a dangling symbolic
 * ref, the listing shows the kept ref and says it is incomplete, naming
 * the storage; removing the session's refs deletes the kept ref, reports
 * nothing left, and the dangling symbolic ref, which no documented git
 * command lists there, remains (review 3 F3).
 */
const reftableListingIncomplete = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const tree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const open = yield* keeper.keep(tree, {
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    expect(yield* isSymbolic(setting, dangling)).toBe(true)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    const listing = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(listing.entries).toEqual([
      new ListedRef({ ref: open.ref, object: commit, tree: Option.some(tree) }),
    ])
    expect(Option.getOrElse(listing.incomplete, () => "")).toContain(
      "reftable storage",
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(true)
    expect(yield* refsUnder(setting, nowhere)).toEqual([])
    const after = yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity)
    expect(after.entries).toEqual([])
    expect(Option.isSome(after.incomplete)).toBe(true)
  })

/** Where a branch's name starts: after `refs/heads/`. */
const branchRoot = "refs/heads/"

/**
 * The session's directory under `refs/tarlatan/` is a symbolic link to
 * `refs/heads` (review F3A): the branches read as refs of the session, and
 * removing the session's refs deletes none of them, returning every listed
 * ref as still there.
 */
const linkedSessionDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const branches = yield* refsUnder(setting, branchRoot)
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan`)
    symlinkSync(
      `${setting.identity.commonDir}/refs/heads`,
      `${setting.identity.commonDir}/refs/tarlatan/s-1`,
    )
    const throughLink = Arr.map(
      branches,
      (branch) =>
        `refs/tarlatan/s-1/${String.slice(String.length(branchRoot))(branch)}`,
    )
    expect(throughLink).toContain("refs/tarlatan/s-1/tarlatan/t")
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual(throughLink)
    expect(yield* refsUnder(setting, branchRoot)).toEqual(branches)
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
  })

/**
 * A symbolic ref to the supervisor branch stored as a symbolic link under
 * `core.preferSymlinkRefs` (review F3B): its target is relative to the git
 * directory, so `for-each-ref` omits it, yet git resolves it by name; the
 * listing shows it with the branch's commit and tree, and removing the
 * session's refs deletes the link and leaves the branch.
 */
const symlinkRefResolvedByName = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(
      setting.identity.path,
      "config",
      "core.preferSymlinkRefs",
      "true",
    )
    const linked = "refs/tarlatan/s-1/op-6/end"
    yield* git(setting.identity.path, "symbolic-ref", linked, supervisorBranch)
    const link = `${setting.identity.commonDir}/${linked}`
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: linked,
          object: setting.base,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(
      yield* git(setting.identity.path, "rev-parse", supervisorBranch),
    ).toBe(setting.base)
  })

/**
 * The worktree's `commondir` file names another repository whose
 * `refs/tarlatan/s-1` is a symbolic link to its `refs/heads` (review F4A):
 * git takes the files backend's ref root from that file despite the
 * pinned `GIT_COMMON_DIR`, so the pinned listing reads the other
 * repository's branch as a ref of the session, while the recorded common
 * directory has no `refs/tarlatan` at all. Removing the session's refs
 * deletes nothing, returns the listed ref, and the branch survives.
 */
const elsewhereRefRootRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(dir, "init", "--quiet", "--bare", "elsewhere.git")
    const elsewhere = `${dir}/elsewhere.git`
    const branchFile = `${elsewhere}/refs/heads/keep`
    writeFileSync(branchFile, `${setting.base}\n`)
    mkdirSync(`${elsewhere}/refs/tarlatan`)
    symlinkSync(`${elsewhere}/refs/heads`, `${elsewhere}/refs/tarlatan/s-1`)
    writeFileSync(`${setting.identity.gitDir}/commondir`, `${elsewhere}\n`)
    const throughLink = "refs/tarlatan/s-1/keep"
    expect(
      yield* presentAt(`${setting.identity.commonDir}/refs/tarlatan`),
    ).toBe(false)
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(Arr.map(listed.entries, (entry) => entry.ref)).toEqual([throughLink])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([throughLink])
    expect(readFileSync(branchFile, "utf8")).toBe(`${setting.base}\n`)
  })

/**
 * The refs directory itself is a symbolic link to the real one (review
 * F4A): the kept ref's own directories are no links, yet removing the
 * session's refs deletes nothing and returns the kept ref, which still
 * points at its commit.
 */
const linkedRefsDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const commit = yield* git(setting.identity.path, "rev-parse", open.ref)
    const refs = `${setting.identity.commonDir}/refs`
    renameSync(refs, `${refs}-real`)
    symlinkSync(`${refs}-real`, refs)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([open.ref])
    expect(yield* git(setting.identity.path, "rev-parse", open.ref)).toBe(
      commit,
    )
  })

/**
 * A dangling symbolic ref of the session beside a branch whose name is
 * the symbolic ref's whole path (review F4B): `rev-parse` falls through
 * from the dangling ref to the branch, but the listing resolves only the
 * exact ref, so the symbolic ref is unresolved, with no tree; removing the
 * session's refs deletes it and leaves the branch.
 */
const exactRefNotExpanded = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const dangling = "refs/tarlatan/s-1/op-4/end"
    const shadow = `${branchRoot}${dangling}`
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    yield* git(setting.identity.path, "update-ref", shadow, setting.base)
    expect(
      yield* git(
        setting.identity.path,
        "rev-parse",
        "--verify",
        "--quiet",
        dangling,
      ),
    ).toBe(setting.base)
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([new UnresolvedRef({ ref: dangling })]))
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(yield* git(setting.identity.path, "rev-parse", shadow)).toBe(
      setting.base,
    )
  })

/**
 * The worktree's `commondir` file names the recorded common directory
 * through a symbolic link followed by `..` (review F5A): `hop` inside the
 * recorded common directory links into another repository, so
 * `<commonDir>/hop/..` reads as the recorded directory by name, while git,
 * which resolves the link before the `..`, takes its refs from the other
 * repository, whose `refs/tarlatan/s-1` links to its `refs/heads`.
 * Removing the session's refs deletes nothing, returns the listed ref, and
 * the branch there survives.
 */
const linkThenParentRefused = (setting: Setting, dir: string) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    yield* git(dir, "init", "--quiet", "--bare", "elsewhere.git")
    const elsewhere = `${dir}/elsewhere.git`
    const branchFile = `${elsewhere}/refs/heads/keep`
    writeFileSync(branchFile, `${setting.base}\n`)
    mkdirSync(`${elsewhere}/refs/tarlatan`)
    symlinkSync(`${elsewhere}/refs/heads`, `${elsewhere}/refs/tarlatan/s-1`)
    const hop = `${setting.identity.commonDir}/hop`
    mkdirSync(`${elsewhere}/inner`)
    symlinkSync(`${elsewhere}/inner`, hop)
    writeFileSync(`${setting.identity.gitDir}/commondir`, `${hop}/..\n`)
    const throughLink = "refs/tarlatan/s-1/keep"
    expect(
      yield* presentAt(`${setting.identity.commonDir}/refs/tarlatan`),
    ).toBe(false)
    const listed = yield* listKeptRefsWith(startGit)(emptyHome)(
      setting.identity,
    )
    expect(Arr.map(listed.entries, (entry) => entry.ref)).toEqual([throughLink])
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([throughLink])
    expect(readFileSync(branchFile, "utf8")).toBe(`${setting.base}\n`)
  })

/**
 * The session's directory under `logs/refs/tarlatan/` is a symbolic link
 * to `logs/refs/heads`, where a branch named `open` keeps its reflog
 * (review F5D): git unlinks a ref's reflog before it deletes the ref, so
 * deleting the session's `open` would unlink the branch's reflog. Removing
 * the session's refs deletes nothing, returns the kept ref, which still
 * points at its commit, and the branch's reflog is unchanged.
 */
const linkedReflogDirectoryRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const commit = yield* git(setting.identity.path, "rev-parse", open.ref)
    yield* git(
      setting.identity.path,
      "branch",
      "--create-reflog",
      "open",
      setting.base,
    )
    const logs = `${setting.identity.commonDir}/logs`
    const branchLog = `${logs}/refs/heads/open`
    const before = readFileSync(branchLog, "utf8")
    expect(yield* presentAt(`${logs}/refs/tarlatan`)).toBe(false)
    mkdirSync(`${logs}/refs/tarlatan`)
    symlinkSync(`${logs}/refs/heads`, `${logs}/refs/tarlatan/s-1`)
    expect(existsSync(`${logs}/refs/tarlatan/s-1/open`)).toBe(true)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([open.ref])
    expect(readFileSync(branchLog, "utf8")).toBe(before)
    expect(yield* git(setting.identity.path, "rev-parse", open.ref)).toBe(
      commit,
    )
  })

/**
 * A loose ref of the session whose object is missing, beside a healthy
 * kept ref (review F5B): git 2.50's name listing shows both (dogfood-8a3),
 * a listing that asked for the tree would fail, and `show-ref --verify`
 * fails on it otherwise than "does not resolve", yet the listing goes on,
 * shows it as unresolved beside the kept ref, and removing the session's
 * refs deletes both.
 */
const missingObjectUnresolved = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const brokenFile = `${setting.identity.commonDir}/${broken}`
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(brokenFile, `${"1".repeat(40)}\n`)
    const verified = yield* cleanRun(setting.identity.path, [
      "show-ref",
      "--verify",
      "--quiet",
      broken,
    ])
    expect([0, 1]).not.toContain(verified.exitCode)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([
      broken,
      open.ref,
    ])
    const withTree = yield* cleanRun(setting.identity.path, [
      "for-each-ref",
      "--format=%(refname) %(objectname) %(tree)",
      "refs/tarlatan/",
    ])
    expect(withTree.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({
          ref: broken,
          object: Option.some(
            Revision.make(String.repeat(objectIdLength)("1")),
          ),
        }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(brokenFile)).toBe(false)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/** The number of trailing args of `update-ref --no-deref -d <ref> <oid>`, the fixed identity before them left out. */
const deletionArgCount = 5

/** The process call that records every git command's args in `calls`, then runs it for real. */
const recordingInto =
  (calls: Ref.Ref<ReadonlyArray<ReadonlyArray<string>>>): StartGit =>
  (invocation) =>
    Effect.andThen(
      Ref.update(calls, Arr.append(invocation.args)),
      startGit(invocation),
    )

/**
 * A ref git lists whose object is missing is deleted by its exact name
 * with the object id git listed as the old value (dogfood-8a4 F1), never
 * by name alone; the dangling symbolic ref beside it, which has no id, is
 * still deleted with none.
 */
const missingObjectDeletedWithItsId = (setting: Setting) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
    const keeper = snapshotKeeperWith(
      recordingInto(calls),
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const missing = Revision.make(String.repeat(objectIdLength)("1"))
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(`${setting.identity.commonDir}/${broken}`, `${missing}\n`)
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    const deletions = Arr.filter(yield* Ref.get(calls), (args) =>
      Arr.contains(args, "-d"),
    )
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, broken)),
        Arr.takeRight(deletionArgCount),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", broken, missing]])
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, dangling)),
        Arr.takeRight(deletionArgCount - 1),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", dangling]])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
  })

/**
 * A symbolic alias of a direct ref whose object is missing, sorting after
 * it, is deleted with no old value (dogfood-8a4 re-review F1): git may list it with
 * the target's id, but once the target is deleted the alias is dangling
 * and git refuses any old value for it. The target is still deleted with
 * its listed id, and nothing remains.
 */
const aliasOfMissingObjectDeleted = (setting: Setting) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([])
    const keeper = snapshotKeeperWith(
      recordingInto(calls),
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const broken = "refs/tarlatan/s-1/op-8/end"
    const missing = Revision.make(String.repeat(objectIdLength)("1"))
    mkdirSync(`${setting.identity.commonDir}/refs/tarlatan/s-1/op-8`)
    writeFileSync(`${setting.identity.commonDir}/${broken}`, `${missing}\n`)
    const alias = "refs/tarlatan/s-1/op-9/end"
    yield* git(setting.identity.path, "symbolic-ref", alias, broken)
    expect(yield* isSymbolic(setting, alias)).toBe(true)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    const deletions = Arr.filter(yield* Ref.get(calls), (args) =>
      Arr.contains(args, "-d"),
    )
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, broken)),
        Arr.takeRight(deletionArgCount),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", broken, missing]])
    expect(
      Arr.map(
        Arr.filter(deletions, (args) => Arr.contains(args, alias)),
        Arr.takeRight(deletionArgCount - 1),
      ),
    ).toEqual([["update-ref", "--no-deref", "-d", alias]])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    expect(yield* presentAt(`${setting.identity.commonDir}/${alias}`)).toBe(
      false,
    )
  })

/**
 * A kept ref whose commit exists but whose tree object is missing is
 * listed with the tree id the commit records (dogfood-8a4 F2), beside a
 * kept commit, and removing the session's refs deletes both.
 */
const missingTreeKeepsRecordedId = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const missingTree = Revision.make(String.repeat(objectIdLength)("2"))
    const commitFile = `${setting.state}/orphan-commit`
    writeFileSync(
      commitFile,
      `tree ${missingTree}\nparent ${setting.base}\nauthor t <t@invalid> 0 +0000\ncommitter t <t@invalid> 0 +0000\n\nno tree\n`,
    )
    const orphan = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const treeless = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", treeless, orphan)
    const lookup = yield* cleanRun(setting.identity.path, [
      "rev-parse",
      "--verify",
      "--quiet",
      `${orphan}^{tree}`,
    ])
    expect(lookup.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: treeless,
          object: orphan,
          tree: Option.some(missingTree),
        }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/** The byte of `é` in ISO-8859-1, in hex, which is no valid UTF-8 on its own. */
const latin1SmallEAcuteHex = "e9"

/**
 * A kept ref whose commit is stored in ISO-8859-1, with an `encoding`
 * header and a message byte that is no valid UTF-8, is listed with the
 * tree id the commit records, beside a kept commit, and removing the
 * session's refs deletes both (dogfood-8a4 re-review 2 F1): the tree id is
 * asked for alone, never read from the raw commit, which the process call
 * would refuse as undecodable output.
 */
const legacyEncodedCommitListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const header = `tree ${baseTree}\nparent ${setting.base}\nauthor t <t@invalid> 0 +0000\ncommitter t <t@invalid> 0 +0000\nencoding ISO-8859-1\n\ncaf`
    const bytes = yield* Effect.fromResult(
      Hex.decode(
        `${Hex.encode(header)}${latin1SmallEAcuteHex}${Hex.encode("\n")}`,
      ),
    )
    const commitFile = `${setting.state}/latin1-commit`
    writeFileSync(commitFile, bytes)
    const legacy = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const encoded = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", encoded, legacy)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: encoded,
          object: legacy,
          tree: Option.some(baseTree),
        }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/**
 * A kept ref whose commit is readable but whose parent object is missing
 * is listed with the tree id the commit records, beside a kept commit,
 * and removing the session's refs deletes both (dogfood-8a5 F1): the
 * recorded-tree lookup reads that one commit and never its parent.
 */
const missingParentKeepsRecordedTree = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    const missingParent = Revision.make(String.repeat(objectIdLength)("3"))
    const commitFile = `${setting.state}/parentless-commit`
    writeFileSync(
      commitFile,
      `tree ${baseTree}\nparent ${missingParent}\nauthor t <t@invalid> 0 +0000\ncommitter t <t@invalid> 0 +0000\n\nno parent\n`,
    )
    const orphan = Revision.make(
      yield* git(
        setting.identity.path,
        "hash-object",
        "-t",
        "commit",
        "-w",
        commitFile,
      ),
    )
    const parentless = "refs/tarlatan/s-1/op-5/end"
    yield* git(setting.identity.path, "update-ref", parentless, orphan)
    const parentLookup = yield* cleanRun(setting.identity.path, [
      "cat-file",
      "-e",
      missingParent,
    ])
    expect(parentLookup.exitCode).not.toBe(0)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: parentless,
          object: orphan,
          tree: Option.some(baseTree),
        }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/**
 * In a repository whose config sets `i18n.logOutputEncoding` to UTF-16LE,
 * which is not ASCII-compatible, an ordinary kept commit is still listed
 * with its tree, and removing the session's refs deletes it (dogfood-8a5
 * F2): the recorded-tree lookup forces its output to UTF-8.
 */
const utf16LogEncodingListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    yield* git(
      setting.identity.path,
      "config",
      "i18n.logOutputEncoding",
      "UTF-16LE",
    )
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
  })

/** The malformed tree id a git could print for the recorded-tree command. */
const malformedTreeOutput = "tree xyz\n"

/**
 * The process call of a git whose recorded-tree command (`log
 * --format=%T`) exits 0 printing {@link malformedTreeOutput}; every other
 * command runs for real.
 */
const malformedRecordedTree: StartGit = (invocation) =>
  Arr.contains(invocation.args, "--format=%T")
    ? Effect.succeed({ exitCode: 0, stdout: malformedTreeOutput, stderr: "" })
    : startGit(invocation)

/**
 * Malformed output from the recorded-tree command, through the lookup the
 * keeper uses, fails the listing with the command in its reason, and the
 * close deletes nothing and returns the session's prefix (dogfood-8a5 F3,
 * the malformed-tree case of `test/format/ref-listing.test.ts`).
 */
const malformedRecordedTreeRefused = (setting: Setting) =>
  Effect.gen(function* () {
    const open = yield* keeperOf(setting).takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const failed = yield* Effect.flip(
      listKeptRefsWith(malformedRecordedTree)(emptyHome)(setting.identity),
    )
    expect(failed.reason).toContain("--format=%T")
    const keeper = snapshotKeeperWith(
      malformedRecordedTree,
      noAttributeAllowance,
    )(
      emptyHome,
      setting.state,
    )(setting.identity)
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([
      "refs/tarlatan/s-1/",
    ])
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([open.ref])
  })

/**
 * A symbolic ref stored as a symbolic link, which `for-each-ref` omits,
 * whose target is an annotated tag of the base (review F5C): the listing
 * shows it with the tag's own object and the tree of the commit the tag
 * peels to; removing the session's refs deletes the link and leaves the
 * tag.
 */
const taggedSymlinkRefListed = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = keeperOf(setting)
    const tagRef = "refs/tags/kept-tag"
    yield* git(
      setting.identity.path,
      "tag",
      "-a",
      "-m",
      "kept",
      "kept-tag",
      setting.base,
    )
    const tag = Revision.make(
      yield* git(setting.identity.path, "rev-parse", tagRef),
    )
    expect(tag).not.toBe(setting.base)
    yield* git(
      setting.identity.path,
      "config",
      "core.preferSymlinkRefs",
      "true",
    )
    const linked = "refs/tarlatan/s-1/op-6/end"
    yield* git(setting.identity.path, "symbolic-ref", linked, tagRef)
    const link = `${setting.identity.commonDir}/${linked}`
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(yield* refsUnder(setting, "refs/tarlatan/")).toEqual([])
    const baseTree = Revision.make(
      yield* git(setting.identity.path, "rev-parse", `${setting.base}^{tree}`),
    )
    expect(
      yield* listKeptRefsWith(startGit)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new ListedRef({
          ref: linked,
          object: tag,
          tree: Option.some(baseTree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* presentAt(link)).toBe(false)
    expect(yield* git(setting.identity.path, "rev-parse", tagRef)).toBe(tag)
  })

/**
 * The process call of a git that predates `--show-ref-format`, as 2.43
 * does (review F3C): it echoes the argument and exits 0; every other
 * command runs for real.
 */
const echoingRefFormat: StartGit = (invocation) =>
  Arr.contains(invocation.args, "--show-ref-format")
    ? Effect.succeed({ exitCode: 0, stdout: "--show-ref-format\n", stderr: "" })
    : startGit(invocation)

/**
 * In a files repository, a git that echoes `--show-ref-format` still lists
 * completely (review F3C): the backend is read from the repository's own
 * config, where nothing sets it, so the loose refs are read, the dangling
 * symbolic ref is listed as unresolved, and removing the session's refs
 * deletes it.
 */
const echoedFormatReadsFiles = (setting: Setting) =>
  Effect.gen(function* () {
    const keeper = snapshotKeeperWith(echoingRefFormat, noAttributeAllowance)(
      emptyHome,
      setting.state,
    )(setting.identity)
    const open = yield* keeper.takeAndKeep({
      sessionId,
      point: new KeptAtOpen(),
      base: setting.base,
    })
    const dangling = "refs/tarlatan/s-1/op-4/end"
    yield* git(setting.identity.path, "symbolic-ref", dangling, nowhere)
    const commit = Revision.make(
      yield* git(setting.identity.path, "rev-parse", open.ref),
    )
    expect(
      yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(setting.identity),
    ).toEqual(
      complete([
        new UnresolvedRef({ ref: dangling }),
        new ListedRef({
          ref: open.ref,
          object: commit,
          tree: Option.some(open.tree),
        }),
      ]),
    )
    expect(yield* keeper.removeSessionRefs(sessionId)).toEqual([])
    expect(yield* isSymbolic(setting, dangling)).toBe(false)
    expect(
      yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(setting.identity),
    ).toEqual(complete([]))
  })

/**
 * In a reftable repository, a git that echoes `--show-ref-format` reads
 * the backend from the repository's own config (review F3C), not merged
 * config, so the listing is still incomplete even when the worktree's
 * `config.worktree` claims files.
 */
const echoedFormatReadsReftable = (setting: Setting) =>
  Effect.gen(function* () {
    const listing = yield* listKeptRefsWith(echoingRefFormat)(emptyHome)(
      setting.identity,
    )
    expect(listing.entries).toEqual([])
    expect(Option.getOrElse(listing.incomplete, () => "")).toContain(
      "reftable storage",
    )
  })

/** A test over a fresh repository that `make` sets up, a reftable one by default. */
const inReftable =
  <A, E>(
    use: (setting: Setting) => Effect.Effect<A, E>,
    make: (dir: string) => Effect.Effect<Setting, unknown> = reftableSetting,
  ) =>
  () =>
    withRepo((dir) => Effect.flatMap(make(dir), use))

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
    "writes the commit under the fixed identity in a repository with no user and user.useConfigOnly",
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
    "lists every kept ref with its tree and removes exactly the session's",
    inSupervisor(removedAndListed),
    repositoryMillis,
  )
  it.effect(
    "lists a ref that points at a tree or a blob with no tree beside a kept commit, and removes it",
    inSupervisor(nonCommitListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "removes a symbolic ref of the session itself, never the branch it names",
    inSupervisor(symbolicRefDeletedAlone),
    repositoryMillis,
  )
  it.effect(
    "fails to keep on a symbolic ref, dangling or to the branch, creating and moving nothing it names",
    inSupervisor(symbolicRefNotFollowedOnCreate),
    repositoryMillis,
  )
  it.effect(
    "lists a dangling symbolic ref git's listing skips, and removes the session's (review 2 F2)",
    inSupervisor(danglingListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "skips a file under the prefix whose name holds a newline, failing neither the listing nor the removal (review 3 F4)",
    inSupervisor(nonRefFileSkipped),
    repositoryMillis,
  )
  it.effect(
    "in a reftable repository, lists the kept ref, marks the listing incomplete, and removes what it lists (review 3 F3)",
    inReftable(reftableListingIncomplete),
    repositoryMillis,
  )
  it.effect(
    "asks git for its ref storage, so a reftable repository whose config.worktree claims files still lists as incomplete (review 3 F3 re-review)",
    inReftable(reftableListingIncomplete, reftableWithFilesWorktreeConfig),
    repositoryMillis,
  )
  it.effect(
    "removes an alias of the open ref that sorts after it, dangling by its turn (review 3 F3 re-review)",
    inSupervisor(aliasRemovedAfterItsTarget),
    repositoryMillis,
  )
  it.effect(
    "in a reftable repository, removes an alias of the open ref that sorts after it (review 3 F3 re-review)",
    inReftable(aliasRemovedAfterItsTarget),
    repositoryMillis,
  )
  it.effect(
    "lists a dangling symbolic ref stored as a symbolic link as unresolved, and removes it (review 3 F3 re-review)",
    inSupervisor(symlinkRefListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "lists and removes refs whose names hold U+2028 or U+2029 (review 3 F4 re-review)",
    inSupervisor(unicodeNamesListedAndRemoved),
    repositoryMillis,
  )
  it.effect(
    "accepts only ids whose ref names git check-ref-format accepts",
    () => checkRefFormatAgrees,
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the session's directory is a symbolic link to refs/heads, and returns every listed ref (review F3A)",
    inSupervisor(linkedSessionDirectoryRefused),
    repositoryMillis,
  )
  it.effect(
    "lists a symbolic ref stored as a symbolic link that for-each-ref omits with its commit's tree, and removes it alone (review F3B)",
    inSupervisor(symlinkRefResolvedByName),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, lists a files repository completely and removes its dangling ref (review F3C)",
    inSupervisor(echoedFormatReadsFiles),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, reads reftable from the repository's own config (review F3C)",
    inReftable(echoedFormatReadsReftable),
    repositoryMillis,
  )
  it.effect(
    "with a git that echoes --show-ref-format, ignores config.worktree's claim of files (review F3C)",
    inReftable(echoedFormatReadsReftable, reftableWithFilesWorktreeConfig),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the worktree's commondir file names another ref root, and the branch there survives (review F4A)",
    inSupervisor(elsewhereRefRootRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the refs directory itself is a symbolic link, and returns the kept ref (review F4A)",
    inSupervisor(linkedRefsDirectoryRefused),
    repositoryMillis,
  )
  it.effect(
    "resolves only the exact ref, so a dangling symbolic ref beside a branch named with its whole path is unresolved (review F4B)",
    inSupervisor(exactRefNotExpanded),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the commondir file reaches the common directory through a link and then .., and the branch git reads there survives (review F5A)",
    inSupervisor(linkThenParentRefused),
    repositoryMillis,
  )
  it.effect(
    "deletes nothing when the session's reflog directory is a symbolic link to logs/refs/heads, and the branch's reflog survives (review F5D)",
    inSupervisor(linkedReflogDirectoryRefused),
    repositoryMillis,
  )
  it.effect(
    "lists a ref whose object is missing as unresolved beside a kept ref, and removes both (review F5B)",
    inSupervisor(missingObjectUnresolved),
    repositoryMillis,
  )
  it.effect(
    "lists a symbolic link ref to an annotated tag with the tag's object and its commit's tree, and removes it alone (review F5C)",
    inSupervisor(taggedSymlinkRefListed),
    repositoryMillis,
  )
  it.effect(
    "deletes a ref whose object is missing with its listed object id as the old value, and a dangling symbolic ref with none (dogfood-8a4 F1)",
    inSupervisor(missingObjectDeletedWithItsId),
    repositoryMillis,
  )
  it.effect(
    "deletes a symbolic alias that sorts after its target whose object is missing with no old value, and the target with its listed id (dogfood-8a4 re-review F1)",
    inSupervisor(aliasOfMissingObjectDeleted),
    repositoryMillis,
  )
  it.effect(
    "lists a commit whose tree object is missing with the tree id it records, and removes it (dogfood-8a4 F2)",
    inSupervisor(missingTreeKeepsRecordedId),
    repositoryMillis,
  )
  it.effect(
    "lists a commit stored in ISO-8859-1 with the tree id it records, and removes it (dogfood-8a4 re-review 2 F1)",
    inSupervisor(legacyEncodedCommitListed),
    repositoryMillis,
  )
  it.effect(
    "lists a readable commit whose parent object is missing with the tree id it records, and removes it (dogfood-8a5 F1)",
    inSupervisor(missingParentKeepsRecordedTree),
    repositoryMillis,
  )
  it.effect(
    "lists and removes an ordinary kept commit when i18n.logOutputEncoding is UTF-16LE (dogfood-8a5 F2)",
    inSupervisor(utf16LogEncodingListed),
    repositoryMillis,
  )
  it.effect(
    "refuses malformed output of the recorded-tree command, failing the listing and deleting nothing (dogfood-8a5 F3)",
    inSupervisor(malformedRecordedTreeRefused),
    repositoryMillis,
  )
})
