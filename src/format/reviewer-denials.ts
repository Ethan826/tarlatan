// The reviewers' denial rules: Claude's, `reviewerDenialRule` (design
// ruling 7; dogfood-26 ruling 11), and the Codex reviewer's,
// `codexReviewerDenialRule` (dogfood-33 ruling 5). They moved here from
// denials.ts, which re-exports both, when owner rulings R6 and R7 would
// have taken that module past 250 lines. Like denials.ts, this module
// imports neither brief, since task-review-brief.ts imports brief.ts and
// either home would make a cycle. Both rules open with the same
// sentences, and Claude's keeps its bytes but for R7's sentence.

/**
 * The opening every reviewer's rule shares: a denied read is routing, so
 * the reviewer reads the same file with another allowed command or its
 * file-reading tool; a denied effect is a stop, quoted in the reply
 * (design ruling 7; the owner's ruling of 2026-12-01). By owner ruling R7
 * of 2026-12-09, after Pinnule's report of a Claude review that stopped on
 * a fact its allowed commands could not check, a task fact the reviewer
 * cannot verify is not a stop: it names the fact, as a finding if it
 * matters, and continues.
 */
const reviewerRuleOpening =
  "If a read is denied, that is routing, not a stop: read the same file\n" +
  "with another command you are allowed, or with your file-reading tool.\n" +
  "If the effect itself is denied (a path outside the working directory,\n" +
  "a protected path, the purpose of a refused command), quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A task fact you cannot verify with the commands you are allowed is\n" +
  "not a reason to stop: name it in your reply (as a finding if it\n" +
  "matters), and continue.\n"

/**
 * The denial rule of a reviewer (design ruling 7; the owner's ruling of
 * 2026-12-01, which dogfood-26 ruling 11 brings to the review briefs):
 * `reviewerRuleOpening`, then the exception that a tool's failed
 * temporary or cache write, when the command still ran and printed its
 * result, is not a denial (owner, 2026-12-03). A reviewer that stops
 * writes the line `Review incomplete: <reason>` on its own line, outside
 * any fence or quote, right before its final JSON block, so the review is
 * never read as passing (review-incomplete.ts). It was `stopRule` before
 * dogfood-26. Since dogfood-33 (ruling 5) Claude's review brief alone
 * carries it.
 */
export const reviewerDenialRule =
  reviewerRuleOpening +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue. If you stop before the review is done,\n" +
  "write the line `Review incomplete: <reason>` on its own line, outside\n" +
  "any fence or quote, directly before your final JSON block, so the\n" +
  "review is not read as passing."

/**
 * The Codex reviewer's writes (dogfood-33 ruling 5), in place of
 * {@link reviewerDenialRule}'s exception for a failed temporary or cache
 * write: such files go under the writable `$TMPDIR`, and a refused write
 * the reviewer makes anywhere, `$TMPDIR` included, is a denial.
 */
const codexWrites =
  "Put temporary files and caches under `$TMPDIR`; if a write you make\n" +
  "anywhere else is refused, that is a denial. A write refused under\n" +
  "`$TMPDIR` is not expected: it is a denial too, not a reason to write\n" +
  "elsewhere.\n"

/**
 * What the Codex reviewer's sandbox refuses whatever the filesystem
 * grants, by the owner's session ruling R1 of 2026-12-09
 * (research/live/reviewer-process-probe-2026-12-09.md): no process
 * listing, so checks run in the foreground, bounded, never watched in the
 * background; a `sh` or `bash` here-document's input goes to a file under
 * `$TMPDIR`. A check that cannot run for these reasons, or (owner ruling
 * R6) a command that fails because a tool it runs was refused a write, a
 * process list or a system service outside `$TMPDIR`, is reported as not
 * runnable in the sandbox, with the error, and the review continues,
 * since the owner's check runs the full suite. By owner ruling R4, Xcode
 * tools' cache and fs-event diagnostics are not a denial when the command
 * succeeds.
 */
const codexSandboxLimits =
  "Process listing (`ps`, `pgrep`, `top`) is not available in the\n" +
  "sandbox, so run each check in the foreground, bounded where you can\n" +
  "(for example `timeout 600 <command>`), and read its output; never\n" +
  "start a check in the background to watch it. In a `sh` or `bash`\n" +
  "script, write a here-document's input to a file under `$TMPDIR`\n" +
  "instead (zsh's here-documents work). If a check cannot finish or\n" +
  "cannot run for one of these reasons, or a command fails because a\n" +
  "tool it runs was refused a write, a process list or a system service\n" +
  "outside `$TMPDIR` (a cache, a shim, a token, `ps`), that is not a\n" +
  "denial and not a reason to stop: report that check as not runnable in\n" +
  "the sandbox, with the error, and continue the review; the owner's\n" +
  "check runs the full suite.\n" +
  "Diagnostics from git, `python3`, `xcrun`, `xcodebuild` or another\n" +
  "Xcode tool, such as a cache file it could not create or a cache or\n" +
  "fs-event warning, are harmless when the command succeeds, and are not\n" +
  "a denial.\n"

/**
 * The Codex reviewer's last sentences: a write the reviewer itself aims
 * outside `$TMPDIR`, or at a protected path, still stops the review
 * (owner ruling R6), and a stopped review writes the marker.
 */
const codexStop =
  "A denied effect of your own (a write you aim outside `$TMPDIR`, or at\n" +
  "a protected path) still stops the review, as above. If you\n" +
  "stop before the review is done, write the line\n" +
  "`Review incomplete: <reason>` on its own line, outside any fence or\n" +
  "quote, directly before your final JSON block, so the\n" +
  "review is not read as passing."

/**
 * The Codex reviewer's denial rule (dogfood-33 ruling 5), shared by the
 * Codex review brief and the task review brief: `reviewerRuleOpening`,
 * `codexWrites`, `codexSandboxLimits` and `codexStop`.
 */
export const codexReviewerDenialRule =
  reviewerRuleOpening + codexWrites + codexSandboxLimits + codexStop
