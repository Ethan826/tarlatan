// Near miss: lines 3 to 10 hold exactly 80 code points each; the last
// three hold é (2 bytes), ∷ (3 bytes) and 𝑥 (2 UTF-16 units).
export const codeNamexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx = 1
// a comment ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc
export const stringValue = "sssssssssssssssssssssssssssssssssssssssssssssssssss"
export const templateValue = `ttttttttttttttttttttttttttttttttttttttttttttttttt`
export const regexValue = /rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr/u
// two bytes in UTF-8: ééééééééééééééééééééééééééééééééééééééééééééééééééééééééé
// three bytes in UTF-8: ∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷∷
export const astral = "𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥𝑥"
