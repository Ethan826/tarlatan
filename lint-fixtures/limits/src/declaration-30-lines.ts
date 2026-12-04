// Near miss: thirty spans exactly 30 lines; its five-line doc comment
// would make 35 if it counted.
/**
 * The doc comment above a declaration lies outside the
 * declaration's first and last tokens, so the budget
 * leaves it out.
 */
export const thirty = [
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8,
  9,
  10,
  11,
  12,
  13,
  14,
  15,
  16,
  17,
  18,
  19,
  20,
  21,
  22,
  23,
  24,
  25,
  26,
  27,
  28,
]
