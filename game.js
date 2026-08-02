// game.js — main loop, scoring (NES base + modern bonuses), SRS, T-spin,
// combos, back-to-back, lock delay, levels, pause, difficulty selection.
// Classic script; consumes the global `T` namespace. Load this file LAST.

(function () {
  'use strict';
  var T = (window.T = window.T || {});
  const { Board, COLS, ROWS, BUFFER, TOTAL_ROWS, PIECES, Bag, getKicks, Input, AudioEngine, Renderer } = T;

// Seconds per cell at each level (1..20). Standard guideline curve.
const GRAVITY = [
  1.000, 0.793, 0.618, 0.473, 0.355, 0.262, 0.190, 0.135, 0.094, 0.064,
  0.043, 0.028, 0.018, 0.011, 0.007, 0.005, 0.004, 0.003, 0.002, 0.001,
];

const LOCK_DELAY = 500;   // ms
const MAX_LOCK_RESETS = 15;
const NEXT_COUNT = 5;

class ActivePiece {
  constructor(type) {
    this.type = type;
    this.def = PIECES[type];
    this.rotation = 0;
    // Spawn so the piece's topmost filled cell sits at the first VISIBLE board row
    // (i.e. board row = BUFFER). This keeps the piece visible immediately while
    // leaving the hidden buffer rows free for rotation clearance.
    const state = this.def.states[0];
    let topFilled = state.length;
    for (let r = 0; r < state.length; r++) {
      for (let c = 0; c < state[r].length; c++) {
        if (state[r][c] === '#' && r < topFilled) topFilled = r;
      }
    }
    this.row = BUFFER - topFilled;
    this.col = 3;            // standard spawn column
    this.lastMoveWasRotation = false;
    this.lastKickIndex = 0;
  }
  cells(rotation = this.rotation, row = this.row, col = this.col) {
    const state = this.def.states[rotation];
    const out = [];
    for (let r = 0; r < state.length; r++) {
      for (let c = 0; c < state[r].length; c++) {
        if (state[r][c] === '#') out.push([row + r, col + c]);
      }
    }
    return out;
  }
}

class Game {
  constructor() {
    this.board = new Board();
    this.bag = new Bag();
    this.renderer = new Renderer(
      document.getElementById('board-canvas'),
      document.getElementById('hold-canvas'),
      document.getElementById('next-canvas')
    );
    this.audio = new AudioEngine();

    this.holdType = null;
    this.canHold = true;
    this.nextQueue = [];
    this.piece = null;
    this.ghost = null;

    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.startLevel = 5;
    this.combo = -1;
    this.b2b = false;

    this.gravityAcc = 0;
    this.locking = false;
    this.lockTimer = 0;
    this.lockResets = 0;

    this.running = false;
    this.paused = false;
    this.gameOver = false;

    this.lastTime = 0;
    this._raf = null;

    this.input = new Input({
      left: () => this._guard(() => this.move(-1)),
      right: () => this._guard(() => this.move(1)),
      soft: () => {},
      hard: () => this._guard(() => this.hardDrop()),
      rotateCW: () => this._guard(() => this.rotate(1)),
      rotateCCW: () => this._guard(() => this.rotate(-1)),
      hold: () => this._guard(() => this.hold()),
      pause: () => this.togglePause(),
    });

    this._bindUI();
    this._refreshNext();
    this._updateHUD();
    this.renderer.drawBoard(this.board, null, null);
  }

  _guard(fn) {
    if (!this.running || this.paused || this.gameOver) return;
    fn();
  }

  _bindUI() {
    const overlay = document.getElementById('overlay');
    const startBtn = document.getElementById('start-btn');
    const pauseBtn = document.getElementById('pause-btn');
    const restartBtn = document.getElementById('restart-btn');
    const soundBtn = document.getElementById('sound-btn');
    const diffBtns = document.querySelectorAll('.diff-btn');

    startBtn.addEventListener('click', () => this.start());
    pauseBtn.addEventListener('click', () => this.togglePause());
    restartBtn.addEventListener('click', () => this._showStartScreen());
    soundBtn.addEventListener('click', () => this._toggleSound());

    diffBtns.forEach((b) => {
      b.addEventListener('click', () => {
        diffBtns.forEach((x) => x.classList.remove('selected'));
        b.classList.add('selected');
        this.startLevel = parseInt(b.dataset.diff, 10);
      });
    });
  }

  _showStartScreen() {
    this.running = false;
    this.paused = false;
    this.gameOver = false;
    this.audio.stopMusic();
    const overlay = document.getElementById('overlay');
    overlay.classList.remove('hidden');
    document.getElementById('start-btn').textContent = 'Start';
    document.getElementById('overlay-subtitle').textContent =
      'Choose a difficulty and press Start';
  }

  start() {
    // Audio requires a user gesture; resume context now.
    this.audio.resume();
    this.board.reset();
    this.bag = new Bag();
    this.holdType = null;
    this.canHold = true;
    this.score = 0;
    this.lines = 0;
    this.level = this.startLevel;
    this.combo = -1;
    this.b2b = false;
    this.gravityAcc = 0;
    this.locking = false;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.nextQueue = this.bag.peek(NEXT_COUNT + 4).slice(0, NEXT_COUNT + 4);
    this._consumeNext();
    this.gameOver = false;
    this.paused = false;
    this.running = true;

    document.getElementById('overlay').classList.add('hidden');
    this._refreshNext();
    this._updateHUD();
    this.audio.startMusic();

    this.lastTime = performance.now();
    this._loop(this.lastTime);
  }

  _consumeNext() {
    const type = this.nextQueue.shift();
    this.nextQueue.push(this.bag.next());
    this.piece = new ActivePiece(type);
    this.canHold = true;
    this.locking = false;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.gravityAcc = 0;
    if (this.board.collides(this.piece.cells())) {
      this._endGame();
      return;
    }
    this._updateGhost();
  }

  _refreshNext() {
    this.renderer.drawNext(this.nextQueue.slice(0, NEXT_COUNT));
  }

  // ---------- movement ----------
  _canMove(dRow, dCol, rotation = this.piece.rotation) {
    return !this.board.collides(
      this.piece.cells(rotation, this.piece.row + dRow, this.piece.col + dCol)
    );
  }

  move(dx) {
    if (this._canMove(0, dx)) {
      this.piece.col += dx;
      this.piece.lastMoveWasRotation = false;
      this._onMoveWhileLocking();
      this.audio.sfxMove();
      this._updateGhost();
      return true;
    }
    return false;
  }

  rotate(dir) {
    const p = this.piece;
    if (p.type === 'O') {
      p.lastMoveWasRotation = true;
      p.lastKickIndex = 0;
      this._onMoveWhileLocking();
      this.audio.sfxRotate();
      this._updateGhost();
      return true;
    }
    const from = p.rotation;
    const to = (from + (dir === 1 ? 1 : 3)) % 4;
    const kicks = getKicks(p.type, from, to);
    for (let i = 0; i < kicks.length; i++) {
      const [dCol, dRow] = kicks[i];
      if (!this.board.collides(this.piece.cells(to, p.row + dRow, p.col + dCol))) {
        p.rotation = to;
        p.row += dRow;
        p.col += dCol;
        p.lastMoveWasRotation = true;
        p.lastKickIndex = i;
        this._onMoveWhileLocking();
        this.audio.sfxRotate();
        this._updateGhost();
        return true;
      }
    }
    return false;
  }

  hardDrop() {
    let dropped = 0;
    while (this._canMove(1, 0)) {
      this.piece.row++;
      dropped++;
    }
    this.score += 2 * dropped;
    this.piece.lastMoveWasRotation = false;
    this.audio.sfxHardDrop();
    this._lockPiece();
    this._updateHUD();
  }

  hold() {
    if (!this.canHold) return;
    this.canHold = false;
    const current = this.piece.type;
    if (this.holdType === null) {
      this.holdType = current;
      this._consumeNext();
    } else {
      const swap = this.holdType;
      this.holdType = current;
      this.piece = new ActivePiece(swap);
      this.locking = false;
      this.lockTimer = 0;
      this.lockResets = 0;
      this.gravityAcc = 0;
      if (this.board.collides(this.piece.cells())) {
        this._endGame();
        return;
      }
    }
    this.audio.sfxHold();
    this._updateGhost();
    this._refreshNext();
    this.renderer.drawHold(this.holdType, true);
  }

  _onMoveWhileLocking() {
    if (this.locking && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  _updateGhost() {
    // Build a ghost piece at the lowest reachable row by dropping the current piece.
    let dropRow = this.piece.row;
    while (!this.board.collides(this.piece.cells(this.piece.rotation, dropRow + 1, this.piece.col))) {
      dropRow++;
    }
    const ghost = new ActivePiece(this.piece.type);
    ghost.rotation = this.piece.rotation;
    ghost.row = dropRow;
    ghost.col = this.piece.col;
    this.ghost = ghost;
  }

  // ---------- lock + scoring ----------
  _detectTSpin() {
    const p = this.piece;
    if (p.type !== 'T' || !p.lastMoveWasRotation) return 'none';
    const { row, col, rotation } = p;
    const corners = [
      [row, col],         // 0 top-left
      [row, col + 2],     // 1 top-right
      [row + 2, col],     // 2 bottom-left
      [row + 2, col + 2], // 3 bottom-right
    ];
    const filled = corners.map(([r, c]) => this._cornerFilled(r, c));
    const count = filled.filter(Boolean).length;
    if (count < 3) return 'none';

    const frontMap = { 0: [0, 1], 1: [1, 3], 2: [2, 3], 3: [0, 2] };
    const [a, b] = frontMap[rotation];
    const bothFront = filled[a] && filled[b];

    if (p.lastKickIndex === 4) return 'full'; // 5th kick test => proper T-Spin
    return bothFront ? 'full' : 'mini';
  }

  _cornerFilled(r, c) {
    if (c < 0 || c >= COLS || r >= TOTAL_ROWS) return true; // walls / floor
    if (r < 0) return false;                                 // open above
    return this.board.grid[r][c] !== null;
  }

  _lockPiece() {
    this.board.lock(this.piece.cells(), this.piece.def.color);
    const tSpin = this._detectTSpin();
    const cleared = this.board.clearLines();
    this._applyScoring(cleared, tSpin);

    if (cleared > 0) {
      this.renderer.flash();
      if (tSpin !== 'none') this.audio.sfxTSpin();
      else this.audio.sfxLine(cleared);
    } else if (tSpin !== 'none') {
      this.audio.sfxTSpin();
    } else {
      this.audio.sfxLock();
    }

    this.renderer.drawHold(this.holdType, true);
    this._consumeNext();
    this._refreshNext();
  }

  _applyScoring(cleared, tSpin) {
    const level = this.level;
    let base = 0;
    let b2bEligible = false;

    if (tSpin === 'full') {
      b2bEligible = true;
      base = [400, 800, 1200, 1600][cleared] ?? 400;
    } else if (tSpin === 'mini') {
      b2bEligible = true;
      base = [100, 200, 400][cleared] ?? 100;
    } else {
      base = [0, 40, 100, 300, 1200][cleared] ?? 0;
      if (cleared === 4) b2bEligible = true;
    }

    let points = base * level;

    if (cleared > 0) {
      if (b2bEligible) {
        if (this.b2b) points = Math.floor(points * 1.5);
        this.b2b = true;
      } else {
        this.b2b = false;
      }
      this.combo++;
      if (this.combo > 0) points += 50 * this.combo * level;
    } else {
      this.combo = -1;
      // T-spin no-line keeps B2B intact; otherwise nothing changes.
    }

    this.score += points;
    this.lines += cleared;

    const newLevel = Math.min(20, this.startLevel + Math.floor(this.lines / 10));
    if (newLevel > this.level) {
      this.level = newLevel;
      this.audio.sfxLevelUp();
    }
    this._updateHUD();
  }

  _updateHUD() {
    document.getElementById('score').textContent = this.score.toLocaleString();
    document.getElementById('level').textContent = this.level;
    document.getElementById('lines').textContent = this.lines;
    const comboBadge = document.getElementById('combo-badge');
    const b2bBadge = document.getElementById('b2b-badge');
    if (this.combo > 0) {
      comboBadge.hidden = false;
      document.getElementById('combo-count').textContent = this.combo;
    } else {
      comboBadge.hidden = true;
    }
    b2bBadge.hidden = !this.b2b;
  }

  // ---------- loop ----------
  _loop(now) {
    if (!this.running) return;
    this._raf = requestAnimationFrame((t) => this._loop(t));
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (dt > 0.1) dt = 0.1; // clamp big frame gaps
    if (!this.paused && !this.gameOver) this._step(dt);
    this.renderer.drawBoard(this.board, this.piece, this.ghost);
  }

  _step(dt) {
    // DAS / ARR auto-shift
    this.input.update(dt * 1000);

    // Gravity
    const gravInterval = GRAVITY[Math.min(this.level, 20) - 1];
    const soft = this.input.isHeld('soft');
    const interval = soft ? Math.max(gravInterval / 20, 0.01) : gravInterval;

    this.gravityAcc += dt;
    let guard = 0;
    while (this.gravityAcc >= interval && guard++ < 64) {
      this.gravityAcc -= interval;
      if (this._canMove(1, 0)) {
        this.piece.row++;
        this.piece.lastMoveWasRotation = false;
        this.locking = false;
        this.lockTimer = 0;
        this.lockResets = 0;
        if (soft) this.score += 1;
      } else {
        this.gravityAcc = 0;
        if (!this.locking) {
          this.locking = true;
          this.lockTimer = 0;
        }
        break;
      }
    }

    if (this.locking) {
      this.lockTimer += dt * 1000;
      if (this.lockTimer >= LOCK_DELAY) {
        // Ensure piece is still resting; if it slid, keep waiting.
        if (!this._canMove(1, 0)) {
          this._lockPiece();
        } else {
          this.locking = false;
          this.lockTimer = 0;
        }
      }
    }

    this._updateGhost();
    this._updateHUD();
  }

  // ---------- pause / end ----------
  togglePause() {
    if (!this.running || this.gameOver) return;
    this.paused = !this.paused;
    const overlay = document.getElementById('overlay');
    if (this.paused) {
      overlay.classList.remove('hidden');
      document.getElementById('start-btn').textContent = 'Resume';
      document.getElementById('overlay-subtitle').textContent = 'Paused';
      this.audio.stopMusic();
    } else {
      overlay.classList.add('hidden');
      this.lastTime = performance.now();
      this.audio.startMusic();
    }
  }

  _endGame() {
    this.running = false;
    this.gameOver = true;
    this.audio.stopMusic();
    this.audio.sfxGameOver();
    const overlay = document.getElementById('overlay');
    overlay.classList.remove('hidden');
    document.getElementById('start-btn').textContent = 'Play Again';
    document.getElementById('overlay-subtitle').textContent =
      `Game Over — Score ${this.score.toLocaleString()}`;
  }

  _toggleSound() {
    this.audio.soundOn = !this.audio.soundOn;
    this.audio.setSound(this.audio.soundOn);
    if (this.audio.soundOn && this.running && !this.paused) this.audio.startMusic();
    else this.audio.stopMusic();
    const btn = document.getElementById('sound-btn');
    btn.textContent = `Sound: ${this.audio.soundOn ? 'On' : 'Off'}`;
  }
}

// Boot
const game = new Game();
window.__game = game;
})();
