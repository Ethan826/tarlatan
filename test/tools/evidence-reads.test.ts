// evidence.py refuses when it cannot read `tl` (dogfood-58 ruling 7, fact
// 7). All three commands exit 1 and run no command that writes when
// `status` exits nonzero, prints no JSON, has no open session, or has no
// current tree. `review` does the same when `next --json` exits nonzero or
// prints no JSON, and when its `gateOwed` is missing, is `Some` with no
// value or with a value that is not a client, or is `None` with a value.
// Each refuses too, naming the command of `tl`, when `gateOwed` is given
// twice, in either order, or `currentTree` is given twice (review mycc2osp
// F1). Counterexample: an unreadable `gateOwed` taken for "not owed"; a
// repeated key whose last value is kept.
import { describe, expect, it } from "@effect/vitest"
import { Clients } from "../../src/domain/clients.ts"
import {
  type Answer,
  answers,
  current,
  evidenceRun,
  goodEvidence,
  goodOutputs,
  nextJson,
  option,
  other,
} from "./evidence-fixtures.ts"
import { type Scratch, scriptMillis, withScratch } from "./stand-ins.ts"

/** One answer of `tl` that the script cannot use. */
interface Unreadable {
  readonly name: string
  readonly answer: Answer
}

/** The answers of `status` that leave no current tree. */
const statuses: ReadonlyArray<Unreadable> = [
  { name: "status exits 1", answer: { exit: 1, stderr: "tl: failed\n" } },
  { name: "status prints no JSON", answer: { stdout: "status: fine" } },
  {
    name: "status has no open session",
    answer: {
      stdout: JSON.stringify({ report: { state: { _tag: "NoSession" } } }),
    },
  },
  {
    name: "status has no current tree",
    answer: {
      stdout: JSON.stringify({
        report: { state: { session: { currentTree: option(undefined) } } },
      }),
    },
  },
]

/** The answers of `next --json` whose `gateOwed` cannot be read. */
const nexts: ReadonlyArray<Unreadable> = [
  { name: "next exits 1", answer: { exit: 1 } },
  { name: "next prints no JSON", answer: { stdout: "next: review" } },
  { name: "gateOwed is missing", answer: { stdout: JSON.stringify({}) } },
  {
    name: "gateOwed is Some with no value",
    answer: { stdout: nextJson({ _tag: "Some" }) },
  },
  {
    name: "gateOwed is Some with a value that is not a client",
    answer: { stdout: nextJson(option("gemini")) },
  },
  {
    name: "gateOwed is None with a value",
    answer: { stdout: nextJson({ _tag: "None", value: Clients.Codex }) },
  },
]

/** Checks that `command` refuses over `tl`'s answer to `key`. */
const refusalChecked =
  (command: string, key: string, each: Unreadable) => (scratch: Scratch) => {
    const { run, writes } = evidenceRun(scratch, command, {
      evidence: goodEvidence,
      outputs: goodOutputs,
      tl: { ...answers(true), [key]: each.answer },
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain("evidence.py refused")
    expect(writes).toEqual([])
  }

/**
 * `gateOwed` given twice, in the order `first`, `second`: a reader that
 * keeps the last one would skip the evidence or check it (review mycc2osp
 * F1).
 */
const twoGates = (first: unknown, second: unknown) => ({
  stdout:
    `{"_tag":"NextSummary","gateOwed":${JSON.stringify(first)},` +
    `"gateOwed":${JSON.stringify(second)},"lines":[]}`,
})

/** `currentTree` given twice, another tree first and the current last. */
const twoTrees = {
  stdout:
    `{"report":{"state":{"session":{` +
    `"currentTree":${JSON.stringify(option(other))},` +
    `"currentTree":${JSON.stringify(option(current))}}}}}`,
}

/** The answers with a key repeated, and the command that printed them. */
const repeats: ReadonlyArray<Unreadable & { readonly shown: string }> = [
  {
    name: "gateOwed given as Some(codex), then None",
    answer: twoGates(option(Clients.Codex), option(undefined)),
    shown: "tl next --json",
  },
  {
    name: "gateOwed given as None, then Some(codex)",
    answer: twoGates(option(undefined), option(Clients.Codex)),
    shown: "tl next --json",
  },
]

/** Checks that `command` refuses a repeated key, naming the command. */
const repeatChecked =
  (command: string, key: string, answer: Answer, shown: string) =>
  (scratch: Scratch) => {
    const { run, writes } = evidenceRun(scratch, command, {
      evidence: goodEvidence,
      outputs: goodOutputs,
      tl: { ...answers(true), [key]: answer },
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain(
      `evidence.py refused: ${shown}: a key is given twice`,
    )
    expect(writes).toEqual([])
  }

describe("evidence.py refuses a key that tl repeats (review F1)", () => {
  for (const each of repeats) {
    const checked = repeatChecked("review", "next", each.answer, each.shown)
    it.effect(`review: ${each.name}`, () => withScratch(checked), scriptMillis)
  }
  for (const command of ["record", "review", "close"]) {
    const checked = repeatChecked(command, "status", twoTrees, "tl status")
    it.effect(
      `${command}: currentTree given twice`,
      () => withScratch(checked),
      scriptMillis,
    )
  }
})

describe("evidence.py refuses when it cannot read tl (fact 7)", () => {
  for (const command of ["record", "review", "close"])
    for (const each of statuses)
      it.effect(
        `${command}: ${each.name}`,
        () => withScratch(refusalChecked(command, "status", each)),
        scriptMillis,
      )
  for (const each of nexts)
    it.effect(
      `review: ${each.name}`,
      () => withScratch(refusalChecked("review", "next", each)),
      scriptMillis,
    )
})
