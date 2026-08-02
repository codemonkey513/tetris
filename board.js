// board.js — playfield, collision, line clearing
// Classic script; registers on the global `T` namespace (works on file:// and http).

(function () {
  'use strict';
  var T = (window.T = window.T || {});

T.COLS = 10;
T.ROWS = 20;       // visible rows
T.BUFFER = 2;      // hidden spawn buffer rows above the visible field
T.TOTAL_ROWS = T.ROWS + T.BUFFER;
const COLS = T.COLS;
const BUFFER = T.BUFFER;
const TOTAL_ROWS = T.TOTAL_ROWS;

T.Board = class Board {
  constructor() {
    this.grid = Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
  }

  reset() {
    for (let r = 0; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < COLS; c++) this.grid[r][c] = null;
    }
  }

  inBounds(r, c) {
    return r >= 0 && r < TOTAL_ROWS && c >= 0 && c < COLS;
  }

  isFree(r, c) {
    if (c < 0 || c >= COLS || r >= TOTAL_ROWS) return false;
    if (r < 0) return true; // above the buffer counts as free space
    return this.grid[r][c] === null;
  }

  collides(cells) {
    for (const [r, c] of cells) {
      if (!this.isFree(r, c)) return true;
    }
    return false;
  }

  lock(cells, color) {
    for (const [r, c] of cells) {
      if (r >= 0 && r < TOTAL_ROWS && c >= 0 && c < COLS) {
        this.grid[r][c] = color;
      }
    }
  }

  // Returns number of full rows cleared.
  clearLines() {
    let cleared = 0;
    for (let r = TOTAL_ROWS - 1; r >= 0; r--) {
      if (this.grid[r].every((c) => c !== null)) {
        this.grid.splice(r, 1);
        this.grid.unshift(Array(COLS).fill(null));
        cleared++;
        r++; // re-check the shifted row at this index
      }
    }
    return cleared;
  }

  isOccupied(r, c) {
    if (!this.inBounds(r, c)) return false;
    return this.grid[r][c] !== null;
  }

  // True if any locked block sits in the hidden buffer rows -> game over.
  bufferFilled() {
    for (let r = 0; r < BUFFER; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.grid[r][c] !== null) return true;
      }
    }
    return false;
  }
};
})();
