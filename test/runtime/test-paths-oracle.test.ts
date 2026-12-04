// The path oracle (design, "Oracle"; plan Task 1.2; dogfood-10 ruling 14).
// It judges `tl-test`'s checks on files, Task 1.1's text checks
// (`testFileRefusal`) and Task 1.2's `inspectTestFile`, against semantics
// written in test-paths-oracle.ts without calling them or sharing their
// code, in both directions: every input the checks accept, the oracle
// accepts, and every input they refuse, it refuses for the same reason.
//
// The bound (ruling 14; the design's, arguments up to 12 characters over
// five symbols, is about 2.4e8 and cannot finish). Arguments are every
// sequence of one to four tokens from `a`, `.`, `..`, `/`, `-`, `t` and
// `.test`, which include the tree's names: an entry is named `a` when it
// is the first in its directory and `.test` when it is the second. Patterns
// are every sequence of one to three segments, joined by `/`, of the forms
// `*`, `**`, `a`, `.test`, `*.test`, `a.test`, `*a` and `a*`. Trees are
// every shape of at most two levels with at most two entries per
// directory, and a seeded sample of 500 shapes of three levels; each entry
// is a regular file, a directory, a FIFO, a link to the worktree's root
// (inside) or a link to a directory outside. For a three-level tree the
// tokens also include the path of each directory at the second level, so
// that its entries can be named in four tokens. The bound is evidence,
// not proof.
//
// The text checks are judged on every argument and pattern. The tree
// check is judged on every tree and every argument the text checks pass
// on to it, those without a leading `-` that are plain, against both the
// tree's model and an lstat-and-realpath reference on disk (review finding
// F10). Each argument accepted at the tree's real root is judged again at
// the same tree reached through a link to its parent, where both must say
// `outside-worktree`: a check that dropped its realpath containment would
// accept it. The file check runs on a guarded probe whose realpath refuses
// anything but a regular file and records it, so a check that took a real
// path before its lstat checks fails here instead of hanging on a FIFO.
import { describe, expect, it } from "@effect/vitest"
import { Console, Effect, Option, Result } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { TestRefusalReasons } from "../../src/domain/test-runs.ts"
import {
  compileTestPatterns,
  testFileRefusal,
} from "../../src/features/test-arguments.ts"
import { inspectTestFileWith } from "../../src/runtime/test-paths.ts"
import { guardedProbe } from "./test-path-probes.ts"
import {
  build,
  contents,
  makeFifos,
  plainOf,
  sampleThree,
  secondLevelDirectories,
} from "./test-paths-oracle.ts"
import {
  accepted,
  baseTokens,
  oracleDisk,
  oracleText,
  oracleTree,
  segmentForms,
  sequences,
} from "./test-paths-oracle-checks.ts"

/** The seed of the three-level sample, recorded with the input count. */
const seed = 20261130

/** How many three-level trees the sample holds (ruling 14: at least 500). */
const sampledTrees = 500

/** A check's result as the oracle words it: "accepted" or the refusal's reason.
 * */
const reasonFrom = (
  result: Result.Result<void, { readonly reason: string }>,
) => (Result.isSuccess(result) ? accepted : result.failure.reason)

/** The most disagreements a failure lists. */
const shownDisagreements = 20

/**
 * Builds every tree on disk, each in its own directory, beside one
 * directory outside them all and a link, `linked`, to their parent.
 */
const builtTrees = () => {
  const base = realpathSync(mkdtempSync(`${tmpdir()}/tl-test-oracle-`))
  const outside = `${base}/outside`
  mkdirSync(outside)
  writeFileSync(`${outside}/a`, "")
  mkdirSync(`${outside}/.test`)
  writeFileSync(`${outside}/.test/a`, "")
  symlinkSync(base, `${base}/linked`)
  const twoLevels = contents(2)
  expect(twoLevels.length).toBe(1261)
  const trees = [...twoLevels, ...sampleThree(seed, sampledTrees)].map(
    (content, index) => ({
      content,
      root: `${base}/tree-${String(index)}`,
      linkedRoot: `${base}/linked/tree-${String(index)}`,
      extraTokens:
        index < twoLevels.length ? [] : secondLevelDirectories(content),
    }),
  )
  const fifos: Array<string> = []
  for (const tree of trees) {
    mkdirSync(tree.root)
    build(tree.root, tree.content, tree.root, outside, fifos)
  }
  makeFifos(base, fifos)
  return trees
}

describe("the path oracle (ruling 14)", () => {
  it(
    "agrees with the text checks on every argument and pattern: 584 " +
      "patterns times 2800 arguments",
    () => {
      const argumentsOf = sequences(baseTokens, 4, "")
      const patterns = sequences(segmentForms, 3, "/")
      let inputs = 0
      const disagreements: Array<string> = []
      for (const pattern of patterns) {
        const matcher = compileTestPatterns([pattern])
        for (const argument of argumentsOf) {
          inputs += 1
          const checked = testFileRefusal(matcher, argument)
          const reason = Option.isSome(checked)
            ? checked.value.reason
            : accepted
          const expected = oracleText(argument, pattern)
          if (reason !== expected && disagreements.length < shownDisagreements)
            disagreements.push(
              `${pattern} ${JSON.stringify(argument)}: checks ${reason}, ` +
                `oracle ${expected}`,
            )
        }
      }
      expect(inputs).toBe(584 * 2800)
      expect(disagreements).toEqual([])
    },
    600_000,
  )

  it.effect(
    `agrees with inspectTestFile on every tree and plain argument (seed ` +
      `${String(seed)}, ${String(sampledTrees)} sampled)`,
    () =>
      Effect.gen(function* () {
        const trees = builtTrees()
        const guarded = guardedProbe()
        const check = inspectTestFileWith(guarded.probe)
        const reasonAt = (root: string, argument: string) =>
          Effect.map(Effect.result(check(root, argument)), reasonFrom)
        const basePlain = plainOf(baseTokens)
        let inputs = 0
        let linkedInputs = 0
        const disagreements: Array<string> = []
        const note = (text: string) => {
          if (disagreements.length < shownDisagreements)
            disagreements.push(text)
        }
        for (const tree of trees) {
          const candidates =
            tree.extraTokens.length === 0
              ? basePlain
              : plainOf([...baseTokens, ...tree.extraTokens])
          for (const argument of candidates) {
            inputs += 1
            const reason = yield* reasonAt(tree.root, argument)
            const model = oracleTree(tree.content, argument)
            const disk = oracleDisk(tree.root, argument)
            if (reason !== model || disk !== model)
              note(
                `${tree.root} ${argument}: checks ${reason}, model ${model}, ` +
                  `disk ${disk}`,
              )
            if (model !== accepted) continue
            linkedInputs += 1
            const linked = yield* reasonAt(tree.linkedRoot, argument)
            const linkedDisk = oracleDisk(tree.linkedRoot, argument)
            if (
              linked !== TestRefusalReasons.OutsideWorktree ||
              linkedDisk !== TestRefusalReasons.OutsideWorktree
            )
              note(
                `${tree.linkedRoot} ${argument}: checks ${linked}, disk ` +
                  `${linkedDisk}, expected outside-worktree`,
              )
          }
        }
        yield* Console.log(
          `path oracle, tree part: seed ${String(seed)}, ` +
            `${String(trees.length)} trees, ` +
            `${String(inputs)} inputs, ${String(linkedInputs)} more through ` +
            `a linked root`,
        )
        expect(inputs).toBeGreaterThan(trees.length)
        expect(linkedInputs).toBeGreaterThan(0)
        expect(guarded.violations).toEqual([])
        expect(disagreements).toEqual([])
      }),
    600_000,
  )
})
