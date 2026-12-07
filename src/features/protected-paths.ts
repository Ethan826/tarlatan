// The end-of-step check (Codex editing design, "Protected names at any
// depth"; owner, D2 and D3 of 2026-12-07): after every implement and
// correct attempt, of either client, the paths changed between the
// attempt's start tree and its end tree are judged by their components.
// Claude's settings protect the names at any depth only for its file
// tools, and Codex's profile only for paths present at launch, so an
// agent can still create a protected file in a new directory; this check
// catches that afterwards. The changed paths come from `git diff-tree -r
// -z --no-renames`, so a rename shows as its deleted source and its added
// destination, and both are judged. Pure: Program reads the trees.
import { PathsDeleted } from "../domain/editing-events.ts"
import type { OpId } from "../domain/ids.ts"
import type { ProjectEvent } from "../domain/project-event.ts"
import type { SessionId } from "../domain/session.ts"
import { Array as Arr, Option, Schema } from "effect"
import { type PathChange, PathChangeStatuses } from "../domain/change-events.ts"
import {
  ProtectedPathChanged,
  type StepOutcome,
  Success,
  Unclassified,
} from "../domain/outcomes.ts"
import { hasProtectedComponent } from "../domain/protected-names.ts"
import { type Role, Roles } from "../domain/roles.ts"

/**
 * The outcome of an editing attempt whose changed paths could not be read:
 * `Unclassified`, which is unusable, so an attempt the check could not
 * judge never passes as clean (the stricter option; the way on is
 * `back-up`).
 */
export const uncheckedOutcome: StepOutcome = new Unclassified()

/**
 * Every changed path, in the order given, any of whose components is a
 * protected name, compared without letter case: added, modified, deleted,
 * its type or only its mode changed. `docs/AGENTS.md.bak` is not one;
 * `x/.claude/y` and `Sub/agents.md` are.
 */
export const protectedPathsChanged = (
  changes: ReadonlyArray<PathChange>,
): ReadonlyArray<string> =>
  Arr.filter(Arr.map(changes, pathOf), hasProtectedComponent)

/**
 * Every deleted path of any name, in the order given (D3): listed for the
 * owner and the next reviewer, never refused. Claude's editing profile
 * cannot delete; Codex can, with `apply_patch` or `rm`.
 */
export const deletedPaths = (
  changes: ReadonlyArray<PathChange>,
): ReadonlyArray<string> => Arr.map(Arr.filter(changes, isDeletion), pathOf)

/**
 * Whether an attempt of `role` that the client classified `outcome` is
 * judged by the check: an implement or correct whose client verdict is
 * `Success` (D2: "after every implement and correct attempt"; the client's
 * verdict comes first). A review is not judged: its profiles allow no
 * write, and the next step's snapshot judges drift.
 */
export const needsProtectedCheck = (
  role: Role,
  outcome: StepOutcome,
): boolean => role !== Roles.Reviewer && Schema.is(Success)(outcome)

/**
 * An editing attempt's outcome after the check: a clean `Success` whose
 * attempt changed a protected path becomes {@link ProtectedPathChanged}
 * with those paths, which is unusable (D2). The client's own verdict comes
 * first, so any other outcome stays as it is, and a clean attempt that
 * changed no protected path stays `Success`.
 */
export const checkedEditingOutcome = (
  outcome: StepOutcome,
  changes: ReadonlyArray<PathChange>,
): StepOutcome =>
  Schema.is(Success)(outcome)
    ? Option.getOrElse(protectedOutcome(changes), () => outcome)
    : outcome

/** The protected outcome for `changes`; none when no protected path changed. */
const protectedOutcome = (
  changes: ReadonlyArray<PathChange>,
): Option.Option<StepOutcome> =>
  Arr.match(protectedPathsChanged(changes), {
    onEmpty: () => Option.none(),
    onNonEmpty: (paths) => Option.some(new ProtectedPathChanged({ paths })),
  })

/** A change's path. */
const pathOf = (change: PathChange): string => change.path

/** Whether a change deleted its path. */
const isDeletion = (change: PathChange): boolean =>
  change.status === PathChangeStatuses.Deleted

/**
 * The paths attempt `opId` deleted, as its `PathsDeleted` in `events`
 * records them (D3); none when it recorded none. The next review's brief
 * lists them.
 */
export const deletedPathsOf = (
  events: ReadonlyArray<ProjectEvent>,
  opId: OpId,
): ReadonlyArray<string> =>
  Option.match(
    Arr.findLast(deletionsIn(events), (deleted) => deleted.opId === opId),
    { onNone: () => [], onSome: (deleted) => deleted.paths },
  )

/**
 * Every `PathsDeleted` of session `sessionId` in `events`, in log order
 * (D3): what `status` shows.
 */
export const sessionDeletions = (
  events: ReadonlyArray<ProjectEvent>,
  sessionId: SessionId,
): ReadonlyArray<PathsDeleted> =>
  Arr.filter(deletionsIn(events), (deleted) => deleted.sessionId === sessionId)

/** Every `PathsDeleted` in `events`, in log order. */
const deletionsIn = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyArray<PathsDeleted> => Arr.filter(events, Schema.is(PathsDeleted))
