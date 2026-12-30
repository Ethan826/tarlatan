// The base-commit golden of dogfood-56 fact 13: for logs with no
// `FindingSettled`, what commit db77695, the session's base, gave the
// scenarios of settle-free-scenarios.ts. The golden,
// test/fixtures/settle-free/db77695-outputs.json, holds each output under
// its key, every run-specific value written as a placeholder: the paths
// and session id `normalized` replaces, and in a brief every operation id
// as well (`normalizedWithOps`, window-briefs-golden.ts).
//
// This module, settle-free-scenarios.ts and settle-free-baseline.test.ts
// use only harness and source APIs db77695 has. The coordinator copies the
// three into a checkout of db77695, runs the baseline test there with
// TL_SETTLE_FREE_GOLDEN_OUT naming this worktree's golden, and removes the
// copies. The command, run from this worktree's root as one line, its
// pieces joined by spaces, with `$base` the checkout of db77695:
//
//   here="$PWD" && cp test/program/settle-free-golden.ts
//   test/program/settle-free-scenarios.ts
//   test/program/settle-free-baseline.test.ts "$base/test/program/" &&
//   (cd "$base" && TL_SETTLE_FREE_GOLDEN_OUT=
//   "$here/test/fixtures/settle-free/db77695-outputs.json"
//   bun --bun vitest run test/program/settle-free-baseline.test.ts);
//   rm "$base/test/program/settle-free-golden.ts"
//   "$base/test/program/settle-free-scenarios.ts"
//   "$base/test/program/settle-free-baseline.test.ts"
//
// with no space after `TL_SETTLE_FREE_GOLDEN_OUT=`; `generateCommand`
// holds it exactly, and the golden records it. In that mode the test
// writes each output, then compares against what it wrote. The
// implementer does not write the golden.
import { Option, Schema } from "effect"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { repositoryRoot } from "./session-harness-constants.ts"

/** Where the golden lies in this worktree. */
export const goldenPath =
  `${repositoryRoot}/test/fixtures/settle-free/` + "db77695-outputs.json"

/** The copy-and-run command that generates the golden (module comment). */
export const generateCommand = [
  'here="$PWD" && cp test/program/settle-free-golden.ts',
  "test/program/settle-free-scenarios.ts",
  'test/program/settle-free-baseline.test.ts "$base/test/program/" &&',
  '(cd "$base" && TL_SETTLE_FREE_GOLDEN_OUT=' +
    '"$here/test/fixtures/settle-free/db77695-outputs.json"',
  "bun --bun vitest run test/program/settle-free-baseline.test.ts);",
  'rm "$base/test/program/settle-free-golden.ts"',
  '"$base/test/program/settle-free-scenarios.ts"',
  '"$base/test/program/settle-free-baseline.test.ts"',
].join(" ")

/** The golden to write when generating; none otherwise. */
export const writingTo = Option.fromNullishOr(
  process.env.TL_SETTLE_FREE_GOLDEN_OUT,
)

/** The golden this run reads: the one it writes when generating. */
const goldenFile = () => Option.getOrElse(writingTo, () => goldenPath)

/** The golden file's shape: the command, and each output by its key. */
const Golden = Schema.fromJsonString(
  Schema.Struct({
    generatedBy: Schema.String,
    outputs: Schema.Record(Schema.String, Schema.String),
  }),
)

/** The golden file's contents. */
type Golden = typeof Golden.Type

/** The golden; empty when the file is absent or not of its shape. */
const goldenNow = (): Golden => {
  const empty: Golden = { generatedBy: generateCommand, outputs: {} }
  return existsSync(goldenFile())
    ? Option.getOrElse(
        Schema.decodeUnknownOption(Golden)(readFileSync(goldenFile(), "utf8")),
        () => empty,
      )
    : empty
}

/** The golden output under `key`; a text naming the gap when it has none. */
export const goldenOutput = (key: string) =>
  goldenNow().outputs[key] ?? `no golden output ${key} in ${goldenFile()}`

/** Writes `text` as the golden output under `key`, keeping the rest. */
export const writeGoldenOutput = (key: string, text: string) => {
  const golden = goldenNow()
  const file = goldenFile()
  if (!existsSync(dirname(file))) mkdirSync(dirname(file))
  const written: Golden = {
    generatedBy: generateCommand,
    outputs: { ...golden.outputs, [key]: text },
  }
  writeFileSync(file, `${JSON.stringify(written, null, 2)}\n`)
}
