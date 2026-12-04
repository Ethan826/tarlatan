// The restore oracle, ported as a bounded generated test: the restore matches
// the oracle over generated repositories.
import { describe, it } from "@effect/vitest"
import { GrammarState } from "./restore-oracle-fixtures.ts"
import {
  oracleTrial,
  oracleRuns,
  oracleSeed,
  oracleShrinks,
  oracleConcurrency,
  oracleMillis,
} from "./restore-oracle-trial.ts"

describe("the oracle, ported as a bounded generated test", () => {
  it.effect.prop(
    "restores exactly, refuses touching nothing, or reports, and never " +
      "loses an ignored file silently",
    { base: GrammarState, s1: GrammarState, s2: GrammarState },
    oracleTrial,
    {
      timeout: oracleMillis,
      arbitrary: {
        runs: oracleRuns,
        seed: oracleSeed,
        maxShrinks: oracleShrinks,
        concurrency: oracleConcurrency,
      },
    },
  )
})
