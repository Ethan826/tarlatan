import { fileURLToPath } from "node:url"
import { buildConfig } from "../eslint.rules.js"
import { concatConfig, recursionConfig } from "../eslint.rules.recursion.js"

const root = fileURLToPath(new URL(".", import.meta.url))

export default [
  ...buildConfig({ tsconfigRootDir: root }),
  recursionConfig(root),
  concatConfig,
]
