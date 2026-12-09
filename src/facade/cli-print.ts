// How the CLI prints: a result encoded by its schema and laid out as
// indented JSON, `next` and `task status` as text unless `--json` is given,
// and a failure as the owner reads it, then any line held for after the
// result. It stands alone so cli.ts and cli-run.ts print the same way.
import { Cause, Console, Effect, Formatter, Option, Schema } from "effect"
import type { NextReport } from "../domain/next.ts"
import type { TaskStatusOutcome } from "../domain/task-status.ts"
import { NextReportJson, renderNext } from "../format/next.ts"
import { renderTaskStatus, TaskStatusJson } from "../format/task-status.ts"
import { linesAfterResult } from "../program/after-result.ts"
import type { ShowNext, ShowTaskStatus } from "./cli-arguments.ts"

/** The indent of printed JSON, in spaces. */
const jsonIndent = 2

/** The exit status of a command that failed. */
const failedStatus = 1

/**
 * The result of `effect`, encoded by `schema` and laid out as indented JSON.
 */
export const printed = <A, I, E, R>(
  schema: Schema.Codec<A, I>,
  effect: Effect.Effect<A, E, R>,
) =>
  Effect.map(Effect.flatMap(effect, Schema.encodeEffect(schema)), (encoded) =>
    Formatter.formatJson(encoded, { space: jsonIndent }),
  )

/**
 * `next`'s report as the owner asked for it: rendered as text, or with
 * `--json` encoded through its schema and laid out as indented JSON
 * (dogfood-14 owner ruling 5). The facade only chooses.
 */
export const nextPrinted = <E, R>(
  shown: ShowNext,
  report: Effect.Effect<NextReport, E, R>,
) =>
  shown.json ? printed(NextReportJson, report) : Effect.map(report, renderNext)

/**
 * `task status`'s report as the owner asked for it: rendered as text, or
 * with `--json` encoded through its schema, as `next` prints (dogfood-17
 * owner ruling 5).
 */
export const taskStatusPrinted = <E, R>(
  shown: ShowTaskStatus,
  report: Effect.Effect<TaskStatusOutcome, E, R>,
) =>
  shown.json
    ? printed(TaskStatusJson, report)
    : Effect.map(report, renderTaskStatus)

/**
 * A failure as the owner reads it: the error's fields, or the whole cause for a
 * defect.
 */
export const described = (cause: Cause.Cause<unknown>) =>
  Option.match(Cause.findErrorOption(cause), {
    onSome: (error) => Formatter.formatJson(error, { space: jsonIndent }),
    onNone: () => Cause.pretty(cause),
  })

/**
 * Runs a command's printing `run` and returns the exit status: its text on
 * stdout and 0, or its failure on stderr and 1; then, on stderr, each line
 * Program held for after the result (`linesAfterResult`, dogfood-31
 * ruling 6), so such a line always follows the result.
 */
export const printedWithStatus = <E, R>(run: Effect.Effect<string, E, R>) =>
  linesAfterResult(
    Effect.matchCauseEffect(run, {
      onFailure: (cause) =>
        Effect.as(Console.error(described(cause)), failedStatus),
      onSuccess: (text) => Effect.as(Console.log(text), 0),
    }),
  )
