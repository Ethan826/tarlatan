// The paths of the change lists' histories (settlement-history.ts), so that
// every generated settlement is one `tl change --settles` accepts (review
// my7pzfyl-g3mm42 F2): each recorded finding names a file, as a line of
// it, itself, or its directory; each change changes one path; and a
// settlement follows a change only when the change changes a path the
// finding names (ruling 3), judged here from the events alone, and the
// change does not return to the tree the finding's review was handed
// (ruling 7, step 4). The model overrules no finding, and records each id
// once per review, so steps 2's other refusals never apply.
import { Array as Arr, Option, Schema, Struct } from "effect"
import {
  type PathChange,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import {
  ChangeRecorded,
  FindingSettled,
  FindingsRecorded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  isOverruleRecord,
  namedPath,
  namesPath,
} from "../../src/features/account-finding-shown.ts"
import { sessionId } from "./session-fixtures.ts"
import { handedTreeIn } from "./settlement-history-trees.ts"

/** The evidence every generated settlement carries. */
const evidence = "the change fixes it"

/** The file the generated findings are about. */
const fixedPath = "src/fixed.ts"

/** What a finding's `file` may be: a line of the file, it, its directory. */
const findingFiles = [`${fixedPath}:3`, fixedPath, "src"]

/** The file, modified. */
const modifiedFile: PathChange = {
  path: fixedPath,
  status: PathChangeStatuses.Modified,
}

/** The changes of the file, in statuses ruling 3 counts. */
const matchingPaths: ReadonlyArray<PathChange> = [
  modifiedFile,
  { path: fixedPath, status: PathChangeStatuses.Deleted },
  { path: fixedPath, status: PathChangeStatuses.ModeChanged },
]

/** Changes that only the directory names: a longer name, another file. */
const others: ReadonlyArray<PathChange> = [
  { path: `${fixedPath}x`, status: PathChangeStatuses.Modified },
  { path: "docs/other.md", status: PathChangeStatuses.Added },
]

/** The member of `members` that `choice` picks; `fallback` when empty. */
const pickOf = <A>(members: ReadonlyArray<A>, choice: number, fallback: A): A =>
  Option.getOrElse(
    Arr.get(members, Math.abs(choice) % members.length),
    () => fallback,
  )

/**
 * `event` as the step of `choice` appends it: a recorded finding naming
 * one of {@link findingFiles}; a change changing one path, one the
 * findings' file is when the step settles (an even `choice`), else any.
 */
export const filed =
  (choice: number) =>
  (event: ProjectEvent): ProjectEvent =>
    Schema.is(FindingsRecorded)(event)
      ? new FindingsRecorded({
          ...Struct.omit(event, ["_tag"]),
          findings: event.findings.map((finding) => ({
            ...finding,
            file: Option.some(pickOf(findingFiles, choice, fixedPath)),
          })),
        })
      : Schema.is(ChangeRecorded)(event)
        ? new ChangeRecorded({
            ...Struct.omit(event, ["_tag"]),
            paths: [pathOf(choice)],
          })
        : event

/** The one path the change of `choice` changes. */
const pathOf = (choice: number): PathChange =>
  pickOf(
    choice % 2 === 0 ? matchingPaths : [...matchingPaths, ...others],
    Math.floor(choice / 2),
    modifiedFile,
  )

/**
 * Whether ruling 3 holds for `finding` and `made`: the finding names a
 * file, a trailing line number removed, and the change changes it or a
 * path under it.
 */
const accepted = (finding: Finding, made: ChangeRecorded): boolean =>
  Option.exists(finding.file, (file) => {
    const named = file.replace(/:[0-9]+$/, "")
    return made.paths.some(
      (changed) =>
        changed.path === named || changed.path.startsWith(`${named}/`),
    )
  })

/**
 * Each settlement in `whole` that ruling 7 would refuse, judged on the
 * log before it, as text: its finding not recorded once by its review,
 * overruled, naming no file or no path its change changes by the command's
 * own `namesPath`, or its change logged to the tree that review was
 * handed. An overrule after the settlement refuses nothing (review
 * my943vyd-qvyyy3 F2). The properties expect none.
 */
export const refusedSettlements = (
  whole: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<string> =>
  whole.flatMap((settled, index) => {
    if (!Schema.is(FindingSettled)(settled)) return []
    const log = whole.slice(0, index)
    const label = `${settled.reviewOpId}:${settled.findingId}`
    const found = log
      .filter(Schema.is(FindingsRecorded))
      .filter((each) => each.reviewOpId === settled.reviewOpId)
      .flatMap((each) => each.findings)
      .filter((finding) => finding.id === settled.findingId)
    const change = log
      .filter(Schema.is(ChangeRecorded))
      .find((each) => each.opId === settled.changeOpId)
    const overruled = log.some(
      (event) =>
        isOverruleRecord(event) &&
        event.reviewOpId === settled.reviewOpId &&
        event.findingId === settled.findingId,
    )
    const named = Option.map(
      Option.flatMap(Arr.head(found), (finding) => finding.file),
      namedPath,
    )
    const times = String(found.length)
    return [
      ...(found.length === 1 ? [] : [`${label} recorded ${times} times`]),
      ...(overruled ? [`${label} overruled`] : []),
      ...(change !== undefined &&
      Option.exists(named, (path) =>
        change.paths.some((changed) => namesPath(path, changed.path)),
      )
        ? []
        : [`${label} names no changed path`]),
      ...(change !== undefined &&
      Option.contains(handedTreeIn(log, settled.reviewOpId), change.to)
        ? [`${label} restores its raised tree`]
        : []),
    ]
  })

/**
 * The settlement `tl change --settles` would add after `made`: of the
 * latest finding a review recorded in `log`, when ruling 3 holds for it,
 * unless `made` returns to the tree that review was handed; none when no
 * review recorded one.
 */
export const settledAfter = (
  log: ReadonlyArray<ProjectEvent>,
  made: ChangeRecorded,
): ReadonlyArray<ProjectEvent> => {
  const recorded = Arr.findLast(
    log.filter(Schema.is(FindingsRecorded)),
    (each) => each.findings.length > 0,
  )
  if (Option.isNone(recorded)) return []
  const each = recorded.value
  if (Option.contains(handedTreeIn(log, each.reviewOpId), made.to)) return []
  return each.findings
    .slice(0, 1)
    .filter((finding) => accepted(finding, made))
    .map(
      (finding) =>
        new FindingSettled({
          sessionId,
          reviewOpId: each.reviewOpId,
          findingId: finding.id,
          changeOpId: made.opId,
          evidence,
          summary: finding.summary,
        }),
    )
}
