// How the CLI prints: a result encoded by its schema and laid out as
// indented JSON, `next` and `task status` as text unless `--json` is given,
// and a failure as the owner reads it. It stands alone so cli.ts and
// cli-run.ts print the same way.
import { Cause, Effect, Formatter, Option, Schema } from "effect"
import type { NextReport } from "../domain/next.ts"
import type { TaskStatusOutcome } from "../domain/task-status.ts"
import { NextReportJson, renderNext } from "../format/next.ts"
import { renderTaskStatus, TaskStatusJson } from "../format/task-status.ts"
import type { ShowNext, ShowTaskStatus } from "./cli-arguments.ts"

/** The indent of printed JSON, in spaces. */
const jsonIndent = 2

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
