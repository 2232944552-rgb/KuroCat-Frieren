import keycapRects from './assets/frieren/keycaps.json';
import keycapsUrl from './assets/frieren/keycaps.png';
import { getKeyboardLayout, type KeySpec, type KeyboardLayoutDef } from './keyboardLayout';
import { paintMacBookLegend } from './macbookLegend';

export const FRIEREN_DESK_SHEAR = 0.018;

// ANSI compact board: the shortened right Shift makes room for Up. The other
// arrows sit below it, and the outermost column holds the navigation keys.
function compactLayout(): KeyboardLayoutDef {
  const compact = getKeyboardLayout('65');
  const full = getKeyboardLayout('108');
  const bottom = getKeyboardLayout('98').keys.filter(k => k.row === 5 && k.uStart < 13);
  const keys = compact.keys.filter(k => k.row < 4).map(k =>
    k.id === 'rshift' ? { ...k, uWidth: 1.75 } : k);
  for (const key of bottom) keys.push({ ...key, row: 4, rowY: 4 });
  const positions: [string, number, number][] = [
    ['del', 15, 0], ['pgup', 15, 1], ['pgdn', 15, 2], ['end', 15, 3],
    ['up', 14, 3], ['left', 13, 4], ['down', 14, 4], ['right', 15, 4],
  ];
  for (const [id, col, row] of positions) {
    const key = full.keys.find(k => k.id === id)!;
    keys.push({ ...key, row, rowY: row, uStart: col });
  }
  return { id: '65', totalUnits: 16, totalRows: 5, keys };
}

export const frierenCompact = compactLayout();
export const frierenCompactVk = new Map(frierenCompact.keys.flatMap(
  key => key.vkCodes.map(vk => [vk, key] as const),
));

export const FRIEREN_KEYBOARD = {
  rim: '#7193a8',
  highlight: '#f2fcff',
  plate: '#566e7c',
  shellLight: '#edfaff',
  shellDark: '#a2d2e7',
  ink: '#446484',
  pressRim: '#dcaf58',
};

// Wider and shorter modifiers expose different parts of the same illustration.
const tiles: Record<string, number[]> = keycapRects;

let atlas: HTMLImageElement | undefined;

export function getFrierenKeycaps(): HTMLImageElement | undefined {
  if (!atlas) {
    atlas = new Image();
    atlas.src = keycapsUrl;
  }
  return atlas.complete && atlas.naturalWidth > 0 ? atlas : undefined;
}

// Base and crown are different sizes: the flared skirt stays seated in the plate
// while the top travels down toward it, exposing a shorter front wall on a press.
export function paintFrierenSwitch(
  ctx: CanvasRenderingContext2D, key: KeySpec, atlas: HTMLImageElement | undefined,
  x: number, y: number, w: number, h: number, press: number, rotated: boolean,
  selected: boolean, hovered: boolean, accent: string, mac: boolean,
): void {
  const u = w / key.uWidth;
  const lowProfile = mac || (key.rowSpan ?? 1) < 1;
  const lift = Math.min(h * 0.21, u * (lowProfile ? 0.055 : 0.135));
  const travel = Math.min(1, Math.max(0, press)) * lift * 0.68;
  const inset = Math.min(u * 0.028, 0.55);
  const tx = x + inset;
  const ty = y + travel;
  const tw = w - inset * 2;
  const th = h - lift;
  const front = y + h;
  const crownFront = ty + th;
  const teal = ['esc', 'bs', 'bslash', 'tab', 'np_0'].includes(key.id);
  const blue = teal || /^[0-9]$|^f\d+$|^np_/.test(key.id) || ['up', 'down', 'left', 'right'].includes(key.id);

  // All moving parts stay inside this switch's cell, including its contact shadow.
  ctx.fillStyle = FRIEREN_KEYBOARD.plate;
  ctx.fillRect(x - 0.06, y - 0.08, w + 0.12, h + 0.28);
  ctx.fillStyle = '#405562';
  ctx.beginPath();
  ctx.roundRect(x, y + 0.18, w, h, 0.8);
  ctx.fill();

  const wall = ctx.createLinearGradient(0, crownFront - 0.4, 0, front);
  wall.addColorStop(0, teal ? '#8fcdce' : blue ? '#96bad7' : '#d3dce2');
  wall.addColorStop(0.8, teal ? '#578f9c' : blue ? '#7597b4' : '#a1adb9');
  wall.addColorStop(1, teal ? '#486f80' : blue ? '#617e98' : '#8193a2');
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.moveTo(tx + 0.8, ty);
  ctx.lineTo(tx + tw - 0.8, ty);
  ctx.quadraticCurveTo(tx + tw, ty, tx + tw + 0.2, ty + 0.8);
  ctx.lineTo(x + w, front - 1);
  ctx.quadraticCurveTo(x + w, front, x + w - 1.25, front);
  ctx.lineTo(x + 1.25, front);
  ctx.quadraticCurveTo(x, front, x, front - 1);
  ctx.lineTo(tx - 0.2, ty + 0.8);
  ctx.quadraticCurveTo(tx, ty, tx + 0.8, ty);
  ctx.fill();

  // One side catches less light; keep the facets tied to the camera as legends turn.
  ctx.fillStyle = 'rgba(46,64,83,0.24)';
  ctx.beginPath();
  ctx.moveTo(tx + tw, ty + 0.9);
  ctx.lineTo(x + w - 0.25, front - 0.75);
  ctx.lineTo(tx + tw - 0.3, crownFront - 0.35);
  ctx.fill();

  const pressed = press > 0.14;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, Math.min(1.1, th / 4));
  ctx.fillStyle = selected ? accent : pressed ? '#ffeabe' : teal ? '#9be1e1' : blue ? '#c1def3' : '#f4f6f8';
  ctx.fill();
  const tile = atlas && !selected ? (tiles[[key.id, key.uStart, key.uWidth].join('/')] ?? tiles[key.id]) : undefined;
  if (atlas && tile) {
    ctx.save();
    ctx.clip();
    ctx.translate(tx + tw / 2, ty + th / 2);
    if (rotated) ctx.rotate(Math.PI);
    if (pressed) ctx.globalAlpha *= 0.62;
    ctx.drawImage(atlas, tile[0], tile[1], tile[2], tile[3], -tw / 2, -th / 2, tw, th);
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(tx + tw / 2, ty + th / 2);
    if (mac) {
      paintMacBookLegend(ctx, key, tw, th, rotated, FRIEREN_KEYBOARD.ink);
    } else {
      if (rotated) ctx.rotate(Math.PI);
      ctx.fillStyle = FRIEREN_KEYBOARD.ink;
      ctx.font = '600 ' + Math.min(th * 0.93, 7.5) + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(key.label, 0, 0, tw - 1);
    }
    ctx.restore();
  }
  ctx.strokeStyle = hovered || selected ? '#183b54' : pressed ? FRIEREN_KEYBOARD.pressRim : 'rgba(247,252,255,0.62)';
  ctx.lineWidth = hovered ? 1.15 : 0.48;
  ctx.beginPath();
  ctx.roundRect(tx, ty, tw, th, Math.min(1.1, th / 4));
  ctx.stroke();
}
