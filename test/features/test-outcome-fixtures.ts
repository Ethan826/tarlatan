// Shared values of the test-outcome tests: the POSIX signals and an exit.
import { RunEnded, CommandExited } from "../../src/domain/test-holder.ts"

/**
 * A platform's signal numbers by name, as Node's `os.constants.signals`
 * gives them (F5 of correction 2): POSIX's numbers that macOS and Linux
 * share, and no signal 10, so a number the platform lacks is printed as
 * a number. SIGIOT shares SIGABRT's 6 after it, as on Linux.
 */
export const posixSignals = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGQUIT: 3,
  SIGILL: 4,
  SIGTRAP: 5,
  SIGABRT: 6,
  SIGIOT: 6,
  SIGFPE: 8,
  SIGKILL: 9,
  SIGSEGV: 11,
  SIGPIPE: 13,
  SIGALRM: 14,
  SIGTERM: 15,
}

export const exited = (code: number, elapsedMillis = 1234) =>
  new RunEnded({
    end: new CommandExited({ code }),
    limitSignalFirst: false,
    elapsedMillis,
  })
