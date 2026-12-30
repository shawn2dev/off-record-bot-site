import {
  basicOutcomes, DEFAULT_LEVEL_FORMULA, levelForXp, SLOT_SYMBOLS,   validActivitySettings, validateGame, validLevelRoleSettings,
} from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

export const categories = [
  { id: 'default', name: '열람권' },
  { id: 'special', name: '특별한 기록' },
];
export const rolePolicyCatalog = [
  { id: 'Administrator', label: '관리자', defaultBlocked: true },
  { id: 'ManageRoles', label: '역할 관리', defaultBlocked: true },
  { id: 'MentionEveryone', label: '전체 멘션', defaultBlocked: true },
  { id: 'ViewChannel', label: '채널 보기', defaultBlocked: false },
];

export const permissions = [
  'activity.manage',
  'attendance.manage', 'lifecycle.manage', 'access.manage', 'gift.manage', 'nickname.manage',
  'levelroles.manage',
  'games.manage', 'raffle.manage', 'raffle.execute', 'xp.adjust', 'shop.manage',
  'casinoban.manage',
  'orders.manage', 'admin.view', 'audit.view',
  'rolepolicy.manage',
  'logs.manage',
  'embeds.manage',
];
export const profile = { xp: 1000, level: 5, rank: 11 };
export const gameRecords = {
  total: { roundCount: 15, wageredXp: 10000, payoutXp: 9400, netXp: -600, profitRate: -6 },
  games: [
    { game: 'slots', roundCount: 8, wageredXp: 5000, payoutXp: 4500, netXp: -500, profitRate: -10 },
    { game: 'wheel', roundCount: 4, wageredXp: 3000, payoutXp: 3400, netXp: 400, profitRate: 400 / 3000 * 100 },
    { game: 'oddEven', roundCount: 2, wageredXp: 1000, payoutXp: 500, netXp: -500, profitRate: -50 },
    { game: 'dice', roundCount: 1, wageredXp: 1000, payoutXp: 1000, netXp: 0, profitRate: 0 },
    { game: 'rps', roundCount: 0, wageredXp: 0, payoutXp: 0, netXp: 0, profitRate: 0 },
  ],
};
export const member = {
  guildId: '858648961811873824',
  user: { id: '123456789012345678', displayName: '기록하는 사람' },
  owner: true, permissions, permissionCatalog: permissions, profile,
  profileTheme: { tier: 'epic', roleColor: '#ffb400', roleName: '대표 히든역할' },
  bot: { paused: false, version: 0, changedAt: 0, changing: false },
  attendance: { total: 24, streak: 8, totalRank: 7, streakRank: 3 },
};
export const roles = [
  { id: '123456789012345001', name: '보라빛 기록', color: 0x9b59b6, position: 2, manageable: true },
  { id: '123456789012345002', name: '서버 관리자', position: 5, manageable: true, dangerous: true },
  { id: '123456789012345003', name: '통합 역할', position: 3, manageable: false, managed: true },
  { id: '123456789012345004', name: '새 상품 역할', position: 1, manageable: true },
  { id: '123456789012345005', name: '상위 상품 역할', position: 4, manageable: true },
  { id: '123456789012345006', name: '뉴페이스', position: 2, manageable: true },
  { id: '123456789012345007', name: '레벨 동행', position: 2, manageable: true },
];
export const levelTips = {
  casinoMinPlays: 10,
  voiceMaxMinutes: 60,
  chatMaxMessages: 50,
  casinoText: '🎰 카지노 출석률은 이미 만렙! 레벨도 올리고 싶다면 카지노는 잠깐 쉬고, 채팅이나 음챗으로 경험치를 차곡차곡 모아보세요.',
  voiceText: '🎧 음성 채널에 자리 하나 잡아볼까요? 혼자 있어도, 잠수방에 있어도 경험치가 쌓여요! 단, 본인 음소거·헤드셋 음소거 중에는 획득량이 {감소율}% 줄어들어요.',
  chatText: '💬 키보드에도 출근 도장을 찍어주세요! 채팅으로 경험치를 모을 수 있어요. 단, 도배는 경험치 파밍이 아니라 관리자 소환술입니다.',
  steadyText: '🌱 채팅도 음챗도 꾸준히, 아주 좋은 페이스예요! 매일 출석도 잊지 마세요. 다음 레벨이 기다리고 있어요!',
};
export const channels = [
  { id: '123456789012346001', name: '▸역할구매로그', categoryName: '서버 기록', sendable: true },
  { id: '123456789012346002', name: '▸경험치로그', categoryName: '서버 기록', sendable: true },
  { id: '123456789012346003', name: '권한 없는 채널', categoryName: null, sendable: false },
];
const product = {
  id: '1', version: 2, title: '보라빛 기록', description: '우리만의 특별한 역할이에요.',
  roleId: roles[0].id, roleName: roles[0].name, priceXp: 100, sortOrder: 0, enabled: true,
  categoryId: 'default',
};
export const products = [
  product, { ...product, id: '2', title: '완료한 기록', sortOrder: 1, purchased: true, owned: true },
  { ...product, id: '3', title: '이미 보유한 역할', categoryId: 'special', owned: true },
  { ...product, id: '4', title: '지급 중인 역할', sortOrder: 2, pending: true },
  { ...product, id: '5', title: '<img src=x onerror=alert(1)>', sortOrder: 3, description: '<script>danger()</script>', priceXp: 1500 },
];
export const sections = Object.fromEntries(Object.entries({
  activity: {
    messageXp: 4, voiceXp: 20, messageCooldownMs: 1000, levelFormula: { ...DEFAULT_LEVEL_FORMULA },
    voiceMuteReductionPercent: 50,
    excludedRoleIds: [],
    levelTips,
  },
  attendance: { rewardXp: 500 },
  lifecycle: { resetOnLeave: true },
  logs: {
    purchase: null, raffle: null, gift: null, xp: null, forum: null, quiz: null,
    personalRolePurchase: null, personalRoleManage: null,
  },
  access: { adminRoles: { [roles[0].id]: ['attendance.manage'] } },
  gift: { enabled: true, feePercent: 15 },
  casinoban: { adminRoleIds: [] },
  shop: { enabled: true, intro: t('shopHelp'), categories },
  rolepolicy: { blockedPermissions: rolePolicyCatalog.filter((item) => item.defaultBlocked).map((item) => item.id) },
  nickname: { enabled: false, template: '[lv.{레벨}]', excludedRoleIds: [] },
  levelroles: { enabled: false, rules: [] },
  raffle: { maxAmountXp: 10000, maxDurationMinutes: 1440, adminRoleIds: [], feeEnabled: true, feePercent: 15 },
  games: Object.fromEntries(['slots', 'wheel', 'oddEven', 'dice', 'rps'].map((kind) => [kind, kind === 'rps' ? {
    enabled: false, mode: 'pve', minBetXp: 1, maxBetXp: 10000, winMultiplierMilli: 2000,
    allowedRoleIds: [], allowedChannelIds: [],
  } : ['oddEven', 'dice'].includes(kind) ? {
    enabled: true,
    mode: 'pvp',
    minBetXp: 1,
    maxBetXp: 1000,
    allowedRoleIds: [],
    allowedChannelIds: [],
    feePercent: kind === 'oddEven' ? 15 : 5,
    waitSeconds: 300,
    ...(kind === 'dice' ? { drawFeePercent: 5, decisionSeconds: 300 } : {}),
  } : {
    enabled: true,
    mode: ({ slots: 'reels', wheel: 'items' }[kind] || 'basic'),
    targetRtp: 94,
    minBetXp: kind === 'slots' ? 10 : 1,
    maxBetXp: 1000,
    maxPayoutXp: kind === 'slots' ? 50000 : 10000,
    allowedRoleIds: [],
    allowedChannelIds: [],
    outcomes: kind === 'slots' ? SLOT_SYMBOLS.map(({ id, weight, pairMultiplierMilli, multiplierMilli }) => ({
      id, weight, pairMultiplierMilli, multiplierMilli,
    })) : basicOutcomes({}, 94, kind).map((item) => (kind === 'wheel' ? {
      ...item,
      weight: item.weight * 100,
      name: t(item.id),
      emoji: {
        blank: '💀', one: '⭐', two: '🔥', eight: '💎',
      }[item.id],
    } : item)),
  }])),
}).map(([id, value]) => [id, { version: 1, value }]));

export const auditRecords = Array.from({ length: 237 }, (_, index) => {
  const id = 237 - index;
  const level = ['info', 'notice', 'warning', 'error'][index % 4];
  const source = index % 4 === 0 ? 'audit' : ['interaction', 'api', 'gateway'][index % 3];
  const actorId = source === 'gateway' ? 'system' : member.user.id;
  return {
    id,
    actorId,
    actorDisplayName: actorId === 'system' ? null : member.user.displayName,
    action: source === 'audit' ? 'xp.adjust' : `diagnostic.${source}`,
    source,
    level,
    createdAt: Date.UTC(2026, 11, 9, 19, 40) - index * 60000,
    details: source === 'audit' ? { userId: '987654321098765432', deltaXp: 100, reason: '시험 기록 100%_' } : {
      diagnosticVersion: 1,
      traceId: `fixture-trace-${id}`,
      source,
      level,
      command: '주사위',
      phase: 'acknowledgement',
      code: level === 'notice' ? 'PVP_CLOSED' : level === 'info' ? 'COMPLETED' : 'UNEXPECTED_ERROR',
      interactionId: `12345678901234${String(id).padStart(4, '0')}`,
      elapsedMs: 3123,
      deferred: false,
      replied: false,
      ...(level === 'error' ? {
        error: {
          name: 'DiscordAPIError',
          code: 10062,
          status: 404,
          frames: ['xp-bot.js:350:20'],
        },
      } : {}),
    },
  };
});

export const ledgerRecords = Array.from({ length: 137 }, (_, index) => {
  const id = 137 - index;
  const kind = ['message', 'voice', 'purchase', 'adjust'][index % 4];
  const deltaMilli = kind === 'purchase' ? -100000 : 2500;
  return {
    id, kind, deltaMilli, balanceAfterMilli: 1000000, balanceAfter: 1000000,
    resetVersion: 0, createdAt: Date.now() - index * 60000,
    details: { kind, deltaMilli, expectedResetVersion: null, expectedGeneration: null },
  };
});

const savedEmbeds = [{
  id: '1', name: '서버 안내', version: 1, updatedAt: Date.now(),
  document: {
    content: '', timestamp: true,
    embed: {
      title: '오프레코드에 오신 것을 환영해요',
      description: '**공지와 서버 규칙**을 확인해 주세요.\n즐거운 기록을 함께 만들어 봐요.',
      color: 0x00e5ff,
      author: { name: '오프레코드' },
      footer: { text: '서버 운영팀' },
      fields: [
        { name: '안내', value: '서버 공지', inline: true },
        { name: '문의', value: '운영팀', inline: true },
        { name: '규칙', value: '확인해 주세요', inline: true },
      ],
    },
  },
}];
const embedPosts = [];
const embedReceipts = new Map();
let nextEmbedId = 1;
const fixtureEmojis = [
  { id: '123456789012345008', name: 'party', animated: false, source: 'guild' },
  { id: '123456789012345009', name: 'dance', animated: true, source: 'guild' },
  { id: '123456789012345010', name: 'bot_dance', animated: true, source: 'application' },
];

export function fixtureResponse(path, { method = 'GET', body } = {}) {
  const url = new URL(path, 'https://api.offrecord.test');
  if (url.pathname === '/api/embeds/channels') return { items: channels };
  if (url.pathname === '/api/embeds/metadata') return {
    roles,
    emojis: fixtureEmojis,
  };
  if (url.pathname === '/api/embeds/emojis' && method === 'POST') {
    const input = JSON.parse(body);
    if (embedReceipts.has(input.key)) return embedReceipts.get(input.key);
    nextEmbedId += 1;
    const emoji = {
      id: String(123456789012346000n + BigInt(nextEmbedId)),
      name: input.name, animated: input.image.startsWith('data:image/gif;'), source: 'application',
    };
    fixtureEmojis.push(emoji);
    embedReceipts.set(input.key, emoji);
    return emoji;
  }
  const embedRoute = /^\/api\/embeds\/(templates|posts)(?:\/(\d+))?(\/retry)?$/.exec(url.pathname);
  if (embedRoute) {
    const [, kind, id, retry] = embedRoute;
    const collection = kind === 'templates' ? savedEmbeds : embedPosts;
    if (method === 'GET') {
      if (id) return collection.find((item) => item.id === id);
      return { items: collection.toReversed(), nextCursor: null };
    }
    const input = JSON.parse(body);
    if (embedReceipts.has(input.key)) return embedReceipts.get(input.key);
    let item = collection.find((entry) => entry.id === id);
    if (method === 'DELETE') {
      if (kind === 'templates' && embedPosts.some((entry) => entry.templateId === id)) throw new Error(t('embedDeleteHelp'));
      collection.splice(collection.indexOf(item), 1);
    } else if (method === 'POST' && !retry) {
      nextEmbedId += 1;
      item = kind === 'templates'
        ? { id: String(nextEmbedId), name: input.name, document: input.document, version: 1 }
        : {
          id: String(nextEmbedId), name: input.name, templateId: input.templateId,
          channelId: input.channelId, messageId: '123456789012345999',
          state: 'synced', version: 1, syncedVersion: 1, deleting: false,
        };
      collection.push(item);
    } else {
      if (item.version !== input.version) throw new Error(t('conflict'));
      Object.assign(item, input, { version: item.version + 1 });
      delete item.key;
      if (kind === 'templates') embedPosts.filter((entry) => entry.templateId === id)
        .forEach((entry) => { entry.syncedVersion = item.version; entry.version += 1; });
      else item.state = 'synced';
    }
    const result = { id: item.id, version: item.version };
    embedReceipts.set(input.key, result);
    return result;
  }
  if (url.pathname === '/api/audit') {
    const param = (key) => url.searchParams.get(key);
    const filtered = auditRecords.filter((row) => {
      if (param('q') && !JSON.stringify(row).toLowerCase().includes(param('q').toLowerCase())) return false;
      if (param('level') === 'problems' && !['warning', 'error'].includes(row.level)) return false;
      if (param('level') && !['all', 'problems', row.level].includes(param('level'))) return false;
      if (['source', 'action', 'actorId'].some((key) => param(key) && param(key) !== 'all' && row[key] !== param(key))) return false;
      if (param('from') && row.createdAt < Date.parse(param('from'))) return false;
      if (param('to') && row.createdAt > Date.parse(param('to'))) return false;
      return true;
    });
    const limit = Number(param('limit') || 50);
    const page = filtered.filter((row) => !param('before') || row.id < Number(param('before')));
    const items = page.slice(0, limit);
    return {
      items,
      total: filtered.length,
      limit,
      nextCursor: page.length > limit ? items.at(-1).id : null,
      actions: [...new Set(auditRecords.map((row) => row.action))].sort(),
    };
  }
  if (url.pathname === '/api/ledger') {
    const param = (key) => url.searchParams.get(key);
    const filtered = ledgerRecords.filter((row) => {
      if (param('kind') && row.kind !== param('kind')) return false;
      if (param('q') && ![row.id, row.kind, row.deltaMilli / 1000, JSON.stringify(row.details)].join(' ').toLowerCase().includes(param('q').toLowerCase())) return false;
      if (param('from') && row.createdAt < Date.parse(param('from'))) return false;
      if (param('to') && row.createdAt > Date.parse(param('to'))) return false;
      return true;
    });
    const limit = Number(param('limit') || 50);
    const page = filtered.filter((row) => !param('before') || row.id < Number(param('before')));
    const items = page.slice(0, limit);
    return {
      items, total: filtered.length,
      nextCursor: page.length > limit ? items.at(-1).id : null,
      kinds: [...new Set(ledgerRecords.map(({ kind }) => kind))].sort(),
      summaries: [{ month: '2026-10', kind: 'purchase', count: 3, deltaXp: -300 }],
    };
  }
  if (url.pathname === '/api/settings/levelroles' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.levelroles.version || !validLevelRoleSettings(patch))
      throw new Error('Invalid or stale fixture level role settings');
    sections.levelroles = { version: version + 1, value: patch };
    return sections.levelroles;
  }
  if (url.pathname === '/api/levelroles/jobs')
    return { items: [], sweep: { active: false, after: null }, counts: {} };
  if (url.pathname === '/api/levelroles/sync') return { scheduled: true };
  if (url.pathname === '/api/settings/casinoban' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.casinoban.version || !Array.isArray(patch.adminRoleIds)
      || patch.adminRoleIds.some((id) => !roles.some((role) => role.id === id))) {
      throw new Error('Invalid or stale fixture casino administrator roles');
    }
    sections.casinoban = { version: version + 1, value: patch };
    return sections.casinoban;
  }
  if (url.pathname === '/api/casinobans') {
    return {
      items: [
        {
          userId: '123456789012345678',
          displayName: '기간제 금지 회원',
          remainingMs: 86461000,
          state: 'active',
          errorCode: null,
        },
        {
          userId: '123456789012345679',
          displayName: '관리자 직접 부여 회원',
          remainingMs: null,
          state: 'active',
          errorCode: null,
        },
        {
          userId: '123456789012345680',
          displayName: '해제 재시도 회원',
          remainingMs: 0,
          state: 'removing',
          errorCode: 'DISCORD_UNAVAILABLE',
        },
      ],
      nextCursor: null,
    };
  }
  if (url.pathname === '/api/bot' || url.pathname === '/api/owner/bot') {
    if (method === 'POST' && url.pathname === '/api/owner/bot') {
      const input = JSON.parse(body);
      if (input.version !== member.bot.version || typeof input.paused !== 'boolean') {
        throw new Error('Invalid or stale fixture bot status');
      }
      member.bot = {
        paused: input.paused, version: input.version + 1, changedAt: Date.now(), changing: false,
      };
    }
    return member.bot;
  }
  if (url.pathname === '/api/settings/activity' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.activity.version || !validActivitySettings(patch)) {
      throw new Error('Invalid or stale fixture activity settings');
    }
    sections.activity.value = patch;
    sections.activity.version += 1;
    return sections.activity;
  }
  if (url.pathname === '/api/settings/games' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.games.version) throw new Error('Stale fixture games');
    Object.entries(patch).forEach(([kind, game]) => {
      const preview = validateGame(game, kind);
      if (!['basic', 'pvp', 'pve'].includes(game.mode)) game.targetRtp = preview.theoretical;
    });
    Object.assign(sections.games.value, patch);
    sections.games.version += 1;
    return sections.games;
  }
  if (url.pathname === '/api/channels') return { items: channels };
  if (url.pathname === '/api/logs') {
    return {
    items: ['purchase', 'raffle', 'gift', 'xp'].map((kind) => ({ kind, pending: 0, failed: 0 })),
  };
  }
  if (url.pathname === '/api/settings/logs' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.logs.version) throw new Error('Stale fixture logs');
    Object.assign(sections.logs.value, patch);
    sections.logs.version += 1;
    return sections.logs;
  }
  if (url.pathname === '/api/owner/role-policy') {
    return { ...sections.rolepolicy, catalog: rolePolicyCatalog };
  }
  if (url.pathname === '/api/settings/rolepolicy' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.rolepolicy.version) throw new Error('Stale fixture policy');
    Object.assign(sections.rolepolicy.value, patch);
    sections.rolepolicy.version += 1;
    return sections.rolepolicy;
  }
  if (url.pathname === '/api/products/reorder' && method === 'POST') {
    const categoryOrders = new Map();
    const ordered = JSON.parse(body).items.map(({ id, version, categoryId }) => {
      const item = products.find((candidate) => candidate.id === id);
      if (!item || item.version !== version) throw new Error('Stale fixture product');
      const category = categoryId ?? item.categoryId;
      const sortOrder = categoryOrders.get(category) ?? 0;
      categoryOrders.set(category, sortOrder + 1);
      return {
        ...item, sortOrder, categoryId: category,
        version: version + Number(item.sortOrder !== sortOrder || item.categoryId !== category),
      };
    });
    products.splice(0, products.length, ...ordered);
    return { items: ordered.map(({ id, version, sortOrder, categoryId }) => ({ id, version, sortOrder, categoryId })) };
  }
  if (url.pathname === '/api/settings/shop' && method === 'PUT') {
    const { version, patch } = JSON.parse(body);
    if (version !== sections.shop.version) throw new Error('Stale fixture settings');
    Object.assign(sections.shop.value, patch);
    sections.shop.version += 1;
    return sections.shop;
  }
  if (url.pathname.startsWith('/api/products') && ['POST', 'PUT'].includes(method)) {
    const { product: next, version } = JSON.parse(body);
    const id = url.pathname.split('/')[3];
    const previous = id ? products.find((item) => item.id === id) : null;
    if ((previous?.version ?? 0) !== version) throw new Error('Stale fixture product');
    const saved = {
      ...next, id: id || String(Math.max(...products.map((item) => Number(item.id))) + 1),
      version: version + 1, roleName: roles.find((role) => role.id === next.roleId)?.name,
    };
    if (previous) Object.assign(previous, saved);
    else products.push(saved);
    return { product: saved };
  }
  if (url.pathname === '/api/me') {
    return { ...member, profile: { ...profile, level: levelForXp(profile.xp, sections.activity.value.levelFormula) } };
  }
  if (url.pathname === '/api/games/records') return gameRecords;
  if (url.pathname === '/api/owner/guild') {
    return {
    guildId: member.guildId, guildName: '테스트 서버', version: 0, pendingRaffles: 0,
  };
  }
  if (url.pathname === '/api/members') {
    return { items: (url.searchParams.get('ids') || '').split(',').map((userId) => ({
    userId, displayName: userId === member.user.id ? member.user.displayName : null,
  })) };
  }
  if (url.pathname === '/api/shop') {
    const settings = sections.shop.value;
    const selected = url.searchParams.get('categoryId');
    return {
      ...settings, profile, levelFormula: sections.activity.value.levelFormula,
      items: products.filter((item) => !selected || item.categoryId === selected)
        .map((item) => ({
          ...item, categoryName: settings.categories.find((category) => category.id === item.categoryId).name,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id)),
    };
  }
  if (url.pathname === '/api/roles') {
    return {
    items: roles.map((role) => ({
      ...role, productRegistered: products.some((item) => item.roleId === role.id),
    })),
  };
  }
  if (url.pathname === '/api/settings') return { sections };
  if (url.pathname === '/api/rankings') {
    return { items: [{ userId: member.user.id, displayName: '기록하는 사람', rank: 1, xp: 1000, total: 24, streak: 8 }], own: { rank: 11, xp: 1000, total: 24, streak: 8 } };
  }
  if (url.pathname === '/api/admin/summary') {
    return {
      members: 120, balanceMilli: 123000000, averageBalanceXp: 1025, medianBalanceXp: 750,
      shopSpentXp: 12500,
      orders: { pending: 2 }, nickname: { queued: 8 }, gameRecords,
    };
  }
  if (url.pathname === '/api/jobs') {
    return { items: [{ id: 1, userId: member.user.id, displayName: member.user.displayName, state: 'queued', attempts: 0 }], sweep: { active: true }, counts: { queued: 8 } };
  }
  if (url.pathname === '/api/raffles/preview') {
    return { previewId: 'snapshot-1', candidateCount: 120, winners: 1, amountXp: 100, totalXp: 100, expiresAt: new Date(Date.now() + 300000).toISOString() };
  }
  if (url.pathname === '/api/orders') {
    return { items: [{ id: 1, userId: member.user.id, displayName: member.user.displayName, product, amountXp: 100, status: 'pending', createdAt: new Date().toISOString() }] };
  }
  return { items: [] };
}
