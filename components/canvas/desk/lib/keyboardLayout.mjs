// Staggered 65% ANSI layout. Each row is 16 switch pitches wide.
export const KEY_PITCH = 0.112;
export const KEY_TRAVEL = 0.022;
export const KEY_TONES = { slate: "#25292f", light: "#4b555f", orange: "#ff560b" };

const ROWS = [
  ["Escape", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace", "Delete"],
  ["Tab", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash", "Home"],
  ["CapsLock", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Enter", "PageUp"],
  ["ShiftLeft", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight", "ArrowUp", "PageDown"],
  ["ControlLeft", "AltLeft", "MetaLeft", "Space", "MetaRight", "AltRight", "End", "ArrowLeft", "ArrowDown", "ArrowRight"],
];

const WIDTHS = {
  Backspace: 2, Tab: 1.5, Backslash: 1.5, CapsLock: 1.75, Enter: 2.25,
  ShiftLeft: 2.25, ShiftRight: 1.75, ControlLeft: 1.25, AltLeft: 1.25, MetaLeft: 1.25, Space: 6.25,
};

export const KEYS = ROWS.flatMap((row, r) => {
  let cursor = -8;
  return row.map((code) => {
    const units = WIDTHS[code] ?? 1;
    const x = (cursor + units / 2) * KEY_PITCH;
    cursor += units;
    const tone = code === "Escape" || code === "Enter" ? "orange"
      : /^(Key|Digit|Minus|Equal|Bracket|Backslash|Quote|Semicolon|Comma|Period|Slash)/.test(code) ? "light" : "slate";
    return {
      code, tone, x, z: (r - 2) * KEY_PITCH, y: 0.126 + [0.014, 0.007, 0, 0, 0.004][r],
      w: units * KEY_PITCH - 0.006, h: 0.063, d: KEY_PITCH - 0.006,
    };
  });
});
export const KEY_INDEX = new Map(KEYS.map((k, i) => [k.code, i]));
