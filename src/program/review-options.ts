// The owner's options for `review` and why a review stops in its own steps;
// apart from review.ts so that module stays within its length.
import type { Cause } from "effect"
import type { Review } from "../domain/session.ts"
import type { ReviewerFailure } from "./review-clients.ts"
import type { HandoffGitFailure } from "./session-git.ts"
import type {
  CheckOutputChanged,
  CheckOutputUnreadable,
} from "./check-output-errors.ts"
import type {
  BriefTooLarge,
  ChangedPathsUnread,
  ChangePatchChanged,
  ChangePatchUnreadable,
  EarlierChangeUncompared,
  FileNotUtf8,
  RecordedFileChanged,
  TaskFileChanged,
} from "./session-errors.ts"

/** The owner's options for `review`. */
export interface ReviewOptions {
  /**
   * `--waive`: the owner consents to waive a quota hold of the chosen
   * client for this launch.
   */
  readonly waive: boolean
  /**
   * `--attest`: quiescence and inspection since the last attempt (decision
   * P12).
   */
  readonly attest: boolean
  /**
   * The command with `--client`, `--scope` and `--reason` as given; a
   * review with none of them when absent.
   */
  readonly command?: Review
}

/**
 * Why a review stopped in its own steps, before or around the launch; a
 * logged change's patch that changed or cannot be read among them
 * (dogfood-25 owner ruling 14), a brief too large for one argument
 * with every patch a pointer (finding F1 of review mxdl9zjt-ac9eg2), an
 * output file of the check on the tree that changed or is missing
 * (dogfood-27 ruling 6), and an earlier change whose paths could not be
 * compared with the tree (dogfood-37 ruling 3).
 */
export type ReviewFailure =
  | HandoffGitFailure
  | BriefTooLarge
  | CheckOutputChanged
  | CheckOutputUnreadable
  | TaskFileChanged
  | RecordedFileChanged
  | FileNotUtf8
  | ChangedPathsUnread
  | ChangePatchChanged
  | ChangePatchUnreadable
  | EarlierChangeUncompared
  | ReviewerFailure
  | Cause.NoSuchElementError
