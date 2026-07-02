import { isTouchDevice } from '../config.js';

const DPAD_KEYS = ['up', 'down', 'left', 'right'];
const ACTION_KEYS = ['a', 'b'];

/**
 * Builds the DOM overlay for the virtual d-pad + action buttons and wires
 * pointer events into an InputController. Auto-hides on non-touch devices;
 * also hides itself the moment a physical key is pressed, and reappears if
 * a touch is detected again.
 */
export class VirtualControls {
  constructor(inputController) {
    this.inputController = inputController;
    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    if (!isTouchDevice) this.root.classList.add('hidden');

    this.root.appendChild(this._buildDPad());
    this.root.appendChild(this._buildActionButtons());
    document.getElementById('game-root').appendChild(this.root);

    window.addEventListener('keydown', () => this.root.classList.add('hidden'));
    window.addEventListener(
      'touchstart',
      () => this.root.classList.remove('hidden'),
      { once: false, passive: true }
    );
  }

  _buildDPad() {
    const dpad = document.createElement('div');
    dpad.className = 'dpad';
    DPAD_KEYS.forEach((key) => {
      const btn = this._makeButton(`dpad-btn dpad-${key}`, this._arrow(key), key);
      dpad.appendChild(btn);
    });
    return dpad;
  }

  _buildActionButtons() {
    const wrap = document.createElement('div');
    wrap.className = 'action-buttons';
    wrap.appendChild(this._makeButton('action-btn btn-a', 'A', 'a'));
    wrap.appendChild(this._makeButton('action-btn btn-b', 'B', 'b'));
    return wrap;
  }

  _arrow(key) {
    return { up: '▲', down: '▼', left: '◀', right: '▶' }[key];
  }

  _makeButton(className, label, key) {
    const btn = document.createElement('div');
    btn.className = className;
    btn.textContent = label;

    const press = (e) => {
      e.preventDefault();
      btn.classList.add('active');
      this.inputController.setTouchState(key, true);
    };
    const release = (e) => {
      e.preventDefault();
      btn.classList.remove('active');
      this.inputController.setTouchState(key, false);
    };

    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointerleave', release);
    btn.addEventListener('pointercancel', release);

    return btn;
  }
}
