'use strict';
// Circuits for the example list; the notation is explained in format.js.
// check: the lamp for every position of the levers, first lever first, as test.js expects it (00, 01, 10, 11).
globalThis.EXAMPLES = [
  { id: 'not', check: '10', map: `
    L + # *e + O` },
  { id: 'or', check: '0111', map: `
    L + + . .
    . . + >1 O
    L + + . .` },
  { id: 'and', check: '0001', map: `
    L + + # .  .
    . . . # *e O
    L + + # .  .
    ---
    . . . * . .
    . . . + . .
    . . . * . .` },
  { id: 'xor', check: '0110', map: `
    L + + + + # *e + . .
    . . . + . + .  + . .
    . . . # *e + . + + O
    . . . + . + .  + . .
    L + + + + # *e + . .` },
  { id: 'lock', check: '0000000000010000', map: `
    Ln . Ln . Ln . Ln . . .  .
    #  . #  . #  . #  . . .  .
    *s . +  . *s . *s . . .  .
    +  + +  + +  + +  + # *e O` },
  { id: 'latch', map: `
    B + # *e + + O
    . . + .  + . .
    O + + *w # + B` },
  { id: 'hold', map: `
    L + + >1 + O
    . . . ^1 . .
    L + + +  . .` },
  { id: 'clock', map: `
    *n + + + O
    # <4 + . .
    Ls . . . .` },
  { id: 'subtract', map: `
    V12 s> + + + + + + + +
    .   c^ . . . . . . . .
    .   V5 . . . . . . . .` },
  { id: 'observer', map: `
    L + + O Ew >4 + O` },
  { id: 'glass', check: '01', map: `
    L + G .
    ---
    . G + .
    ---
    . + G .
    ---
    . . + O` },
  { id: 'burnout', map: `
    # *e +
    + .  +
    + +  +` },
];
