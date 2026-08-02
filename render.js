// render.js — canvas drawing for the playfield, ghost piece, hold & next panels.
// Classic script; registers on the global `T` namespace (works on file:// and http).

(function () {
  'use strict';
  var T = (window.T = window.T || {});
  const { COLS, ROWS, BUFFER, TOTAL_ROWS, PIECES } = T;

const CELL = 30; // px per cell on the main board
const PANEL_CELL = 20; // px per cell in hold/next panels

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}
function mix(c, amt) {
  const { r, g, b } = c;
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

T.Renderer = class Renderer {
  constructor(boardCanvas, holdCanvas, nextCanvas) {
    this.canvas = boardCanvas;
    this.ctx = boardCanvas.getContext('2d');
    this.holdCanvas = holdCanvas;
    this.holdCtx = holdCanvas.getContext('2d');
    this.nextCanvas = nextCanvas;
    this.nextCtx = nextCanvas.getContext('2d');
  }

  // --- main board ---
  drawBoard(board, piece, ghost) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let c = 1; c < COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * CELL + 0.5, 0);
      ctx.lineTo(c * CELL + 0.5, ROWS * CELL);
      ctx.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * CELL + 0.5);
      ctx.lineTo(COLS * CELL, r * CELL + 0.5);
      ctx.stroke();
    }

    // locked blocks
    for (let r = BUFFER; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const color = board.grid[r][c];
        if (color) this._block(this.ctx, c * CELL, (r - BUFFER) * CELL, CELL, color);
      }
    }

    // ghost piece
    if (ghost) {
      for (const [r, c] of ghost.cells()) {
        if (r >= BUFFER) this._ghost(this.ctx, c * CELL, (r - BUFFER) * CELL, CELL, ghost.def.color);
      }
    }

    // active piece
    if (piece) {
      for (const [r, c] of piece.cells()) {
        if (r >= BUFFER) this._block(this.ctx, c * CELL, (r - BUFFER) * CELL, CELL, piece.def.color);
      }
    }
  }

  _block(ctx, x, y, size, color) {
    const c = hexToRgb(color);
    const grad = ctx.createLinearGradient(x, y, x, y + size);
    grad.addColorStop(0, mix(c, 0.22));
    grad.addColorStop(1, mix(c, -0.18));
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, y + 1, size - 2, size - 2);

    // top highlight
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x + 2, y + 2, size - 4, Math.max(2, size * 0.12));

    // bevel edges
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3);
  }

  _ghost(ctx, x, y, size, color) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
    ctx.globalAlpha = 1;
  }

  // --- hold panel ---
  drawHold(type, usable) {
    const ctx = this.holdCtx;
    ctx.clearRect(0, 0, this.holdCanvas.width, this.holdCanvas.height);
    if (!type) return;
    this._drawMini(ctx, this.holdCanvas, type, usable);
  }

  // --- next queue panel ---
  drawNext(types) {
    const ctx = this.nextCtx;
    ctx.clearRect(0, 0, this.nextCanvas.width, this.nextCanvas.height);
    types.forEach((t, i) => {
      this._drawMini(ctx, this.nextCanvas, t, true, i);
    });
  }

  // Draw a single piece centered in a slot. `slot` indexes vertical stacking for next.
  _drawMini(ctx, canvas, type, usable, slot = -1) {
    const def = PIECES[type];
    const state = def.states[0];
    const n = state.length;
    const size = PANEL_CELL;

    // bounding box of filled cells within the matrix
    let minR = n, maxR = -1, minC = n, maxC = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (state[r][c] === '#') {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    const w = (maxC - minC + 1) * size;
    const h = (maxR - minR + 1) * size;

    let originY;
    if (slot === -1) {
      originY = (canvas.height - h) / 2;
    } else {
      const slotHeight = canvas.height / 5;
      originY = slot * slotHeight + (slotHeight - h) / 2;
    }
    const originX = (canvas.width - w) / 2;

    const color = usable ? def.color : '#5a5f7a';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (state[r][c] === '#') {
          this._block(ctx, originX + (c - minC) * size, originY + (r - minR) * size, size, color);
        }
      }
    }
  }

  // --- screen flash on line clear ---
  flash() {
    this.canvas.classList.remove('flash');
    void this.canvas.offsetWidth; // reflow to restart animation
    this.canvas.classList.add('flash');
  }
};
})();