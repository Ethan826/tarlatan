// Shared step of the `next` tests: the session state a log of events folds to.
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { foldSession } from "../../src/features/session.ts"

export const stateOf = (log: ReadonlyArray<ProjectEvent>) =>
  foldSession(log).state
