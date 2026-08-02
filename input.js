// input.js — keyboard handling with DAS/ARR, both control schemes active simultaneously
// Classic script; registers on the global `T` namespace (works on file:// and http).

(function () {
  'use strict';
  var T = (window.T = window.T || {});

T.Input = class Input {
  constructor(handlers) {
    this.handlers = handlers; // { left, right, soft, hard, rotateCW, rotateCCW, hold, pause }
    this.keymap = {
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
      ArrowDown: 'soft',
      KeyS: 'soft',
      Space: 'hard',
      ArrowUp: 'rotateCW',
      KeyW: 'rotateCW',
      KeyX: 'rotateCW',
      KeyZ: 'rotateCCW',
      KeyQ: 'rotateCCW',
      KeyC: 'hold',
      ShiftLeft: 'hold',
      ShiftRight: 'hold',
      KeyP: 'pause',
      Escape: 'pause',
    };

    // DAS / ARR tuning (hardcoded sensible defaults).
    this.dasDelay = 167; // ms before auto-repeat begins
    this.arrRate = 33;   // ms between auto-repeats

    this.pressed = new Set();      // codes currently physically down
    this.lastDir = 0;              // -1 left, +1 right, 0 none
    this.dasTimer = this.dasDelay; // counts down to auto-repeat
    this.dasCharged = false;
    this.softHeld = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  _onKeyDown(e) {
    const action = this.keymap[e.code];
    if (!action) return;
    // Prevent page scroll for game keys.
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.code)) {
      e.preventDefault();
    }
    if (this.pressed.has(e.code)) return; // ignore OS auto-repeat
    this.pressed.add(e.code);

    switch (action) {
      case 'left':
        this.lastDir = -1;
        this.dasTimer = this.dasDelay;
        this.dasCharged = false;
        this.handlers.left();
        break;
      case 'right':
        this.lastDir = 1;
        this.dasTimer = this.dasDelay;
        this.dasCharged = false;
        this.handlers.right();
        break;
      case 'soft':
        this.softHeld = true;
        this.handlers.soft();
        break;
      case 'hard':
        this.handlers.hard();
        break;
      case 'rotateCW':
        this.handlers.rotateCW();
        break;
      case 'rotateCCW':
        this.handlers.rotateCCW();
        break;
      case 'hold':
        this.handlers.hold();
        break;
      case 'pause':
        this.handlers.pause();
        break;
    }
  }

  _onKeyUp(e) {
    const action = this.keymap[e.code];
    if (!action) return;
    this.pressed.delete(e.code);

    if (action === 'left' && this.lastDir === -1) {
      this.lastDir = this.isHeld('right') ? 1 : 0;
      this.dasTimer = this.dasDelay;
      this.dasCharged = false;
    } else if (action === 'right' && this.lastDir === 1) {
      this.lastDir = this.isHeld('left') ? -1 : 0;
      this.dasTimer = this.dasDelay;
      this.dasCharged = false;
    } else if (action === 'soft') {
      this.softHeld = this.isHeld('soft');
    }
  }

  isHeld(action) {
    for (const code of this.pressed) {
      if (this.keymap[code] === action) return true;
    }
    return false;
  }

  // Advance DAS/ARR auto-shift. dt in milliseconds.
  update(dt) {
    if (this.lastDir !== 0 && this.isHeld(this.lastDir === -1 ? 'left' : 'right')) {
      this.dasTimer -= dt;
      if (this.dasTimer <= 0) {
        if (!this.dasCharged) {
          this.dasCharged = true;
          this.dasTimer = this.arrRate;
          if (this.lastDir === -1) this.handlers.left();
          else this.handlers.right();
        }
        // ARR repeats
        let guard = 0;
        while (this.dasTimer <= 0 && guard++ < 64) {
          if (this.lastDir === -1) this.handlers.left();
          else this.handlers.right();
          this.dasTimer += this.arrRate;
        }
      }
    }
  }
};
})();