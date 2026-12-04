// What a brief says a denial means (design ruling 7; dogfood-18 owner
// ruling 6; Pinnule item 15). The implement and correct briefs carry the
// whole rule in their "Denials" section: route a refused read or edit
// inside the working directory to the file tools, and stop on a refused
// effect. The review and task-review briefs carry only the stop half, in
// "If something is denied": a reviewer has no file tools to be routed to.
// Both texts live here, in a module that imports neither brief, since
// task-review-brief.ts already imports brief.ts and either home would make
// a cycle.

/**
 * The stop rule of a reviewer (design ruling 7, the stop half; review
 * M5): a reviewer has no file tools to be routed to, so a denial is a
 * stop. A tool's failed temporary or cache write, when the command still
 * ran and printed its result, is not a denial (owner, 2026-12-03): the
 * first live task review stopped on macOS git's `xcrun_db` cache warning
 * under Codex's read-only sandbox. The review brief and the task-review
 * brief both carry it, byte for byte (dogfood-18 owner ruling 6).
 */
export const stopRule =
  "If a command, a read or any other action is denied, quote the denial\n" +
  "in your reply and stop. Do not reach the same effect another way.\n" +
  "A warning that a tool could not write a temporary or cache file, when\n" +
  "the command still ran and printed its result, is not a denial: note it\n" +
  "in your reply and continue."

/**
 * The body of the implement and correct briefs' "Denials" section, in the
 * owner's wording (design ruling 7; dogfood-18 owner ruling 6, with the
 * owner's ruling 4 of 2026-12-03 that the agent does not delete files):
 * Bash runs only the commands the brief names; a refused read or edit
 * inside the working directory goes to the Read, Edit and Write tools; a
 * refused effect is quoted in the handoff and stops the agent; a tool's
 * failed temporary or cache write, when the command still ran, is not a
 * denial; and files to delete are listed for the coordinator.
 */
export const denialsRule =
  "Bash runs only the commands named above. Read and edit files inside\n" +
  "the working directory with the Read, Edit and Write tools: when Bash\n" +
  "refuses such a read or edit, use those tools instead. When the effect\n" +
  "itself is refused (a path outside the working directory, a protected\n" +
  "path, the purpose of a refused command such as `git commit`), quote\n" +
  "the denial in your handoff and stop. A warning that a tool could not\n" +
  "write a temporary or cache file, when the command still ran and\n" +
  "printed its result, is not a denial: note it and continue. Do not\n" +
  "delete files: list each file to delete in your handoff, and the\n" +
  "coordinator deletes it."
