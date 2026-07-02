export const TILE_SIZE = 16;

export const GAME_WIDTH = 256; // 16 tiles wide, NES-Zelda-ish overworld screen
export const GAME_HEIGHT = 176; // 11 tiles tall

export const isTouchDevice =
  'ontouchstart' in window || navigator.maxTouchPoints > 0;
