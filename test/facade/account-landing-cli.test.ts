// `tl account --to <rev>` through the CLI (dogfood-40b2 ruling 4; task
// review F4; new behavior), over a real repository whose branch moved
// after the session's base: another's commit, then the landed one on top
// of it, which holds the session's work, one of its paths with other
// content, and a path of its own. Only the landed commit's own paths are
// compared: the path with other content and the commit's own path are
// "landed, not in the session", the other commit's path and the path
// landed as the session left it are not; the full commit id is printed;
// exit 0. A full id that names no commit, a tree's among them, and (owner
// ruling R7) any revision but a full commit id are refused, exit 1 with
// nothing on stdout; the revisions were the branch `landing` before R7. An
// incomplete account prints "landing not compared" and exits 3.
// Counterexamples: other commits on the branch blamed; a same-path,
// other-content change missed; a tree taken for a commit; exit 0 on a
// landing not compared.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { LandingCompared } from "../../src/domain/account-landing.ts"
import { Account } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { unverifiedTree } from "../../src/features/account-landing.ts"
import { notAFullCommitId } from "../../src/features/account-revision.ts"
import { closed, intent } from "../features/account-fixtures.ts"
import { plain, treeOf } from "../program/account-git-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { git } from "../runtime/git-repo.ts"
import {
  type AccountState,
  accountCli,
  implementedEvents,
  logged,
  withAccountState,
} from "./account-cli-fixtures.ts"

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/**
 * On the state's repository, another's commit on top of the base and the
 * landed commit on top of that, named `landing`: the landed commit's id
 * and tree.
 */
const movedBranch = (state: AccountState) =>
  Effect.gen(function* () {
    const others = { "other.txt": plain("o") }
    const otherTree = yield* treeOf(state.repo, others)
    const other = yield* git(
      state.repo,
      "commit-tree",
      otherTree,
      "-p",
      state.base,
      "-m",
      "another's work",
    )
    const tree = yield* treeOf(state.repo, {
      ...others,
      "wip.txt": plain("w"),
      "a.txt": plain("landed otherwise"),
      "extra.txt": plain("e"),
    })
    const landed = yield* git(
      state.repo,
      "commit-tree",
      tree,
      "-p",
      other,
      "-m",
      "the landing",
    )
    yield* git(state.repo, "update-ref", "refs/heads/landing", landed)
    return { landed: Revision.make(landed), tree }
  })

/** The object id at `path` in `tree`. */
const idAt = (repo: string, tree: string, path: string) =>
  git(repo, "rev-parse", `${tree}:${path}`)

const blamesOnlyTheLanding = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, [...implementedEvents(state), closed()])
    const { landed, tree } = yield* movedBranch(state)
    const run = yield* accountCli(state, "--to", landed, "--json")
    expect([run.status, run.err]).toEqual([0, ""])
    const account = yield* decodedJson(run.out)
    const session = yield* idAt(state.repo, state.implemented, "a.txt")
    const otherwise = yield* idAt(state.repo, tree, "a.txt")
    const extra = yield* idAt(state.repo, tree, "extra.txt")
    expect(account.landing).toEqual(
      Option.some(
        new LandingCompared({
          revision: landed,
          paths: [
            {
              path: "a.txt",
              landed: { mode: "100644", id: otherwise },
              session: Option.some({ mode: "100644", id: session }),
            },
            {
              path: "extra.txt",
              landed: { mode: "100644", id: extra },
              session: Option.none(),
            },
          ],
        }),
      ),
    )
    const markdown = yield* accountCli(state, "--to", landed)
    expect([markdown.status, markdown.err]).toEqual([0, ""])
    expect(markdown.out).toContain(`- Commit: ${landed}`)
    expect(markdown.out).toContain("- `a.txt`: landed, not in the session")
    expect(markdown.out).toContain("- `extra.txt`: landed, not in the session")
    expect(markdown.out).not.toContain("`other.txt`: landed")
    expect(markdown.out).not.toContain("`wip.txt`: landed")
  })

/**
 * A full id naming no object and a tree's id are refused by git; a branch
 * is refused before git (owner ruling R7). Changed for R7: the first case
 * was the branch name `no-such-branch`, now refused as not a full id.
 */
const refusesWhatIsNoCommit = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, [...implementedEvents(state), closed()])
    const { tree } = yield* movedBranch(state)
    for (const revision of ["1".repeat(40), tree]) {
      const run = yield* accountCli(state, "--to", revision)
      expect([revision, run.status, run.out]).toEqual([revision, 1, ""])
      expect(run.err).toContain("LandingRefused")
      expect(run.err).toContain("it does not resolve to a commit")
    }
  })

/** Sets the upstream of branch `landing` in `dir`'s config at `scope`. */
const upstreamOfLanding = (dir: string, scope: string, branch: string) =>
  Effect.andThen(
    git(dir, "config", scope, "branch.landing.remote", "."),
    git(dir, "config", scope, "branch.landing.merge", `refs/heads/${branch}`),
  )

/**
 * Owner ruling R7, gate mxnuzell-xkvex0 F1 (new behavior): with a linked
 * worktree on the landed commit, the primary checkout on the base, and
 * branch `landing`'s upstream set per worktree (`main` in the primary,
 * `wt` in the linked one, through `extensions.worktreeConfig`), git
 * resolves `landing@{upstream}` differently in each. `--to HEAD`, `@`,
 * `landing@{upstream}`, the branch `wt` and an abbreviated id are refused,
 * exit 1, nothing on stdout; the landed commit's full id is compared, exit
 * 0. Counterexample: `landing@{upstream}` resolved in the common directory
 * as the primary's, the base, and exit 0.
 */
const refusesAllButTheId = (state: AccountState) =>
  Effect.gen(function* () {
    yield* logged(state, [...implementedEvents(state), closed()])
    const { landed } = yield* movedBranch(state)
    const linked = `${state.dir}/linked`
    const add = ["worktree", "add", "-q", "-b", "wt", linked, landed]
    yield* git(state.repo, ...add)
    yield* git(state.repo, "config", "core.repositoryformatversion", "1")
    yield* git(state.repo, "config", "extensions.worktreeConfig", "true")
    yield* upstreamOfLanding(state.repo, "--worktree", "main")
    yield* upstreamOfLanding(linked, "--worktree", "wt")
    const upstream = "landing@{upstream}"
    const primary = yield* git(state.repo, "rev-parse", upstream)
    const inLinked = yield* git(linked, "rev-parse", upstream)
    expect([primary, inLinked]).toEqual([state.base, landed])
    const short = landed.slice(0, 12)
    for (const revision of ["HEAD", "@", upstream, "wt", short]) {
      const run = yield* accountCli(state, "--to", revision)
      expect([revision, run.status, run.out]).toEqual([revision, 1, ""])
      expect(run.err).toContain("LandingRefused")
      expect(run.err).toContain(notAFullCommitId)
    }
    const byId = yield* accountCli(state, "--to", landed)
    expect([byId.status, byId.err]).toEqual([0, ""])
    expect(byId.out).toContain(`- Commit: ${landed}`)
  })

const comparesNoUnverifiedTree = (state: AccountState) =>
  Effect.gen(function* () {
    const running = [...implementedEvents(state), intent(2, Roles.Reviewer)]
    yield* logged(state, running)
    const { landed } = yield* movedBranch(state)
    const run = yield* accountCli(state, "--to", landed)
    expect([run.status, run.err]).toEqual([incompleteAccountStatus, ""])
    expect(run.out).toContain(`- Commit: ${landed}`)
    expect(run.out).toContain(`- landing not compared: ${unverifiedTree}`)
  })

describe("tl account --to through the CLI", () => {
  it.live(
    "marks only the landed commit's paths outside the session",
    () => withAccountState(blamesOnlyTheLanding),
    endToEndMillis,
  )

  it.live(
    "refuses a revision that names no commit",
    () => withAccountState(refusesWhatIsNoCommit),
    endToEndMillis,
  )

  it.live(
    "refuses all but a full commit id when two worktrees differ",
    () => withAccountState(refusesAllButTheId),
    endToEndMillis,
  )

  it.live(
    "does not compare an incomplete account, and exits 3",
    () => withAccountState(comparesNoUnverifiedTree),
    endToEndMillis,
  )
})
