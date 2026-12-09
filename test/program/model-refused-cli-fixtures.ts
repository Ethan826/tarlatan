// Test helper: the fake Codex of dogfood-31 ruling 6's CLI tests
// (`model-refused-cli.test.ts`, `model-refused-default-cli.test.ts`),
// which prints Codex 0.174.0's captured stream for a model the login does
// not offer and exits 1.
import { Array as Arr, String as Str } from "effect"
import { readFileSync } from "node:fs"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { fakeCodex, printed } from "./production-harness-clients.ts"

/** Codex 0.174.0's captured stream for a model the login does not offer. */
const refusedLines = Arr.filter(
  Str.split(
    readFileSync(
      "test/fixtures/clients/codex-model-refused-0.174.0.jsonl",
      "utf8",
    ),
    "\n",
  ),
  Str.isNonEmpty,
)

/** The fake `codex`, printing the refusal and exiting 1 instead. */
export const refusingCodex = fakeCodex.replace(
  printed(codexCompletedLines),
  `${printed(refusedLines)}exit 1\n`,
)
