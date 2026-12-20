export const ARENA = Object.freeze({ width: 720, height: 840, ceiling: 150 });
export const TICK_SECONDS = 1 / 60;
export const MAX_RUN_TICKS = 36000;
/* eslint-disable no-bitwise */
export function santaRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
/* eslint-enable no-bitwise */
export const MAX_PROJECTILES = 480;
export const SUCCESS_SECONDS = 120;
const DIFFICULTY_REFERENCE_SECONDS = 180;
const DIFFICULTY_TIME_SCALE = 0.5;
const DIFFICULTY_REDUCTION = 0.94;
const ATTACK_PACE = 0.95 * DIFFICULTY_REDUCTION;
const PLAYER_RADIUS = 5;
const PROJECTILE_RADII = {
  deer: 13, bomb: 14, gift: 8, spark: 6,
};

export function difficultyAt(seconds) {
  const stageSeconds = seconds * DIFFICULTY_TIME_SCALE;
  const progress = Math.min(1, stageSeconds / DIFFICULTY_REFERENCE_SECONDS);
  const frenzy = Math.min(1, Math.max(0, stageSeconds - 120) / 60);
  const overtime = Math.max(0, seconds - DIFFICULTY_REFERENCE_SECONDS) / 120;
  const acceleration = 1 + overtime * 0.06;
  return {
    giftInterval: Math.max(
      0.16,
      (1 - progress * 0.62 - frenzy * 0.12) / (1 + overtime * 0.05),
    ) / ATTACK_PACE,
    giftCount: 3 + 2 * Math.floor(progress * 4 + frenzy),
    speed: (140 + progress * 140 + frenzy * 55) * acceleration * ATTACK_PACE,
    deerInterval: Math.max(
      1.4,
      (5 - progress * 2.4 - frenzy * 0.8) / (1 + overtime * 0.04),
    ) / ATTACK_PACE,
    deerSpeed: (300 + progress * 150 + frenzy * 50) * acceleration * ATTACK_PACE,
    bombInterval: Math.max(
      1.8,
      (6 - progress * 2.8 - frenzy * 0.6) / (1 + overtime * 0.04),
    ) / ATTACK_PACE,
    burstCount: 12 + Math.floor(progress * 10 + frenzy * 4),
  };
}

export function formatSurvivalTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export function formatSurvivalRecord(milliseconds) {
  return formatSurvivalTime(milliseconds / 1000);
}

export function clampPlayerPosition({ x, y }) {
  return {
    x: Math.max(18, Math.min(ARENA.width - 18, x)),
    y: Math.max(ARENA.ceiling, Math.min(ARENA.height - 22, y)),
  };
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
    this.nextGift = 1 / DIFFICULTY_TIME_SCALE;
    this.nextDeer = 18 / DIFFICULTY_TIME_SCALE;
    this.nextBomb = 45 / DIFFICULTY_TIME_SCALE;
    this.sequence = 0;
    this.giftWave = 0;
    this.events = [];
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
    const aimed = (x, y, count, spread) => {
      const aim = Math.atan2(this.player.y - y, this.player.x - x);
      for (let index = 0; index < count; index += 1) {
        const angle = aim + (index - (count - 1) / 2) * spread;
        this.addProjectile(
          'gift',
          x,
          y,
          Math.cos(angle) * difficulty.speed,
          Math.sin(angle) * difficulty.speed,
        );
      }
    };
    const pattern = this.giftWave % 4;
    if (pattern === 0) aimed(origin.x, origin.y, difficulty.giftCount, 0.17);
    else if (pattern === 1) {
      const count = 3 + 2 * Math.floor(difficulty.giftCount / 4);
      aimed(24, 112, count, 0.12);
      aimed(ARENA.width - 24, 112, count, 0.12);
    } else if (pattern === 2) {
      for (let index = 0; index < difficulty.giftCount; index += 1) {
        const x = ((index + 0.5) / difficulty.giftCount) * ARENA.width;
        this.addProjectile(
          'gift',
          x,
          112,
          Math.sin(this.giftWave + index) * difficulty.speed * 0.2,
          difficulty.speed,
        );
      }
      aimed(this.player.x, 112, 1, 0);
    } else {
      for (let index = 0; index < difficulty.giftCount; index += 1) {
        const angle = this.giftWave * 0.43 + (index / difficulty.giftCount) * Math.PI * 2;
        this.addProjectile(
          'gift',
          origin.x,
          origin.y,
          Math.cos(angle) * difficulty.speed,
          Math.sin(angle) * difficulty.speed,
        );
      }
      aimed(origin.x, origin.y, 3, 0.1);
    }
    this.giftWave += 1;
    this.events.push('gift');
  }

  deer() {
    const laneWidth = ARENA.width / 8;
    const playerLane = Math.min(7, Math.floor(this.player.x / laneWidth));
    const options = [playerLane - 2, playerLane + 1].filter((lane) => lane >= 0 && lane <= 6);
    const safeLane = options[Math.floor(this.random() * options.length)];
    const lanes = Array.from({ length: 8 }, (_, index) => index)
      .filter((index) => index < safeLane || index > safeLane + 1)
      .map((index) => (index === playerLane ? this.player.x : (index + 0.5) * laneWidth));
    this.warnings.push({
      lanes,
      remaining: 0.9 - 0.25 * Math.min(
        1,
        (this.elapsed * DIFFICULTY_TIME_SCALE) / DIFFICULTY_REFERENCE_SECONDS,
      ),
    });
  }

  bombs() {
    const count = this.elapsed * DIFFICULTY_TIME_SCALE >= 150 ? 2 : 1;
    for (let index = 0; index < count; index += 1) {
      const x = 120 + this.random() * 480;
      this.addProjectile(
        'bomb',
        x,
        110,
        (this.random() - 0.5) * 75 * DIFFICULTY_REDUCTION,
        difficultyAt(this.elapsed).speed * 0.7,
        { fuse: 1.4 + this.random() * 0.5 },
      );
    }
  }

  burst(bomb, difficulty) {
    this.events.push('bomb');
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
    this.events.length = 0;
    if (this.outcome) return;
    const start = { ...this.player };
    const stride = 265 * TICK_SECONDS;
    const direction = input.target ? {
      x: (input.target.x - start.x) / stride,
      y: (input.target.y - start.y) / stride,
    } : input;
    const length = Math.max(1, Math.hypot(direction.x, direction.y));
    Object.assign(this.player, clampPlayerPosition({
      x: start.x + (direction.x / length) * stride,
      y: start.y + (direction.y / length) * stride,
    }));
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
      this.events.push('deer');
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
      this.outcome = this.endedAt >= SUCCESS_SECONDS ? 'success' : 'failure';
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
    if (this.ticks >= MAX_RUN_TICKS) {
      this.endedAt = MAX_RUN_TICKS * TICK_SECONDS;
      this.outcome = 'success';
    }
  }
}
