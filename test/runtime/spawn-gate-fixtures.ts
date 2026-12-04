// Shared module sources of the spawn gate tests: the processes and version
// modules and the list of both.
// Split from spawn-gate.test.ts; its full header is in spawn-gate.test.ts.
import {
  gitModule,
  removeTreeModule,
  testGroupModule,
  testHolderModule,
} from "./process-gate-modules.ts"

const spawnModule = "../../src/runtime/spawn.ts"

export const processesModule = "../../src/runtime/processes.ts"

export const versionModule = "../../src/runtime/client-version.ts"

/** Every module that may start a process: git.ts and the six that may import
 * only `node:child_process`. */
export const processModules = [
  gitModule,
  spawnModule,
  processesModule,
  versionModule,
  testGroupModule,
  testHolderModule,
  removeTreeModule,
]
