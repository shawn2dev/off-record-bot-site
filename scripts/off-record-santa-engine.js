export const ARENA = Object.freeze({ width: 720, height: 840, ceiling: 150 });
export const TICK_SECONDS = 1 / 60;
export const MAX_PROJECTILES = 480;
const PLAYER_RADIUS = 5;
const PROJECTILE_RADII = {
  deer: 13, bomb: 14, gift: 8, spark: 6,
};

export function difficultyAt(seconds) {
  const progress = Math.min(1, seconds / 300);
  const frenzy = Math.min(1, Math.max(0, seconds - 240) / 120);
  return {
    giftInterval: 1.1 - progress * 0.6 - frenzy * 0.22,
    giftCount: 3 + Math.floor(progress * 6 + frenzy * 6),
    speed: 125 + progress * 130 + frenzy * 100,
    deerInterval: 6 - progress * 2.8 - frenzy,
    deerSpeed: 290 + progress * 130 + frenzy * 60,
    bombInterval: 7 - progress * 3 - frenzy,
    burstCount: 12 + Math.floor(progress * 8 + frenzy * 8),
  };
}

export function formatSurvivalTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export function formatSurvivalRecord(milliseconds) {
  return `${formatSurvivalTime(milliseconds / 1000)}.${String(milliseconds % 1000).padStart(3, '0')}`;
}

function impactFraction(start, end, projectile) {
  const x = start.x - projectile.previousX;
  const y = start.y - projectile.previousY;
  const dx = end.x - start.x - (projectile.x - projectile.previousX);
  const dy = end.y - start.y - (projectile.y - projectile.previousY);
  const radius = PLAYER_RADIUS + projectile.radius;
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (!a) return Infinity;
  const b = 2 * (x * dx + y * dy);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return Infinity;
  const fraction = (-b - Math.sqrt(discriminant)) / (2 * a);
  return fraction >= 0 && fraction <= 1 ? fraction : Infinity;
}

export class SantaGame {
  constructor(random = Math.random) {
    this.random = random;
    this.ticks = 0;
    this.player = { x: ARENA.width / 2, y: ARENA.height - 100 };
    this.projectiles = [];
    this.warnings = [];
    this.outcome = null;
    this.endedAt = null;
    this.nextGift = 1;
    this.nextDeer = 60;
    this.nextBomb = 150;
    this.sequence = 0;
  }

  get elapsed() {
    return this.endedAt ?? this.ticks * TICK_SECONDS;
  }

  addProjectile(kind, x, y, vx, vy, options = {}) {
    if (this.projectiles.length >= MAX_PROJECTILES) return;
    this.projectiles.push({
      kind,
      x,
      y,
      previousX: x,
      previousY: y,
      vx,
      vy,
      radius: PROJECTILE_RADII[kind],
      age: 0,
      id: this.sequence,
      ...options,
    });
    this.sequence += 1;
  }

  gifts(difficulty) {
    const origin = { x: 360 + Math.sin(this.elapsed * 0.7) * 160, y: 112 };
    const aim = Math.atan2(this.player.y - origin.y, this.player.x - origin.x);
    for (let index = 0; index < difficulty.giftCount; index += 1) {
      const angle = aim + (index - (difficulty.giftCount - 1) / 2) * 0.16;
      this.addProjectile(
        'gift',
        origin.x,
        origin.y,
        Math.cos(angle) * difficulty.speed,
        Math.sin(angle) * difficulty.speed,
      );
    }
  }

  deer() {
    const laneWidth = ARENA.width / 8;
    const safeLane = Math.min(6, Math.floor(this.player.x / laneWidth));
    const lanes = Array.from({ length: 8 }, (_, index) => index)
      .filter((index) => index < safeLane || index > safeLane + 1)
      .map((index) => (index + 0.5) * laneWidth);
    this.warnings.push({ lanes, remaining: 0.95 });
  }

  bombs() {
    const count = this.elapsed >= 270 ? 2 : 1;
    for (let index = 0; index < count; index += 1) {
      const x = 120 + this.random() * 480;
      this.addProjectile(
        'bomb',
        x,
        110,
        (this.random() - 0.5) * 75,
        125,
        { fuse: 1.9 + this.random() * 0.5 },
      );
    }
  }

  burst(bomb, difficulty) {
    const offset = this.random() * Math.PI * 2;
    for (let index = 0; index < difficulty.burstCount; index += 1) {
      const angle = offset + (index / difficulty.burstCount) * Math.PI * 2;
      this.addProjectile(
        'spark',
        bomb.x,
        bomb.y,
        Math.cos(angle) * difficulty.speed * 0.8,
        Math.sin(angle) * difficulty.speed * 0.8,
        { radius: 6 },
      );
    }
  }

  step(input = { x: 0, y: 0 }) {
    if (this.outcome) return;
    const start = { ...this.player };
    const length = Math.hypot(input.x, input.y) || 1;
    this.player.x = Math.max(18, Math.min(
      ARENA.width - 18,
      start.x + (input.x / length) * 265 * TICK_SECONDS,
    ));
    this.player.y = Math.max(ARENA.ceiling, Math.min(
      ARENA.height - 22,
      start.y + (input.y / length) * 265 * TICK_SECONDS,
    ));
    const difficulty = difficultyAt(this.elapsed);
    if (this.elapsed >= this.nextGift) {
      this.gifts(difficulty);
      this.nextGift = this.elapsed + difficulty.giftInterval;
    }
    if (this.elapsed >= this.nextDeer) {
      this.deer();
      this.nextDeer = this.elapsed + difficulty.deerInterval;
    }
    if (this.elapsed >= this.nextBomb) {
      this.bombs();
      this.nextBomb = this.elapsed + difficulty.bombInterval;
    }
    this.warnings = this.warnings.filter((warning) => {
      warning.remaining -= TICK_SECONDS;
      if (warning.remaining > 0) return true;
      warning.lanes.forEach((x) => {
        for (let index = 0; index < 3; index += 1) {
          this.addProjectile('deer', x, -35 - index * 80, 0, difficulty.deerSpeed);
        }
      });
      return false;
    });
    let impact = Infinity;
    const bursts = [];
    this.projectiles.forEach((projectile) => {
      projectile.previousX = projectile.x;
      projectile.previousY = projectile.y;
      projectile.x += projectile.vx * TICK_SECONDS;
      projectile.y += projectile.vy * TICK_SECONDS;
      projectile.age += TICK_SECONDS;
      impact = Math.min(impact, impactFraction(start, this.player, projectile));
      if (projectile.kind === 'bomb' && projectile.age >= projectile.fuse) {
        bursts.push(projectile);
      }
    });
    if (Number.isFinite(impact)) {
      this.endedAt = (this.ticks + impact) * TICK_SECONDS;
      this.outcome = this.endedAt >= 300 ? 'success' : 'failure';
      return;
    }
    this.ticks += 1;
    this.projectiles = this.projectiles.filter((projectile) => (
      projectile.x > -80 && projectile.x < ARENA.width + 80
      && projectile.y > -300 && projectile.y < ARENA.height + 80
      && projectile.age < 14
      && !(projectile.kind === 'bomb' && projectile.age >= projectile.fuse)
    ));
    bursts.forEach((bomb) => this.burst(bomb, difficulty));
  }
}
