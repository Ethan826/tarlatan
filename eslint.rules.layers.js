// The layer edges (who may import whom) and the import rule built from them.
import { throwingImports } from "./eslint.rules.effect.js"

// Layer edges (decision-core-architecture): who may import whom.
export const layers = [
  "domain",
  "features",
  "format",
  "runtime",
  "program",
  "facade",
]
export const mayImport = {
  domain: [],
  features: ["domain"],
  format: ["domain"],
  runtime: ["domain"],
  program: ["domain", "features", "format", "runtime"],
  facade: ["domain", "features", "format", "program"],
}
export const importRule = (layer) => [
  "error",
  {
    paths: [throwingImports],
    patterns: [
      {
        group: layers
          .filter(
            (other) => other !== layer && !mayImport[layer].includes(other),
          )
          .flatMap((other) => [`**/${other}`, `**/${other}/**`]),
        message:
          `${layer} may import only ` +
          `${mayImport[layer].join(", ") || "nothing"} ` +
          `from the other layers.`,
      },
      ...(["domain", "features", "format"].includes(layer)
        ? [
            {
              group: ["node:*", "bun", "bun:*"],
              message: "Core layers import effect and nothing else.",
            },
          ]
        : []),
    ],
  },
]
