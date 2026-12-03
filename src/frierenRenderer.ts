import idleUrl from './assets/frieren/idle.webp';
import { catAudio } from './audio';
import blinkUrl from './assets/frieren/blink.webp';
import smileUrl from './assets/frieren/smile.webp';
import bookClosedUrl from './assets/frieren/book-closed.webp';
import bookOpenUrl from './assets/frieren/book-open.webp';
import bookTurnUrl from './assets/frieren/book-turn.webp';

type Side = 'left' | 'right';
type Point = { x: number; y: number };

interface FrierenLayout {
  kbCenterX: number;
  kbCenterY: number;
  kbWidth: number;
  kbHeight: number;
}

interface FrierenPose {
  privacy: boolean;
  petEnergy: number;
  bodyBob: number;
  leftHeld: boolean;
  rightHeld: boolean;
  gazeX: number;
  gazeY: number;
  mouseX: number;
  mouseY: number;
}

const FOREARMS = {
  left: {
    start: 0.18, end: 0.39, center: 0.28,
    outline: [[0.24, 0.82], [0.37, 0.82], [0.356, 0.881], [0.335, 0.966], [0.335, 1.05], [0.18, 1.05], [0.18, 0.918]],
  },
  right: {
    start: 0.60, end: 0.82, center: 0.72,
    // Widen below the cuff seam to keep the whole thumb in front of the keyboard.
    outline: [[0.63, 0.82], [0.761, 0.82], [0.82, 0.918], [0.82, 1.05], [0.630, 1.05], [0.630, 0.945], [0.644, 0.881]],
  },
};
// A separate outline follows the actual arm edge without taking hair or skirt pixels.
const MOUSE_ARM = [[325,984],[486,984],[477,1008],[466,1031],[461,1060],[444,1100],
      [435,1125],[430,1160],[422,1199],[268,1199],[268,1105],[300,1051],[308,1031],[319,1008]]
      .map(([x, y]) => [x / 1312, y / 1199]);
const FOREARM_TOP = 0.82;
const PRESS_SCALE = 0.22;
const EYES = [
  { x: 0.416, y: 0.390, rx: 0.091, ry: 0.062 },
  { x: 0.609, y: 0.372, rx: 0.092, ry: 0.062 },
];
// Eye apertures traced beneath the lashes in the 1312 x 1199 idle drawing.
const OPEN_EYES = [
  { opening: new Path2D('M77 84 Q117 67 191 68 C195 91 188 115 176 125 Q143 136 111 130 Q85 123 77 84Z'), x: 151, y: 88 },
  { opening: new Path2D('M325 55 Q370 43 435 51 Q437 84 412 101 Q385 117 355 109 Q334 102 325 55Z'), x: 370, y: 69 },
];

function drawGaze(ctx: CanvasRenderingContext2D, width: number, height: number, x: number, y: number) {
  ctx.save();
  ctx.scale(width / 1312, height / 1199);
  ctx.translate(410, 375);
  for (const eye of OPEN_EYES) {
    ctx.save();
    ctx.clip(eye.opening);
    const white = ctx.createLinearGradient(0, eye.y - 28, 0, eye.y + 30);
    white.addColorStop(0, '#d8ced0');
    white.addColorStop(1, '#f9f3ee');
    ctx.fillStyle = white;
    ctx.fill(eye.opening);
    ctx.translate(eye.x + 24 * x, eye.y + 11 * y);
    ctx.beginPath();
    ctx.ellipse(0, 0, 35, 44, 0, 0, 2 * Math.PI);
    ctx.fillStyle = '#302e29';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -1, 30, 42, 0, 0, 2 * Math.PI);
    ctx.clip();
    const iris = ctx.createLinearGradient(0, -23, 0, 34);
    iris.addColorStop(0, '#50584e');
    iris.addColorStop(0.62, '#777f68');
    iris.addColorStop(1, '#cbd0ac');
    ctx.fillStyle = iris;
    ctx.fillRect(-32, -48, 64, 96);
    ctx.fillStyle = '#c3c9ab';
    ctx.beginPath();
    ctx.ellipse(6, 35, 30, 24, -0.2, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#302d28';
    ctx.beginPath();
    ctx.ellipse(2, 4, 6, 8.5, -0.15, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

const FACE = {
  blink: EYES,
  smile: [...EYES, { x: 0.524, y: 0.475, rx: 0.077, ry: 0.036 }],
};
const BOOK_IDLE_MS = 14_000;
const BOOK_PRELOAD_MS = 1_200;
const BOOK_DURATION_MS = 2_040;
const BOOK_TORSO_TOP = 0.55;
const BOOK_SEQUENCE = [
  { frame: 'closed', until: 350 },
  { frame: 'open', until: 850 },
  { frame: 'turn', until: 1_120 },
  { frame: 'open', until: 1_690 },
  { frame: 'closed', until: BOOK_DURATION_MS },
] as const;
type BookFrame = (typeof BOOK_SEQUENCE)[number]['frame'];

function loadSprite(url: string): HTMLImageElement {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image;
}

export class FrierenRenderer {
  private sprites: Record<'idle' | 'blink' | 'smile', HTMLImageElement> | null = null;
  private bookSprites: Record<BookFrame, HTMLImageElement> | null = null;
  private pressedSleeves = new Map<Side, HTMLCanvasElement>();
  private pressedAt: Record<Side, number> = { left: -Infinity, right: -Infinity };
  private reach = 0;
  private petSoundPlayed = false;

  public updatePointerPose(dt: number, holdingMouse: boolean): void {
    this.reach += ((holdingMouse ? 1 : 0) - this.reach) * (1 - Math.exp(-12 * dt));
  }

  public updatePetSound(energy: number, privacy: boolean): void {
    if (privacy || energy < 0.15) this.petSoundPlayed = false;
    else if (energy > 0.30 && !this.petSoundPlayed) {
      catAudio.playAgentNotice('done');
      this.petSoundPlayed = true;
    }
  }
  private nextBlinkAt = 0;
  private blinkUntil = 0;
  private nextBookAt = 0;
  private bookStartedAt: number | null = null;
  private lastBookInteractionAt = -Infinity;

  private loadSprites() {
    if (!this.sprites) {
      this.sprites = { idle: loadSprite(idleUrl), blink: loadSprite(blinkUrl), smile: loadSprite(smileUrl) };
    }
    return this.sprites;
  }

  public releaseSprites(): void {
    this.resetHands();
    this.nextBlinkAt = 0;
    this.blinkUntil = 0;
    this.sprites = null;
    this.bookSprites = null;
    this.nextBookAt = 0;
    this.bookStartedAt = null;
    this.lastBookInteractionAt = -Infinity;
    this.pressedSleeves.clear();
  }

  public resetHands(): void {
    this.reach = 0;
    this.petSoundPlayed = false;
    this.pressedAt.left = -Infinity;
    this.pressedAt.right = -Infinity;
  }

  public onKeyDown(side: Side, now: number): void {
    this.pressedAt[side] = now;
  }

  public update(now: number, lastInteractionAt = 0, bookBlocked = false): void {
    if (this.nextBlinkAt === 0) {
      this.nextBlinkAt = now + 1800;
    } else if (now >= this.nextBlinkAt) {
      this.blinkUntil = now + 150;
      this.nextBlinkAt = now + 2900 + Math.random() * 3300;
    }

    if (bookBlocked || lastInteractionAt > this.lastBookInteractionAt) {
      this.lastBookInteractionAt = lastInteractionAt;
      this.bookStartedAt = null;
      this.nextBookAt = now + BOOK_IDLE_MS;
      return;
    }

    if (this.bookStartedAt !== null) {
      if (now - this.bookStartedAt >= BOOK_DURATION_MS) {
        this.bookStartedAt = null;
        this.nextBookAt = now + BOOK_IDLE_MS;
      }
      return;
    }

    if (!this.bookSprites && now >= this.nextBookAt - BOOK_PRELOAD_MS) {
      this.bookSprites = {
        closed: loadSprite(bookClosedUrl),
        open: loadSprite(bookOpenUrl),
        turn: loadSprite(bookTurnUrl),
      };
    }
    if (
      now >= this.nextBookAt && this.bookSprites &&
      Object.values(this.bookSprites).every((image) => image.complete && image.naturalWidth > 0)
    ) {
      this.bookStartedAt = now;
    }
  }

  public isReading(): boolean {
    return this.bookStartedAt !== null;
  }

  private currentBookFrame(now: number): HTMLImageElement | null {
    if (this.bookStartedAt === null || !this.bookSprites) return null;
    const elapsed = now - this.bookStartedAt;
    const phase = BOOK_SEQUENCE.find(({ until }) => elapsed < until);
    return phase ? this.bookSprites[phase.frame] : null;
  }

  private geometry(layout: FrierenLayout) {
    const idle = this.sprites?.idle;
    const aspect = idle?.naturalWidth ? idle.naturalHeight / idle.naturalWidth : 1199 / 1312;
    const width = Math.min(280, layout.kbWidth * 0.99);
    const height = width * aspect;
    const centerX = layout.kbCenterX;
    const bottom = layout.kbCenterY - layout.kbHeight * 0.31;
    return { x: centerX - width / 2, y: bottom - height, width, height };
  }

  public getHitZones(layout: FrierenLayout) {
    const g = this.geometry(layout);
    const ellipse = (x: number, y: number, rx: number, ry: number) => ({
      x: g.x + g.width * x,
      y: g.y + g.height * y,
      rx: g.width * rx,
      ry: g.height * ry,
    });
    return {
      nose: ellipse(0.521, 0.417, 0.035, 0.025),
      chin: ellipse(0.521, 0.504, 0.100, 0.042),
      head: ellipse(0.510, 0.281, 0.325, 0.273),
      body: ellipse(0.505, 0.743, 0.245, 0.199),
      tailPts: [] as Point[],
    };
  }

  private pressedSleeve(side: Side, sprite: HTMLImageElement): HTMLCanvasElement | null {
    const cached = this.pressedSleeves.get(side);
    if (cached) return cached;

    const arm = FOREARMS[side];
    const x = Math.floor(sprite.naturalWidth * arm.start);
    const top = Math.floor(sprite.naturalHeight * FOREARM_TOP);
    const width = Math.ceil(sprite.naturalWidth * arm.end) - x;
    const height = sprite.naturalHeight - top;
    const sleeve = document.createElement('canvas');
    sleeve.width = width;
    sleeve.height = Math.ceil(height * (1 + PRESS_SCALE));
    const ctx = sleeve.getContext('2d');
    if (!ctx) return null;

    // The sleeve, cuff and hand share a continuous deformation anchored at the upper sleeve.
    for (let column = 0; column < width; column += 1) {
      const position = (x + column + 0.5) / sprite.naturalWidth;
      const radius = position < arm.center ? arm.center - arm.start : arm.end - arm.center;
      const weight = Math.max(0, 1 - Math.abs(position - arm.center) / radius);
      const scale = 1 + PRESS_SCALE * weight * weight * (3 - 2 * weight);
      ctx.drawImage(sprite, x + column, top, 1, height, column, 0, 1, height * scale);
    }

    this.pressedSleeves.set(side, sleeve);
    return sleeve;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    now: number,
    layout: FrierenLayout,
    pose: FrierenPose,
    layer: 'body' | 'forearms',
  ): void {
    const sprites = this.loadSprites();
    const idle = sprites.idle;
    if (!idle.complete || !idle.naturalWidth) return;
    const book = pose.privacy ? null : this.currentBookFrame(now);
    if (book && layer === 'forearms') return;
    const g = this.geometry(layout);
    const smiling = !pose.privacy && pose.petEnergy > 0.24;
    const face = pose.privacy ? 'blink' : smiling ? 'smile' : now < this.blinkUntil ? 'blink' : null;
    const bow = smiling ? Math.min(2, pose.petEnergy * 1.8) : 0;
    const bob = Math.sin(now / 510) * 1.1 + pose.bodyBob * 1.5 + bow;
    const unitX = g.width / idle.naturalWidth;
    const unitY = g.height / idle.naturalHeight;
    const sourceTop = Math.floor(idle.naturalHeight * FOREARM_TOP);
    const sleeves = book ? [] : (Object.keys(FOREARMS) as Side[]).map((side) => {
      const arm = FOREARMS[side];
      const start = Math.floor(idle.naturalWidth * arm.start);
      const end = Math.ceil(idle.naturalWidth * arm.end);
      const held = side === 'left' ? pose.leftHeld : pose.rightHeld;
      const pressed = !pose.privacy && (held || now - this.pressedAt[side] < 120);
      return { start, end, outline: arm.outline, pressed: pressed ? this.pressedSleeve(side, idle) : null };
    });
    const drawPressed = (source: HTMLCanvasElement, start: number) => {
      ctx.drawImage(source, start * unitX, sourceTop * unitY, source.width * unitX, source.height * unitY);
    };

    ctx.save();
    ctx.translate(g.x, g.y + bob);
    const lookX = pose.privacy || book ? 0 : pose.gazeX;
    const lookY = pose.privacy || book ? 0 : pose.gazeY;
    const reach = pose.privacy || pose.leftHeld || book ? 0 : this.reach;
    const reaching = reach > 0.01;
    const traceArm = (outline: number[][]) => {
      ctx.moveTo(outline[0][0] * g.width, outline[0][1] * g.height);
      for (const [x, y] of outline.slice(1)) ctx.lineTo(x * g.width, y * g.height);
      ctx.closePath();
    };
    if (layer === 'body') {
      if (book) {
        // The idle head carries the same blink and breathing through all book poses.
        const bookSplit = Math.round(book.naturalHeight * BOOK_TORSO_TOP);
        const idleSplit = Math.round(idle.naturalHeight * BOOK_TORSO_TOP) + 1;
        ctx.drawImage(
          book, 0, bookSplit, book.naturalWidth, book.naturalHeight - bookSplit,
          0, g.height * BOOK_TORSO_TOP, g.width, g.height * (1 - BOOK_TORSO_TOP),
        );
        ctx.drawImage(idle, 0, 0, idle.naturalWidth, idleSplit, 0, 0, g.width, idleSplit * unitY);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, g.width, g.height);
        if (reaching) traceArm(MOUSE_ARM);
        const seamOverlap = Math.ceil(1 / Math.min(unitX, unitY));
        for (const { start, end, pressed } of sleeves) {
          if (pressed && !(reaching && start === sleeves[0].start)) {
            const top = (sourceTop + seamOverlap) * unitY;
            ctx.rect((start + seamOverlap) * unitX, top, (end - start - 2 * seamOverlap) * unitX, g.height - top);
          }
        }
        ctx.clip('evenodd');
        ctx.drawImage(idle, 0, 0, g.width, g.height);
        ctx.restore();
        for (const { start, pressed } of sleeves) {
          if (pressed && !(reaching && start === sleeves[0].start)) drawPressed(pressed, start);
        }
      }

      if (!face && !book) drawGaze(ctx, g.width, g.height, lookX, lookY);
      if (face && sprites[face].complete && sprites[face].naturalWidth) {
        ctx.beginPath();
        for (const area of FACE[face]) {
          ctx.moveTo((area.x + area.rx) * g.width, area.y * g.height);
          ctx.ellipse(area.x * g.width, area.y * g.height, area.rx * g.width, area.ry * g.height, 0, 0, Math.PI * 2);
        }
        ctx.clip();
        ctx.drawImage(sprites[face], 0, 0, g.width, g.height);
      }
    } else {
      // Follow the sleeve seams so the cloth in the center stays behind the keyboard.
      for (const { start, end, pressed, outline } of sleeves) {
        if (reaching && outline === FOREARMS.left.outline) {
          const dx = (pose.mouseX - (g.x + g.width * 0.277)) * reach;
          const dy = (pose.mouseY - (g.y + bob + g.height * 0.975)) * reach;
          // Keep the proximal seam fixed. Only the cuff and hand rotate as one piece.
          ctx.save();
          ctx.scale(unitX, unitY);
          const angle = reach * 0.86;
          const c = Math.cos(angle), s = Math.sin(angle);
          const tipX = g.width * 0.277 / unitX;
          const tipY = g.height * 0.975 / unitY;
          const targetX = tipX + dx / unitX;
          const targetY = tipY + dy / unitY;
          const atCuff = (x: number) => ({
            x: targetX + (x - tipX) * c - (1008 - tipY) * s,
            y: targetY + (x - tipX) * s + (1008 - tipY) * c,
          });
          const left = atCuff(324), right = atCuff(475);
          ctx.fillStyle = '#ede9ef';
          ctx.beginPath();
          ctx.moveTo(333, 982);
          ctx.bezierCurveTo(329, 993, left.x + 13*s, left.y - 13*c, left.x, left.y);
          ctx.lineTo(right.x, right.y);
          ctx.bezierCurveTo(right.x + 13*s, right.y - 13*c, 481, 997, 484, 982);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#453c39';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(333, 983);
          ctx.bezierCurveTo(329, 993, left.x + 13*s, left.y - 13*c, left.x, left.y);
          ctx.moveTo(484, 983);
          ctx.bezierCurveTo(481, 997, right.x + 13*s, right.y - 13*c, right.x, right.y);
          ctx.stroke();
          ctx.translate(targetX, targetY);
          ctx.rotate(angle);
          ctx.translate(-tipX, -tipY);
          ctx.beginPath();
          for (const [i, [x, y]] of MOUSE_ARM.entries()) {
            if (i === 0) ctx.moveTo(x * 1312, y * 1199);
            else ctx.lineTo(x * 1312, y * 1199);
          }
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(idle, 0, 1007, 1312, 192, 0, 1007, 1312, 192);
          ctx.restore();
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(outline[0][0] * g.width, outline[0][1] * g.height);
        for (const [x, y] of outline.slice(1)) ctx.lineTo(x * g.width, y * g.height);
        ctx.closePath();
        ctx.clip();
        if (pressed) {
          drawPressed(pressed, start);
        } else {
          const width = end - start;
          const height = idle.naturalHeight - sourceTop;
          ctx.drawImage(idle, start, sourceTop, width, height, start * unitX, sourceTop * unitY, width * unitX, height * unitY);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
