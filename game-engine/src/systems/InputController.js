/**
 * Unifies keyboard and on-screen virtual d-pad/action-button input into a
 * single polled state: { up, down, left, right, a, b }.
 */
export class InputController {
  constructor(scene) {
    this.scene = scene;
    this.state = { up: false, down: false, left: false, right: false, a: false, b: false };
    this._touchState = { up: false, down: false, left: false, right: false, a: false, b: false };

    this.cursors = scene.input.keyboard.createCursorKeys();
    this.wasd = scene.input.keyboard.addKeys({
      up: 'W',
      down: 'S',
      left: 'A',
      right: 'D',
      a: 'J',
      b: 'K',
    });
  }

  /** Called by the DOM virtual control layer when a button state changes. */
  setTouchState(key, pressed) {
    this._touchState[key] = pressed;
  }

  update() {
    const c = this.cursors;
    const w = this.wasd;
    const t = this._touchState;

    this.state.up = c.up.isDown || w.up.isDown || t.up;
    this.state.down = c.down.isDown || w.down.isDown || t.down;
    this.state.left = c.left.isDown || w.left.isDown || t.left;
    this.state.right = c.right.isDown || w.right.isDown || t.right;
    this.state.a = c.space.isDown || w.a.isDown || t.a;
    this.state.b = w.b.isDown || t.b;

    return this.state;
  }
}
