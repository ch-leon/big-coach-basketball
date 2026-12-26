// Only the picture changes. The sim keeps possession, the path and the timing of the bounce.
import { headingToScreen } from './layout';
import type { HoopsSnapshot } from '../snapshot';
import type { HooperPicture } from './art/hooper/picture';

// A change of at least 40° within six match ticks. A turn late in the bounce waits
// for the next push, so the ball never slides sideways on its way back up.
const TURN = Math.cos(40 * Math.PI / 180);
const WINDOW = 6;
const REST = 16;
const PRESSURE_M = 1.45;

/** One uninterrupted dribble. Keep track of the ball's side on the screen, since
 * turning through a facing boundary mirrors the player under it. */
export class Dribble {
  private man = -1;
  private left = false;
  private beat = 0;
  private active = false;
  private waiting = false;
  private last = -Infinity;
  private from = 0;
  private dx = 0;
  private dy = 0;
  private strides = 0;
  private pickup = -Infinity;

  reset(): void {
    this.man = -1;
    this.pickup = -Infinity;
  }

  /** A dribble on the far side of the next pose comes in low, through the
   * middle, before reaching the usual gather. The pass wind can be very short. */
  collect(man: number, f: HooperPicture, time: number, lastX: number): HooperPicture['handle'] {
    if (man !== this.man || !f.ball || !['hold', 'pass', 'layup', 'jumpShot', 'dunk'].includes(f.anim)) {
      this.reset();
      return;
    }
    if (this.pickup === -Infinity) {
      if ((f.left ? -lastX : lastX) >= 0) {
        this.reset();
        return;
      }
      this.pickup = time;
    }
    const elapsed = time - this.pickup;
    if (elapsed < 0.5) return 'scoop';
    if (elapsed < 1) return 'centre';
    this.reset();
    return;
  }

  pick(s: HoopsSnapshot, id: number, picture: HooperPicture): HooperPicture['handle'] {
    const p = s.players[id]!;
    const { x, y } = p.heading;
    let defender;
    let distance = PRESSURE_M;
    for (const q of s.players) {
      if (q.side === p.side) continue;
      const gap = Math.hypot(q.at.x - p.at.x, q.at.y - p.at.y);
      if (gap < distance) {
        distance = gap;
        defender = q;
      }
    }
    const fresh = p.man !== this.man || this.pickup !== -Infinity;
    if (fresh) {
      this.man = p.man;
      this.pickup = -Infinity;
      // Pick the protected side once. Moving a defender through the lane
      // must not pull the ball across the body in the middle of a bounce.
      const threat = defender && headingToScreen(defender.at.x - p.at.x, defender.at.y - p.at.y).x;
      this.left = threat ? threat > 0 : picture.left;
      this.active = this.waiting = false;
      this.last = -Infinity;
      this.strides = 0;
    } else if (picture.frame < this.beat) {
      if (this.active) this.left = !this.left;
      this.active = this.waiting && picture.moving;
      this.waiting = false;
      this.strides++;
    }
    this.beat = picture.frame;
    if (!picture.moving) this.waiting = false;
    const turn = !fresh && picture.moving && !this.active && !this.waiting && s.tick - this.last >= REST
      && s.tick - this.from <= WINDOW && x * this.dx + y * this.dy < TURN;
    if (turn) {
      this.last = s.tick;
      if (this.beat <= 3) this.active = true;
      else this.waiting = true;
    }
    if (fresh || turn || !picture.moving || s.tick - this.from >= WINDOW) {
      this.from = s.tick;
      this.dx = x;
      this.dy = y;
    }
    const off = this.left !== picture.left;
    if (this.active) return off ? 'reverse' : 'cross';
    // Choose the arm on the opposite side after the transfer, even when he slows.
    if (off) return 'off';
    if (defender) return 'shield';
    if (s.phase === 'fast-break' && picture.moving && this.strides < 2) return 'push';
    return undefined;
  }
}
