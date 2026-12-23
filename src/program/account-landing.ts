// `tl account --to <rev>` in Program (dogfood-40b2 ruling 4; owner ruling
// R7): `<rev>` must be a full commit id, 40 or 64 lowercase hexadecimal
// digits, and anything else (a branch, `HEAD`, `@{upstream}`, `:/text`, an
// abbreviated id) is refused with `LandingRefused` before git is asked.
// git then verifies, through the account's own git (read-only, pinned to
// the repository's common directory), that the id peels to itself as a
// commit, and names its first parent; an id that does not is refused.
// The commit's own diff, `rev^..rev`, is read through dogfood-40b1's raw
// read and compared in Features, only on a verified final tree; with none,
// or a commit with no parent, the comparison is not made.
import {
  Array as Arr,
  Effect,
  Option,
  Result,
  Schema,
  String as Str,
} from "effect"
import {
  type Landing,
  LandingNotCompared,
  LandingRefused,
} from "../domain/account-landing.ts"
import type { Account, LinkReadFailed } from "../domain/account.ts"
import { Revision } from "../domain/ids.ts"
import type { LinkRead } from "../features/account.ts"
import {
  comparedLanding,
  landingComparable,
  noParent,
  unverifiedTree,
  withLanding,
} from "../features/account-landing.ts"
import { fullCommitId, notAFullCommitId } from "../features/account-revision.ts"
import { strictUtf8 } from "../runtime/strict-utf8.ts"
import type { AccountGit } from "./account-git.ts"

/** The commit a landing names, in full, and its first parent, if any. */
export interface LandingTarget {
  readonly revision: Revision
  readonly parent: Option.Option<Revision>
}

/** The read of one link, from one tree or commit to another. */
export type ReadOf = (from: Revision, to: Revision) => Effect.Effect<LinkRead>

/** The exit code of a git command that succeeded. */
const successExit = 0

/** Why a revision is refused when it names no commit. */
const notACommit = "it does not resolve to a commit"

/** git's suffix that peels a revision to the commit it names. */
const commitPeel = "^{commit}"

/** git's suffix that names a commit's first parent, as a commit. */
const parentPeel = "^1^{commit}"

/**
 * The commit `revision` names, resolved by `git` (see the module comment),
 * or `LandingRefused`; with git unusable (`unusable`), refused with why.
 */
export const landingTarget = (
  git: Result.Result<AccountGit, LinkReadFailed>,
  revision: string,
): Effect.Effect<LandingTarget, LandingRefused> =>
  Result.match(git, {
    onFailure: (failed) => Effect.fail(refused(revision, failed.detail)),
    onSuccess: (usable) => resolved(usable, revision),
  })

/**
 * `account` with the landing on `target` compared, when its final tree is
 * verified and the commit has a parent; not compared otherwise. `session`
 * is the base-to-final read, `readOf` the link read.
 */
export const landedOn = (
  account: Account,
  target: LandingTarget,
  session: Option.Option<LinkRead>,
  readOf: ReadOf,
): Effect.Effect<Account> =>
  Effect.map(landingOf(account, target, session, readOf), (landing) =>
    withLanding(account, landing),
  )

/** The landing's comparison, or why it was not made. */
const landingOf = (
  account: Account,
  target: LandingTarget,
  session: Option.Option<LinkRead>,
  readOf: ReadOf,
): Effect.Effect<Landing> =>
  landingComparable(account)
    ? Option.match(target.parent, {
        onNone: () => Effect.succeed(notCompared(target, noParent)),
        onSome: (parent) =>
          Effect.map(readOf(parent, target.revision), (commit) =>
            comparedLanding(target.revision, sessionChanges(session), commit),
          ),
      })
    : Effect.succeed(notCompared(target, unverifiedTree))

/** The session's base-to-final changes; none when they were not read. */
const sessionChanges = (session: Option.Option<LinkRead>) =>
  Option.getOrElse(Option.flatMap(session, Result.getSuccess), () =>
    Arr.empty(),
  )

/** A landing not compared, for `detail`. */
const notCompared = (target: LandingTarget, detail: string): Landing =>
  new LandingNotCompared({ revision: target.revision, detail })

/**
 * `revision` and its first parent, each as git names it in full. Refused
 * before git is asked when `revision` is not a full commit id (owner
 * ruling R7); then refused when git does not peel it to that same commit,
 * so a tree's or a tag's id, or an id naming no object, is not a landing.
 */
const resolved = (
  git: AccountGit,
  revision: string,
): Effect.Effect<LandingTarget, LandingRefused> =>
  Effect.gen(function* () {
    const id = yield* Effect.fromOption(fullCommitId(revision), () =>
      refused(revision, notAFullCommitId),
    )
    const named = yield* commitNamed(git, revision, `${id}${commitPeel}`)
    const commit = yield* Effect.fromOption(itself(named, id), () =>
      refused(revision, notACommit),
    )
    const parent = yield* commitNamed(git, revision, `${commit}${parentPeel}`)
    return { revision: commit, parent }
  })

/** `named` when it is `id` itself; none otherwise. */
const itself = (
  named: Option.Option<Revision>,
  id: Revision,
): Option.Option<Revision> => Option.filter(named, (peeled) => peeled === id)

/**
 * The object `spec` names, in full, as `git rev-parse --verify --quiet`
 * prints it; none when it names none. A git that fails to run refuses
 * `revision` with what it said.
 */
const commitNamed = (
  git: AccountGit,
  revision: string,
  spec: string,
): Effect.Effect<Option.Option<Revision>, LandingRefused> =>
  Effect.mapBoth(git.run(["rev-parse", "--verify", "--quiet", spec]), {
    onFailure: (failed) => refused(revision, failed.stderr),
    onSuccess: (output) =>
      output.exitCode === successExit
        ? decodedRevision(output.stdout)
        : Option.none(),
  })

/** The one full object id `stdout` holds, when it holds exactly that. */
const decodedRevision = (stdout: Uint8Array): Option.Option<Revision> =>
  Option.flatMap(
    Option.map(strictUtf8(stdout), Str.trim),
    Schema.decodeUnknownOption(Revision),
  )

/** `revision` refused for `reason`. */
const refused = (revision: string, reason: string) =>
  new LandingRefused({ revision, reason })
