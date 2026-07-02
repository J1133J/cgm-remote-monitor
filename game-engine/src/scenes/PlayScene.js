import Phaser from 'phaser';
import { TILE_SIZE, GAME_WIDTH, GAME_HEIGHT } from '../config.js';
import { InputController } from '../systems/InputController.js';
import { VirtualControls } from '../systems/VirtualControls.js';

const PLAYER_SPEED = 80; // px/sec

export class PlayScene extends Phaser.Scene {
  constructor() {
    super('PlayScene');
  }

  create() {
    // Placeholder ground so the canvas isn't blank while there's no tileset yet.
    this.cameras.main.setBackgroundColor('#2f6b3f');
    this.add.grid(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH,
      GAME_HEIGHT,
      TILE_SIZE,
      TILE_SIZE,
      0x000000,
      0,
      0x1c3d24,
      0.5
    );

    this.player = this.add.rectangle(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      TILE_SIZE - 2,
      TILE_SIZE - 2,
      0xe0a030
    );
    this.physics.add.existing(this.player);
    this.player.body.setCollideWorldBounds(true);

    this.controls = new InputController(this);
    this.virtualControls = new VirtualControls(this.controls);
  }

  update() {
    const state = this.controls.update();
    const body = this.player.body;
    let vx = 0;
    let vy = 0;

    if (state.left) vx -= 1;
    if (state.right) vx += 1;
    if (state.up) vy -= 1;
    if (state.down) vy += 1;

    const vec = new Phaser.Math.Vector2(vx, vy);
    if (vec.length() > 0) vec.normalize();

    body.setVelocity(vec.x * PLAYER_SPEED, vec.y * PLAYER_SPEED);
  }
}
