/* global BigInt */
import { t } from './off-record-locale.js';
import PROFILE_EMBLEMS from './off-record-profile-emblems.js';

export const OWNER_PERMISSIONS = ['access.manage', 'guild.manage', 'rolepolicy.manage', 'hosting.manage'];

// routes
export const ROUTES = [
  ['me', 'me'], ['ledger', 'ledgerTitle'], ['ranking', 'ranking'], ['shop', 'shop'],
  ['admin', 'summary', 'admin.view'], ['admin/attendance', 'attendance', 'attendance.manage'],
  ['admin/activity', 'activity', 'activity.manage'],
  ['admin/forumrewards', 'forumrewards', 'forumrewards.manage'],
  ['admin/quiz', 'quiz', 'quiz.manage'],
  ['admin/personalroles', 'personalroles', 'personalroles.manage'],
  ['admin/sanctions', 'sanctions', 'sanctions.manage'],
  ['admin/lifecycle', 'lifecycle', 'lifecycle.manage'], ['admin/gift', 'gift', 'gift.manage'],
  ['admin/nickname', 'nickname', 'nickname.manage'], ['admin/games', 'games', 'games.manage'],
  ['admin/levelroles', 'levelroles', 'levelroles.manage'],
  ['admin/nickname/logs', 'nicknameLogs', 'nickname.manage'],
  ['admin/raffle', 'raffle', 'raffle.manage'],
  ['admin/casinobans', 'casinoBans', 'casinoban.manage'],
  ['admin/logs', 'logs', 'logs.manage'],
  ['admin/embeds', 'embeds', 'embeds.manage'],
  ['admin/embedposts', 'embedManager', 'embeds.manage'],
  ['admin/products', 'products', 'shop.manage'], ['admin/orders', 'orders', 'orders.manage'],
  ['admin/audit', 'audit', 'audit.view'], ['admin/xp', 'xp', 'xp.adjust'],
  ['admin/access', 'access', 'access.manage'],
  ['owner/guild', 'guildSettings', 'guild.manage'],
  ['owner/rolepolicy', 'rolePolicy', 'rolepolicy.manage'],
  ['owner/hosting', 'hosting', 'hosting.manage'],
];

export const PROFILE_THEMES = Object.freeze([
  {
    id: 'common', color: '#9ba5b6', edge: '#929daf', second: '#b7c1d0', aura: 0.02,
  },
  {
    id: 'uncommon', color: '#53c8a9', edge: '#7de2be', second: '#b8f5d7', aura: 0.06,
  },
  {
    id: 'rare', color: '#55adf5', edge: '#68cfff', second: '#c4eaff', aura: 0.1,
  },
  {
    id: 'epic', color: '#b189f5', edge: '#c49bff', second: '#f0d7ff', aura: 0.14,
  },
  {
    id: 'legendary', color: '#e9b24c', edge: '#f2c56b', second: '#fff2bd', aura: 0.18,
  },
  {
    id: 'god', color: '#e2c8ff', edge: '#fff1be', second: '#c9e6ff', aura: 0.24,
  },
].map((tier) => Object.freeze({ ...tier, name: t(`profileTier_${tier.id}`) })));

export function profileTheme(id, roleColor = null) {
  const tier = PROFILE_THEMES.find((item) => item.id === id);
  if (!tier) throw new Error(t('profileThemeInvalid'));
  if (roleColor !== null && !/^#[a-f0-9]{6}$/i.test(roleColor)) {
    throw new Error(t('profileColorInvalid'));
  }
  const accent = roleColor || tier.color;
  const channels = accent.slice(1).match(/../g).map((channel) => parseInt(channel, 16));
  const luminance = channels.reduce((sum, channel, index) => {
    const value = channel / 255;
    return sum + (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  return {
    ...tier,
    emblem: PROFILE_EMBLEMS[id],
    variables: {
      '--or-theme-accent': accent,
      '--or-theme-accent-ink': luminance > 0.179 ? '#000000' : '#ffffff',
      '--or-theme-edge': tier.edge,
      '--or-theme-second': tier.second,
      '--or-theme-aura': String(tier.aura),
      '--or-theme-corner': id === 'common' ? '8px' : '16px',
    },
  };
}

export function ledgerKind(kind) {
  return t({
    migration: 'migrationCredit',
    'migration.reset': 'migrationReset',
    'migration.balances': 'migrationBalances',
    'migration.resume': 'migrationResume',
    opening: 'migrationCredit',
    casino_release: 'casinoReleaseLedger',
    message: 'ledgerMessage',
    voice: 'ledgerVoice',
    attendance: 'ledgerAttendance',
    adjust: 'ledgerAdjust',
    bet: 'ledgerBet',
    payout: 'ledgerPayout',
    purchase: 'ledgerPurchase',
    refund: 'ledgerRefund',
    refund_forfeited: 'purchaseRefundForfeited',
    bonus: 'ledgerBonus',
    game_bet: 'ledgerBet',
    game_payout: 'ledgerPayout',
    gift_send: 'ledgerGiftSend',
    gift_receive: 'ledgerGiftReceive',
    raffle_reserve: 'ledgerRaffleReserve',
    raffle: 'ledgerRaffle',
    forum_reward: 'ledgerForumReward',
    forum_revoke: 'ledgerForumRevoke',
    quiz_reward: 'ledgerQuizReward',
    santa_reward: 'ledgerSantaReward',
    personal_role_promotion: 'personalRolePromotionLedger',
    reset: 'ledgerReset',
    legacy: 'ledgerLegacy',
    rounding: 'ledgerRounding',
  }[kind] || kind);
}

export const MANAGEMENT_GROUPS = [
  {
    title: 'embeds',
    tabs: [['admin/embeds', 'embedBuilder'], ['admin/embedposts', 'embedManager']],
  },
  {
    title: 'activityRewards',
    tabs: [
      ['admin/attendance', 'attendanceTab'],
      ['admin/activity', 'activity'],
      ['admin/forumrewards', 'forumRewardTab'],
    ],
  },
  {
    title: 'levelAutomation',
    tabs: [['admin/nickname', 'nicknameTab'], ['admin/levelroles', 'levelRoleTab']],
  },
  {
    title: 'shopManagement',
    tabs: [['admin/products', 'product'], ['admin/orders', 'ordersTab']],
  },
  {
    title: 'commandSettings',
    tabs: [
      ['admin/gift', 'giftTab'],
      ['admin/raffle', 'raffleTab'],
      ['admin/casinobans', 'casinoBanTab'],
      ['admin/quiz', 'quiz'],
    ],
  },
];

export function memberDisplayName(record, key = 'userId', names = {}) {
  const nameField = key === 'actorId' ? 'actorDisplayName' : 'displayName';
  return record[nameField] || (key === 'userId' && record.user?.displayName)
    || names[record[key]] || t('departedMember');
}

export function memberPresentation(value, names = {}) {
  if (Array.isArray(value)) return value.map((item) => memberPresentation(item, names));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    ['userId', 'actorId'].includes(key) && typeof child === 'string'
      ? memberDisplayName(value, key, names) : memberPresentation(child, names),
  ]));
}

export function can(me, permission) {
  if (!me) return false;
  if (me.owner) return true;
  if (!permission) return true;
  if ([].concat(permission).some((id) => OWNER_PERMISSIONS.includes(id))) return false;
  return [].concat(permission).some((id) => me.permissions?.includes(id));
}

export function adminRolesFromPermissions(original, assignments) {
  const roles = new Set([...Object.keys(original), ...Object.values(assignments).flat()]);
  return Object.fromEntries([...roles].map((roleId) => {
    const granted = Object.entries(assignments)
      .filter(([permission, ids]) => (
        !OWNER_PERMISSIONS.includes(permission) && ids.includes(roleId)
      ))
      .map(([permission]) => permission);
    const previous = original[roleId] || [];
    return [roleId, [
      ...previous.filter((permission) => granted.includes(permission)),
      ...granted.filter((permission) => !previous.includes(permission)),
    ]];
  }).filter(([, permissions]) => permissions.length));
}

export function routeFor(hash) {
  const path = hash.replace(/^#\/?/, '').replace(/\/$/, '') || 'me';
  return ROUTES.find(([id]) => id === path);
}

export function managementGroup(id = '') {
  return MANAGEMENT_GROUPS.find(({ tabs }) => tabs.some(([path]) => (
    id === path || id.startsWith(`${path}/`)
  )));
}

export function managementTabs(group, me) {
  return group.tabs.filter(([id]) => can(me, routeFor(`#/${id}`)[2]));
}

export function integer(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(Number(value)) && String(value).trim() !== ''
    && Number(value) >= min && Number(value) <= max;
}

export const PERSONAL_ROLE_SHOP_DEFAULTS = Object.freeze({
  creationCostXp: 100000,
  creationEnabled: true,
  quotaCostXp: 100000,
  channelCostXp: 500000,
  quotaMaxRecipients: 15,
  channelMinRecipients: 5,
  promotionEnabled: true,
  quotaEnabled: true,
  channelEnabled: true,
});

export const PERSONAL_ROLE_OWNER_DEFAULTS = Object.freeze({
  hasDedicatedChannel: false,
  dedicatedChannelId: null,
  welcomeMessage: '',
});

export function validPersonalRoleWelcome(value) {
  return typeof value === 'string' && value.length <= 2000
    && value.replaceAll('{유저}', 'x'.repeat(23))
      .replaceAll('{채널}', 'x'.repeat(200))
      .replaceAll('{역할}', 'x'.repeat(24)).length <= 2000;
}

export function personalRoleSettingsIssue(value) {
  const snowflake = (id) => typeof id === 'string' && /^\d{17,20}$/.test(id);
  const issue = (key, field, ownerIndex, extra = {}) => ({
    key, field, ownerIndex, ...extra,
  });
  if (!value) return issue('personalRoleInvalidStructure');
  if (!Number.isSafeInteger(value.promotionCostXp)
    || value.promotionCostXp < 1 || value.promotionCostXp > 1000000000) {
    return issue('personalRoleInvalidCost', 'promotionCostXp');
  }
  if (Object.hasOwn(value, 'shop')) {
    const { shop } = value;
    if (!shop || Object.keys(shop).filter((key) => !['quotaMaxRecipients', 'channelMinRecipients', 'creationCostXp', 'creationEnabled'].includes(key)).sort().join(',') !== 'channelCostXp,channelEnabled,promotionEnabled,quotaCostXp,quotaEnabled') {
      return issue('personalRoleInvalidStructure', 'shop');
    }
    if (Object.hasOwn(shop, 'quotaMaxRecipients') && (!Number.isSafeInteger(shop.quotaMaxRecipients)
      || shop.quotaMaxRecipients < 1 || shop.quotaMaxRecipients > 1000)) {
      return issue('personalRoleInvalidPurchaseMaximum', 'quotaMaxRecipients');
    }
    if (Object.hasOwn(shop, 'channelMinRecipients') && (!Number.isSafeInteger(shop.channelMinRecipients)
      || shop.channelMinRecipients < 1 || shop.channelMinRecipients > 1000)) {
      return issue('personalRoleInvalidChannelMinimum', 'channelMinRecipients');
    }
    const invalidCost = ['quotaCostXp', 'channelCostXp', ...(Object.hasOwn(shop, 'creationCostXp') ? ['creationCostXp'] : [])].find((key) => (
      !Number.isSafeInteger(shop[key]) || shop[key] < 1 || shop[key] > 1000000000
    ));
    if (invalidCost) return issue('personalRoleInvalidCost', invalidCost);
    if (['promotionEnabled', 'quotaEnabled', 'channelEnabled'].some((key) => typeof shop[key] !== 'boolean')) {
      return issue('personalRoleInvalidStructure', 'shop');
    }
    if (Object.hasOwn(shop, 'creationEnabled') && typeof shop.creationEnabled !== 'boolean') {
      return issue('personalRoleInvalidStructure', 'shop');
    }
  }
  if (!Array.isArray(value.channelIds) || value.channelIds.length > 100
    || value.channelIds.some((id) => !snowflake(id))
    || new Set(value.channelIds).size !== value.channelIds.length) {
    return issue('personalRoleInvalidChannels', 'channelIds');
  }
  if (!Array.isArray(value.owners)) return issue('personalRoleInvalidStructure', 'owners');
  if (value.owners.length > 100) return issue('personalRoleOwnerLimit', 'owners');
  const users = new Map();
  const roles = new Map();
  for (let index = 0; index < value.owners.length; index += 1) {
    const owner = value.owners[index];
    if (!owner || Object.keys(owner).filter((key) => !['hasDedicatedChannel', 'dedicatedChannelId', 'welcomeMessage'].includes(key)).sort().join(',') !== 'maxRecipients,personalRoleId,sharedRoleId,userId'
      || (Object.hasOwn(owner, 'hasDedicatedChannel') && typeof owner.hasDedicatedChannel !== 'boolean')) {
      return issue('personalRoleInvalidStructure', 'owners', index);
    }
    if (Object.hasOwn(owner, 'dedicatedChannelId') && owner.dedicatedChannelId !== null && !snowflake(owner.dedicatedChannelId)) {
      return issue('personalRoleInvalidWelcomeChannel', 'dedicatedChannelId', index);
    }
    if (Object.hasOwn(owner, 'welcomeMessage') && !validPersonalRoleWelcome(owner.welcomeMessage)) {
      return issue('personalRoleInvalidWelcomeMessage', 'welcomeMessage', index);
    }
    if (!snowflake(owner.userId)) return issue('personalRoleInvalidUserId', 'userId', index);
    if (users.has(owner.userId)) {
      return issue('personalRoleDuplicateUser', 'userId', index, {
        otherOwnerIndex: users.get(owner.userId),
      });
    }
    users.set(owner.userId, index);
    if (!owner.personalRoleId) return issue('personalRoleChoosePersonal', 'personalRoleId', index);
    if (!snowflake(owner.personalRoleId)) return issue('personalRoleInvalidRoleId', 'personalRoleId', index);
    if (owner.sharedRoleId !== null && !snowflake(owner.sharedRoleId)) {
      return issue('personalRoleInvalidRoleId', 'sharedRoleId', index);
    }
    if (!Number.isSafeInteger(owner.maxRecipients)
      || owner.maxRecipients < 0 || owner.maxRecipients > 1000) {
      return issue('personalRoleInvalidQuota', 'maxRecipients', index);
    }
    const fields = ['personalRoleId', 'sharedRoleId'];
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      const id = owner[field];
      if (id) {
        if (['1522533166554943628', '1575755637856403456', '1559964813814272020'].includes(id)) {
          return issue('personalRoleReservedRole', field, index);
        }
        if (roles.has(id)) {
          const previous = roles.get(id);
          return issue('personalRoleDuplicateRole', field, index, {
            otherOwnerIndex: previous.index, otherField: previous.field, roleId: id,
          });
        }
        roles.set(id, { index, field });
      }
    }
  }
  return null;
}

export function validPersonalRoleSettings(value) {
  return personalRoleSettingsIssue(value) === null;
}

export function validSanctionSettings(value) {
  const commands = ['warn', 'deduct', 'kick', 'ban', 'check', 'timeout'];
  const validRoles = (ids) => Array.isArray(ids) && ids.length <= 100
    && ids.every((id) => typeof id === 'string' && /^\d{17,20}$/.test(id))
    && new Set(ids).size === ids.length;
  return Boolean(value && Number.isSafeInteger(value.banThreshold)
    && value.banThreshold >= 0 && value.banThreshold <= 1000000
    && validRoles(value.verbalCheckRoles)
    && value.commandRoles && !Array.isArray(value.commandRoles)
    && Object.keys(value.commandRoles).sort().join(',') === commands.sort().join(',')
    && commands.every((command) => validRoles(value.commandRoles[command])));
}

export const DEFAULT_LEVEL_FORMULA = Object.freeze({
  quadratic: 100, linear: 0, constant: -2, divisor: 3,
});

export function validLevelFormula(value) {
  return value !== null && typeof value === 'object'
    && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length === 4
    && ['quadratic', 'linear', 'constant', 'divisor'].every((key) => Number.isSafeInteger(value[key]))
    && value.quadratic >= 1 && value.quadratic <= 1000000
    && value.linear >= 0 && value.linear <= 1000000
    && value.constant >= -1000000 && value.constant <= 0
    && value.divisor >= 1 && value.divisor <= 1000000
    && value.quadratic + value.linear + value.constant >= value.divisor
    && 3 * value.quadratic + value.linear >= value.divisor;
}

export function validLevelTips(value) {
  return value !== null && typeof value === 'object'
    && Object.keys(value).sort().join(',') === 'casinoMinPlays,casinoText,chatMaxMessages,chatText,steadyText,voiceMaxMinutes,voiceText'
    && Number.isSafeInteger(value.casinoMinPlays)
    && value.casinoMinPlays >= 1 && value.casinoMinPlays <= 10000
    && Number.isSafeInteger(value.voiceMaxMinutes)
    && value.voiceMaxMinutes >= 0 && value.voiceMaxMinutes <= 1440
    && Number.isSafeInteger(value.chatMaxMessages)
    && value.chatMaxMessages >= 0 && value.chatMaxMessages <= 1000000
    && ['casinoText', 'voiceText', 'chatText', 'steadyText'].every((key) => (
      typeof value[key] === 'string' && value[key].trim().length > 0 && value[key].length <= 300
      && [...value[key].matchAll(/\{[^{}]*\}/g)].every((match) => key === 'voiceText' && match[0] === '{감소율}')
    ));
}

export function validActivitySettings(value) {
  return value !== null && typeof value === 'object'
    && Object.keys(value).length === 7 && validLevelTips(value.levelTips)
    && Array.isArray(value.excludedRoleIds) && value.excludedRoleIds.length <= 100
    && new Set(value.excludedRoleIds).size === value.excludedRoleIds.length
    && value.excludedRoleIds.every((id) => typeof id === 'string' && /^\d{17,20}$/.test(id))
    && Number.isSafeInteger(value.messageXp) && value.messageXp >= 0 && value.messageXp <= 1000000
    && Number.isSafeInteger(value.voiceXp) && value.voiceXp >= 0 && value.voiceXp <= 1000000
    && Number.isSafeInteger(value.voiceMuteReductionPercent)
    && value.voiceMuteReductionPercent >= 0 && value.voiceMuteReductionPercent <= 100
    && Number.isSafeInteger(value.messageCooldownMs)
    && value.messageCooldownMs >= 0 && value.messageCooldownMs <= 86400000
    && validLevelFormula(value.levelFormula);
}

export function xpForLevel(level, formula = DEFAULT_LEVEL_FORMULA) {
  if (!Number.isSafeInteger(level) || level < 0 || !validLevelFormula(formula)) {
    throw new RangeError('Invalid level or formula.');
  }
  const n = BigInt(level);
  const numerator = BigInt(formula.quadratic) * n * n
    + BigInt(formula.linear) * n + BigInt(formula.constant);
  const threshold = numerator <= 0n ? 0n : numerator / BigInt(formula.divisor);
  if (threshold > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Level threshold exceeds safe integer XP.');
  }
  return Number(threshold);
}

export function levelForXp(xp, formula = DEFAULT_LEVEL_FORMULA) {
  if (!Number.isFinite(xp) || xp < 0 || !Number.isSafeInteger(Math.floor(xp))
    || !validLevelFormula(formula)) throw new RangeError('Invalid XP or formula.');
  const wholeXp = Math.floor(xp);
  const target = formula.divisor * (wholeXp + 1) - 1 - formula.constant;
  let level = wholeXp === 0 ? 0 : Math.max(0, Math.floor(
    (2 * target) / (formula.linear
      + Math.sqrt(formula.linear ** 2 + 4 * formula.quadratic * target)),
  ));
  // Resolve approximate square roots against exact integer thresholds.
  while (xpForLevel(level, formula) > wholeXp) level -= 1;
  while (xpForLevel(level + 1, formula) <= wholeXp) level += 1;
  return level;
}

export function safeRole(role) {
  return Boolean(role) && role.id !== '1580968574577803284'
    && !role.managed && !role.dangerous && role.manageable !== false;
}

export function requestSize(body) {
  return new TextEncoder().encode(JSON.stringify(body)).length;
}

export function embedUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function validQuizSettings(value) {
  const validText = (item, max, empty = false) => typeof item === 'string'
    && item === item.trim() && (empty || item.length > 0) && item.length <= max;
  const validImage = (item) => !Object.hasOwn(item, 'imageUrl')
    || (validText(item.imageUrl, 2048) && embedUrl(item.imageUrl) !== null);
  return value !== null && typeof value === 'object'
    && Object.keys(value).filter((key) => !['ending', 'showEndingForCompleted'].includes(key)).sort().join(',') === 'enabled,hintDurationSeconds,hintLimit,questions,rewardRoleIds,rewardXp'
    && typeof value.enabled === 'boolean'
    && (!Object.hasOwn(value, 'showEndingForCompleted')
      || typeof value.showEndingForCompleted === 'boolean')
    && Number.isSafeInteger(value.hintLimit) && value.hintLimit >= 0 && value.hintLimit <= 20
    && Number.isSafeInteger(value.hintDurationSeconds)
    && value.hintDurationSeconds >= 1 && value.hintDurationSeconds <= 120
    && Number.isSafeInteger(value.rewardXp) && value.rewardXp >= 0 && value.rewardXp <= 1000000
    && Array.isArray(value.rewardRoleIds) && value.rewardRoleIds.length <= 5
    && new Set(value.rewardRoleIds).size === value.rewardRoleIds.length
    && value.rewardRoleIds.every((id) => typeof id === 'string' && /^\d{17,20}$/.test(id))
    && (!Object.hasOwn(value, 'ending') || (value.ending
      && Object.keys(value.ending).filter((key) => key !== 'imageUrl').join(',') === 'content'
      && validText(value.ending.content, 4096, true) && validImage(value.ending)
      && Boolean(value.ending.content || value.ending.imageUrl)))
    && Array.isArray(value.questions) && value.questions.length <= 20
    && (!value.enabled || value.questions.length > 0)
    && value.questions.every((question) => question
      && Object.keys(question).filter((key) => key !== 'imageUrl').sort().join(',') === 'answer,hint,prompt'
      && validText(question.prompt, 500) && validText(question.answer, 100)
      && validText(question.hint, 300, true)
      && validImage(question))
    && requestSize(value) <= 24000;
}

export function validLevelRoleSettings(value) {
  return value !== null && typeof value === 'object'
    && Object.keys(value).sort().join(',') === 'enabled,rules'
    && typeof value.enabled === 'boolean' && Array.isArray(value.rules)
    && value.rules.length <= 100
    && new Set(value.rules.map((rule) => rule?.roleId)).size === value.rules.length
    && value.rules.every((rule) => rule && typeof rule === 'object'
      && Object.keys(rule).sort().join(',') === 'fromLevel,removeLevel,roleId'
      && typeof rule.roleId === 'string' && /^\d{17,20}$/.test(rule.roleId)
      && Number.isSafeInteger(rule.fromLevel) && rule.fromLevel >= 0
      && (rule.removeLevel === null || (Number.isSafeInteger(rule.removeLevel)
        && rule.removeLevel > rule.fromLevel)));
}

export function validateProduct(product, original, roles, categories) {
  const sameRole = Boolean(original) && original.roleId === product.roleId;
  const allowedRole = (product.enabled === false && sameRole)
    || safeRole(roles.find(({ id }) => id === product.roleId));
  return Object.keys(product).every((key) => (
    ['title', 'description', 'roleId', 'priceXp', 'sortOrder', 'enabled', 'categoryId'].includes(key)
  )) && typeof product.enabled === 'boolean'
    && typeof product.title === 'string' && typeof product.description === 'string'
    && product.title.trim().length > 0
    && product.title.length <= 100 && product.description.length <= 4096
    && integer(product.priceXp, 1, 1000000000) && integer(product.sortOrder, -1000000, 1000000)
    && typeof product.categoryId === 'string'
    && categories.some(({ id }) => id === product.categoryId)
    && (!original?.roleLocked || sameRole) && allowedRole;
}

export function productState(product, balance, shopEnabled = true) {
  if (product.owned) return 'purchased';
  if (product.pending) return 'pending';
  if (product.roleUnavailable) return 'productRoleUnavailable';
  if (!product.enabled || !shopEnabled) return 'disabled';
  if (Number(balance) < product.priceXp) return 'insufficient';
  return 'buy';
}

export function nextProductSortOrder(products, categoryId) {
  const items = products.filter((product) => product.categoryId === categoryId);
  return items.length
    ? items.reduce((max, product) => Math.max(max, product.sortOrder), items[0].sortOrder) + 1
    : 0;
}

export function shortDescription(value) {
  return String(value).replace(/\s+/g, ' ').trim().slice(0, 100)
    .replace(/[\uD800-\uDBFF]$/, '');
}

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const BASIC_TABLES = {
  slots: [['lose', 75, 0], ['pair', 20, 30], ['triple', 5, 80]],
  wheel: [['blank', 50, 0], ['one', 30, 10], ['two', 15, 20], ['eight', 5, 80]],
  oddEven: [['odd', 1, 20], ['even', 1, 20]],
  dice: ['1', '2', '3', '4', '5', '6'].map((id) => [id, 1, 60]),
};

export const SLOT_SYMBOLS = [
  {
    id: 'cherry', emoji: '🍒', weight: 6000, pairMultiplierMilli: 500, multiplierMilli: 1600,
  },
  {
    id: 'lemon', emoji: '🍋', weight: 3536, pairMultiplierMilli: 960, multiplierMilli: 2100,
  },
  {
    id: 'seven', emoji: '7️⃣', weight: 464, pairMultiplierMilli: 7760, multiplierMilli: 50000,
  },
];

export function validGameEmoji(value) {
  return typeof value === 'string' && value.length <= 64
    && (/^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/.test(value)
      || ([...new Intl.Segmenter().segment(value)].length === 1
        && /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[0-9#*]\uFE0F?\u20E3)/u.test(value)));
}

function validatePvpGame(game, kind) {
  const keys = [
    'enabled', 'mode', 'minBetXp', 'maxBetXp', 'allowedRoleIds', 'allowedChannelIds',
    'feePercent', 'waitSeconds', ...(kind === 'dice' ? ['drawFeePercent', 'decisionSeconds'] : []),
  ];
  if (!['oddEven', 'dice'].includes(kind) || game.mode !== 'pvp'
    || typeof game.enabled !== 'boolean'
    || Object.keys(game).some((key) => !keys.includes(key))
    || typeof game.minBetXp !== 'number' || !integer(game.minBetXp, 1, 1000000)
    || typeof game.maxBetXp !== 'number'
    || !integer(game.maxBetXp, game.minBetXp, 1000000)) throw new Error('invalidGame');
  ['feePercent', ...(kind === 'dice' ? ['drawFeePercent'] : [])].forEach((key) => {
    const value = game[key];
    if (!Number.isFinite(value) || value < 0 || value > 100
      || Math.abs(value * 100 - Math.round(value * 100)) > 1e-8) throw new Error('invalidGame');
  });
  ['waitSeconds', ...(kind === 'dice' ? ['decisionSeconds'] : [])].forEach((key) => {
    if (typeof game[key] !== 'number' || !integer(game[key], 10, 3600)) throw new Error('invalidGame');
  });
  ['allowedRoleIds', 'allowedChannelIds'].forEach((key) => {
    if (!Array.isArray(game[key]) || game[key].length > 100
      || new Set(game[key]).size !== game[key].length
      || game[key].some((id) => typeof id !== 'string' || !/^\d{17,20}$/.test(id))) throw new Error('invalidGame');
  });
}

function validateRpsGame(game) {
  const keys = ['enabled', 'mode', 'minBetXp', 'maxBetXp', 'winMultiplierMilli', 'allowedRoleIds', 'allowedChannelIds'];
  if (game.mode !== 'pve' || typeof game.enabled !== 'boolean'
    || Object.keys(game).some((key) => !keys.includes(key))
    || !Number.isSafeInteger(game.minBetXp) || game.minBetXp < 1
    || !Number.isSafeInteger(game.maxBetXp) || game.maxBetXp < game.minBetXp
    || game.maxBetXp > 1000000
    || !Number.isSafeInteger(game.winMultiplierMilli)
    || game.winMultiplierMilli < 1000 || game.winMultiplierMilli > 1000000
    || ['allowedRoleIds', 'allowedChannelIds'].some((key) => (
      !Array.isArray(game[key]) || game[key].length > 100
      || new Set(game[key]).size !== game[key].length
      || game[key].some((id) => typeof id !== 'string' || !/^\d{17,20}$/.test(id))
    ))) throw new Error('invalidGame');
}

export function gamePreview(game, amount = game.minBetXp, kind = 'slots', choice = game.outcomes?.[0]?.id) {
  if (kind === 'rps') {
    validateRpsGame(game);
    if (!integer(amount, 1, 1000000)) throw new Error('invalidGame');
    const feeXp = Math.round((Number(amount) * 6) / 100);
    const stakeXp = Number(amount) - feeXp;
    const winPayoutXp = Math.round((stakeXp * game.winMultiplierMilli) / 1000);
    return {
      rps: true,
      feeXp,
      stakeXp,
      winPayoutXp,
      winProfitXp: winPayoutXp - Number(amount),
      lossXp: -Number(amount),
      drawReturnXp: stakeXp,
      theoretical: ((winPayoutXp + stakeXp) / 3 / Number(amount)) * 100,
    };
  }
  if (game.mode === 'pvp') {
    validatePvpGame(game, kind);
    if (!integer(amount, 1, 1000000)) throw new Error('invalidGame');
    const stake = Number(amount) * 1000;
    const fee = (percent) => Number(
      (BigInt(stake) * BigInt(Math.round(percent * 100)) + 9999n) / 10000n,
    ) / 1000;
    const winFee = fee(game.feePercent);
    return {
      pvp: true,
      winFeeXp: winFee,
      winProfitXp: Number(amount) - winFee,
      lossXp: -Number(amount),
      ...(kind === 'dice' ? {
        drawFeeXp: fee(game.drawFeePercent),
        drawReturnXp: Number(amount) - fee(game.drawFeePercent),
      } : {}),
    };
  }
  const outcomes = game.outcomes || [];
  if (!Array.isArray(outcomes)) throw new Error('invalidGame');
  const weight = outcomes.reduce((sum, item) => sum + Number(item.weight), 0);
  if (!weight || weight > 1000000 || outcomes.length < 2 || outcomes.length > 25) throw new Error('invalidGame');
  if (new Set(outcomes.map(({ id }) => id)).size !== outcomes.length) throw new Error('invalidGame');
  const reels = kind === 'slots' && game.mode === 'reels';
  const items = kind === 'wheel' && (game.mode === 'items' || outcomes.some((item) => Object.hasOwn(item, 'name') || Object.hasOwn(item, 'emoji')));
  const direct = reels || items;
  if ((direct && weight !== 10000)
    || (reels && outcomes.map(({ id }) => id).sort().join(',') !== SLOT_SYMBOLS.map(({ id }) => id).sort().join(','))) {
    throw new Error('gameProbabilities');
  }
  let maximum = 0;
  let expected = 0;
  let exact = true;
  const rows = outcomes.flatMap((item) => {
    if (typeof item.id !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(item.id)
      || !integer(item.weight, direct ? 0 : 1, direct ? 10000 : 1000000)
      || !integer(item.multiplierMilli, 0, 1000000)
      || (reels && (!integer(item.pairMultiplierMilli, 0, 1000000)
        || (item.pairMultiplierMilli > 0 && item.pairMultiplierMilli >= item.multiplierMilli)
        || Object.keys(item).sort().join(',') !== 'id,multiplierMilli,pairMultiplierMilli,weight'))
      || (items && (typeof item.name !== 'string' || !item.name.trim() || item.name !== item.name.trim()
        || item.name.length > 32 || /[\r\n]/.test(item.name) || !validGameEmoji(item.emoji)))) {
      throw new Error('invalidGame');
    }
    const appearanceProbability = item.weight / weight;
    return (reels ? [2, 3] : [null]).map((matchCount) => {
      const multiplierMilli = matchCount === 2 ? item.pairMultiplierMilli : item.multiplierMilli;
      const raw = Number(amount) * multiplierMilli;
      if (!Number.isSafeInteger(raw) || raw < 0) throw new Error('invalidGame');
      const payout = ['oddEven', 'dice'].includes(kind) && item.id !== choice
        ? 0 : Math.floor((raw + 500) / 1000);
      exact = exact && Number.isSafeInteger(payout);
      let count = item.weight;
      if (reels) {
        count = matchCount === 2
          ? 3 * item.weight ** 2 * (weight - item.weight) : item.weight ** 3;
      }
      const denominator = reels ? weight ** 3 : weight;
      const probability = count / denominator;
      expected += count * payout;
      if (item.weight > 0) maximum = Math.max(maximum, Math.floor((raw + 500) / 1000));
      return {
        ...item, multiplierMilli, matchCount, probability, appearanceProbability, payout,
      };
    });
  });
  const theoretical = reels
    ? outcomes.reduce((sum, item) => sum + item.weight ** 3 * item.multiplierMilli
      + 3 * item.weight ** 2 * (weight - item.weight) * item.pairMultiplierMilli, 0)
      / (weight ** 3 * 10)
    : rows.reduce((sum, item) => (
      sum + ((item.probability * (
        ['oddEven', 'dice'].includes(kind) && item.id !== choice ? 0 : item.multiplierMilli
      )) / 10)
    ), 0);
  const actual = Number(amount) ? (expected / (reels ? weight ** 3 : weight) / amount) * 100 : 0;
  return {
    rows,
    totalWeight: weight,
    theoretical,
    actual,
    exact,
    maximum,
    maxLoss: Number(amount),
    maxWin: maximum - Number(amount),
  };
}

export function basicOutcomes(game, targetRtp, kind = 'slots') {
  if (!Number.isFinite(Number(targetRtp)) || targetRtp < 0 || targetRtp > 100) throw new Error('invalidGame');
  return BASIC_TABLES[kind].map(([id, weight, coefficient]) => {
    const scaled = coefficient * Number(targetRtp);
    if (Math.abs(scaled - Math.round(scaled)) > 1e-7) throw new Error('gamePrecision');
    return { id, weight, multiplierMilli: Math.round(scaled) };
  });
}

export function validateGame(game, kind = 'slots') {
  if (kind === 'rps') return gamePreview(game, game.maxBetXp, kind);
  if (['oddEven', 'dice'].includes(kind)) {
    validatePvpGame(game, kind);
    return gamePreview(game, game.maxBetXp, kind);
  }
  if (!(kind === 'slots' ? ['reels'] : ['basic', 'advanced', ...(kind === 'wheel' ? ['items'] : [])]).includes(game.mode)
    || !integer(game.minBetXp, 1, 1000000)
    || !integer(game.maxBetXp, Number(game.minBetXp), 1000000)
    || !integer(game.maxPayoutXp, 1, 1000000000)) throw new Error('invalidGame');
  const preview = gamePreview(game, game.maxBetXp, kind);
  if (!preview.exact) throw new Error('gamePrecision');
  if (preview.maximum > Number(game.maxPayoutXp)) throw new Error('invalidGame');
  if (game.mode === 'basic' && Math.abs(preview.theoretical - game.targetRtp) > 1e-7) {
    throw new Error('gamePrecision');
  }

  if (preview.theoretical > 100 + 1e-8) throw new Error('invalidGame');
  return preview;
}
