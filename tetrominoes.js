// tetrominoes.js — piece shapes, SRS rotation states, wall-kick tables, 7-bag
// Classic script; registers on the global `T` namespace (works on file:// and http).

(function () {
  'use strict';
  var T = (window.T = window.T || {});

T.COLORS = {
  I: '#31c4f0',
  O: '#f6d04d',
  T: '#a864d8',
  S: '#4adb5c',
  Z: '#e85a4f',
  J: '#4a6cf7',
  L: '#f29939',
};

// Spawn shapes ('#' = filled). I and O use 4x4 boxes; others use 3x3.
const SHAPES = {
  I: [
    ['.', '.', '.', '.'],
    ['#', '#', '#', '#'],
    ['.', '.', '.', '.'],
    ['.', '.', '.', '.'],
  ],
  O: [
    ['.', '#', '#', '.'],
    ['.', '#', '#', '.'],
    ['.', '.', '.', '.'],
    ['.', '.', '.', '.'],
  ],
  T: [
    ['.', '#', '.'],
    ['#', '#', '#'],
    ['.', '.', '.'],
  ],
  S: [
    ['.', '#', '#'],
    ['#', '#', '.'],
    ['.', '.', '.'],
  ],
  Z: [
    ['#', '#', '.'],
    ['.', '#', '#'],
    ['.', '.', '.'],
  ],
  J: [
    ['#', '.', '.'],
    ['#', '#', '#'],
    ['.', '.', '.'],
  ],
  L: [
    ['.', '.', '#'],
    ['#', '#', '#'],
    ['.', '.', '.'],
  ],
};

function rotateCW(m) {
  const n = m.length;
  const out = Array.from({ length: n }, () => Array(n).fill('.'));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = m[r][c];
    }
  }
  return out;
}

// Precompute 4 rotation states per piece. State 0 = spawn, 1 = R (CW), 2 = 180, 3 = L (CCW).
T.PIECES = {};
for (const [type, shape] of Object.entries(SHAPES)) {
  const states = [shape];
  for (let i = 1; i < 4; i++) states.push(rotateCW(states[i - 1]));
  T.PIECES[type] = { type, color: T.COLORS[type], states };
}

// SRS wall-kick tables. Coordinates are [dx, dy] in board space (y-down).
// States: 0=spawn, 1=R, 2=180, 3=L.
const JLSTZ_KICKS = {
  '0-1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '1-0': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '1-2': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '2-1': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '2-3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '3-2': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '3-0': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '0-3': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};

const I_KICKS = {
  '0-1': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '1-0': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '1-2': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  '2-1': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '2-3': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  '3-2': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  '3-0': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  '0-3': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

T.getKicks = function getKicks(type, from, to) {
  if (type === 'O') return [[0, 0]];
  const table = type === 'I' ? I_KICKS : JLSTZ_KICKS;
  return table[`${from}-${to}`] || [[0, 0]];
}

// 7-bag randomizer: every piece appears exactly once per shuffled bag.
T.Bag = class Bag {
  constructor() {
    this.queue = [];
    this.refill();
  }
  refill() {
    const types = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    this.queue.push(...types);
  }
  next() {
    if (this.queue.length < 8) this.refill();
    return this.queue.shift();
  }
  peek(n) {
    while (this.queue.length < n) this.refill();
    return this.queue.slice(0, n);
  }
};
})();
