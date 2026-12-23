import { Array as Arr, String } from "effect"
import type { TaskRulingAdded } from "../domain/task-ruling-events.ts"
import {
  classifyTaskPaths,
  type TaskPathChecks,
  type TaskPathLocation,
} from "./task-review-paths.ts"

/** Scan the task and included rulings' text, excluding ruling metadata. */
export const pathsText = (
  task: string,
  rulings: ReadonlyArray<TaskRulingAdded>,
  location: TaskPathLocation,
): string =>
  taskPathSection(
    classifyTaskPaths([task, ...Arr.map(rulings, rulingBody)], location),
  )

/** The body of "Paths to check", shared by both task reviewers. */
export const taskPathSection = (paths: TaskPathChecks): string =>
  String.ReducerConcat.combineAll([
    "Outside the worktree\n",
    pathList(paths.outside),
    "\n\nWith a protected name\n",
    pathList(paths.protected),
    "\n\nFor each path listed, say whether the implementer must read it or ",
    "change it. Either client may be drawn to implement, so treat a path ",
    "outside the worktree as one it cannot read, and a protected path as one ",
    "it cannot change. Each one it must use is a finding. A path cited only ",
    "as a source or for the record is not.",
  ])

/** Each cleaned path as written, one per line, or none. */
const pathList = (paths: ReadonlyArray<string>): string =>
  Arr.isReadonlyArrayNonEmpty(paths)
    ? Arr.join(Arr.map(paths, pathLine), "\n")
    : "none"

const pathLine = (path: string): string => `- ${path}`

const rulingBody = (ruling: TaskRulingAdded): string => ruling.text
