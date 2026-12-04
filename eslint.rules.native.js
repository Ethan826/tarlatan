// The native array, string and Object methods that core layers may not
// call, for no-restricted-properties.
import { effectModules } from "./eslint.rules.effect-modules.js"

const nativeArrayMethods = [
  "map",
  "filter",
  "some",
  "every",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "reduce",
  "reduceRight",
  "flatMap",
  "flat",
  "forEach",
  "includes",
  "indexOf",
  "lastIndexOf",
  "slice",
  "concat",
  "join",
  "sort",
  "toSorted",
  "reverse",
  "toReversed",
  "at",
  "fill",
  "splice",
  "toSpliced",
]
const nativeStringMethods = [
  "split",
  "trim",
  "trimStart",
  "trimEnd",
  "toLowerCase",
  "toUpperCase",
  "startsWith",
  "endsWith",
  "replace",
  "replaceAll",
  "padStart",
  "padEnd",
  "substring",
  "charAt",
  "repeat",
  "localeCompare",
  "normalize",
]

export const nativeMethods = [
  ...nativeArrayMethods.map((property) => ({
    property,
    allowObjects: effectModules,
    message:
      `Native array method; use Array.${property === "at" ? "get" : property}` +
      ` or the nearest Array module function.`,
  })),
  ...nativeStringMethods.map((property) => ({
    property,
    allowObjects: effectModules,
    message:
      "Native string method; use the String module (String.split, " +
      "String.trim, ...).",
  })),
  {
    object: "Object",
    message: "Native Object functions; use the Record and Struct modules.",
  },
]
