// `tl account` reads every recorded tree as it is, and writes no object
// (dogfood-40b1 rulings 4 and 5; review mxmmlu4z-2f4wyc F1 and F2; new
// behavior), through the CLI. A replacement ref installed after the
// session was recorded, which makes plain git read the implementer's end
// tree as its start, changes nothing: the implementer's mode-only change
// is still its row and the self-check passes. In a partial clone whose
// blobs are only promised, the implementer's rename with an edit makes
// `-M` want the blobs; the account fetches none, so the object store is
// byte for byte as it was, while plain git's diff fetches them, which
// shows the clone is the case. Counterexamples: replacements read (the
// mode change gone and exit 0); lazy fetching on (a pack written).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { TransitionKinds } from "../../src/domain/account-vocabularies.ts"
import { Account } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import { incompleteAccountStatus } from "../../src/facade/cli-print.ts"
import { closed } from "../features/account-fixtures.ts"
import { plain, runnable, treeOf } from "../program/account-git-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import { git } from "../runtime/git-repo.ts"
import {
  type AccountState,
  accountCli,
  implementedEvents,
  logged,
  withAccountState,
} from "./account-cli-fixtures.ts"
import { changesOf } from "./account-cli-runs.ts"
import { treeListing } from "./account-listing.ts"

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** A text long enough for git to find a rename with an edit. */
const long = "a line of text\n".repeat(40)

const replacedAfterSession = (state: AccountState) =>
  Effect.gen(function* () {
    const moded = Revision.make(
      yield* treeOf(state.repo, { "wip.txt": runnable("w") }),
    )
    const session = { ...state, implemented: moded }
    yield* logged(session, [...implementedEvents(session), closed()])
    yield* git(state.repo, "replace", "-f", moded, state.open)
    const replaced = yield* git(state.repo, "diff-tree", state.open, moded)
    expect(replaced).toBe("")
    const run = yield* accountCli(state, "--json")
    expect([run.status, run.err]).toEqual([0, ""])
    const account = yield* decodedJson(run.out)
    expect(changesOf(account)).toEqual([
      [[TransitionKinds.Added, "wip.txt"]],
      [[TransitionKinds.ModeOnly, "wip.txt"]],
    ])
    expect(account.complete).toBe(true)
  })

/**
 * In the state's repository, two commits on `main`: `long` as a.txt, then
 * renamed to b.txt with a line added. Each commit's id and tree.
 */
const renamedCommits = (repo: string) =>
  Effect.gen(function* () {
    const committed = (tree: string, parent: string) =>
      git(repo, "commit-tree", tree, "-p", parent, "-m", "made")
    const parent = yield* git(repo, "rev-parse", "HEAD")
    const first = yield* treeOf(repo, { "a.txt": plain(long) })
    const second = yield* treeOf(repo, { "b.txt": plain(`${long}more\n`) })
    const base = yield* committed(first, parent)
    const tip = yield* committed(second, base)
    yield* git(repo, "update-ref", "refs/heads/main", tip)
    return { base, first, second }
  })

const noLazyFetch = (state: AccountState) =>
  Effect.gen(function* () {
    const made = yield* renamedCommits(state.repo)
    yield* git(state.repo, "config", "uploadpack.allowFilter", "true")
    yield* git(state.repo, "config", "uploadpack.allowAnySHA1InWant", "true")
    yield* git(
      state.dir,
      "clone",
      "--quiet",
      "--no-checkout",
      "--filter=blob:none",
      `file://${state.repo}`,
      "clone",
    )
    const clone = `${state.dir}/clone`
    const session = {
      ...state,
      repo: clone,
      base: Revision.make(made.base),
      open: Revision.make(made.first),
      implemented: Revision.make(made.second),
    }
    yield* logged(session, [...implementedEvents(session), closed()])
    const objects = `${clone}/.git/objects`
    const before = treeListing(objects)
    const run = yield* accountCli(session, "--json")
    expect(run.err).toBe("")
    expect([0, incompleteAccountStatus]).toContain(run.status)
    expect(treeListing(objects)).toEqual(before)
    yield* git(clone, "diff-tree", "-r", "-M", made.first, made.second)
    expect(treeListing(objects)).not.toEqual(before)
  })

describe("tl account's git environment", () => {
  it.live(
    "reads a recorded tree as recorded, under a replacement ref",
    () => withAccountState(replacedAfterSession),
    endToEndMillis,
  )

  it.live(
    "writes no object in a partial clone",
    () => withAccountState(noLazyFetch),
    endToEndMillis,
  )
})
