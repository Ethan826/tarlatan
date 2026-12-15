// Renames and Unicode names through the CLI (dogfood-40b1 ruling 4;
// re-gate mxmniwkq-g2b3o1 F2, carried to dogfood-40b2; new behavior at
// this boundary): over a real repository, an implementer that renames a
// file, a review that edits it and a logged change that deletes it show
// each step as its row, the rename with both paths, every id full, and
// compose so the self-check passes, exit 0, in JSON and in Markdown; two
// names that differ only in Unicode composition stay two paths, each its
// own heading. Counterexamples: `--no-renames`; abbreviated ids; a lossy
// path decode that merges the two names.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  SelfCheckResults,
  TransitionKinds,
} from "../../src/domain/account-vocabularies.ts"
import { Account } from "../../src/domain/account.ts"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  attempt,
  change,
  closed,
  emptyDigest,
  kept,
} from "../features/account-fixtures.ts"
import { keepNames, plain, treeOf } from "../program/account-git-fixtures.ts"
import { endToEndMillis } from "../program/production-harness-clients.ts"
import {
  type AccountState,
  accountCli,
  logged,
  withAccountState,
} from "./account-cli-fixtures.ts"
import { changesOf, openedOver } from "./account-cli-runs.ts"

/** The JSON printout decoded back into an account. */
const decodedJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Account))

/** A text long enough for git to find a rename with an edit. */
const long = "a line of text\n".repeat(40)

/** The code point of an e with an acute accent, composed (NFC). */
const composedAccent = 0xe9

/** The code point of a combining acute accent (NFD). */
const combiningAccent = 0x301

/** One name with its accent composed. */
const composed = `caf${String.fromCodePoint(composedAccent)}.txt`

/** The same name with its accent decomposed. */
const decomposed = `cafe${String.fromCodePoint(combiningAccent)}.txt`

/** `tree` as a revision. */
const revisionOf = (tree: string) => Revision.make(tree)

/** The tree of `files` in the state's repository, as a revision. */
const treeIn = (state: AccountState, files: Parameters<typeof treeOf>[1]) =>
  Effect.map(treeOf(state.repo, files), revisionOf)

/** `tl account --json` and `tl account` over the state: both runs. */
const bothRuns = (state: AccountState) =>
  Effect.gen(function* () {
    const json = yield* accountCli(state, "--json")
    const markdown = yield* accountCli(state)
    const account = yield* decodedJson(json.out)
    return { json, markdown, account }
  })

const renameEditDelete = (state: AccountState) =>
  Effect.gen(function* () {
    const keep = { "k.txt": plain("k") }
    const t0 = yield* treeIn(state, { ...keep, "a.txt": plain(long) })
    const t1 = yield* treeIn(state, { ...keep, "b.txt": plain(long) })
    const t2 = yield* treeIn(state, { ...keep, "b.txt": plain(`${long}+\n`) })
    const t3 = yield* treeIn(state, keep)
    yield* logged(state, [
      openedOver(state),
      kept(new KeptAtOpen(), t0, emptyDigest),
      ...attempt(1, Roles.Implementer, t0, t1),
      ...attempt(2, Roles.Reviewer, t1, t2),
      ...change(3, t2, t3),
      closed(),
    ])
    const run = yield* bothRuns(state)
    expect([run.json.status, run.markdown.status]).toEqual([0, 0])
    expect(run.account.selfCheck).toBe(SelfCheckResults.Passed)
    expect(changesOf(run.account)).toEqual([
      [
        [TransitionKinds.Added, "a.txt"],
        [TransitionKinds.Added, "k.txt"],
      ],
      [[TransitionKinds.Renamed, "b.txt"]],
      [[TransitionKinds.Modified, "b.txt"]],
      [[TransitionKinds.Deleted, "b.txt"]],
    ])
    expect(run.account.rows[1]).toMatchObject({
      transitions: [{ fromPath: "a.txt", toPath: "b.txt" }],
    })
    expect(run.json.out).toMatch(/"fromId": "[0-9a-f]{40}"/)
    expect(run.json.out).not.toMatch(/"(from|to)Id": "[0-9a-f]{1,39}"/)
    expect(run.markdown.out).toContain(", from `a.txt` to `b.txt`")
    expect(run.markdown.out).toContain("### `a.txt`")
    expect(run.markdown.out).toContain("### `b.txt`")
    expect(run.markdown.out).toContain("- Self-check: passed")
  })

const twoSpellings = (state: AccountState) =>
  Effect.gen(function* () {
    yield* keepNames(state.repo)
    const keep = { "k.txt": plain("k") }
    const t0 = yield* treeIn(state, keep)
    const t1 = yield* treeIn(state, {
      ...keep,
      [composed]: plain("1"),
      [decomposed]: plain("2"),
    })
    yield* logged(state, [
      openedOver(state),
      kept(new KeptAtOpen(), t0, emptyDigest),
      ...attempt(1, Roles.Implementer, t0, t1),
      closed(),
    ])
    const run = yield* bothRuns(state)
    expect([run.json.status, run.markdown.status]).toEqual([0, 0])
    const paths = run.account.paths.map((history) => history.path)
    expect(paths).toContain(composed)
    expect(paths).toContain(decomposed)
    expect(new Set(paths).size).toBe(paths.length)
    expect(run.markdown.out).toContain(`### \`${composed}\``)
    expect(run.markdown.out).toContain(`### \`${decomposed}\``)
  })

describe("tl account's renames and names through the CLI", () => {
  it.live(
    "composes a rename, an edit and a deletion, with full ids",
    () => withAccountState(renameEditDelete),
    endToEndMillis,
  )

  it.live(
    "keeps two Unicode spellings of one name apart",
    () => withAccountState(twoSpellings),
    endToEndMillis,
  )
})
