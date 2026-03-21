#!/usr/bin/env python3
"""
Balloon Typing Game - A typing game for kids!
Balloons float across the screen with letters on them.
Press the matching letter to pop the balloon!
"""

import curses
import random
import time
import sys

# Balloon ASCII art (5 wide, 4 tall)
BALLOON_FULL = [
    "  _  ",
    " (_) ",
    " |{letter}| ",
    " | | ",
    "  V  ",
]

BALLOON_POP = [
    " * * ",
    "*{letter}*",
    " * * ",
    "     ",
    "     ",
]

COLORS = {
    'red':    1,
    'green':  2,
    'yellow': 3,
    'blue':   4,
    'magenta':5,
    'cyan':   6,
    'white':  7,
}

COLOR_PAIRS = list(COLORS.values())

class Balloon:
    WIDTH = 5
    HEIGHT = 5

    def __init__(self, screen_width, screen_height):
        self.letter = chr(random.randint(ord('A'), ord('Z')))
        self.x = random.randint(1, screen_width - self.WIDTH - 1)
        self.y = screen_height - 1
        self.color = random.choice(COLOR_PAIRS)
        self.dx = random.choice([-0.3, -0.2, 0, 0.2, 0.3])
        self.dy = -random.uniform(0.15, 0.35)
        self.popping = False
        self.pop_timer = 0
        self.alive = True
        self._x = float(self.x)
        self._y = float(self.y)

    def update(self, screen_width, screen_height):
        if self.popping:
            self.pop_timer += 1
            if self.pop_timer > 6:
                self.alive = False
            return

        self._x += self.dx
        self._y += self.dy

        # Bounce off left/right walls
        if self._x <= 0:
            self._x = 0
            self.dx = abs(self.dx)
        elif self._x >= screen_width - self.WIDTH:
            self._x = screen_width - self.WIDTH - 1
            self.dx = -abs(self.dx)

        self.x = int(self._x)
        self.y = int(self._y)

        # Gone off top
        if self.y < -self.HEIGHT:
            self.alive = False

    def pop(self):
        self.popping = True
        self.pop_timer = 0

    def draw(self, stdscr, screen_height, screen_width):
        if not self.alive:
            return

        template = BALLOON_POP if self.popping else BALLOON_FULL

        for i, line in enumerate(template):
            row = self.y + i
            if row < 0 or row >= screen_height:
                continue
            text = line.replace('{letter}', self.letter)
            col = max(0, self.x)
            # Clip text if near edge
            if col + len(text) > screen_width:
                text = text[:screen_width - col]
            if not text:
                continue
            try:
                attr = curses.color_pair(self.color) | curses.A_BOLD
                if self.popping:
                    attr |= curses.A_BLINK
                stdscr.addstr(row, col, text, attr)
            except curses.error:
                pass


def draw_header(stdscr, score, level, width):
    title = "  BALLOON TYPING GAME!  "
    score_str = f"Score: {score}"
    level_str = f"Level: {level}"
    try:
        stdscr.addstr(0, 0, "=" * width, curses.color_pair(COLORS['cyan']) | curses.A_BOLD)
        stdscr.addstr(1, max(0, (width - len(title)) // 2), title,
                      curses.color_pair(COLORS['yellow']) | curses.A_BOLD)
        stdscr.addstr(1, 2, score_str, curses.color_pair(COLORS['green']) | curses.A_BOLD)
        stdscr.addstr(1, width - len(level_str) - 2, level_str,
                      curses.color_pair(COLORS['magenta']) | curses.A_BOLD)
        stdscr.addstr(2, 0, "=" * width, curses.color_pair(COLORS['cyan']) | curses.A_BOLD)
    except curses.error:
        pass


def draw_footer(stdscr, height, width, message):
    try:
        footer = "Press the LETTER on the balloon to pop it!  Q to quit"
        stdscr.addstr(height - 2, 0, "=" * width, curses.color_pair(COLORS['cyan']) | curses.A_BOLD)
        stdscr.addstr(height - 1, max(0, (width - len(footer)) // 2), footer,
                      curses.color_pair(COLORS['white']))
        if message:
            msg_col = max(0, (width - len(message)) // 2)
            stdscr.addstr(height - 3, msg_col, message,
                          curses.color_pair(COLORS['yellow']) | curses.A_BOLD)
    except curses.error:
        pass


def main(stdscr):
    curses.curs_set(0)
    stdscr.nodelay(True)
    stdscr.timeout(50)

    # Init colors
    curses.start_color()
    curses.use_default_colors()
    curses.init_pair(COLORS['red'],     curses.COLOR_RED,     -1)
    curses.init_pair(COLORS['green'],   curses.COLOR_GREEN,   -1)
    curses.init_pair(COLORS['yellow'],  curses.COLOR_YELLOW,  -1)
    curses.init_pair(COLORS['blue'],    curses.COLOR_BLUE,    -1)
    curses.init_pair(COLORS['magenta'], curses.COLOR_MAGENTA, -1)
    curses.init_pair(COLORS['cyan'],    curses.COLOR_CYAN,    -1)
    curses.init_pair(COLORS['white'],   curses.COLOR_WHITE,   -1)

    height, width = stdscr.getmaxyx()

    balloons = []
    score = 0
    level = 1
    message = ""
    message_timer = 0
    spawn_interval = 3.0  # seconds between spawns
    last_spawn = time.time() - spawn_interval
    max_balloons = 6
    ticks = 0

    PRAISE = ["Great!", "Awesome!", "Nice!", "Pop!", "Boom!", "Super!", "Yes!", "WOW!"]

    while True:
        height, width = stdscr.getmaxyx()
        now = time.time()

        # Handle input
        try:
            key = stdscr.getch()
        except Exception:
            key = -1

        if key in (ord('q'), ord('Q')):
            break

        if key != -1:
            pressed = chr(key).upper()
            popped_any = False
            for b in balloons:
                if not b.popping and b.letter == pressed:
                    b.pop()
                    score += 10 * level
                    popped_any = True
                    message = random.choice(PRAISE) + f" +{10 * level}"
                    message_timer = 20
                    break  # pop one at a time

        # Spawn new balloons
        if (now - last_spawn >= spawn_interval and
                len([b for b in balloons if b.alive and not b.popping]) < max_balloons):
            balloons.append(Balloon(width, height - 3))
            last_spawn = now

        # Update
        for b in balloons:
            b.update(width, height - 3)
        balloons = [b for b in balloons if b.alive]

        # Level up every 100 points
        new_level = score // 100 + 1
        if new_level > level:
            level = new_level
            spawn_interval = max(0.8, 3.0 - (level - 1) * 0.3)
            max_balloons = min(12, 6 + level)

        # Message timer
        if message_timer > 0:
            message_timer -= 1
        else:
            message = ""

        # Draw
        stdscr.erase()
        draw_header(stdscr, score, level, width)

        for b in balloons:
            b.draw(stdscr, height - 3, width)

        draw_footer(stdscr, height, width, message)
        stdscr.refresh()
        ticks += 1

    # Game over screen
    stdscr.erase()
    stdscr.nodelay(False)
    h, w = stdscr.getmaxyx()
    lines = [
        "",
        "  GAME OVER!  ",
        "",
        f"  Final Score: {score}  ",
        f"  Level Reached: {level}  ",
        "",
        "  Great job typing!  ",
        "",
        "  Press any key to exit...  ",
    ]
    for i, line in enumerate(lines):
        row = h // 2 - len(lines) // 2 + i
        if 0 <= row < h:
            try:
                stdscr.addstr(row, max(0, (w - len(line)) // 2), line,
                              curses.color_pair(COLORS['yellow']) | curses.A_BOLD)
            except curses.error:
                pass
    stdscr.refresh()
    stdscr.getch()


if __name__ == "__main__":
    try:
        curses.wrapper(main)
    except KeyboardInterrupt:
        pass
    print("Thanks for playing Balloon Typing Game!")
