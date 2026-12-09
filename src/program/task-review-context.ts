// What a task review runs over and is asked: its capabilities, context and
// options, and the reviewer's client; apart so that each step's module can
// name them without the command.
import { defaultRoleClients, Roles } from "../domain/roles.ts"
import { type InspectPath } from "../runtime/file-presence.ts"
import {
  type SessionCapabilities,
  type SessionSettings,
} from "./session-context.ts"
import { type ReadUncommitted } from "./worktree-uncommitted.ts"

/**
 * The capabilities a task review runs over: a session command's that it uses,
 * and the path inspection.
 */
export interface TaskReviewCapabilities extends Pick<
  SessionCapabilities,
  | "log"
  | "lock"
  | "startClient"
  | "readProcesses"
  | "ownProcessId"
  | "readClientVersion"
  | "stateFiles"
  | "checkWorktree"
  | "newId"
  | "show"
  | "announce"
  | "parentEnvironment"
  | "prepareCodexHome"
  | "walkFiles"
  | "removeTree"
  | "warn"
> {
  /**
   * Makes a path absolute, resolves it and says whether a regular file is there
   * (step 1).
   */
  readonly inspectPath: InspectPath
  /**
   * Whether the worktree is clean, or the digest of its uncommitted changes
   * (step 2; owner ruling R4, F3).
   */
  readonly readUncommitted: ReadUncommitted
}

/**
 * What a task review runs over; a session command's context plus `inspectPath`
 * is one.
 */
export interface TaskReviewContext {
  readonly capabilities: TaskReviewCapabilities
  readonly settings: Pick<
    SessionSettings,
    | "stateDir"
    | "pins"
    | "acceptedPins"
    | "models"
    | "testRoots"
    | "reviewerCacheVariables"
  >
}

/**
 * The owner's words for `task review`: the task file and the include files, in
 * their order.
 */
export interface TaskReviewOptions {
  readonly taskFile: string
  readonly includes: ReadonlyArray<string>
}

/**
 * The reviewer's client: Codex, the only task reviewer in v0.3.0 (design ruling
 * 1).
 */
export const reviewer = defaultRoleClients[Roles.Reviewer]
