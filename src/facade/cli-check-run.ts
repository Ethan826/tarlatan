// The Program call of `tl check` and `tl check waive` (dogfood-26 rulings
// 6 and 7), each over its own construction, which never opens the owner's
// shared ledger, its result printed as one JSON document. A check that ran
// prints its result, with its read outcome, whatever that outcome, so
// `Failed` and `NotRun` (`NotRun(TimedOut)` included) exit 0,
// except an output that could not be published: Program records
// `NotRun(OutputUnpublished)` and then fails, so stdout is empty and the
// exit is 1. A refusal prints nothing on stdout and exits 1. `--follow` is
// passed to
// the builder, which chooses `show` by it.
import { Match } from "effect"
import { CheckResult } from "../program/check-context.ts"
import { WaiverResult } from "../program/check-waive.ts"
import {
  productionCheck,
  productionWaive,
} from "../program/production-check.ts"
import type {
  RunCheckCommand,
  WaiveCheckCommand,
} from "./cli-check-commands.ts"
import { printed } from "./cli-print.ts"

/** The check commands. */
export type CheckCommand = RunCheckCommand | WaiveCheckCommand

/**
 * The check command `command` for the configuration at `configPath`, run
 * with tarlatan's own `environment` and printed as JSON.
 */
export const checkPrinted = (
  configPath: string,
  environment: Readonly<Record<string, string | undefined>>,
  command: CheckCommand,
) =>
  Match.valueTags(command, {
    RunCheckCommand: (check) =>
      printed(CheckResult, productionCheck(configPath, environment, check)),
    WaiveCheckCommand: (waive) =>
      printed(
        WaiverResult,
        productionWaive(configPath, environment, waive.note),
      ),
  })
