/* eslint no-use-before-define: ["error", { "functions": false }] */
import { API_ORIGIN } from './off-record-config.js';
import { OffRecordClient } from './off-record-auth.js';
import {
  ROUTES, OWNER_PERMISSIONS, can, routeFor, integer, safeRole, validateProduct, productState,
  shortDescription, nextProductSortOrder, canonical, gamePreview, basicOutcomes, validateGame,
  adminRolesFromPermissions, memberDisplayName, memberPresentation, SLOT_SYMBOLS,
  validActivitySettings, validLevelRoleSettings, validQuizSettings, xpForLevel, levelForXp,
  managementGroup, managementTabs, profileTheme, ledgerKind, embedUrl,
  personalRoleSettingsIssue,
  PERSONAL_ROLE_SHOP_DEFAULTS,
  PERSONAL_ROLE_OWNER_DEFAULTS,
  validSanctionSettings,
} from './off-record-core.js';
import {
  t, number, xpNumber, date,
} from './off-record-locale.js';

export { levelForXp } from './off-record-core.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const logLabels = {
  purchase: 'purchaseLog',
  raffle: 'raffleLog',
  gift: 'giftLog',
  xp: 'xpLog',
  forum: 'forumLog',
  quiz: 'quizLog',
  personalRolePurchase: 'personalRolePurchaseLog',
  personalRoleManage: 'personalRoleManageLog',
};
const text = (value) => (value === undefined || value === null ? '—' : String(value));

export function storageSize(value) {
  if (!Number.isFinite(value) || value < 0) throw new Error(t('invalid'));
  const unit = Math.min(4, value ? Math.floor(Math.log(value) / Math.log(1024)) : 0);
  return `${number(Math.round((value / (1024 ** unit)) * 10) / 10)} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit]}`;
}

export function element(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([key, value]) => {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = text(value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== false && value !== undefined) node.setAttribute(key, value === true ? '' : value);
  });
  [].concat(children).filter((child) => child !== undefined && child !== null).forEach((child) => {
    node.append(child instanceof Node ? child : document.createTextNode(text(child)));
  });
  return node;
}

const p = (key, className = '') => element('p', { class: className, text: t(key) });
const button = (key, action, className = '', attributes = {}) => element('button', {
  type: 'button', class: className, text: t(key), onclick: action, ...attributes,
});
const card = (children, className = '') => element('section', { class: `or-card ${className}` }, children);
const badge = (key) => element('span', { class: 'or-badge', text: t(key) });
const heading = (key, level = 2) => element(`h${level}`, { text: t(key) });

const embedTextTokens = /(?<!\\)(?:```[\s\S]*?(?:```|$)|`[^`\n]*(?:`|$)|\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>]+|<@&(\d{17,20})>|<(a?):([\p{L}\p{N}_]+):(\d{17,20})>|:([\p{L}\p{N}_]{2,32}):)/gu;

function embedMetadataIndex({ roles = [], emojis = [] } = {}) {
  const aliases = new Map();
  emojis.forEach((emoji) => {
    aliases.set(emoji.name, [...(aliases.get(emoji.name) || []), emoji]);
  });
  return {
    roles: new Map(roles.map((role) => [role.id, role])),
    emojis: new Map(emojis.map((emoji) => [emoji.id, emoji])),
    aliases,
  };
}

export function resolveEmbedDocument(documentValue, metadata = {}, strict = true) {
  const context = embedMetadataIndex(metadata);
  const resolve = (value) => value.replace(
    embedTextTokens,
    (match, roleId, animated, name, id, alias) => {
      if (!id && !alias) return match;
      const aliases = alias ? context.aliases.get(alias) : null;
      if (aliases?.length > 1 && strict) throw new Error(t('embedEmojiAmbiguous'));
      const emoji = id ? context.emojis.get(id) : aliases?.length === 1 && aliases[0];
      return emoji ? `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>` : match;
    },
  );
  const embed = { ...documentValue.embed };
  ['title', 'description'].forEach((key) => {
    if (embed[key] !== undefined) embed[key] = resolve(embed[key]);
  });
  [['author', 'name'], ['footer', 'text']].forEach(([key, label]) => {
    if (embed[key]) embed[key] = { ...embed[key], [label]: resolve(embed[key][label]) };
  });
  if (embed.fields) {
    embed.fields = embed.fields.map((entry) => ({
      ...entry, name: resolve(entry.name), value: resolve(entry.value),
    }));
  }
  return { ...documentValue, content: resolve(documentValue.content || ''), embed };
}

function embedText(value, context) {
  const node = element('span', { class: 'or-embed-markdown' });
  const source = String(value || '');
  let offset = 0;
  [...source.matchAll(embedTextTokens)].forEach((match) => {
    node.append(document.createTextNode(source.slice(offset, match.index)));
    const [, roleId, animated, name, id, alias] = match;
    if (roleId) {
      const role = context.roles.get(roleId);
      const mention = element('span', {
        class: 'or-embed-role',
        text: role ? `@${role.name}` : match[0],
        title: role ? undefined : t('embedRoleUnknown'),
      });
      if (Number.isInteger(role?.color) && role.color > 0 && role.color <= 0xffffff) {
        mention.style.color = `#${role.color.toString(16).padStart(6, '0')}`;
      }
      node.append(mention);
    } else if (id || alias) {
      const aliases = alias ? context.aliases.get(alias) : null;
      const emoji = id ? context.emojis.get(id) : aliases?.length === 1 && aliases[0];
      const emojiId = emoji?.id || id;
      node.append(emojiId ? element('img', {
        class: 'or-embed-custom-emoji',
        src: `https://cdn.discordapp.com/emojis/${emojiId}.${(emoji ? emoji.animated : animated) ? 'gif' : 'png'}?size=64&quality=lossless`,
        alt: `:${emoji?.name || name}:`,
        title: `:${emoji?.name || name}:`,
        referrerpolicy: 'no-referrer',
      }) : document.createTextNode(match[0]));
    } else node.append(document.createTextNode(match[0]));
    offset = match.index + match[0].length;
  });
  node.append(document.createTextNode(source.slice(offset)));
  return node;
}

function embedInline(value, context) {
  const node = element('span', { class: 'or-embed-markdown' });
  const source = String(value || '');
  const formats = [
    [/^(\*\*\*)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1/, ['strong', 'em']],
    [/^(___)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1/, ['u', 'em']],
    [/^(\*\*)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1(?!\*)/, ['strong']],
    [/^(__)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1(?!_)/, ['u']],
    [/^(\*)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1(?!\*)/, ['em']],
    [/^(_)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1(?!_)/, ['em']],
    [/^(~~)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1/, ['s']],
    [/^(\|\|)(?=\S)((?:\\[\s\S]|[^\\])+?)(?<=\S)\1/, ['spoiler']],
  ];
  let offset = 0;
  let literal = '';
  const flush = () => {
    if (literal) node.append(embedText(literal, context));
    literal = '';
  };
  while (offset < source.length) {
    const rest = source.slice(offset);
    const escaped = /^\\([\\`*_~|[\]()<>#>:+-])/.exec(rest);
    const code = /^(`{1,2})(?!`)([^\n]+?)(?<!`)\1(?!`)/.exec(rest);
    const link = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/.exec(rest);
    const atom = /^(?:<@&\d{17,20}>|<a?:[\p{L}\p{N}_]+:\d{17,20}>|:[\p{L}\p{N}_]{2,32}:|<?https?:\/\/[^\s<>]+>?)/u.exec(rest);
    let format;
    const rule = !escaped && !code && !link && !atom
      ? formats.find(([pattern]) => { format = pattern.exec(rest); return format; }) : null;
    const match = escaped || code || link || atom || format;
    if (!match) {
      literal += rest[0];
      offset += 1;
    } else {
      flush();
      if (escaped) node.append(document.createTextNode(escaped[1]));
      else if (code) node.append(element('code', { text: code[2] }));
      else if (link || /^<?https?:\/\//.test(atom?.[0] || '')) {
        const label = link?.[1] || atom[0].replace(/^<|>$/g, '');
        const href = embedUrl(link?.[2] || label);
        node.append(href ? element('a', {
          href, target: '_blank', rel: 'noopener noreferrer',
        }, [link ? embedInline(label, context) : document.createTextNode(label)])
          : document.createTextNode(match[0]));
      } else if (atom) node.append(embedText(atom[0], context));
      else if (rule[1][0] === 'spoiler') {
        let revealed = false;
        const child = embedInline(format[2], context);
        child.setAttribute('aria-hidden', true);
        const spoiler = element('span', {
          class: 'or-embed-spoiler',
          role: 'button',
          tabindex: 0,
          'aria-label': t('embedSpoiler'),
          'aria-expanded': 'false',
        }, [child]);
        const toggle = () => {
          revealed = !revealed;
          spoiler.className = `or-embed-spoiler${revealed ? ' or-embed-spoiler-revealed' : ''}`;
          spoiler.setAttribute('aria-expanded', revealed);
          child.setAttribute('aria-hidden', !revealed);
        };
        spoiler.addEventListener('click', toggle);
        spoiler.addEventListener('keydown', (event) => {
          if (['Enter', ' '].includes(event.key)) { event.preventDefault(); toggle(); }
        });
        node.append(spoiler);
      } else {
        node.append(rule[1].reduceRight(
          (child, tag) => element(tag, {}, [child]),
          embedInline(format[2], context),
        ));
      }
      offset += match[0].length;
    }
  }
  flush();
  return node;
}

function embedMarkdown(value, context, quotes = true) {
  const node = element('div', { class: 'or-embed-markdown or-embed-markdown-block' });
  const appendLines = (valuePart) => {
    if (!valuePart) return;
    const lines = valuePart.split('\n');
    let lists = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      const title = /^(#{1,3}|-#) +(.+)$/.exec(line);
      const quote = quotes && /^(>>>|>) +(.*)$/.exec(line);
      const item = /^( *)([-*]|\d+\.) +(.+)$/.exec(line);
      if (quote) {
        lists = [];
        const quoted = [quote[2]];
        index += 1;
        while (index < lines.length && (quote[1] === '>>>' || /^> /.test(lines[index]))) {
          quoted.push(quote[1] === '>>>' ? lines[index] : lines[index].replace(/^> +/, ''));
          index += 1;
        }
        node.append(element('blockquote', {}, [embedMarkdown(quoted.join('\n'), context, false)]));
      } else if (item) {
        const indent = Math.floor(item[1].length / 2);
        const tag = /^\d/.test(item[2]) ? 'ol' : 'ul';
        while (lists.length && lists.at(-1).indent > indent) lists.pop();
        if (lists.at(-1)?.indent === indent && lists.at(-1).tag !== tag) lists.pop();
        if (!lists.length || lists.at(-1).indent < indent) {
          const list = element(tag);
          (lists.at(-1)?.last || node).append(list);
          lists.push({ indent, tag, list });
        }
        const current = lists.at(-1);
        current.last = element(
          'li',
          tag === 'ol' ? { value: parseInt(item[2], 10) } : {},
          [embedInline(item[3], context)],
        );
        current.list.append(current.last);
      } else {
        lists = [];
        if (title) {
          node.append(element(
            title[1] === '-#' ? 'small' : `h${title[1].length}`,
            { class: title[1] === '-#' ? 'or-embed-subtext' : 'or-embed-heading' },
            [embedInline(title[2], context)],
          ));
        } else {
          const paragraph = [line];
          while (index + 1 < lines.length
            && !/^(?:#{1,3}|-#|[-*]|\d+\.) +|^ +(?:[-*]|\d+\.) +/.test(lines[index + 1])
            && !(quotes && /^(>>>|>) +/.test(lines[index + 1]))) {
            paragraph.push(lines[index + 1]);
            index += 1;
          }
          node.append(element(
            'div',
            { class: 'or-embed-line' },
            [embedInline(paragraph.join('\n'), context)],
          ));
        }
      }
      if (!quote) index += 1;
    }
  };
  const source = String(value || '').replace(/\r\n?/g, '\n');
  let offset = 0;
  [...source.matchAll(/(?<!\\)(?:```([\s\S]*?)(?:```|$)|(`{1,2})(?!`)[^\n]+?(?<!`)\2(?!`))/g)].forEach((match) => {
    if (match[1] === undefined) return;
    if (quotes && (/^> +/.test(source.slice(0, match.index).split('\n').at(-1))
      || /^>>> +/m.test(source.slice(offset, match.index)))) return;
    appendLines(source.slice(offset, match.index).replace(/^\n|\n$/g, ''));
    node.append(element('pre', {}, [element('code', {
      text: match[1].replace(/^[\w+-]+\n|^\n/, '').replace(/\n$/, ''),
    })]));
    offset = match.index + match[0].length;
  });
  appendLines(offset ? source.slice(offset).replace(/^\n/, '') : source);
  return node;
}

export function embedPreview(documentValue, metadata = {}) {
  const { embed = {}, content = '', timestamp = false } = documentValue;
  const context = embedMetadataIndex(metadata);
  const image = (url, className) => {
    const src = embedUrl(url);
    return src ? element('img', {
      src, class: className, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    }) : null;
  };
  const linked = (value, url, tag = 'span') => {
    const href = embedUrl(url);
    return element(href ? 'a' : tag, {
      ...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}),
    }, [embedText(value, context)]);
  };
  const fields = element('div', { class: 'or-embed-preview-fields' }, (embed.fields || [])
    .filter((entry) => entry.name || entry.value).map((entry) => element('div', {
      class: entry.inline ? 'or-embed-preview-inline' : 'or-embed-preview-field',
    }, [element('strong', {}, [embedMarkdown(entry.name, context)]), embedMarkdown(entry.value, context)])));
  const body = element('div', { class: 'or-embed-discord-card' }, [
    image(embed.thumbnail?.url, 'or-embed-thumbnail'),
    embed.author?.name ? element('div', { class: 'or-embed-author' }, [
      image(embed.author.icon_url, 'or-embed-icon'), linked(embed.author.name, embed.author.url),
    ]) : null,
    embed.title ? element('div', { class: 'or-embed-title' }, [linked(embed.title, embed.url)]) : null,
    embed.description ? element('div', { class: 'or-embed-description' }, [embedMarkdown(embed.description, context)]) : null,
    fields,
    image(embed.image?.url, 'or-embed-image'),
    embed.footer?.text || timestamp ? element('div', { class: 'or-embed-footer' }, [
      image(embed.footer?.icon_url, 'or-embed-icon'),
      element('span', {}, [
        embedText(embed.footer?.text, context),
        timestamp ? `${embed.footer?.text ? ' · ' : ''}${date(Date.now())}` : null,
      ]),
    ]) : null,
  ]);
  body.style.borderLeftColor = `#${(embed.color ?? 0x00e5ff).toString(16).padStart(6, '0')}`;
  return element('div', { class: 'or-embed-discord' }, [
    element('div', { class: 'or-embed-bot' }, [
      element('span', { class: 'or-logo', 'aria-hidden': 'true', text: 'OR' }),
      element('strong', { text: t('brand') }),
      element('span', { class: 'or-badge', text: t('embedBot') }),
    ]),
    content ? element('div', { class: 'or-embed-content' }, [embedMarkdown(content, context)]) : null,
    body,
  ]);
}

function managementTabBar(group, me, currentRoute) {
  return element('nav', {
    class: 'or-tabs or-management-tabs', 'aria-label': t(group.title),
  }, managementTabs(group, me).map(([id, label]) => element('a', {
    href: `#/${id}`,
    text: t(label),
    'aria-current': currentRoute === id || currentRoute.startsWith(`${id}/`) ? 'page' : undefined,
  })));
}

function shopCategories(data) {
  if (!Array.isArray(data.categories) || !data.categories.length) {
    throw new Error(t('shopUpdateRequired'));
  }
  return data.categories;
}

function field(key, value, options = {}) {
  const id = `or-field-${field.sequence += 1}`;
  let input;
  if (options.type === 'select') {
    const attributes = {
      id, name: key, multiple: options.multiple, required: options.required,
    };
    input = element('select', attributes, options.items.map((item) => {
      const selected = options.multiple
        ? (value || []).includes(item.id) : String(value) === item.id;
      return element('option', { value: item.id, disabled: item.disabled, selected }, item.label);
    }));
  } else if (options.type === 'textarea') {
    input = element('textarea', {
      id,
      name: key,
      rows: options.rows || 4,
      maxlength: options.maxlength,
      required: options.required,
    });
    input.value = value || '';
  } else {
    input = element('input', {
      id,
      name: key,
      type: options.type || 'text',
      min: options.min,
      max: options.max,
      step: options.step,
      maxlength: options.maxlength,
      required: options.required,
    });
    if (options.type === 'checkbox') input.checked = !!value;
    else input.value = value ?? '';
  }
  input.disabled = !!options.disabled;
  const label = element('label', { for: id, text: options.label || t(key) });
  const node = element('div', { class: `or-field ${options.type === 'checkbox' ? 'or-toggle' : ''}` }, [label, input]);
  return {
    node,
    input,
    read: () => {
      if (options.type === 'checkbox') return input.checked;
      if (options.type === 'number') return Number(input.value);
      if (options.multiple) {
        const selected = [...input.selectedOptions].map((option) => option.value);
        const original = value || [];
        return [
          ...original.filter((selectedId) => selected.includes(selectedId)),
          ...selected.filter((selectedId) => !original.includes(selectedId)),
        ];
      }
      return input.value;
    },
  };
}
field.sequence = 0;

function embedEmojiTools(metadata, { upload, refresh, changed }) {
  const editors = new Set();
  const nameOrder = new Intl.Collator('en', { sensitivity: 'base' });
  let active;
  let context = embedMetadataIndex(metadata);
  let matches = [];
  let rendered = 0;
  let uploading = false;
  let uploadKey;
  const status = element('p', { role: 'status', 'aria-live': 'polite' });
  const search = field('embedEmojiSearch', '', { type: 'search' });
  const source = field('embedEmojiSource', '', {
    type: 'select',
    items: ['', 'application', 'guild'].map((id) => ({
      id, label: t({ '': 'embedEmojiAll', guild: 'embedEmojiGuild', application: 'embedEmojiApplication' }[id]),
    })),
  });
  const grid = element('div', { class: 'or-emoji-grid', 'aria-label': t('embedEmojiResults') });
  const dialog = element('dialog', { class: 'off-record-dialog or-emoji-dialog', 'aria-label': t('embedEmojiPick') });
  const report = (error) => {
    status.className = 'or-error';
    status.textContent = error.code && t(error.code) !== error.code
      ? t(error.code) : error.message || t('error');
  };
  function append() {
    const batch = matches.slice(rendered, rendered + 80);
    grid.append(...batch.flatMap((emoji, index) => {
      const code = `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
      const application = emoji.source === 'application';
      const sourceLabel = t(application ? 'embedEmojiApplication' : 'embedEmojiGuild');
      const previous = matches[rendered + index - 1];
      const choice = element('button', {
        type: 'button',
        class: 'or-emoji-choice or-secondary',
        title: `:${emoji.name}: · ${sourceLabel}`,
        'aria-label': `:${emoji.name}:`,
        onclick: () => { active.insert(code); dialog.close(); },
      }, [element('img', {
        src: `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}?size=64&quality=lossless`,
        alt: '',
        loading: 'lazy',
        width: 32,
        height: 32,
        referrerpolicy: 'no-referrer',
      })]);
      return !previous || (previous.source === 'application') !== application
        ? [element('h3', { class: 'or-emoji-group-heading', text: sourceLabel }), choice]
        : [choice];
    }));
    rendered += batch.length;
  }
  function render() {
    const term = search.read().trim().toLowerCase();
    matches = metadata.emojis.filter((emoji) => (
      (!source.read() || emoji.source === source.read())
      && `${emoji.name} ${emoji.id}`.toLowerCase().includes(term)
    )).sort((a, b) => (
      Number(b.source === 'application') - Number(a.source === 'application')
      || nameOrder.compare(a.name, b.name)
    ));
    rendered = 0;
    grid.replaceChildren();
    append();
    if (!matches.length) grid.append(p('embedEmojiEmpty', 'or-muted'));
    grid.scrollTop = 0;
  }
  grid.addEventListener('scroll', () => {
    if (grid.scrollHeight - grid.scrollTop - grid.clientHeight <= 96) append();
  });
  const reload = async () => {
    const value = await refresh();
    metadata.emojis = value.emojis;
    metadata.roles = value.roles;
    context = embedMetadataIndex(metadata);
    editors.forEach((editor) => editor.refresh());
    render();
    changed();
  };
  const reloadButton = button('embedEmojiRefresh', async () => {
    reloadButton.disabled = true;
    try {
      await reload();
      status.className = 'or-muted';
      status.textContent = t('embedEmojiRefreshed');
    } catch (error) { report(error); } finally { reloadButton.disabled = false; }
  }, 'or-secondary');
  const uploadName = field('embedEmojiName', '', {
    required: true, maxlength: 32, pattern: '[A-Za-z0-9_]{2,32}',
  });
  uploadName.input.pattern = '[A-Za-z0-9_]{2,32}';
  const file = field('embedEmojiFile', '', { type: 'file', required: true });
  file.input.accept = 'image/png,image/jpeg,image/gif,image/webp';
  const send = element('button', { type: 'submit', text: t('embedEmojiUpload') });
  const uploadForm = element('form', { class: 'or-form' }, [
    p('embedEmojiUploadHelp', 'or-muted'), uploadName.node, file.node, send,
  ]);
  uploadForm.addEventListener('input', (event) => {
    event.stopPropagation();
    uploadKey = undefined;
  });
  uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (uploading || !uploadForm.reportValidity()) return;
    const image = file.input.files[0];
    if (!image || image.size === 0 || image.size > 262144
      || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(image.type)) {
      report(new Error(t('embedEmojiInvalid')));
      return;
    }
    uploading = true;
    send.disabled = true;
    file.input.disabled = true;
    uploadName.input.disabled = true;
    status.className = 'or-muted';
    status.textContent = t('embedEmojiUploading');
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error(t('embedEmojiReadFailed')));
        reader.onabort = () => reject(new Error(t('embedEmojiReadFailed')));
        reader.readAsDataURL(image);
      });
      uploadKey ||= crypto.randomUUID();
      const emoji = await upload(uploadName.read(), data, uploadKey);
      metadata.emojis = [...metadata.emojis.filter(({ id }) => id !== emoji.id), emoji];
      context = embedMetadataIndex(metadata);
      editors.forEach((editor) => editor.refresh());
      search.input.value = emoji.name;
      source.input.value = 'application';
      render();
      changed();
      uploadKey = undefined;
      file.input.value = '';
      uploadName.input.value = '';
      status.textContent = t('embedEmojiUploaded');
    } catch (error) {
      report(error);
    } finally {
      uploading = false;
      send.disabled = false;
      file.input.disabled = false;
      uploadName.input.disabled = false;
    }
  });
  dialog.append(
    element('div', { class: 'or-actions' }, [
      heading('embedEmojiPick'),
      button('close', () => dialog.close(), 'or-secondary'), reloadButton,
    ]),
    search.node,
    source.node,
    grid,
    element('details', {}, [element('summary', { text: t('embedEmojiUpload') }), uploadForm]),
    status,
  );
  dialog.addEventListener('close', () => active?.focus());
  [search.input, source.input].forEach((input) => input.addEventListener('input', render));
  const open = (editor) => {
    active = editor;
    editor.remember();
    status.textContent = '';
    render();
    dialog.showModal();
    grid.scrollTop = 0;
    search.input.focus();
  };
  function decorate(control, options = {}) {
    let composing = false;
    let emitting = false;
    let raw = false;
    let bookmark = { start: control.read().length, end: control.read().length };
    let previous;
    const undo = [];
    const redo = [];
    const { input } = control;
    const editor = element('div', {
      id: `${input.id}-editor`,
      class: `or-emoji-editor${options.type === 'textarea' ? ' or-emoji-multiline' : ''}`,
      contenteditable: 'true',
      role: 'textbox',
      tabindex: '0',
      'aria-label': t(input.name),
      'aria-multiline': options.type === 'textarea' ? 'true' : 'false',
      'aria-required': options.required ? 'true' : undefined,
      spellcheck: 'false',
    });
    const validation = element('span', { class: 'or-error', id: `${input.id}-error`, 'aria-live': 'polite' });
    editor.setAttribute('aria-describedby', validation.id);
    const plain = (node) => {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.dataset?.emojiToken) return node.dataset.emojiToken;
      if (node.dataset?.emojiEnd) return '';
      if (node.nodeName === 'BR') return '\n';
      return [...node.childNodes].map((child, index) => (
        `${index && ['DIV', 'P'].includes(child.nodeName) ? '\n' : ''}${plain(child)}`
      )).join('');
    };
    const selection = () => {
      if (raw) return { start: input.selectionStart, end: input.selectionEnd };
      const selected = document.getSelection();
      if (!selected?.rangeCount) return bookmark;
      const range = selected.getRangeAt(0);
      if (!editor.contains(range.startContainer)
        || !editor.contains(range.endContainer)) return bookmark;
      const length = (container, offset) => {
        const prefix = document.createRange();
        prefix.selectNodeContents(editor);
        prefix.setEnd(container, offset);
        return plain(prefix.cloneContents()).length;
      };
      return {
        start: length(range.startContainer, range.startOffset),
        end: length(range.endContainer, range.endOffset),
      };
    };
    const restore = ({ start, end }) => {
      bookmark = { start, end };
      if (raw) { input.setSelectionRange(start, end); return; }
      const point = (offset) => {
        let remaining = offset;
        const children = [...editor.childNodes];
        for (let index = 0; index < children.length; index += 1) {
          const child = children[index];
          const { length } = plain(child);
          if (remaining <= length) {
            if (child.nodeType === 3) return [child, remaining];
            return [editor, index + (remaining > length / 2 ? 1 : 0)];
          }
          remaining -= length;
        }
        return [editor, children.length];
      };
      const range = document.createRange();
      range.setStart(...point(start));
      range.setEnd(...point(end));
      const selected = document.getSelection();
      selected.removeAllRanges();
      selected.addRange(range);
    };
    const validate = () => {
      const tooLong = options.maxlength && input.value.length > options.maxlength;
      const message = tooLong ? `${t('embedEmojiTooLong')} (${input.value.length} / ${options.maxlength})` : '';
      input.setCustomValidity(message);
      validation.textContent = message;
      editor.setAttribute('aria-invalid', tooLong ? 'true' : 'false');
    };
    const paint = () => {
      const { value } = input;
      const nodes = [];
      let offset = 0;
      [...value.matchAll(embedTextTokens)].forEach((match) => {
        const [, , animated, name, id, alias] = match;
        if (!id && !alias) return;
        const aliases = alias ? context.aliases.get(alias) : null;
        const emoji = id ? context.emojis.get(id) : aliases?.length === 1 && aliases[0];
        if (!emoji && !id) return;
        nodes.push(document.createTextNode(value.slice(offset, match.index)));
        nodes.push(element('img', {
          class: 'or-emoji-token',
          contenteditable: 'false',
          draggable: 'false',
          'data-emoji-token': match[0],
          src: `https://cdn.discordapp.com/emojis/${emoji?.id || id}.${(emoji ? emoji.animated : animated) ? 'gif' : 'png'}?size=64&quality=lossless`,
          alt: match[0],
          title: `:${emoji?.name || name}:`,
          referrerpolicy: 'no-referrer',
        }));
        offset = match.index + match[0].length;
      });
      nodes.push(document.createTextNode(value.slice(offset)));
      // The final empty line needs a caret target that is not part of the saved text.
      if (value.endsWith('\n')) nodes.push(element('br', { 'data-emoji-end': 'true' }));
      editor.replaceChildren(...nodes);
      validate();
    };
    const snapshot = () => ({ value: input.value, ...selection() });
    const rememberUndo = (state) => {
      if (!state || state.value === input.value) return;
      undo.push(state);
      if (undo.length > 100) undo.shift();
      redo.length = 0;
    };
    const emit = () => {
      emitting = true;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      emitting = false;
    };
    const apply = (state) => {
      input.value = state.value;
      paint();
      restore(state);
      emit();
    };
    const insert = (value) => {
      const before = snapshot();
      const normalized = value.replace(/\r\n?/g, '\n');
      const textValue = options.type === 'textarea' ? normalized : normalized.replace(/\n/g, ' ');
      input.value = before.value.slice(0, before.start)
        + textValue + before.value.slice(before.end);
      rememberUndo(before);
      paint();
      const caret = before.start + textValue.length;
      restore({ start: caret, end: caret });
      emit();
    };
    const history = (back) => {
      const from = back ? undo : redo;
      const to = back ? redo : undo;
      if (!from.length) return;
      to.push(snapshot());
      apply(from.pop());
    };
    editor.addEventListener('beforeinput', (event) => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        history(event.inputType === 'historyUndo');
      } else if (['insertParagraph', 'insertLineBreak'].includes(event.inputType)) {
        event.preventDefault();
        if (options.type === 'textarea') insert('\n');
        else input.form.requestSubmit();
      } else if (event.inputType?.startsWith('format')) event.preventDefault();
      else if (!composing) previous = snapshot();
    });
    editor.addEventListener('input', () => {
      if (emitting) return;
      bookmark = selection();
      input.value = plain(editor);
      validate();
      if (!composing) {
        rememberUndo(previous);
        previous = undefined;
        paint();
        restore(bookmark);
      }
    });
    editor.addEventListener('compositionstart', () => { previous = snapshot(); composing = true; });
    editor.addEventListener('compositionend', () => {
      composing = false;
      input.value = plain(editor);
      bookmark = selection();
      rememberUndo(previous);
      previous = undefined;
      paint();
      restore(bookmark);
      emit();
    });
    editor.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey
        && (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y')) {
        event.preventDefault();
        history(event.key.toLowerCase() === 'z' && !event.shiftKey);
      }
    });
    editor.addEventListener('paste', (event) => {
      event.preventDefault();
      if (!event.clipboardData.types.includes('text/plain')) {
        validation.textContent = t('embedEmojiTextOnly');
        return;
      }
      insert(event.clipboardData.getData('text/plain'));
    });
    editor.addEventListener('drop', (event) => {
      event.preventDefault();
      if (!event.dataTransfer.types.includes('text/plain')) {
        validation.textContent = t('embedEmojiTextOnly');
        return;
      }
      insert(event.dataTransfer.getData('text/plain'));
    });
    ['copy', 'cut'].forEach((type) => editor.addEventListener(type, (event) => {
      const { start, end } = selection();
      if (start === end) return;
      event.preventDefault();
      event.clipboardData.setData('text/plain', input.value.slice(start, end));
      if (type === 'cut') insert('');
    }));
    const controller = {
      insert,
      remember: () => { bookmark = selection(); },
      focus: () => {
        const target = raw ? input : editor;
        if (!target.isConnected) return;
        target.focus();
        restore(bookmark);
      },
      refresh: () => {
        if (composing) return;
        const focused = document.activeElement === editor;
        const position = focused ? selection() : bookmark;
        paint();
        if (focused) restore(position);
      },
      dispose: () => editors.delete(controller),
    };
    [editor, input].forEach((node) => ['blur', 'keyup', 'pointerup', 'select'].forEach((type) => (
      node.addEventListener(type, controller.remember)
    )));
    const code = button('embedEmojiCode', () => {
      bookmark = selection();
      raw = !raw;
      input.hidden = !raw;
      editor.hidden = raw;
      code.setAttribute('aria-pressed', String(raw));
      controller.focus();
    }, 'or-secondary', { 'aria-pressed': 'false' });
    input.addEventListener('beforeinput', () => { previous = snapshot(); });
    input.addEventListener('input', () => {
      rememberUndo(previous);
      previous = undefined;
      paint();
      bookmark = selection();
    });
    input.addEventListener('invalid', () => {
      raw = true;
      input.hidden = false;
      editor.hidden = true;
      code.setAttribute('aria-pressed', 'true');
    });
    input.hidden = true;
    control.node.children[0].addEventListener('click', (event) => {
      if (!raw) { event.preventDefault(); controller.focus(); }
    });
    control.node.append(
      element('div', { class: 'or-emoji-toolbar' }, [
        button('embedEmojiPick', () => open(controller), 'or-secondary'), code,
      ]),
      editor,
      validation,
    );
    paint();
    editors.add(controller);
    return { ...control, emojiEditor: controller };
  }
  return { decorate, node: dialog };
}

const numeric = (key, value, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1) => (
  field(key, value, {
    type: 'number', min, max, step, required: true,
  })
);
const toggle = (key, value) => field(key, value, { type: 'checkbox' });

function roleField(key, value, roles, {
  multiple = false, locked = false, all = false, restricted = false, searchable = false,
  labelKey = key, searchKey = 'roleSearch', noMatchesKey = 'noRoleMatches',
  emptyKey = 'noRoleSelection', countKey = 'roleCount',
} = {}) {
  const items = roles.map((role) => ({
    id: role.id,
    label: role.name,
    disabled: role.disabled || (restricted && !safeRole(role))
      || (role.missing && !(value || []).includes(role.id)),
  }));
  if (multiple) {
    (value || []).filter((id) => !items.some((item) => item.id === id)).forEach((id) => {
      items.push({ id, label: id, disabled: false });
    });
  }
  if (!multiple) items.unshift({ id: '', label: t(all ? 'allMembers' : 'chooseRole') });
  if (value && !multiple && !items.some(({ id }) => id === value)) {
    items.push({ id: value, label: searchable ? t('roleUnavailable') : value, disabled: true });
  }
  const control = field(key, value, {
    type: 'select', multiple, items, disabled: locked, label: t(labelKey),
  });
  if (!multiple && !searchable) return control;
  const label = element('span', {
    id: `${control.input.id}-label`, class: 'or-field-label', text: t(labelKey),
  });
  const summary = element('summary', {
    id: `${control.input.id}-summary`,
    'aria-labelledby': `${label.id} ${control.input.id}-summary`,
    'aria-disabled': locked ? 'true' : undefined,
    onclick: (event) => { if (locked) event.preventDefault(); },
  });
  const search = element('input', {
    type: 'search', placeholder: t(searchKey), 'aria-label': t(searchKey),
  });
  const empty = p(noMatchesKey, 'or-muted');
  let picker;
  const options = [...control.input.options].map((option) => {
    const checkbox = element('input', {
      type: multiple ? 'checkbox' : 'radio',
      name: multiple ? undefined : `${control.input.id}-choice`,
      value: option.value,
      disabled: locked || option.disabled,
      oninput: (event) => {
        event.stopPropagation();
        if (multiple) option.selected = checkbox.checked;
        else {
          [...control.input.options].forEach((item) => { item.selected = item === option; });
          picker.open = false;
          summary.focus();
        }
        control.input.dispatchEvent(new Event('input', { bubbles: true }));
      },
    });
    const node = element('label', {
      class: 'or-role-option',
      onmousedown: (event) => {
        // Keep label clicks inside the picker until the checkbox receives focus.
        if (event.target !== checkbox) event.preventDefault();
      },
    }, [
      checkbox, element('span', { text: option.textContent }),
    ]);
    return { option, checkbox, node };
  });
  const update = () => {
    options.forEach(({ option, checkbox }) => { checkbox.checked = option.selected; });
    const selected = [...control.input.selectedOptions].map((option) => option.textContent);
    const emptySelection = multiple ? emptyKey : 'chooseRole';
    summary.textContent = selected.length
      ? `${selected[0]}${selected.length > 1 ? ` · ${number(selected.length)}${t(countKey)}` : ''}`
      : t(all ? 'allMembers' : emptySelection);
    summary.title = selected.join(', ');
  };
  const filter = (event) => {
    event.stopPropagation();
    const term = search.value.trim().toLocaleLowerCase('ko-KR');
    options.forEach(({ node, option }) => {
      node.hidden = !`${option.textContent} ${option.value}`.toLocaleLowerCase('ko-KR').includes(term);
    });
    empty.hidden = options.some(({ node }) => !node.hidden);
  };
  search.addEventListener('input', filter);
  search.addEventListener('change', (event) => event.stopPropagation());
  picker = element('details', { class: 'or-role-picker' }, [
    summary,
    element('div', { class: 'or-role-dropdown' }, [
      search,
      element('div', { class: 'or-role-options' }, [...options.map(({ node }) => node), empty]),
      button('clearSelection', () => {
        [...control.input.options].forEach((option) => { option.selected = false; });
        if (!multiple) {
          control.input.value = '';
          picker.open = false;
          summary.focus();
        }
        control.input.dispatchEvent(new Event('input', { bubbles: true }));
      }, 'or-secondary', { disabled: locked }),
    ]),
  ]);
  picker.addEventListener('toggle', () => {
    if (!picker.open) return;
    picker.getRootNode().querySelectorAll('.or-role-picker[open]').forEach((other) => {
      if (other !== picker) other.open = false;
    });
  });
  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      picker.open = false;
      summary.focus();
    }
  });
  picker.addEventListener('focusout', (event) => {
    if (!picker.contains(event.relatedTarget)) picker.open = false;
  });
  control.input.hidden = true;
  control.input.addEventListener('input', update);
  control.input.addEventListener('change', update);
  control.node.classList.add('or-settings-row');
  control.node.replaceChildren(label, control.input, picker);
  filter(new Event('input'));
  update();
  return control;
}

function pairs(values) {
  return element('dl', { class: 'or-pairs' }, values.flatMap(([label, value]) => [
    element('dt', { text: t(label) }), element('dd', { text: value }),
  ]));
}

function details(value, names) {
  return element('pre', { class: 'or-json', text: JSON.stringify(memberPresentation(value, names), null, 2) });
}

function memberRequestLabel(path) {
  if (path === '/api/purchases') return 'purchaseAction';
  if (path === '/api/gifts') return 'gift';
  if (path === '/api/xp/adjust/role') return 'roleAdjustment';
  if (path === '/api/owner/guild') return 'guildSettings';
  if (path === '/api/owner/bot') return 'botControls';
  if (/^\/api\/games\/(slots|wheel|oddEven|dice)$/.test(path)) return 'play';
  return null;
}

function requestDetails(request, names) {
  if (!memberRequestLabel(request.path)) return details(request.body, names);
  const values = [];
  if (request.path === '/api/purchases') {
    values.push(['product', request.summary?.title ?? t('roleProduct')]);
    if (request.summary?.roleName) values.push(['role', request.summary.roleName]);
    if (request.summary?.priceXp !== undefined) {
      values.push(['price', `${xpNumber(request.summary.priceXp)} ${t('xpUnit')}`]);
    }
  } else if (request.path === '/api/owner/guild') {
    values.push(['targetGuild', request.summary?.guildName ?? request.body.guildId]);
    values.push(['guildId', request.body.guildId]);
  } else if (request.path === '/api/owner/bot') {
    values.push(['status', t(request.body.paused ? 'botPaused' : 'botRunning')]);
  } else if (request.path === '/api/xp/adjust/role') {
    values.push(
      ['adjustmentRole', request.summary?.roleName ?? request.body.roleId],
      ['affectedMembers', number(request.summary?.memberCount)],
      ['operation', t(request.body.operation)],
      ['perMemberXp', `${xpNumber(request.body.amount)} ${t('xpUnit')}`],
      ['reason', request.body.reason],
    );
  } else {
    values.push(['amount', `${xpNumber(request.body.amount)} ${t('xpUnit')}`]);
    if (request.path === '/api/gifts') {
      values.push(['targetMember', memberDisplayName({
        userId: request.body.userId, displayName: names?.[request.body.userId],
      })]);
    } else {
      values.push(['gameKind', t(request.path.split('/').at(-1))]);
      if (request.body.choice !== null && request.body.choice !== undefined) {
        values.push(['choice', t(request.body.choice)]);
      }
    }
  }
  return pairs(values);
}

function resultView(result) {
  const values = [];
  if (result.game) values.push(['games', t(result.game)], ['result', result.display?.items.find((item) => item.id === result.outcome)?.name ?? outcomeLabel(result.outcome)]);
  if (result.userId) values.push(['targetMember', memberDisplayName(result)]);
  if (result.roleName) values.push(['adjustmentRole', result.roleName]);
  if (result.memberCount !== undefined) values.push(['affectedMembers', number(result.memberCount)]);
  if (result.operation) values.push(['operation', t(result.operation)]);
  if (result.operation === 'remove' && result.zeroedCount !== undefined) {
    values.push(['zeroedMembers', number(result.zeroedCount)]);
  }
  if (result.amountXp !== undefined) values.push(['amount', `${xpNumber(result.amountXp)} ${t('xpUnit')}`]);
  if (result.feeXp !== undefined) values.push(['fee', `${xpNumber(result.feeXp)} ${t('xpUnit')}`]);
  if (result.receivedXp !== undefined) values.push(['recipientGets', `${xpNumber(result.receivedXp)} ${t('xpUnit')}`]);
  if (result.payoutXp !== undefined) values.push(['payout', `${xpNumber(result.payoutXp)} ${t('xpUnit')}`]);
  if (result.netXp !== undefined) values.push(['netXp', `${xpNumber(result.netXp)} ${t('xpUnit')}`]);
  if (result.reason) values.push(['reason', result.reason]);
  if (result.profile) {
    values.push(['balance', `${xpNumber(result.profile.xp)} ${t('xpUnit')}`], ['level', number(result.profile.level)]);
  }
  if (result.totalXp !== undefined) values.push(['totalXp', `${xpNumber(result.totalXp)} ${t('xpUnit')}`]);
  const node = element('div', { class: 'or-result' }, [pairs(values)]);
  if (Array.isArray(result.winners)) {
    node.append(element('ol', {}, result.winners.map((winner) => element('li', {
      text: `${memberDisplayName(winner)} · ${xpNumber(winner.amountXp)} ${t('xpUnit')}`,
    }))));
  }
  node.append(element('details', {}, [
    element('summary', { text: t('recordDetails') }), details(result),
  ]));
  return node;
}

function formInputs(container) {
  return [...container.querySelectorAll('input[name], textarea[name], select[name]')]
    .filter((input) => input.type !== 'radio');
}

function formValues(container) {
  return formInputs(container).map((input) => {
    if (input.type === 'checkbox') return input.checked;
    if (input.multiple) return [...input.selectedOptions].map(({ value }) => value);
    return input.value;
  });
}

function restoreValues(container, values = []) {
  formInputs(container).forEach((input, index) => {
    const value = values[index];
    if (value === undefined) return;
    if (input.type === 'checkbox') input.checked = value;
    else if (input.multiple) {
      [...input.options].forEach((option) => { option.selected = value.includes(option.value); });
      input.dispatchEvent(new Event('input'));
    } else input.value = value;
  });
}

async function confirmAction(title, content, actionLabel = 'confirm') {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const dialog = element('dialog', { class: 'off-record-dialog', 'aria-labelledby': 'or-dialog-title' });
    const finish = (accepted) => {
      dialog.close();
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(accepted);
    };
    dialog.append(
      element('h2', { id: 'or-dialog-title', text: t(title) }),
      element('div', { class: 'or-dialog-content' }, [].concat(content)),
      element('div', { class: 'or-actions' }, [
        button('cancel', () => finish(false), 'or-secondary'),
        button(actionLabel, () => finish(true)),
      ]),
    );
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('button').focus();
  });
}

export function gameRecordsView(data, server = false) {
  const valid = (record) => record && Number.isSafeInteger(record.roundCount)
    && record.roundCount >= 0
    && [record.wageredXp, record.payoutXp, record.netXp, record.profitRate]
      .every((value) => typeof value === 'number' && Number.isFinite(value))
    && record.wageredXp >= 0 && record.payoutXp >= 0;
  if (!valid(data?.total) || !Array.isArray(data.games) || data.games.length !== 5
    || !['slots', 'wheel', 'oddEven', 'dice', 'rps'].every((game) => (
      data.games.filter((record) => record.game === game && valid(record)).length === 1
    ))) throw new Error(t('gameRecordsInvalid'));
  const xp = (value, signed = false) => `${xpNumber(value, {
    maximumFractionDigits: 0, signDisplay: signed ? 'exceptZero' : 'auto',
  })} ${t('xpUnit')}`;
  const rate = (value) => `${number(value, {
    maximumFractionDigits: 2, signDisplay: 'exceptZero',
  })}%`;
  const values = (record) => [
    `${number(record.roundCount, { maximumFractionDigits: 0 })}${t('gamePlayCountUnit')}`,
    xp(record.wageredXp), xp(record.netXp, true), rate(record.profitRate),
  ];
  const labels = ['gamePlayCount', 'gameWagered', 'gameNetProfit', 'gameProfitRate'];
  const view = card([
    heading(server ? 'serverGameRecords' : 'gameRecords'),
    p(server ? 'serverGameRecordsHelp' : 'gameRecordsHelp'),
    heading('gameRecordsTotal', 3),
    element('div', { class: 'or-grid or-game-records-totals' }, values(data.total).map((value, index) => (
      card([p(labels[index]), element('strong', { class: 'or-stat', text: value })])
    ))),
  ]);
  if (!server) {
    [
      { label: 'gameRecordsPve', games: ['slots', 'wheel', 'rps'] },
      { label: 'gameRecordsPvp', games: ['oddEven', 'dice'] },
    ].forEach(({ label, games }) => {
      view.append(element('section', { class: 'or-game-records-category' }, [
        heading(label, 3),
        element('div', { class: 'or-table-scroll' }, [
          element('table', {
            class: 'or-game-records-table', 'aria-label': `${t(label)} ${t('gameRecords')}`,
          }, [
            element('thead', {}, [element('tr', {}, ['gameRecordGame', ...labels].map((key) => (
              element('th', { scope: 'col', text: t(key) })
            )))]),
            element('tbody', {}, games.map((game) => {
              const record = data.games.find((item) => item.game === game);
              return element('tr', {}, [
                element('th', { scope: 'row', text: t(game) }),
                ...values(record).map((value) => element('td', { text: value })),
              ]);
            })),
          ]),
        ]),
      ]));
    });
  }
  return view;
}

export class Dashboard {
  constructor(root, client) {
    this.root = root;
    this.client = client;
    this.me = null;
    this.currentRoute = '';
    this.generation = 0;
    this.dirtyForms = new Set();
    this.message = '';
    this.readError = false;
    this.busy = false;
    this.memberNames = {};
    this.pendingView = null;
    this.shopCategory = '';
    this.clearingDrafts = false;
    this.canClearDrafts = false;
    this.client.onDraftChange = () => this.updateDraftButton();
  }

  get dirty() {
    return this.dirtyForms.size > 0;
  }

  markDirty(id, changed) {
    if (changed) this.dirtyForms.add(id);
    else this.dirtyForms.delete(id);
  }

  async initialize() {
    this.shell();
    this.root.hidden = false;
    this.content.textContent = t('sessionLoading');
    this.content.setAttribute('aria-busy', 'true');
    try {
      const result = await this.client.initialize();
      if (result.redirecting) {
        this.authNavigating = true;
        return;
      }
      if (result.hash && routeFor(result.hash)) {
        window.history.replaceState(null, '', `${window.location.pathname}#/${routeFor(result.hash)[0]}`);
      }
      if (result.setup) this.setup();
      else if (this.client.token) {
        await this.loadSession();
      } else this.login(result.error);
    } catch (error) {
      if (error.status === 401) await this.signIn(true);
      else this.sessionError(error, () => this.signIn(true));
    }
    if (this.authNavigating) return;
    this.root.hidden = false;
    this.content.setAttribute('aria-busy', 'false');
    if (this.me) this.content.focus({ preventScroll: true });
    window.addEventListener('hashchange', async () => {
      const next = window.location.hash;
      if (this.dirty && !(await confirmAction('dirty', p('leaveConfirm')))) {
        window.history.replaceState(null, '', `${window.location.pathname}#/${this.currentRoute}`);
        return;
      }
      if (next !== window.location.hash) return;
      this.render();
    });
    window.addEventListener('beforeunload', (event) => {
      if (this.dirty && !this.authNavigating) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
    this.watchBotStatus();
  }

  watchBotStatus() {
    const refreshBot = () => {
      if (!document.hidden && this.me) this.refreshBotStatus();
    };
    const start = () => {
      if (!this.botStatusTimer) this.botStatusTimer = window.setInterval(refreshBot, 30000);
    };
    window.addEventListener('focus', refreshBot);
    window.addEventListener('pageshow', () => { start(); refreshBot(); });
    document.addEventListener('visibilitychange', refreshBot);
    start();
    window.addEventListener('pagehide', () => {
      window.clearInterval(this.botStatusTimer);
      this.botStatusTimer = null;
    });
  }

  shell() {
    document.documentElement.lang = 'ko';
    const navId = 'or-navigation';
    this.nav = element('nav', { id: navId, 'aria-label': t('menu') });
    const menuButton = button('menu', () => {
      const expanded = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', String(!expanded));
      this.root.classList.toggle('or-menu-open', !expanded);
    }, 'or-menu-button or-secondary', { 'aria-controls': navId, 'aria-expanded': 'false' });
    this.account = element('div', { class: 'or-account' });
    this.botWarning = element('div', {
      class: 'or-bot-warning', role: 'status', 'aria-live': 'polite', hidden: true,
    }, [element('strong', { text: t('botPauseBanner') })]);
    this.notice = element('div', { class: 'or-notice', role: 'status', 'aria-live': 'polite' });
    this.pendingArea = element('div', { class: 'or-pending' });
    this.content = element('div', { id: 'or-content', class: 'or-content', tabindex: '-1' });
    this.tierName = element('strong');
    this.tierMark = element('span', { class: 'or-profile-tier-mark', 'aria-hidden': 'true' });
    this.accountTier = element('span', { class: 'or-profile-tier', hidden: true });
    this.themeNotice = element('p', { class: 'or-notice or-error', role: 'status', hidden: true });
    this.root.replaceChildren(
      element('a', {
        class: 'or-skip',
        href: '#or-content',
        text: t('skip'),
        onclick: (event) => { event.preventDefault(); this.content.focus(); },
      }),
      element('aside', { class: 'or-sidebar' }, [
        element('a', { class: 'or-brand', href: '#/me' }, [
          element('span', { class: 'or-logo', 'aria-hidden': 'true', text: 'OR' }),
          element('span', {}, [element('strong', { text: t('brand') }), element('small', { text: t('subtitle') })]),
        ]),
        menuButton, this.nav,
        element('div', { class: 'or-sidebar-note' }, [
          this.tierMark, this.tierName,
        ]),
      ]),
      element('div', { class: 'or-workspace' }, [
        element('header', { class: 'or-topbar' }, [p('dashboard'), this.accountTier, this.botWarning, this.account]),
        this.themeNotice, this.notice, this.pendingArea, this.content,
      ]),
    );
    this.applyProfileTheme(null);
    this.navigation();
  }

  applyProfileTheme(metadata) {
    const theme = profileTheme(
      metadata && !metadata.error ? metadata.tier : 'common',
      metadata && !metadata.error ? metadata.roleColor : null,
    );
    document.body.classList.add('or-profile-theme');
    document.body.dataset.profileTier = theme.id;
    Object.entries(theme.variables).forEach(([key, value]) => (
      document.body.style.setProperty(key, value)
    ));
    this.tierName.textContent = theme.id.toUpperCase();
    this.tierMark.innerHTML = theme.emblem;
    this.accountTier.textContent = theme.name;
    this.accountTier.title = metadata?.roleName || t('profileTheme');
    this.accountTier.hidden = !this.me;
    this.themeNotice.hidden = metadata !== undefined && !metadata?.error;
    this.themeNotice.textContent = this.themeNotice.hidden ? ''
      : t(metadata?.error ? 'profileThemeUnavailable' : 'profileThemeUpdateRequired');
  }

  navigation() {
    this.canClearDrafts = false;
    this.clearDraftsButton = null;
    this.nav.replaceChildren();
    const current = ROUTES.find(([id]) => id === this.currentRoute);
    const activeGroup = current && can(this.me, current[2])
      ? managementGroup(current[0]) : undefined;
    const groups = [
      ['ownerGroup', ROUTES.filter(([, , permission]) => OWNER_PERMISSIONS.includes(permission))],
      ['management', ROUTES.filter(([, , permission]) => permission && !OWNER_PERMISSIONS.includes(permission))],
      ['member', ROUTES.filter(([, , permission]) => !permission)],
    ];
    groups.forEach(([label, routes]) => {
      const visible = routes.filter(([id, , permission]) => (
        id !== 'admin/nickname/logs' && can(this.me, permission)
      ));
      if (!visible.length) return;
      if (label === 'management') this.canClearDrafts = true;
      const included = new Set();
      const items = visible.flatMap(([id, title]) => {
        const group = label === 'management' ? managementGroup(id) : undefined;
        if (!group) return [{ id, title, active: this.currentRoute === id }];
        if (included.has(group)) return [];
        included.add(group);
        const tabs = managementTabs(group, this.me);
        const target = tabs.find(([path]) => (
          this.currentRoute === path || this.currentRoute?.startsWith(`${path}/`)
        )) || tabs[0];
        return [{ id: target[0], title: group.title, active: activeGroup === group }];
      });
      if (label === 'management') {
        items.sort((first, second) => t(first.title).localeCompare(t(second.title), 'ko'));
      }
      this.nav.append(p(label, 'or-nav-heading'));
      items.forEach(({ id, title, active }) => {
        this.nav.append(element('a', {
          href: `#/${id}`,
          text: t(title),
          'aria-current': active ? 'page' : undefined,
          onclick: () => {
            this.root.classList.remove('or-menu-open');
            this.root.querySelector('.or-menu-button').setAttribute('aria-expanded', 'false');
          },
        }));
      });
    });
    this.account.replaceChildren();
    if (this.botWarning) this.botWarning.hidden = !this.me?.bot?.paused;
    if (this.me) {
      this.account.append(
        element('span', { text: this.me.user.displayName }),
      );
      if (this.canClearDrafts) {
        this.clearDraftsButton = button('clearDrafts', () => this.clearDrafts(), 'or-clear-drafts', {
          disabled: this.busy || this.clearingDrafts || !this.client.hasDrafts(),
          title: t('clearDraftsHelp'),
        });
        this.account.append(this.clearDraftsButton);
      }
      this.account.append(button('logout', () => this.logout(), 'or-secondary'));
    }
    this.renderPending();
  }

  setup(invalid = false) {
    this.content.replaceChildren(card([heading('setupTitle', 1), p(invalid ? 'configInvalid' : 'setupHelp')], 'or-state'));
  }

  login(errorKey) {
    this.generation += 1;
    this.authNavigating = false;
    this.me = null;
    this.applyProfileTheme(null);
    this.pendingView = null;
    this.dirtyForms.clear();
    this.navigation();
    this.content.inert = false;
    this.content.setAttribute('aria-busy', 'false');
    this.content.replaceChildren(card([
      heading('loginTitle', 1), p(errorKey || 'loginHelp'),
      button('login', () => this.signIn(false)),
    ], 'or-state'));
  }

  restoring() {
    this.generation += 1;
    if (this.pendingView) {
      this.content.replaceChildren(...this.pendingView);
      this.pendingView = null;
    }
    this.content.inert = true;
    this.content.setAttribute('aria-busy', 'true');
  }

  sessionError(error, retry) {
    const retryButton = button('retry', async () => {
      retryButton.disabled = true;
      try { await retry(); } finally { retryButton.disabled = false; }
    });
    this.pendingView = null;
    this.content.inert = false;
    this.content.setAttribute('aria-busy', 'false');
    this.content.replaceChildren(card([
      heading(error.status === 403 ? 'forbidden' : 'error'), retryButton,
    ], 'or-state'));
    this.error(error);
    this.readError = true;
  }

  async loadSession() {
    try {
      await this.loadMember();
      await this.render();
    } catch (error) {
      if (error.status === 401) await this.signIn(true);
      else this.sessionError(error, () => this.loadSession());
    }
  }

  async signIn(restore) {
    if (this.authNavigating) return;
    this.authNavigating = true;
    if (restore) this.restoring();
    try {
      const started = await this.client.startLogin(restore);
      if (!started) {
        this.authNavigating = false;
        this.login('sessionExpired');
      }
    } catch (error) {
      this.authNavigating = false;
      if (error.status === 401) this.login('sessionExpired');
      else this.sessionError(error, () => this.signIn(restore));
    }
  }

  async logout() {
    if (this.dirty && !(await confirmAction('dirty', p('leaveConfirm')))) return;
    try { await this.client.logout(); } catch (error) { this.error(error); }
    this.login();
  }

  updateDraftButton() {
    if (this.clearDraftsButton) {
      this.clearDraftsButton.disabled = this.busy || this.clearingDrafts
        || !this.client.hasDrafts();
    }
  }

  async clearDrafts() {
    if (!this.canClearDrafts || this.busy || this.clearingDrafts
      || !this.client.hasDrafts()) return;
    this.clearingDrafts = true;
    this.updateDraftButton();
    try {
      if (!(await confirmAction('clearDrafts', p('clearDraftsConfirm'), 'clearDrafts'))) return;
      if (!this.canClearDrafts || this.busy) return;
      this.client.clearDrafts();
      this.dirtyForms.clear();
      this.success('draftsCleared');
      await this.render();
    } catch (error) {
      this.error(error);
    } finally {
      this.clearingDrafts = false;
      this.updateDraftButton();
      if (this.clearDraftsButton && !this.clearDraftsButton.disabled) {
        this.clearDraftsButton.focus();
      }
    }
  }

  async loadMember() {
    this.me = await this.client.request('/api/me');
    this.applyProfileTheme(this.me.profileTheme);
    if (this.client.bindActor(this.me.user.id, this.me.guildId, this.me.dataEpoch)) {
      this.memberNames = {};
      this.roles = null;
    }
    this.memberNames ||= {};
    this.memberNames[this.me.user.id] = this.me.user.displayName;
    this.client.confirmSession();
    const ids = Object.values(this.client.state.requests)
      .map((request) => request.body.userId).filter(Boolean);
    if (ids.length) await this.loadMemberNames(ids);
    this.navigation();
  }

  applyBotStatus(status) {
    if (!status || typeof status.paused !== 'boolean'
      || !Number.isSafeInteger(status.version) || status.version < 0) {
      throw new Error(t('invalid'));
    }
    if (!this.me || status.version < (this.me.bot?.version ?? 0)) return;
    this.me.bot = status;
    this.botWarning.hidden = !status.paused;
    this.botControlView?.(status);
  }

  async refreshBotStatus() {
    if (!this.me || this.botStatusLoading || this.authNavigating) return;
    this.botStatusLoading = true;
    const member = this.me;
    try {
      const status = await this.client.request('/api/bot');
      if (this.me === member) this.applyBotStatus(status);
    } catch (error) {
      if (this.me === member) this.error(error, '/api/bot');
    } finally { this.botStatusLoading = false; }
  }

  async loadMemberNames(ids) {
    const unique = [...new Set(ids)];
    const pageCount = Math.ceil(unique.length / 50);
    const pages = await Promise.all(Array.from({ length: pageCount }, (_, index) => {
      const idsInPage = unique.slice(index * 50, (index + 1) * 50);
      return this.client.request(`/api/members?ids=${idsInPage.join(',')}`);
    }));
    pages.forEach((response) => response.items.forEach((member) => {
      this.memberNames[member.userId] = member.displayName;
    }));
  }

  async refreshMember() {
    try {
      await this.loadMember();
      return true;
    } catch (error) {
      this.error(error);
      this.readError = true;
      return false;
    }
  }

  error(error, path) {
    this.readError = false;
    if (error.status === 401) {
      this.signIn(true);
      return;
    }
    const local = ['storageFailed', 'setupHelp', 'configInvalid', 'pendingConflict', 'tooLarge', 'sessionExpired'];
    const message = local.includes(error.code) ? t(error.code) : (error.message || t('error'));
    const staleSetting = error.status === 409 && !memberRequestLabel(path);
    this.notice.replaceChildren(
      element('p', { class: 'or-error', text: staleSetting ? t('stale') : message }),
    );
    if (staleSetting && error.message && error.message !== error.code) {
      this.notice.append(element('p', { class: 'or-error', text: error.message }));
    }
    if (error.retryAfter) this.notice.append(p('retryAfter'), element('span', { text: error.retryAfter }));
    this.renderPending();
  }

  success(key = 'requestSuccess') {
    this.readError = false;
    this.notice.replaceChildren(element('p', { class: 'or-success', text: t(key) }));
  }

  async getRoles() {
    if (!this.roles) {
      const items = [];
      const seen = new Set();
      let cursor;
      for (let page = 0; page < 10; page += 1) {
        const path = cursor ? `/api/roles?after=${encodeURIComponent(cursor)}` : '/api/roles';
        // Each page depends on the cursor returned by the preceding page.
        // eslint-disable-next-line no-await-in-loop
        const response = await this.client.request(path);
        items.push(...(response.items || []));
        cursor = response.nextCursor;
        if (!cursor || seen.has(cursor)) break;
        seen.add(cursor);
      }
      this.roles = [...new Map(items.map((role) => [role.id, role])).values()].sort(
        (a, b) => (b.position ?? 0) - (a.position ?? 0)
          || a.id.length - b.id.length || a.id.localeCompare(b.id),
      );
    }
    return this.roles;
  }

  renderPending() {
    this.pendingArea.replaceChildren();
    if (!this.me) return;
    const records = Object.entries(this.client.state.requests);
    if (!records.length) return;
    const container = element('details', {}, [
      element('summary', { text: `${t('pendingTitle')} · ${number(records.length)}` }), p('pendingHelp'),
    ]);
    records.forEach(([id, request]) => {
      const memberLabel = memberRequestLabel(request.path);
      const purchase = request.path === '/api/purchases';
      container.append(card([
        pairs([['action', memberLabel ? t(memberLabel) : request.path], ['createdAt', date(request.at)]]),
        memberLabel ? requestDetails(request, this.memberNames) : element('details', {}, [
          element('summary', { text: t('requestBody') }), requestDetails(request, this.memberNames),
        ]),
        element('div', { class: 'or-actions' }, [
          button(purchase ? 'purchaseContinue' : 'retryOriginal', async () => {
            try {
              const { key, ...body } = request.body;
              const result = await this.mutate(id, request.path, body, {
                method: request.method,
                keyed: Object.hasOwn(request.body, 'key'),
                title: purchase ? 'purchaseRetryTitle' : 'pendingTitle',
                actionLabel: purchase ? 'purchaseContinue' : 'retryOriginal',
                summary: request.summary,
                preview: () => [
                  p(purchase ? 'purchaseRetryHelp' : 'pendingHelp'),
                  requestDetails(request, this.memberNames),
                ],
              });
              if (result) {
                if (request.path === '/api/owner/guild') {
                  this.guildChanged();
                  return;
                }
                if (await this.refreshMember()) await this.render();
              }
            } catch { /* The same saved request remains available if the retry failed. */ }
          }),
          button('clearPending', async () => {
            if (await confirmAction('clearPending', p('clearPendingHelp'), 'clearPending')) {
              this.client.forget(id);
              this.renderPending();
            }
          }, 'or-secondary'),
        ]),
      ]));
    });
    this.pendingArea.append(container);
  }

  async mutate(id, path, body, {
    method = 'POST', title = 'confirm', preview, draftId = id, keyed = true,
    actionLabel = 'confirm', summary, confirm = true,
  } = {}) {
    if (this.busy) return null;
    this.busy = true;
    if (this.clearDraftsButton) this.updateDraftButton();
    try {
      if (body.userId) {
        await this.loadMemberNames([body.userId]);
        this.renderPending();
      }
      const shownPreview = typeof preview === 'function' ? preview() : preview;
      if (confirm && !(await confirmAction(title, shownPreview || p('danger'), actionLabel))) {
        return null;
      }
      this.client.prepare(id, path, body, method, { keyed, summary });
      this.renderPending();
      this.readError = false;
      this.notice.replaceChildren(p('requestSending'));
      const result = await this.client.submit(id);
      this.readError = false;
      this.client.clearDraft(draftId);
      this.markDirty(draftId, false);
      if (path === '/api/purchases') {
        const state = result.order?.state ?? result.order?.status;
        const messages = {
          completed: 'purchaseSuccess',
          pending: 'purchaseQueued',
          processing: 'purchaseQueued',
          review: 'purchaseReview',
          refunded: 'purchaseRefunded',
          refund_forfeited: 'purchaseRefundForfeited',
        };
        const message = typeof state === 'string' && Object.hasOwn(messages, state)
          ? messages[state] : 'purchaseUnknown';
        let className = 'or-muted';
        if (state === 'completed') className = 'or-success';
        if (state === 'review' || message === 'purchaseUnknown') className = 'or-error';
        this.notice.replaceChildren(p(message, className));
      } else this.success();
      this.renderPending();
      return result;
    } catch (error) {
      this.error(error, path);
      throw error;
    } finally {
      this.busy = false;
      if (this.clearDraftsButton) this.updateDraftButton();
    }
  }

  async render() {
    if (!this.me || this.authNavigating) return;
    this.generation += 1;
    const { generation } = this;
    const route = routeFor(window.location.hash);
    this.dirtyForms.clear();
    if (this.currentRoute !== (route?.[0] || '')) {
      this.notice.replaceChildren();
      this.readError = false;
    }
    this.currentRoute = route?.[0] || '';
    this.navigation();
    if (!route || !can(this.me, route[2])) {
      this.pendingView = null;
      this.content.inert = false;
      document.title = `${t(route ? 'forbidden' : 'notFound')} · ${t('brand')}`;
      this.content.replaceChildren(card([
        heading(route ? 'forbidden' : 'notFound', 1),
        element('a', { href: '#/me', text: t('home') }),
      ]));
      this.content.setAttribute('aria-busy', 'false');
      this.content.focus({ preventScroll: true });
      return;
    }
    document.title = `${t(route[1])} · ${t('brand')}`;
    const group = managementGroup(route[0]);
    const chrome = [
      element('div', { class: 'or-page-heading' }, [
        heading(group?.title || route[1], 1),
        button('refresh', async () => {
          if (this.dirty && !(await confirmAction('dirty', p('leaveConfirm')))) return;
          try {
            this.roles = null;
            await this.loadMember();
            await this.render();
          } catch (error) { this.error(error); }
        }, 'or-secondary', { title: t('refreshHelp') }),
      ]),
      ...(group ? [managementTabBar(group, this.me, route[0])] : []),
    ];
    if (!this.pendingView) this.pendingView = [...this.content.childNodes];
    this.content.replaceChildren(...(group ? chrome : []), p('loading'));
    this.content.setAttribute('aria-busy', 'true');
    try {
      let view;
      const [id] = route;
      if (id === 'shop') view = await this.shop();
      else if (id === 'ranking') view = await this.rankings();
      else if (id === 'me') view = await this.profile();
      else if (id === 'ledger') view = await this.auditPage(true);
      else if (id === 'admin') view = await this.summary();
      else if (id === 'admin/products') view = await this.products();
      else if (id === 'admin/orders') view = await this.orderPage();
      else if (id === 'admin/audit') view = await this.auditPage();
      else if (id === 'admin/xp') view = await this.xpAdjustPage();
      else if (id === 'admin/embeds') view = await this.embedBuilderPage();
      else if (id === 'admin/embedposts') view = await this.embedManagerPage();
      else if (id === 'owner/guild') {
        view = element('div', {}, await Promise.all([this.botSettings(), this.guildSettings()]));
      } else if (id === 'owner/hosting') view = await this.hostingPage();
      else if (id === 'owner/rolepolicy') view = await this.rolePolicyPage();
      else if (id === 'admin/nickname/logs') view = await this.nicknameLogs();
      else if (id === 'admin/casinobans') view = await this.casinoBansPage();
      else if (id === 'admin/sanctions') view = await this.sanctionsPage();
      else view = await this.settingsPage(id.split('/')[1]);
      if (generation !== this.generation) return;
      this.pendingView = null;
      this.content.replaceChildren(...chrome, view);
      if (this.readError) {
        this.notice.replaceChildren();
        this.readError = false;
      }
      this.content.focus({ preventScroll: true });
    } catch (error) {
      if (generation !== this.generation) return;
      if (error.status !== 401) {
        this.pendingView = null;
        this.content.replaceChildren(...(group ? chrome : []), card([
          heading(error.status === 403 ? 'forbidden' : 'error'),
          button('retry', () => this.render()),
        ], 'or-state'));
      }
      this.error(error);
      this.readError = true;
    } finally {
      if (generation === this.generation) {
        this.content.inert = false;
        this.content.setAttribute('aria-busy', 'false');
      }
    }
  }

  metrics(profile = this.me.profile, attendance = this.me.attendance) {
    return element('div', { class: 'or-metrics' }, [
      card([p('balance'), element('strong', { text: `${xpNumber(profile?.xp)} ${t('xpUnit')}` })]),
      card([p('level'), element('strong', { text: number(profile?.level) })]),
      card([p('total'), element('strong', { text: `${number(attendance?.total)} ${t('day')}` })]),
      card([p('streak'), element('strong', { text: `${number(attendance?.streak)} ${t('day')}` })]),
    ]);
  }

  async shop() {
    const path = this.shopCategory
      ? `/api/shop?categoryId=${encodeURIComponent(this.shopCategory)}` : '/api/shop';
    const data = await this.client.request(path);
    const categories = shopCategories(data);
    const balance = data.profile?.xp ?? this.me.profile?.xp ?? 0;
    const groups = element('div', { class: 'or-category-groups' });
    const grids = new Map();
    categories.filter(({ id }) => !this.shopCategory || id === this.shopCategory)
      .forEach((category) => {
        const grid = element('div', { class: 'or-grid or-product-grid' }, [p('empty')]);
        grids.set(category.id, grid);
        groups.append(element('section', { class: 'or-category-group', 'data-category-id': category.id }, [
          element('h2', { text: category.name }), grid,
        ]));
      });
    const append = (items) => items.forEach((product) => {
      const grid = grids.get(product.categoryId);
      if (!grid) throw new Error(t('error'));
      if (!grid.querySelector('.or-product')) grid.replaceChildren();
      let state = productState(product, balance, data.enabled);
      if (state === 'buy' && this.me.bot?.paused && !this.me.owner) state = 'botPaused';
      const buyButton = button(state, async () => {
        const remaining = balance - product.priceXp;
        const preview = [
          element('h3', { text: product.title }),
          element('p', { class: 'or-description', text: product.description }),
          pairs([
            ['price', `${xpNumber(product.priceXp)} ${t('xpUnit')}`], ['role', product.roleName ?? t('missingRole')],
            ['afterBalance', `${xpNumber(remaining)} ${t('xpUnit')}`],
            ['afterLevel', product.expectedLevel ?? levelForXp(Math.max(0, remaining), data.levelFormula)],
          ]), p('purchaseHelp'),
        ];
        try {
          const result = await this.mutate(`purchase:${product.id}`, '/api/purchases', {
            productId: product.id, version: product.version,
          }, {
            title: 'buyConfirm',
            actionLabel: 'buy',
            summary: {
              title: product.title, roleName: product.roleName, priceXp: product.priceXp,
            },
            preview,
          });
          if (result) {
            if (await this.refreshMember()) await this.render();
          }
        } catch { /* The immutable request remains available in the pending panel. */ }
      }, '', { disabled: state !== 'buy' });
      grid.append(card([
        element('div', { class: 'or-card-top' }, [badge(state === 'buy' ? 'role' : state)]),
        element('h3', { text: product.title }),
        element('p', { class: 'or-description', text: product.description }),
        element('span', { class: 'or-muted', text: `${t('role')} · ${product.roleName ?? t('missingRole')}` }),
        element('strong', { class: 'or-price', text: `${xpNumber(product.priceXp)} ${t('xpUnit')}` }),
        buyButton,
      ], 'or-product'));
    });
    append(data.items || []);
    const filter = field('categoryFilter', this.shopCategory || '', {
      type: 'select',
      items: [{ id: '', label: t('allCategories') }, ...categories.map(({ id, name }) => ({ id, label: name }))],
    });
    filter.input.addEventListener('change', async () => {
      this.shopCategory = filter.read();
      await this.render();
    });
    const view = element('div', {}, [
      data.enabled === false ? p('shopDisabled') : element('p', { class: 'or-description', text: data.intro }),
      this.metrics(data.profile), filter.node, groups,
    ]);
    this.appendMore(view, data, path, append, 'after');
    return view;
  }

  async rankings() {
    const view = element('div');
    const result = element('div', { id: 'or-ranking-panel', role: 'tabpanel' });
    const tabs = element('div', { class: 'or-tabs', role: 'tablist', 'aria-label': t('ranking') });
    let active = 0;
    const load = async (kind) => {
      active += 1;
      const generation = active;
      result.replaceChildren(p('loading'));
      [...tabs.children].forEach((tab) => {
        const selected = tab.dataset.kind === kind;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });
      result.setAttribute('aria-labelledby', `or-ranking-tab-${kind}`);
      try {
        const data = await this.client.request(`/api/rankings?kind=${kind}`);
        if (generation !== active) return;
        const rankValue = (item) => item[kind] ?? item.value ?? item.count;
        const rows = (data.items || []).slice(0, 10).map((item) => element('li', { class: 'or-ranking-row' }, [
          element('strong', { text: number(item.rank) }),
          element('span', { text: memberDisplayName(item) }),
          element('span', { text: `${(kind === 'xp' ? xpNumber : number)(rankValue(item))} ${kind === 'xp' ? t('xpUnit') : t('day')}` }),
        ]));
        result.replaceChildren(
          rows.length ? element('ol', { class: 'or-ranking-list' }, rows) : p('empty'),
          data.own ? card([heading('myRank'), pairs([
            ['rank', number(data.own.rank)],
            [kind === 'xp' ? 'amount' : kind, `${(kind === 'xp' ? xpNumber : number)(rankValue(data.own))} ${t(kind === 'xp' ? 'xpUnit' : 'day')}`],
          ])]) : p('noRank'),
        );
      } catch (error) {
        result.replaceChildren(p('error'), button('retry', () => load(kind)));
        this.error(error);
      }
    };
    ['xp', 'total', 'streak'].forEach((kind) => {
      const tab = button(`${kind}Rank`, () => load(kind), 'or-secondary', {
        id: `or-ranking-tab-${kind}`,
        role: 'tab',
        'aria-selected': kind === 'xp',
        'aria-controls': 'or-ranking-panel',
        tabindex: kind === 'xp' ? '0' : '-1',
      });
      tab.dataset.kind = kind;
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const buttons = [...tabs.children];
        const index = buttons.indexOf(tab);
        let next = (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = 2;
        buttons[next].focus();
        buttons[next].click();
      });
      tabs.append(tab);
    });
    view.append(tabs, result);
    await load('xp');
    return view;
  }

  async profile() {
    const [orders, gameRecords] = await Promise.all([
      this.records('/api/orders', 'purchaseHistory'),
      this.personalGameRecords(),
    ]);
    return element('div', {}, [
      this.metrics(), gameRecords, orders,
    ]);
  }

  async personalGameRecords() {
    let data;
    try {
      data = await this.client.request('/api/games/records');
    } catch (error) {
      if (error.status !== 404) throw error;
      return card([heading('gameRecords'), p('gameRecordsUpdateRequired', 'or-error')]);
    }
    return gameRecordsView(data);
  }

  async auditPage(personalLedger = false) {
    const app = this;
    const filterKey = personalLedger ? 'ledgerFilters' : 'auditFilters';
    const path = personalLedger ? '/api/ledger' : '/api/audit';
    const title = personalLedger ? 'ledgerTitle' : 'audit';
    const loadFailed = personalLedger ? 'ledgerLoadFailed' : 'auditLoadFailed';
    const updateRequired = personalLedger ? 'ledgerUpdateRequired' : 'auditUpdateRequired';
    const columns = personalLedger ? ['id', 'createdAt', 'kind', 'amountXp', 'balanceAfter', 'recordDetails']
      : ['id', 'createdAt', 'auditLevel', 'action', 'auditActor', 'auditSummary', 'recordDetails'];
    const saved = this[filterKey] || {};
    const sources = ['audit', 'interaction', 'api', 'gateway', 'game', 'pvp', 'nickname',
      'levelrole', 'order', 'raffle', 'log', 'sanctions', 'runtime'];
    const controls = {
      window: field('auditWindow', saved.window || '30', {
        type: 'select',
        items: (personalLedger ? ['30'] : ['30', '180']).map((id) => ({ id, label: t(`auditDays${id}`) })),
      }),
      q: field('auditSearch', saved.q || '', { maxlength: 200 }),
      ...(personalLedger ? {
        kind: field('kind', saved.kind || '', {
          type: 'select',
          items: [{ id: '', label: t('auditAll') }, ...(saved.kind ? [{ id: saved.kind, label: ledgerKind(saved.kind) }] : [])],
        }),
      } : {
        level: field('auditLevel', saved.level || 'all', {
          type: 'select',
          items: ['all', 'problems', 'error', 'warning', 'notice', 'info']
            .map((id) => ({ id, label: t(`auditLevel_${id}`) })),
        }),
        source: field('auditSource', saved.source || 'all', {
          type: 'select',
          items: [{ id: 'all', label: t('auditAll') }, ...sources.map((id) => ({ id, label: t(`auditSource_${id}`) }))],
        }),
        action: field('action', saved.action || '', {
          type: 'select',
          items: [{ id: '', label: t('auditAll') }, ...(saved.action ? [{ id: saved.action, label: saved.action }] : [])],
        }),
        actorId: field('auditActor', saved.actorId || '', { maxlength: 20, label: t('auditActorFilter') }),
      }),
      from: field('auditFrom', saved.from || '', { type: 'datetime-local', step: 1 }),
      to: field('auditTo', saved.to || '', { type: 'datetime-local', step: 1 }),
      limit: field('auditPageSize', saved.limit || '50', {
        type: 'select',
        items: ['50', '100'].map((id) => ({ id, label: `${id}${t('auditRows')}` })),
      }),
    };
    if (controls.actorId) {
      controls.actorId.input.setAttribute('pattern', '(system|[0-9]{17,20})');
      controls.actorId.input.setAttribute('title', t('auditActorHelp'));
    }
    controls.q.input.setAttribute('placeholder', t(personalLedger ? 'ledgerSearchPlaceholder' : 'auditSearchPlaceholder'));
    const tbody = element('tbody');
    const table = element('table', { class: 'or-audit-table' }, [
      element('caption', { class: 'or-sr-only', text: t(title) }),
      element('thead', {}, [element('tr', {}, columns
        .map((key) => element('th', { scope: 'col', text: t(key) })))]),
      tbody,
    ]);
    const status = element('p', { class: 'or-audit-status', role: 'status', 'aria-live': 'polite' });
    const archived = element('div', { class: 'or-muted' });
    const errorBox = element('p', { class: 'or-error', role: 'alert', hidden: true });
    const pageText = element('span', { class: 'or-muted' });
    let applied = { ...saved, limit: saved.limit || '50' };
    let defaultFrom = new Date(Date.now() - Number(saved.window || '30') * 86400000).toISOString();
    let cursors = [null];
    let pageIndex = 0;
    let nextCursor = null;
    let revision = 0;
    let lastAttempt = { cursor: null, index: 0 };
    let form;
    const { generation } = this;
    const previous = button('auditPrevious', () => load(cursors[pageIndex - 1], pageIndex - 1), 'or-secondary');
    const next = button('auditNext', () => load(nextCursor, pageIndex + 1), 'or-secondary');
    const retry = button('retry', () => load(lastAttempt.cursor, lastAttempt.index), 'or-secondary', { hidden: true });
    const problems = personalLedger ? null : button('auditProblems', () => {
      controls.level.input.value = controls.level.read() === 'problems' ? 'all' : 'problems';
      return apply();
    }, 'or-secondary', { 'aria-pressed': saved.level === 'problems' ? 'true' : 'false' });
    const view = card([
      p(personalLedger ? 'ledgerHelp' : 'auditHelp', 'or-muted'),
    ], 'or-audit');
    const row = (item) => {
      if (personalLedger) {
        return element('tr', { 'data-ledger-id': item.id }, [
          element('td', { class: 'or-audit-id', text: item.id }),
          element('td', {}, [element('time', {
            datetime: new Date(item.createdAt).toISOString(),
            text: date(item.createdAt),
          })]),
          element('td', { class: 'or-audit-action', title: item.kind, text: ledgerKind(item.kind) }),
          element('td', { text: `${xpNumber(item.deltaMilli / 1000)} ${t('xpUnit')}` }),
          element('td', { text: `${xpNumber(item.balanceAfterMilli / 1000)} ${t('xpUnit')}` }),
          element('td', {}, [button('auditOpenDetails', () => Dashboard.auditDetails(item, true), 'or-secondary', {
            'aria-label': `${t('recordDetails')} #${item.id}`,
          })]),
        ]);
      }
      const diagnostic = item.action.startsWith('diagnostic.');
      const detail = item.details || {};
      const summary = diagnostic
        ? [detail.command || detail.event || detail.componentAction, detail.phase,
          detail.code, detail.error?.code === null ? null : detail.error?.code,
          detail.httpStatus ? `HTTP ${detail.httpStatus}` : null].filter((value) => value !== undefined && value !== null).join(' · ')
        : String(detail.reason || detail.section || detail.operation || detail.userId
          || Object.keys(detail).slice(0, 4).join(', ')).replace(/\s+/g, ' ');
      const actorName = item.actorId === 'system' ? t('auditSystem') : item.actorDisplayName || t('auditUnknownMember');
      const created = new Date(item.createdAt);
      const level = ['info', 'notice', 'warning', 'error'].includes(item.level) ? item.level : 'info';
      return element('tr', { 'data-audit-id': item.id }, [
        element('td', { class: 'or-audit-id', text: item.id }),
        element('td', {}, [element('time', {
          datetime: created.toISOString(),
          title: date(item.createdAt),
          text: created.toLocaleString('ko-KR', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }),
        })]),
        element('td', {}, [element('span', { class: `or-audit-level or-audit-level-${level}`, text: t(`auditLevel_${level}`) })]),
        element('td', { class: 'or-audit-action', title: item.action, text: item.action }),
        element('td', {}, [element('span', { class: 'or-audit-actor', title: `${actorName} · ${item.actorId}` }, [
          element('span', { class: 'or-audit-name', text: actorName }),
          element('code', { text: item.actorId }),
        ])]),
        element('td', { class: 'or-audit-summary', title: summary, text: summary || '—' }),
        element('td', {}, [button('auditOpenDetails', () => Dashboard.auditDetails(item), 'or-secondary', {
          'aria-label': `${t('recordDetails')} #${item.id}`,
        })]),
      ]);
    };
    async function load(cursor, index, initial = false) {
      revision += 1;
      const requestRevision = revision;
      lastAttempt = { cursor, index };
      previous.disabled = true; next.disabled = true; retry.hidden = true;
      errorBox.hidden = true;
      tbody.replaceChildren();
      pageText.textContent = '';
      status.textContent = t('loading');
      table.setAttribute('aria-busy', 'true');
      try {
        const query = new URLSearchParams();
        Object.entries(applied).forEach(([key, value]) => {
          if (key === 'window' || !value || value === 'all') return;
          query.set(key, ['from', 'to'].includes(key) ? new Date(value).toISOString() : value);
        });
        if (!applied.from) {
          query.set('from', defaultFrom);
        }
        if (cursor) query.set('before', cursor);
        const data = await app.client.request(`${path}?${query}`);
        if (requestRevision !== revision || generation !== app.generation) return;
        if (!Array.isArray(data.items) || !Array.isArray(personalLedger ? data.kinds : data.actions)
          || !Number.isSafeInteger(data.total) || data.total < 0
          || (personalLedger && data.items.some((item) => !Number.isSafeInteger(item.deltaMilli)
            || !Number.isSafeInteger(item.balanceAfterMilli) || item.balanceAfterMilli < 0))) {
          throw new Error(t(updateRequired));
        }
        if (personalLedger) {
          archived.replaceChildren(
            heading('ledgerArchive', 3),
            p('ledgerArchiveHelp'),
            element('div', {
              class: 'or-audit-scroll', tabindex: 0, role: 'region', 'aria-label': t('ledgerArchive'),
            }, [
              element('table', { class: 'or-audit-table' }, [
                element('thead', {}, [element('tr', {}, ['ledgerSummaryMonth', 'ledgerSummaryKind', 'ledgerSummaryCount', 'ledgerSummaryDelta']
                  .map((key) => element('th', { scope: 'col', text: t(key) })))]),
                element('tbody', {}, (data.summaries || []).map((item) => element('tr', {}, [
                  element('td', { text: item.month }), element('td', { text: ledgerKind(item.kind) }),
                  element('td', { text: number(item.count) }), element('td', { text: `${xpNumber(item.deltaXp)} ${t('xpUnit')}` }),
                ]))),
              ]),
            ]),
          );
        } else {
          archived.replaceChildren(
            p('auditArchiveHelp'),
            ...(data.archived || []).map((item) => element('p', {
              text: `${item.month}: ${number(item.count)}${t('auditRows')}`,
            })),
          );
        }
        pageIndex = index;
        cursors[index] = cursor;
        nextCursor = data.nextCursor;
        tbody.replaceChildren(...data.items.map(row));
        if (!data.items.length) {
          tbody.append(element('tr', {}, [
            element('td', { colspan: columns.length, class: 'or-audit-empty', text: t('empty') }),
          ]));
        }
        const kindControl = personalLedger ? controls.kind : controls.action;
        const selectedAction = kindControl.read();
        kindControl.input.replaceChildren(
          element('option', { value: '', text: t('auditAll') }),
          ...(personalLedger ? data.kinds : data.actions).map((action) => element('option', { value: action, text: personalLedger ? ledgerKind(action) : action })),
        );
        kindControl.input.value = selectedAction;
        previous.disabled = index === 0;
        next.disabled = !nextCursor;
        pageText.textContent = `${number(index + 1)} ${t('auditPage')}`;
        status.textContent = `${t('auditMatched')} ${number(data.total)}${t('auditRows')} · ${t('auditShowing')} ${number(data.items.length)}${t('auditRows')}`;
      } catch (error) {
        if (requestRevision !== revision || generation !== app.generation) return;
        if (initial) throw error;
        if (error.status === 401) {
          app.error(error, path);
          return;
        }
        status.textContent = t(loadFailed);
        errorBox.textContent = error.message || t(loadFailed);
        errorBox.hidden = false;
        retry.hidden = false;
      } finally {
        if (requestRevision === revision && generation === app.generation) table.setAttribute('aria-busy', 'false');
      }
    }
    async function apply() {
      if (!form.reportValidity()) return;
      const filters = Object.fromEntries(Object.entries(controls)
        .map(([key, control]) => [key, String(control.read()).trim()]));
      if (filters.from && filters.to && new Date(filters.from) > new Date(filters.to)) {
        errorBox.textContent = t('auditInvalidDateRange');
        errorBox.hidden = false;
        return;
      }
      applied = filters;
      defaultFrom = new Date(Date.now() - Number(filters.window || '30') * 86400000).toISOString();
      app[filterKey] = { ...applied };
      problems?.setAttribute('aria-pressed', applied.level === 'problems' ? 'true' : 'false');
      cursors = [null];
      await load(null, 0);
    }
    form = element('form', {
      class: 'or-audit-filters',
      onsubmit: (event) => {
        event.preventDefault();
        return apply();
      },
    }, [
      ...Object.values(controls).map((control) => control.node),
      element('div', { class: 'or-actions or-audit-filter-actions' }, [
        element('button', { type: 'submit', text: t('auditApply') }),
        problems,
        button('auditReset', () => {
          Object.entries(controls).forEach(([key, control]) => {
            let value = '';
            if (key === 'limit') value = '50';
            else if (key === 'window') value = '30';
            else if (['level', 'source'].includes(key)) value = 'all';
            control.input.value = value;
          });
          return apply();
        }, 'or-secondary'),
      ]),
    ]);
    view.append(form, errorBox, element('div', { class: 'or-audit-toolbar' }, [
      status, element('div', { class: 'or-actions' }, [previous, pageText, next, retry]),
    ]), element('div', {
      class: 'or-audit-scroll', tabindex: 0, role: 'region', 'aria-label': t(title),
    }, [table]));
    view.append(archived);
    await load(null, 0, true);
    return view;
  }

  static auditDetails(item, personalLedger = false) {
    const previousFocus = document.activeElement;
    const dialog = element('dialog', { class: 'off-record-dialog or-audit-dialog', 'aria-labelledby': 'or-audit-detail-title' }, [
      element('h2', { id: 'or-audit-detail-title', text: `${t('recordDetails')} #${item.id}` }),
      pairs(personalLedger ? [
        ['kind', ledgerKind(item.kind)], ['amountXp', `${xpNumber(item.deltaMilli / 1000)} ${t('xpUnit')}`],
        ['balanceAfter', `${xpNumber(item.balanceAfterMilli / 1000)} ${t('xpUnit')}`], ['createdAt', date(item.createdAt)],
      ] : [
        ['actorId', item.actorDisplayName || (item.actorId === 'system' ? t('auditSystem') : t('auditUnknownMember'))],
        ['auditActorId', item.actorId], ['action', item.action],
        ['auditLevel', t(`auditLevel_${item.level}`)], ['createdAt', date(item.createdAt)],
      ]),
      element('pre', { text: JSON.stringify(item.details, null, 2), tabindex: 0, 'aria-label': t('recordDetails') }),
      button('close', () => dialog.close(), 'or-secondary'),
    ]);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  async records(path, title, management = false) {
    const data = await this.client.request(path);
    const personalPurchase = !management && path === '/api/orders';
    const list = element('div', { class: 'or-records' });
    const append = (items) => {
      items.forEach((item) => {
        const state = item.status || item.state;
        const kind = item.kind || item.type || item.action;
        const amount = item.amountXp ?? item.amount
          ?? ((item.amountMilli ?? item.deltaMilli) === undefined
            ? undefined : (item.amountMilli ?? item.deltaMilli) / 1000);
        const balance = item.balanceAfterXp
          ?? (item.balanceAfterMilli === undefined
            ? item.balanceAfter : item.balanceAfterMilli / 1000);
        const values = (personalPurchase ? [
          ['orderId', item.id],
          ['product', item.product?.title || item.productTitle || item.title || t('roleProduct')],
          ['status', state === 'completed' ? t('purchased') : translatedStatus(state)],
          ['price', item.amountXp === undefined ? undefined : `${xpNumber(item.amountXp)} ${t('xpUnit')}`],
          ['refundXp', ['refunded', 'refund_forfeited'].includes(state)
            && item.refundXp !== undefined ? `${xpNumber(item.refundXp)} ${t('xpUnit')}` : undefined],
          ['createdAt', item.createdAt ? date(item.createdAt) : undefined],
        ] : [
          ['id', item.id], ['name', item.title || item.product?.title || item.productTitle || item.displayName],
          ['kind', ledgerKind(kind)],
          ['status', translatedStatus(item.status || item.state)],
          ['amountXp', amount === undefined ? undefined : xpNumber(amount)],
          ['balanceAfter', balance === undefined ? undefined : xpNumber(balance)],
          ['targetMember', item.userId ? memberDisplayName(item) : undefined],
          ['actorId', item.actorId ? memberDisplayName(item, 'actorId') : undefined],
          ['reason', item.reason || item.error || item.errorCode],
          ['createdAt', item.createdAt ? date(item.createdAt) : undefined],
        ]).filter(([, value]) => value !== undefined);
        const itemCard = card([pairs(values)]);
        if (item.details && !personalPurchase) {
          itemCard.append(element('details', {}, [
            element('summary', { text: t('recordDetails') }), details(item.details),
          ]));
        }
        if (management && can(this.me, 'orders.manage')) {
          const terminal = ['completed', 'refunded', 'refund_forfeited'].includes(item.status || item.state);
          itemCard.append(element('div', { class: 'or-actions' }, ['retry', 'complete', 'refund'].map((action) => (
            button(`${action}Order`, async () => {
              try {
                const result = await this.mutate(`order:${item.id}:${action}`, `/api/orders/${encodeURIComponent(item.id)}/action`, { action }, {
                  title: `${action}Order`, preview: [p('orderHelp'), pairs([['orderId', item.id], ['status', translatedStatus(item.status)]])],
                });
                if (result) this.render();
              } catch { /* The error and original request are shown by mutate. */ }
            }, action === 'refund' ? 'or-danger' : 'or-secondary', { disabled: terminal })
          ))));
        }
        list.append(itemCard);
      });
    };
    append(data.items || []);
    if (!list.children.length) list.append(p('empty'));
    const view = card([heading(title), list]);
    if (path.startsWith('/api/ledger')) {
      view.append(p('historyHelp'), heading('ledgerArchive', 3));
      (data.summaries || []).forEach((item) => view.append(pairs([
        ['ledgerSummaryMonth', item.month],
        ['ledgerSummaryKind', ledgerKind(item.kind)],
        ['ledgerSummaryCount', number(item.count)],
        ['ledgerSummaryDelta', `${xpNumber(item.deltaXp)} ${t('xpUnit')}`],
      ])));
    }
    this.appendMore(view, data, path, (items) => append(items));
    return view;
  }

  appendMore(view, data, path, append, cursorKey = 'before') {
    if (!data.nextCursor) return;
    let cursor = data.nextCursor;
    const more = button('loadMore', async () => {
      more.disabled = true;
      try {
        const url = new URL(path, 'https://offrecord.invalid');
        url.searchParams.set(cursorKey, cursor);
        const next = await this.client.request(`${url.pathname}${url.search}`);
        append(next.items || [], next);
        cursor = next.nextCursor;
        if (!cursor) more.remove();
      } catch (error) { this.error(error); } finally { more.disabled = false; }
    }, 'or-secondary');
    view.append(more);
  }

  async orderPage() {
    return element('div', {}, [p('orderHelp'), await this.records('/api/orders?manage=true', 'orders', true)]);
  }

  async summary() {
    const data = await this.client.request('/api/admin/summary');
    const metrics = [
      'memberCount', 'totalBalanceXp', 'shopSpentXp', 'averageBalanceXp', 'medianBalanceXp',
      'jobCount',
    ];
    const normalized = {
      ...data,
      memberCount: data.memberCount ?? data.members,
      totalBalanceXp: data.totalBalanceXp ?? (Number(data.balanceMilli) / 1000),
      jobCount: data.jobCount
        ?? Object.values(data.nickname || {}).reduce((sum, count) => sum + count, 0),
    };
    return this.summaryView(normalized, metrics);
  }

  // eslint-disable-next-line class-methods-use-this
  summaryView(data, metrics) {
    if (data.shopSpentXp !== undefined
      && (typeof data.shopSpentXp !== 'number'
        || !Number.isFinite(data.shopSpentXp) || data.shopSpentXp < 0)) {
      throw new Error(t('shopSpentInvalid'));
    }
    if (data.activityRecords && ['messages', 'voiceMs', 'earnedXp', 'participants']
      .some((key) => !Number.isFinite(data.activityRecords[key])
        || data.activityRecords[key] < 0)) {
      throw new Error(t('activityRecordsInvalid'));
    }
    ['averageBalanceXp', 'medianBalanceXp'].forEach((key) => {
      if (data[key] !== undefined
        && (typeof data[key] !== 'number' || !Number.isFinite(data[key]) || data[key] < 0)) {
        throw new Error(t('balanceStatsInvalid'));
      }
    });
    const values = metrics.filter((key) => data[key] !== undefined);
    return element('div', {}, [
      element('div', { class: 'or-grid' }, values.map((key) => (
        card([p(key), element('strong', {
          class: 'or-stat', text: (key.endsWith('Xp') ? xpNumber : number)(data[key]),
        })])
      ))),
      values.length ? null : p('empty'),
      metrics.includes('shopSpentXp') && data.shopSpentXp === undefined
        ? p('shopSpentUpdateRequired', 'or-error') : null,
      data.averageBalanceXp === undefined || data.medianBalanceXp === undefined
        ? p('balanceStatsUpdateRequired', 'or-error') : null,
      data.gameRecords === undefined
        ? card([heading('serverGameRecords'), p('gameRecordsUpdateRequired', 'or-error')])
        : gameRecordsView(data.gameRecords, true),
      data.activityRecords ? card([
        heading('allActivity'), p('historyHelp'),
        pairs([
          ['activityTotalMessages', number(data.activityRecords.messages)],
          ['activityTotalVoice', `${number(Math.floor(data.activityRecords.voiceMs / 60000))} ${t('minuteUnit')}`],
          ['activityTotalEarned', `${xpNumber(data.activityRecords.earnedXp)} ${t('xpUnit')}`],
          ['activityParticipants', number(data.activityRecords.participants)],
        ]),
      ]) : null,
    ]);
  }

  async embedTemplates() {
    const items = [];
    const load = async (after) => {
      const page = await this.client.request(`/api/embeds/templates${after ? `?after=${after}` : ''}`);
      items.push(...page.items);
      return page.nextCursor ? load(page.nextCursor) : items;
    };
    return load();
  }

  async embedBuilderPage() {
    const [templates, metadata] = await Promise.all([
      this.embedTemplates(), this.getEmbedMetadata(),
    ]);
    const draftId = 'embed:builder';
    const saved = this.client.draft(draftId);
    const selected = this.embedSelection || saved?.selection;
    const initial = saved?.document || selected?.document || { content: '', embed: {}, timestamp: false };
    const name = field('embedName', saved?.name ?? selected?.name ?? '', { required: true, maxlength: 80 });
    const picker = field('embedTemplate', selected?.id || '', {
      type: 'select', items: [{ id: '', label: t('embedNew') }, ...templates.map((item) => ({ id: item.id, label: item.name }))],
    });
    const load = button('embedLoad', async () => {
      if (this.dirty && !(await confirmAction('dirty', p('leaveConfirm')))) return;
      try {
        this.embedSelection = picker.read() ? await this.client.request(`/api/embeds/templates/${picker.read()}`) : null;
        this.client.clearDraft(draftId);
        this.markDirty(draftId, false);
        await this.render();
      } catch (error) { this.error(error); }
    }, 'or-secondary');
    const controls = {};
    let emojiTools;
    const input = (key, value, options = {}) => {
      let control = field(key, value || '', options);
      if (['embedContent', 'embedAuthorName', 'embedTitle', 'embedDescription', 'embedFooterText'].includes(key)) {
        control = emojiTools.decorate(control, options);
      }
      controls[key] = control;
      return control.node;
    };
    const preview = element('aside', {
      class: 'or-card or-managed-embed-preview', 'aria-label': t('embedLivePreview'),
    }, [
      heading('embedLivePreview'), p('embedPreviewHelp', 'or-muted'),
    ]);
    const previewBody = element('div');
    preview.append(previewBody);
    const counter = element('p', { class: 'or-muted', 'aria-live': 'polite' });
    const fields = [];
    const color = `#${(initial.embed.color ?? 0x00e5ff).toString(16).padStart(6, '0')}`;
    let initializing = true;
    const fieldList = element('div', { class: 'or-embed-field-list' });
    const addField = button('embedAddField', () => appendField(), 'or-secondary');
    const read = () => {
      const value = (key) => controls[key].read();
      const embed = { color: parseInt(value('embedColor').slice(1), 16) };
      [['embedTitle', 'title'], ['embedDescription', 'description'], ['embedTitleUrl', 'url']]
        .forEach(([key, property]) => { if (value(key)) embed[property] = value(key); });
      [['embedImage', 'image'], ['embedThumbnail', 'thumbnail']]
        .forEach(([key, property]) => { if (value(key)) embed[property] = { url: value(key) }; });
      if (value('embedAuthorName') || value('embedAuthorUrl') || value('embedAuthorIcon')) {
        embed.author = { name: value('embedAuthorName') };
        if (value('embedAuthorUrl')) embed.author.url = value('embedAuthorUrl');
        if (value('embedAuthorIcon')) embed.author.icon_url = value('embedAuthorIcon');
      }
      if (value('embedFooterText') || value('embedFooterIcon')) {
        embed.footer = { text: value('embedFooterText') };
        if (value('embedFooterIcon')) embed.footer.icon_url = value('embedFooterIcon');
      }
      embed.fields = fields.map((entry) => ({
        name: entry.name.read(), value: entry.value.read(), inline: entry.inline.read(),
      })).filter((entry) => entry.name.trim() || entry.value.trim());
      return { content: value('embedContent'), embed, timestamp: value('embedTimestamp') };
    };
    const update = (remember = true) => {
      const documentValue = read();
      previewBody.replaceChildren(embedPreview(documentValue, metadata));
      const { embed } = resolveEmbedDocument(documentValue, metadata, false);
      const length = (embed.title?.length || 0) + (embed.description?.length || 0)
        + (embed.author?.name?.length || 0) + (embed.footer?.text?.length || 0)
        + embed.fields.reduce((sum, entry) => sum + entry.name.length + entry.value.length, 0);
      counter.textContent = `${t('embedLimit')}: ${number(length)} / 6,000`;
      counter.className = length > 6000 ? 'or-error' : 'or-muted';
      if (remember) {
        this.markDirty(draftId, true);
        try {
          this.client.draft(draftId, {
            name: name.read(), document: documentValue, selection: selected,
          });
        } catch (error) { this.error(error); }
      }
    };
    emojiTools = embedEmojiTools(metadata, {
      upload: async (emojiName, image, key) => {
        try {
          return await this.client.request('/api/embeds/emojis', {
            method: 'POST', body: { key, name: emojiName, image },
          });
        } finally { this.embedMetadataCache = null; }
      },
      refresh: () => {
        this.embedMetadataCache = null;
        return this.getEmbedMetadata();
      },
      changed: () => update(false),
    });
    function appendField(entry = {}) {
      if (fields.length >= 25) return;
      const row = {
        name: emojiTools.decorate(field('embedFieldName', entry.name || '', { maxlength: 256 }), { maxlength: 256 }),
        value: emojiTools.decorate(
          field('embedFieldValue', entry.value || '', { type: 'textarea', maxlength: 1024, rows: 2 }),
          { type: 'textarea', maxlength: 1024 },
        ),
        inline: toggle('embedFieldInline', entry.inline ?? true),
      };
      row.node = card([row.name.node, row.value.node, row.inline.node, button('embedRemoveField', () => {
        fields.splice(fields.indexOf(row), 1);
        row.name.emojiEditor.dispose();
        row.value.emojiEditor.dispose();
        row.node.remove();
        addField.disabled = false;
        update();
      }, 'or-secondary')], 'or-embed-field');
      fields.push(row);
      fieldList.append(row.node);
      addField.disabled = fields.length >= 25;
      if (!initializing) update();
    }
    const form = element('form', { class: 'or-form or-embed-form' }, [
      card([name.node, p('embedNameHelp'), input('embedContent', initial.content, { type: 'textarea', maxlength: 2000, rows: 3 })]),
      card([heading('embedAppearance'),
        input('embedColor', color, { type: 'color' }),
        input('embedColorHex', color, { required: true, maxlength: 7, pattern: '#[0-9a-fA-F]{6}' }),
        input('embedAuthorName', initial.embed.author?.name, { maxlength: 256 }),
        input('embedAuthorUrl', initial.embed.author?.url, { type: 'url', maxlength: 2048 }),
        input('embedAuthorIcon', initial.embed.author?.icon_url, { type: 'url', maxlength: 2048 }),
      ]),
      card([heading('embedBody'),
        input('embedTitle', initial.embed.title, { maxlength: 256 }),
        input('embedTitleUrl', initial.embed.url, { type: 'url', maxlength: 2048 }),
        input('embedDescription', initial.embed.description, { type: 'textarea', maxlength: 4096, rows: 8 }),
      ]),
      card([heading('embedFields'), p('embedFieldHelp'), fieldList, addField]),
      card([heading('embedMedia'),
        input('embedImage', initial.embed.image?.url, { type: 'url', maxlength: 2048 }),
        input('embedThumbnail', initial.embed.thumbnail?.url, { type: 'url', maxlength: 2048 }),
      ]),
      card([heading('embedFooter'),
        input('embedFooterText', initial.embed.footer?.text, { maxlength: 2048 }),
        input('embedFooterIcon', initial.embed.footer?.icon_url, { type: 'url', maxlength: 2048 }),
        input('embedTimestamp', initial.timestamp, { type: 'checkbox' }),
      ]),
      counter, p('embedSaveHelp'),
    ]);
    (initial.embed.fields || []).forEach(appendField);
    initializing = false;
    const save = async (overwrite) => {
      if (!form.reportValidity() || this.busy) return;
      const documentValue = read();
      let resolved;
      try {
        resolved = resolveEmbedDocument(documentValue, metadata);
      } catch (error) { this.error(error); return; }
      const { embed } = resolved;
      const total = (embed.title?.length || 0) + (embed.description?.length || 0)
        + (embed.author?.name?.length || 0) + (embed.footer?.text?.length || 0)
        + embed.fields.reduce((sum, entry) => sum + entry.name.length + entry.value.length, 0);
      const incomplete = embed.fields.some((entry) => !entry.name.trim() || !entry.value.trim());
      const tooLong = resolved.content.length > 2000
        || embed.title?.length > 256 || embed.description?.length > 4096
        || embed.author?.name?.length > 256 || embed.footer?.text?.length > 2048
        || embed.fields.some((entry) => entry.name.length > 256 || entry.value.length > 1024);
      if (total > 6000 || tooLong || incomplete || (!total && !embed.image && !embed.thumbnail)) {
        this.error(new Error(t('embedResolvedInvalid')));
        return;
      }
      try {
        const path = `/api/embeds/templates${overwrite ? `/${selected.id}` : ''}`;
        const result = await this.mutate(draftId, path, {
          name: name.read(),
          document: documentValue,
          ...(overwrite ? { version: selected.version } : {}),
        }, {
          method: overwrite ? 'PUT' : 'POST',
          title: overwrite ? 'embedSave' : 'embedSaveAs',
          preview: p('embedSaveHelp'),
        });
        if (result) {
          this.embedSelection = await this.client.request(`/api/embeds/templates/${result.id}`);
          await this.render();
        }
      } catch (error) { if (!error.status) this.error(error); }
    };
    form.append(element('div', { class: 'or-actions' }, [
      ...(selected ? [button('embedSave', () => save(true))] : []),
      button('embedSaveAs', () => save(false), selected ? 'or-secondary' : ''),
      ...(selected ? [button('embedDeleteTemplate', async () => {
        try {
          const result = await this.mutate('embed:delete-template', `/api/embeds/templates/${selected.id}`, {
            version: selected.version,
          }, { method: 'DELETE', title: 'embedDeleteTemplate', preview: p('embedDeleteHelp') });
          if (result) {
            this.embedSelection = null;
            this.client.clearDraft(draftId);
            await this.render();
          }
        } catch (error) { if (!error.status) this.error(error); }
      }, 'or-danger')] : []),
    ]));
    form.addEventListener('submit', (event) => { event.preventDefault(); save(Boolean(selected)); });
    form.addEventListener('input', ({ target }) => {
      if (target === controls.embedColorHex.input && /^#[0-9a-f]{6}$/i.test(target.value)) {
        controls.embedColor.input.value = target.value;
      } else if (target === controls.embedColor.input) {
        controls.embedColorHex.input.value = target.value;
      }
      update();
    });
    if (saved) this.markDirty(draftId, true);
    update(false);
    return element('div', {}, [
      card([picker.node, load, p('embedEmojiHelp', 'or-muted')]),
      element('div', { class: 'or-embed-layout' }, [form, preview]),
      emojiTools.node,
    ]);
  }

  async getEmbedMetadata() {
    if (this.embedMetadataCache?.guildId === this.me.guildId
      && this.embedMetadataCache.expiresAt > Date.now()) return this.embedMetadataCache.value;
    const value = await this.client.request('/api/embeds/metadata');
    this.embedMetadataCache = { guildId: this.me.guildId, expiresAt: Date.now() + 60000, value };
    return value;
  }

  async embedManagerPage() {
    const app = this;
    const { generation } = this;
    const [templates, channels] = await Promise.all([
      this.embedTemplates(), this.client.request('/api/embeds/channels'),
    ]);
    const choices = templates.map((item) => ({ id: item.id, label: item.name }));
    const name = field('embedPostName', '', { maxlength: 80, required: true });
    const template = field('embedTemplate', '', { type: 'select', items: [{ id: '', label: t('embedChoose') }, ...choices], required: true });
    const channel = field('embedChannel', '', {
      type: 'select',
      required: true,
      items: [{ id: '', label: t('embedChoose') }, ...channels.items.map((item) => ({
        id: item.id, label: `${item.categoryName ? `${item.categoryName} / ` : ''}#${item.name}`, disabled: !item.sendable,
      }))],
    });
    const create = this.actionForm('embed:new-post', [name, template, channel], 'embedPost', () => ({
      name: name.read(), templateId: template.read(), channelId: channel.read(),
    }), '/api/embeds/posts', 'embedPost', {
      prepare: (body) => ({
        body,
        preview: pairs([
          ['embedPostName', body.name],
          ['embedTemplate', templates.find((item) => item.id === body.templateId).name],
          ['embedChannel', channels.items.find((item) => item.id === body.channelId).name],
        ]),
      }),
      onSuccess: () => refresh(true),
    });
    const list = element('div', {
      class: 'or-table-scroll or-embed-posts',
      role: 'region',
      'aria-label': t('embedPostedMessages'),
      tabindex: '0',
    });
    const more = element('div', { class: 'or-actions' });
    const loaded = [];
    let next;
    let refreshing = false;
    const change = async (item, action, changes = {}) => {
      const original = { ...item };
      const path = `/api/embeds/posts/${original.id}${action === 'retry' ? '/retry' : ''}`;
      const body = { version: original.version, ...changes };
      const titles = { edit: 'embedEditPost', delete: 'embedDeletePost', retry: 'embedRetry' };
      const preview = action === 'edit' ? element('div', {}, [
        p('embedEditPostHelp'),
        pairs([
          ['embedPostName', body.name],
          ['embedTemplate', templates.find((entry) => entry.id === body.templateId)?.name],
        ]),
      ]) : p(action === 'delete' ? 'embedDeletePostHelp' : 'embedRetryHelp');
      try {
        const methods = { edit: 'PUT', delete: 'DELETE', retry: 'POST' };
        const result = await this.mutate(`embed:post:${original.id}`, path, body, {
          method: methods[action], title: titles[action], preview,
        });
        if (result) await refresh(true);
        return result;
      } catch (error) { if (!error.status) this.error(error); }
      return null;
    };
    const postRow = (item) => {
      const draftId = `embed:post:${item.id}`;
      const saved = this.client.draft(draftId);
      const original = {
        name: saved?.originalName ?? item.name,
        templateId: saved?.originalTemplateId ?? item.templateId,
        version: saved?.version ?? item.version,
      };
      const chosenName = field('embedPostName', saved?.name ?? item.name, {
        required: true,
        maxlength: 80,
        disabled: item.deleting,
        label: `${t('embedPostName')}: ${item.name}`,
      });
      const chosenTemplate = field('embedTemplate', saved?.templateId ?? item.templateId, {
        type: 'select',
        items: choices,
        required: true,
        disabled: item.deleting,
        label: `${t('embedTemplate')}: ${item.name}`,
      });
      const form = element('form', {
        id: `or-embed-post-${generation}-${item.id}`, class: 'or-actions or-embed-row-actions',
      });
      [chosenName, chosenTemplate].forEach((control) => {
        control.input.setAttribute('form', form.id);
        control.node.children[0].className = 'or-sr-only';
      });
      const save = button('embedSavePost', () => {}, '', { type: 'submit' });
      const reset = button('embedResetPost', () => {
        try {
          this.client.clearDraft(draftId);
          this.markDirty(draftId, false);
          renderRows();
        } catch (error) { this.error(error); }
      }, 'or-secondary');
      const retry = item.state === 'failed'
        ? button('retry', () => change(item, 'retry'), 'or-secondary') : null;
      const unsaved = p('embedPostUnsaved', 'or-muted');
      const conflict = p('embedPostConflict', 'or-error');
      form.append(save, button('embedRemovePost', () => change(item, 'delete'), 'or-danger'), reset);
      if (retry) form.append(retry);
      const row = element('tr', {}, [
        element('td', {}, [chosenName.node]),
        element('td', {}, [element(item.messageId ? 'a' : 'span', {
          ...(item.messageId ? {
            href: `https://discord.com/channels/${this.me.guildId}/${item.channelId}/${item.messageId}`,
            target: '_blank',
            rel: 'noopener noreferrer',
          } : {}),
          text: item.messageId ? t('embedViewPost') : '—',
        })]),
        element('td', {}, [chosenTemplate.node]),
        element('td', { text: `#${channels.items.find((entry) => entry.id === item.channelId)?.name || item.channelId}` }),
        element('td', {}, [
          element('p', {
            class: item.state === 'failed' ? 'or-error' : 'or-muted',
            text: t(item.deleting ? 'embedDeleting' : ({
              pending: 'embedQueued', working: 'embedWorking', synced: 'embedSynced', failed: 'embedFailed',
            }[item.state] || 'embedQueued')),
          }),
          unsaved, conflict,
          item.error ? p({
            EMBED_UNCERTAIN: 'embedRetryHelp',
            INVALID_EMBED: 'embedResolvedInvalid',
            EMBED_METADATA_FAILED: 'embedMetadataFailed',
          }[item.error] || 'embedDeliveryError', 'or-error') : null,
        ]),
        element('td', {}, [form]),
      ]);
      const update = (remember = true) => {
        const values = { name: chosenName.read(), templateId: chosenTemplate.read() };
        const changed = values.name !== original.name || values.templateId !== original.templateId;
        const stale = changed && original.version !== item.version;
        this.markDirty(draftId, changed);
        save.disabled = !changed || stale || item.deleting;
        reset.hidden = !changed;
        unsaved.hidden = !changed || stale;
        conflict.hidden = !stale;
        if (retry) retry.disabled = changed;
        if (remember) {
          try {
            if (changed) {
              this.client.draft(draftId, {
                ...values,
                version: original.version,
                originalName: original.name,
                originalTemplateId: original.templateId,
              });
            } else this.client.clearDraft(draftId);
          } catch (error) { this.error(error); }
        }
      };
      row.addEventListener('input', () => update());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (this.busy || save.disabled || !form.reportValidity()) return;
        save.disabled = true;
        let result;
        try {
          result = await change({ ...item, version: original.version }, 'edit', {
            name: chosenName.read(), templateId: chosenTemplate.read(),
          });
        } finally { if (!result) update(false); }
      });
      update(false);
      return row;
    };
    function renderRows() {
      list.replaceChildren(element('table', { class: 'or-embed-post-table' }, [
        element('caption', { class: 'or-sr-only', text: t('embedPostedMessages') }),
        element('thead', {}, [element('tr', {}, [
          'embedPostName', 'embedPostLink', 'embedTemplate', 'embedChannel', 'status', 'embedPostActions',
        ].map((key) => element('th', { scope: 'col', text: t(key) })))]),
        element('tbody', {}, loaded.length ? loaded.map(postRow) : [
          element('tr', {}, [element('td', { colspan: 6 }, [p('empty')])]),
        ]),
      ]));
    }
    async function refresh(reset = false, append = false) {
      if (refreshing) return;
      refreshing = true;
      try {
        const data = await app.client.request(`/api/embeds/posts${append && next ? `?after=${next}` : ''}`);
        if (app.generation !== generation) return;
        if (reset) loaded.splice(0);
        data.items.forEach((item) => {
          const old = loaded.find((entry) => entry.id === item.id);
          if (old) Object.assign(old, item);
          else loaded.push(item);
        });
        if (!append) {
          const firstIds = new Set(data.items.map((item) => item.id));
          const boundary = data.items.at(-1)?.id;
          for (let index = loaded.length - 1; index >= 0; index -= 1) {
            const missing = !firstIds.has(loaded[index].id);
            if (missing && (!boundary || Number(loaded[index].id) >= Number(boundary))) {
              loaded.splice(index, 1);
            }
          }
        }
        if (reset || append || next === undefined) next = data.nextCursor;
        loaded.sort((first, second) => Number(second.id) - Number(first.id));
        renderRows();
        more.replaceChildren(...(next ? [button('embedMore', () => refresh(false, true), 'or-secondary')] : []));
      } catch (error) { app.error(error); } finally { refreshing = false; }
    }
    await refresh(true);
    const timer = window.setInterval(() => {
      if (this.generation !== generation) window.clearInterval(timer);
      else if (!document.hidden && !document.querySelector('dialog[open]')
        && ![...this.dirtyForms].some((id) => id.startsWith('embed:post:'))
        && !list.contains(document.activeElement)) refresh();
    }, 5000);
    return element('div', {}, [
      card([heading('embedPost'), p('embedPostHelp'), p('embedNameHelp'), create]),
      card([
        heading('embedPostedMessages'), p('embedManagerHelp'),
        button('embedRefresh', () => refresh(true), 'or-secondary'), list, more,
      ]),
    ]);
  }

  giftForm() {
    const user = field('userId', '', { required: true, maxlength: 20 });
    const amount = numeric('amount', 1, 1);
    const form = this.actionForm('gift:send', [user, amount], 'sendGift', () => ({
      userId: user.read().trim(), amount: amount.read(),
    }), '/api/gifts');
    return card([heading('sendGift'), p('giftHelp'), p('feeUnknown'), form]);
  }

  gameForm() {
    const game = field('games', 'slots', { type: 'select', items: ['slots', 'wheel'].map((id) => ({ id, label: t(id) })) });
    const amount = numeric('amount', 1, 1);
    const action = this.actionForm('game:play', [game, amount], 'playGame', () => {
      const type = game.read();
      if (!['slots', 'wheel'].includes(type)) throw new Error(t('pvpDiscordOnly'));
      return { amount: amount.read(), choice: null };
    }, () => `/api/games/${game.read()}`, 'playConfirm');
    return card([heading('play'), p('gameHelp'), p('pvpDiscordOnly'), action]);
  }

  actionForm(id, fields, label, read, path, title = label, { prepare, onSuccess } = {}) {
    const form = element('form', { class: 'or-form' }, fields.map((item) => item.node));
    const saved = this.client.draft(id);
    if (saved?.values) {
      fields.forEach(({ input }, index) => { input.value = saved.values[index] ?? input.value; });
      this.markDirty(id, true);
    }
    const submit = button(label, () => {}, '', { type: 'submit' });
    const result = element('div', { role: 'status' });
    form.append(submit, result);
    const remember = () => {
      this.markDirty(id, true);
      try {
        this.client.draft(id, { values: fields.map(({ input }) => input.value) });
      } catch (error) { this.error(error); }
    };
    form.addEventListener('input', remember);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity() || this.busy || submit.disabled) return;
      submit.disabled = true;
      try {
        const body = read();
        if (body.userId && !/^\d{15,20}$/.test(body.userId)) throw new Error(t('invalid'));
        const prepared = prepare ? await prepare(body) : { body };
        const response = await this.mutate(id, typeof path === 'function' ? path() : path, prepared.body, {
          title,
          summary: prepared.summary,
          preview: prepared.preview || (() => [
            p('danger'),
            pairs(Object.entries(memberPresentation(body, this.memberNames)).map(([key, value]) => [
              key === 'userId' ? 'targetMember' : key,
              typeof value === 'number' ? number(value) : t(String(value)),
            ])),
          ]),
        });
        if (response) {
          result.replaceChildren(heading('result', 3), resultView(response));
          if (await this.refreshMember()) {
            this.content.querySelector('.or-metrics')?.replaceWith(this.metrics());
          }
          if (onSuccess) await onSuccess(response);
        }
      } catch (error) {
        if (!error.status || prepare) this.error(error, typeof path === 'string' ? path : undefined);
      } finally { submit.disabled = false; }
    });
    return form;
  }

  xpAdjust() {
    const user = field('userId', '', { required: true, maxlength: 20 });
    const amount = numeric('amount', 1, 1, 1000000000);
    const operation = field('operation', 'add', {
      type: 'select', items: ['add', 'remove', 'set'].map((id) => ({ id, label: t(id) })),
    });
    const reason = field('reason', '', { type: 'textarea', maxlength: 500, required: true });
    const form = this.actionForm('xp:adjust', [user, amount, operation, reason], 'adjust', () => {
      if (!integer(amount.input.value, operation.read() === 'set' ? 0 : 1, 1000000000)
        || !['add', 'remove', 'set'].includes(operation.read())) throw new Error(t('invalid'));
      return {
        userId: user.read().trim(),
        amount: amount.read(),
        operation: operation.read(),
        reason: reason.read().trim(),
      };
    }, '/api/xp/adjust');
    const updateMinimum = () => {
      amount.input.min = operation.read() === 'set' ? '0' : '1';
    };
    operation.input.addEventListener('change', updateMinimum);
    updateMinimum();
    return card([p('danger'), p('adjustHelp'), form]);
  }

  async xpAdjustPage() {
    const roles = await this.getRoles();
    const target = field('adjustmentTarget', 'individual', {
      type: 'select',
      items: [
        { id: 'individual', label: t('individualMember') },
        { id: 'role', label: t('roleMembers') },
      ],
    });
    const individual = this.xpAdjust();
    const role = this.xpRoleAdjust(roles);
    const saved = this.client.draft('xp:target');
    if (['individual', 'role'].includes(saved?.value)) target.input.value = saved.value;
    const update = () => {
      individual.hidden = target.read() !== 'individual';
      role.hidden = target.read() !== 'role';
    };
    target.input.addEventListener('change', () => {
      update();
      try { this.client.draft('xp:target', { value: target.read() }); } catch (error) { this.error(error); }
    });
    update();
    return element('div', {}, [target.node, individual, role]);
  }

  xpRoleAdjust(roles) {
    const role = roleField('adjustmentRole', '', roles);
    role.input.required = true;
    const amount = numeric('amount', 1, 1, 1000000000);
    const operation = field('operation', 'add', {
      type: 'select', items: ['add', 'remove', 'set'].map((id) => ({ id, label: t(id) })),
    });
    const reason = field('reason', '', { type: 'textarea', maxlength: 500, required: true });
    const form = this.actionForm('xp:adjustRole', [role, amount, operation, reason], 'adjust', () => {
      if (!roles.some(({ id }) => id === role.read())
        || !integer(amount.input.value, operation.read() === 'set' ? 0 : 1, 1000000000)
        || !['add', 'remove', 'set'].includes(operation.read())) throw new Error(t('invalid'));
      return {
        roleId: role.read(),
        amount: amount.read(),
        operation: operation.read(),
        reason: reason.read().trim(),
      };
    }, '/api/xp/adjust/role', 'roleAdjustment', {
      prepare: async (body) => {
        const summary = await this.client.request('/api/xp/adjust/role/preview', {
          method: 'POST', body,
        });
        return {
          body: { ...body, targetHash: summary.targetHash },
          summary: { roleName: summary.roleName, memberCount: summary.memberCount },
          preview: [
            p('roleAdjustHelp'),
            requestDetails({
              path: '/api/xp/adjust/role', body, summary,
            }),
          ],
        };
      },
    });
    const updateMinimum = () => { amount.input.min = operation.read() === 'set' ? '0' : '1'; };
    operation.input.addEventListener('change', updateMinimum);
    updateMinimum();
    return card([p('roleAdjustHelp'), form]);
  }

  guildChanged() {
    this.client.resetForGuildChange();
    this.generation += 1;
    this.roles = null;
    this.embedMetadataCache = null;
    this.memberNames = {};
    this.notice.replaceChildren();
    this.shopCategory = '';
    this.login('guildChanged');
  }

  async hostingPage() {
    const data = await this.client.request('/api/owner/hosting');
    const { generation } = this;
    const active = () => generation === this.generation;
    let working = false;
    let { job } = data;
    const jobView = element('div', { 'aria-live': 'polite' });
    const buttons = [];
    const run = async (action) => {
      if (working || this.busy) return;
      working = true;
      buttons.forEach((node) => { node.disabled = true; });
      try { await action(); } catch (error) { if (active()) this.error(error); } finally {
        working = false;
        buttons.forEach((node) => { node.disabled = false; });
      }
    };
    const actionButton = (key, action, attrs = {}) => {
      const node = button(key, () => run(action), 'or-secondary', attrs);
      node.disabled = working;
      buttons.push(node);
      return node;
    };
    const showJob = () => {
      jobView.hidden = !job;
      if (!job) { jobView.replaceChildren(); return; }
      const labels = {
        uploading: 'hostingUploading',
        validating: 'hostingValidating',
        ready: 'hostingReady',
        failed: 'hostingFailed',
        restoring: 'hostingRestoring',
      };
      const nodes = [p(labels[job.state])];
      if (job.state === 'uploading') {
        nodes.push(
          element('progress', { max: job.size, value: job.received, 'aria-label': t('hostingUploading') }),
          element('p', { text: `${storageSize(job.received)} / ${storageSize(job.size)}` }),
        );
      }
      if (job.preview) {
        nodes.push(pairs([
          ['hostingSchema', number(job.preview.schemaVersion)],
          ['hostingMembers', number(job.preview.members)],
          ['hostingTransactions', number(job.preview.transactions)],
        ]));
      }
      if (job.state === 'ready') {
        const confirmation = field('hostingConfirmation', '', { required: true, maxlength: 2 });
        const submit = button('hostingRestore', () => {}, '', { type: 'submit' });
        submit.disabled = working;
        buttons.push(submit);
        const form = element('form', { class: 'or-form' }, [p('hostingWarning'), confirmation.node, submit]);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          return run(async () => {
            if (confirmation.read() !== '복구') throw new Error(t('hostingConfirmationInvalid'));
            if (!(await confirmAction('hostingRestore', p('hostingWarning'), 'hostingRestore'))) return;
            await this.client.hostingRequest('/api/owner/hosting/restore', {
              method: 'POST', body: { id: job.id, proof: job.proof, confirmation: confirmation.read() },
            });
            this.client.resetForGuildChange();
            this.generation += 1;
            this.roles = null;
            this.memberNames = {};
            this.notice.replaceChildren();
            this.login('hostingRestoreAccepted');
          });
        });
        nodes.push(form);
      }
      if (['uploading', 'ready', 'failed'].includes(job.state)) {
        nodes.push(actionButton('hostingCancel', async () => {
          await this.client.hostingRequest('/api/owner/hosting/job', { method: 'DELETE', body: {} });
          job = null;
          showJob();
        }));
      }
      jobView.replaceChildren(card(nodes));
    };
    const waitForValidation = async (prepared) => {
      job = prepared;
      showJob();
      /* eslint-disable no-await-in-loop -- Poll requests must finish sequentially. */
      while (active() && job?.state === 'validating') {
        await new Promise((resolve) => { setTimeout(resolve, 2000); });
        if (!active()) return;
        ({ job } = await this.client.request('/api/owner/hosting/job'));
        showJob();
      }
      /* eslint-enable no-await-in-loop */
    };
    const rows = element('tbody');
    const addBackups = (items) => items.forEach((entry) => {
      rows.append(element('tr', {}, [
        element('td', {}, [
          element('time', { datetime: new Date(entry.createdAt).toISOString(), text: date(entry.createdAt) }),
          element('p', { class: 'or-muted', text: t(entry.kind === 'safety' ? 'hostingSafety' : 'hostingScheduled') }),
        ]),
        element('td', { text: storageSize(entry.sizeBytes) }),
        element('td', {}, [element('div', { class: 'or-actions' }, [
          actionButton('hostingDownload', async () => {
            const blob = await this.client.request(`/api/owner/hosting/backups/${entry.id}/download`, { download: true });
            const url = URL.createObjectURL(blob);
            try {
              const link = element('a', { href: url, download: entry.name });
              document.body.append(link);
              link.click();
              link.remove();
            } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
          }),
          actionButton('hostingPrepare', async () => {
            await waitForValidation(await this.client.hostingRequest('/api/owner/hosting/prepare', {
              method: 'POST', body: { backupId: entry.id },
            }));
          }),
        ])]),
      ]));
    });
    addBackups(data.items);
    let { nextOffset } = data;
    const more = actionButton('loadMore', async () => {
      const page = await this.client.request(`/api/owner/hosting?offset=${nextOffset}`);
      addBackups(page.items);
      nextOffset = page.nextOffset;
      more.hidden = nextOffset === null;
    }, { hidden: nextOffset === null });
    const file = element('input', {
      id: 'or-hosting-file', type: 'file', accept: '.sqlite,.db', required: true,
    });
    const upload = actionButton('hostingUpload', async () => {
      const selected = file.files?.[0];
      const prepared = await this.client.uploadDatabase(selected, {
        chunkBytes: data.chunkBytes,
        maxDatabaseBytes: data.maxDatabaseBytes,
        shouldContinue: active,
        onProgress: (progress) => { job = progress; if (active()) showJob(); },
      });
      if (active()) await waitForValidation(prepared);
    });
    showJob();
    if (job?.state === 'validating') run(() => waitForValidation(job));
    const lastLabels = {
      completed: 'hostingLastCompleted',
      failed: 'hostingLastFailed',
      starting: 'hostingLastStarting',
      queued: 'hostingRestoring',
    };
    return element('div', { class: 'or-grid or-hosting-page' }, [
      card([
        heading('hostingStorage'),
        element('strong', { class: 'or-stat', text: `${number(data.storage.usedPercent)}%` }),
        element('progress', { max: 100, value: data.storage.usedPercent, 'aria-label': t('hostingStorage') }),
        pairs([
          ['hostingUsed', storageSize(data.storage.usedBytes)],
          ['hostingFree', storageSize(data.storage.freeBytes)],
          ['hostingTotal', storageSize(data.storage.totalBytes)],
          ['hostingDatabase', storageSize(data.databaseBytes)],
        ]),
        p('hostingDiskHelp', 'or-muted'),
      ]),
      ...(data.lastRestore ? [card([
        p(lastLabels[data.lastRestore.state]), element('p', { text: date(data.lastRestore.at) }),
      ])] : []),
      jobView,
      card([
        heading('hostingUpload'), p('hostingUploadHelp'), p('hostingWarning'),
        element('label', { for: file.id, text: t('hostingFile') }), file, upload,
      ]),
      card([
        heading('hostingBackups'), p('hostingBackupHelp'), p('hostingPrivateHelp'),
        ...(data.items.length ? [element('div', { class: 'or-table-scroll' }, [
          element('table', {}, [
            element('thead', {}, [element('tr', {}, [
              element('th', { scope: 'col', text: t('hostingBackupTime') }),
              element('th', { scope: 'col', text: t('hostingBackupSize') }),
              element('th', { scope: 'col', text: t('management') }),
            ])]), rows,
          ]),
        ]), more] : [p('empty')]),
      ]),
    ]);
  }

  async botSettings() {
    const status = await this.client.request('/api/owner/bot');
    this.applyBotStatus(status);
    const state = element('strong', { class: 'or-stat' });
    const change = async (paused) => {
      try {
        const result = await this.mutate('bot:state', '/api/owner/bot', {
          paused, version: this.me.bot.version,
        }, {
          keyed: false,
          title: paused ? 'botPause' : 'botResume',
          actionLabel: paused ? 'botPause' : 'botResume',
          preview: [
            p(paused ? 'botPauseConfirm' : 'botResumeConfirm'),
            p('botOwnerException'), p('botPausePersistence'),
          ],
        });
        if (result) this.applyBotStatus(result);
      } catch (error) { this.error(error, '/api/owner/bot'); }
    };
    const pause = button('botPause', () => change(true), 'or-danger');
    const resume = button('botResume', () => change(false), 'or-secondary');
    this.botControlView = (value) => {
      let label = value.paused ? 'botPaused' : 'botRunning';
      if (value.changing) label = 'botChanging';
      state.textContent = t(label);
      pause.disabled = value.paused || value.changing;
      resume.disabled = !value.paused || value.changing;
    };
    this.botControlView(status);
    return card([
      heading('botControls'), state, p('botPauseHelp'), p('botOwnerException'),
      p('botPausePersistence'),
      element('div', { class: 'or-actions' }, [pause, resume]),
    ]);
  }

  async guildSettings() {
    const current = await this.client.request('/api/owner/guild');
    const target = field('targetGuildId', '', { required: true, maxlength: 20 });
    const draftId = 'guild:change';
    const saved = this.client.draft(draftId);
    if (saved?.guildId) {
      target.input.value = saved.guildId;
      this.markDirty(draftId, true);
    }
    const submit = button('changeGuild', () => {}, '', { type: 'submit' });
    const form = element('form', { class: 'or-form' }, [target.node, submit]);
    form.addEventListener('input', () => {
      this.markDirty(draftId, true);
      try {
        this.client.draft(draftId, { guildId: target.read() });
      } catch (error) { this.error(error); }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity() || submit.disabled || this.busy) return;
      submit.disabled = true;
      try {
        const guildId = target.read().trim();
        if (!/^\d{17,20}$/.test(guildId)) throw new Error(t('invalid'));
        const preview = await this.client.request('/api/owner/guild/preview', {
          method: 'POST', body: { guildId },
        });
        const result = await this.mutate(draftId, '/api/owner/guild', {
          guildId, version: preview.version,
        }, {
          keyed: false,
          title: 'changeGuild',
          summary: { guildName: preview.target.guildName },
          preview: [
            p('guildSwitchWarning'),
            pairs([
              ['currentGuild', `${preview.guildName} (${preview.guildId})`],
              ['targetGuild', `${preview.target.guildName} (${guildId})`],
              ['memberCount', number(preview.target.memberCount)],
              ['pendingRaffles', number(preview.pendingRaffles)],
            ]),
          ],
        });
        if (result) this.guildChanged();
      } catch (error) { this.error(error, '/api/owner/guild'); } finally {
        submit.disabled = false;
      }
    });
    return card([
      heading('changeGuild'),
      pairs([['currentGuild', current.guildName], ['guildId', current.guildId]]),
      p('guildSwitchHelp'), p('guildSwitchWarning'), form,
    ]);
  }

  async settingsPage(section) {
    const needsRoles = [
      'access', 'nickname', 'levelroles', 'forumrewards', 'quiz', 'personalroles', 'sanctions', 'games', 'raffle', 'casinoban',
    ].includes(section);
    const [response, sectionRoles, channels, deliveries, forums] = await Promise.all([
      this.client.request('/api/settings'),
      needsRoles ? this.getRoles() : [],
      ['logs', 'personalroles'].includes(section) ? this.client.request('/api/channels') : null,
      section === 'logs' ? this.client.request('/api/logs') : null,
      section === 'forumrewards' ? this.client.request('/api/forums') : null,
    ]);
    const record = response.sections?.[section];
    if (!record) {
      if (section === 'levelroles') throw new Error(t('levelrolesUpdateRequired'));
      if (section === 'activity' && Array.isArray(this.me?.permissionCatalog)
        && !this.me.permissionCatalog.includes('activity.manage')) {
        throw new Error(t('activityUpdateRequired'));
      }
      return card([p('forbidden')]);
    }
    if (section === 'games' && (record.value.slots.mode !== 'reels'
      || record.value.slots.outcomes.some((item) => !Object.hasOwn(item, 'pairMultiplierMilli')))) {
      throw new Error(t('slotUpdateRequired'));
    }
    if (section === 'activity' && !Object.hasOwn(record.value, 'excludedRoleIds')) {
      throw new Error(t('activityRoleUpdateRequired'));
    }
    if (section === 'activity' && !Object.hasOwn(record.value, 'voiceMuteReductionPercent')) {
      throw new Error(t('activityMuteUpdateRequired'));
    }
    if (section === 'activity' && !Object.hasOwn(record.value, 'levelTips')) {
      throw new Error(t('activityTipsUpdateRequired'));
    }
    const roles = section === 'activity' ? await this.getRoles() : sectionRoles;
    const personalDraft = section === 'personalroles' ? this.client.draft('setting:personalroles') : null;
    if (section === 'personalroles') {
      await this.loadMemberNames([
        ...record.value.owners, ...(personalDraft?.value?.owners || []),
      ].map((owner) => owner.userId).filter((id) => /^\d{17,20}$/.test(id)));
    }
    const quizRewards = section === 'quiz' ? this.quizRewardHistory(roles) : null;
    const view = element('div');
    if (record && (section !== 'raffle' || can(this.me, 'raffle.manage'))) {
      const builders = {
        activity: (value, baseline) => Dashboard.activityFields(value, baseline, roles),
        levelroles: (value) => Dashboard.levelRoleFields(value, roles),
        forumrewards: (value) => Dashboard.forumRewardFields(value, roles, forums.items),
        quiz: (value) => Dashboard.quizFields(value, roles, quizRewards),
        personalroles: (value, baseline) => {
          const options = {
            names: this.memberNames,
            initialOwners: baseline.owners,
          };
          return Dashboard.personalRoleFields(value, roles, channels.items, options);
        },
        sanctions: (value) => Dashboard.sanctionFields(value, roles),
        access: (value) => this.accessFields(value, roles),
        games: (value) => Dashboard.gameFields(value, roles),
        logs: (value) => Dashboard.logFields(value, channels.items),
      };
      view.append(this.settingEditor(section, record, builders[section] || ((value) => (
        this.simpleFields(section, value, roles)
      ))));
    }
    if (section === 'nickname') view.append(this.nicknameSyncPanel());
    if (section === 'levelroles') view.append(await this.levelRolesPanel());
    if (section === 'personalroles') view.append(await this.personalRoleMovesPanel(roles));
    if (section === 'forumrewards') view.append(await this.forumRewardsPanel(forums.items));
    if (section === 'logs') {
      view.append(card([
        p('logDeliveryHelp'),
        ...deliveries.items.map((item) => pairs([
          ['kind', t(logLabels[item.kind])],
          ['pendingLogs', number(item.pending)],
          ['failedLogs', number(item.failed)],
        ])),
      ]));
    }
    return view;
  }

  static logFields(value, channels) {
    if (!Array.isArray(channels)) throw new Error(t('invalidLogChannel'));
    const channelLabel = (channel) => (
      channel ? `${channel.categoryName ? `${channel.categoryName} · ` : ''}#${channel.name}`
        : t('logChannelUnavailable')
    );
    const controls = Object.entries(logLabels).map(([key, label]) => {
      const items = [
        { id: '', label: t('noLogChannel') },
        ...channels.map((channel) => ({
          id: channel.id,
          label: `${channelLabel(channel)}${channel.sendable ? '' : ` (${t('logChannelDenied')})`}`,
          disabled: !channel.sendable,
        })),
      ];
      if (value[key] && !items.some((item) => item.id === value[key])) {
        items.push({ id: value[key], label: t('logChannelUnavailable'), disabled: true });
      }
      return [key, field(key, value[key] ?? '', { type: 'select', label: t(label), items })];
    });
    return {
      nodes: [
        p('logSettingsHelp'), p('logEventsHelp'), p('logPermissionHelp'),
        ...controls.map(([, control]) => control.node),
      ],
      read: () => Object.fromEntries(
        controls.map(([key, control]) => [key, control.read() || null]),
      ),
      validate: (next) => {
        if (Object.values(next).some((id) => id !== null
          && !channels.some((channel) => channel.id === id && channel.sendable))) {
          throw new Error('invalidLogChannel');
        }
      },
      preview: (next) => [
        pairs(Object.entries(logLabels).map(([key, label]) => [
          label, next[key] ? channelLabel(channels.find((channel) => channel.id === next[key])) : t('noLogChannel'),
        ])),
        p('logDeliveryHelp'),
      ],
    };
  }

  async rolePolicyPage() {
    const record = await this.client.request('/api/owner/role-policy');
    return this.settingEditor('rolepolicy', record, (value) => (
      Dashboard.rolePolicyFields(value, record.catalog)
    ));
  }

  static rolePolicyFields(value, catalog) {
    if (!Array.isArray(catalog) || !Array.isArray(value.blockedPermissions)
      || value.blockedPermissions.some((id) => !catalog.some((item) => item.id === id))) {
      throw new Error(t('invalidRolePolicy'));
    }
    const list = element('div', { class: 'or-permission-list' });
    const count = element('p', { class: 'or-muted', role: 'status' });
    const empty = p('noPermissionMatches', 'or-muted');
    empty.hidden = true;
    const controls = catalog.map((permission) => {
      const control = field(permission.id, value.blockedPermissions.includes(permission.id), {
        type: 'checkbox', label: permission.label,
      });
      control.node.classList.add('or-permission-row');
      if (permission.defaultBlocked) control.node.append(badge('defaultBlocked'));
      list.append(control.node);
      return { permission, control };
    });
    const read = () => {
      const selected = controls.filter(({ control }) => control.read())
        .map(({ permission }) => permission.id);
      return {
        blockedPermissions: [
          ...value.blockedPermissions.filter((id) => selected.includes(id)),
          ...selected.filter((id) => !value.blockedPermissions.includes(id)),
        ],
      };
    };
    const update = () => {
      count.textContent = `${t('blockedPermissionCount')} · ${number(read().blockedPermissions.length)}/${number(catalog.length)}`;
    };
    controls.forEach(({ control }) => control.input.addEventListener('input', update));
    const search = element('input', {
      type: 'search',
      placeholder: t('permissionSearch'),
      'aria-label': t('permissionSearch'),
      oninput: (event) => {
        event.stopPropagation();
        const query = search.value.trim().toLocaleLowerCase();
        controls.forEach(({ permission, control }) => {
          control.node.hidden = !permission.label.toLocaleLowerCase().includes(query);
        });
        empty.hidden = controls.some(({ control }) => !control.node.hidden);
      },
      onchange: (event) => event.stopPropagation(),
      onkeydown: (event) => {
        if (event.key === 'Enter') event.preventDefault();
      },
    });
    const reset = button('resetBlockedPermissions', () => {
      controls.forEach(({ permission, control }) => {
        control.input.checked = permission.defaultBlocked;
      });
      update();
      list.dispatchEvent(new Event('input', { bubbles: true }));
    }, 'or-secondary');
    update();
    return {
      draftLayout: `role-permissions:${catalog.map(({ id }) => id).join(',')}`,
      nodes: [p('rolePolicyHelp'), p('rolePolicyWarning', 'or-muted'), count, search, list, empty, reset],
      read,
      preview: (next) => [
        p('rolePolicyWarning'),
        next.blockedPermissions.length
          ? element('ul', {}, next.blockedPermissions.map((id) => (
            element('li', { text: catalog.find((permission) => permission.id === id).label })
          ))) : p('noBlockedPermissions'),
      ],
    };
  }

  settingEditor(section, record, build, {
    id = `setting:${section}`, path = `/api/settings/${section}`, method = 'PUT', product = false,
  } = {}) {
    const editableValue = (value) => {
      const next = clone(value);
      if (section === 'personalroles') {
        next.shop ??= clone(PERSONAL_ROLE_SHOP_DEFAULTS);
        ['quotaMaxRecipients', 'channelMinRecipients', 'creationCostXp', 'creationEnabled'].forEach((key) => {
          if (!Object.hasOwn(next.shop, key)) {
            next.shop[key] = record.value.shop?.[key] ?? PERSONAL_ROLE_SHOP_DEFAULTS[key];
          }
        });
        next.owners = next.owners.map((owner) => Object.fromEntries(
          Object.entries({
            ...PERSONAL_ROLE_OWNER_DEFAULTS,
            dedicatedChannelId: record.value.owners.find(
              (row) => row.userId === owner.userId,
            )?.dedicatedChannelId ?? null,
            welcomeMessage: record.value.owners.find((row) => row.userId === owner.userId)?.welcomeMessage ?? '',
            ...owner,
          })
            .filter(([key]) => key !== 'displayName'),
        ));
      }
      return next;
    };
    const saved = this.client.draft(id);
    let version = saved?.version ?? record.version;
    let baselineVersion = record.version;
    let initial = editableValue(record.value);
    let current = editableValue(saved?.value || initial);
    if (section === 'games' && !Object.hasOwn(current, 'rps') && initial.rps) {
      current.rps = clone(initial.rps);
    }
    const legacyPersonalRow = /^personalroles-v2:(\d+)$/.exec(saved?.layout);
    if (section === 'personalroles' && legacyPersonalRow
      && saved.rawValues?.length === 6 && saved.rawValues[5] === ''
      && current.owners?.[Number(legacyPersonalRow[1])]) {
      current.owners[Number(legacyPersonalRow[1])].maxRecipients = null;
    }
    if (section === 'activity' && !Object.hasOwn(current, 'excludedRoleIds')) {
      current.excludedRoleIds = clone(initial.excludedRoleIds);
    }
    if (section === 'activity' && !Object.hasOwn(current, 'voiceMuteReductionPercent')) {
      current.voiceMuteReductionPercent = initial.voiceMuteReductionPercent;
    }
    if (section === 'activity' && !Object.hasOwn(current, 'levelTips')) {
      current.levelTips = clone(initial.levelTips);
    }
    if (section === 'sanctions') {
      if (!Object.hasOwn(initial, 'verbalCheckRoles')) initial.verbalCheckRoles = [];
      if (!Object.hasOwn(current, 'verbalCheckRoles')) {
        current.verbalCheckRoles = clone(initial.verbalCheckRoles);
      }
      if (!Object.hasOwn(initial.commandRoles, 'timeout')) initial.commandRoles.timeout = [];
      if (!Object.hasOwn(current.commandRoles, 'timeout')) {
        current.commandRoles.timeout = clone(initial.commandRoles.timeout);
      }
    }
    if (section === 'quiz') {
      initial.ending ??= { content: t('quizEndingDefault') };
      if (!Object.hasOwn(initial, 'showEndingForCompleted')) initial.showEndingForCompleted = false;
      if (!Object.hasOwn(current, 'ending')) current.ending = clone(initial.ending);
      if (!Object.hasOwn(current, 'showEndingForCompleted')) {
        current.showEndingForCompleted = initial.showEndingForCompleted;
      }
    }
    const legacySlotDraft = section === 'games' && saved?.value?.slots
      && (current.slots.mode !== 'reels'
        || current.slots.outcomes.some((item) => !Object.hasOwn(item, 'pairMultiplierMilli')));
    if (legacySlotDraft) {
      current.slots = clone(initial.slots);
    }
    const legacyPvpDrafts = section === 'games' ? ['oddEven', 'dice'].filter((kind) => (
      saved?.value?.[kind] && initial[kind]?.mode === 'pvp'
      && ['basic', 'advanced'].includes(current[kind].mode)
    )) : [];
    legacyPvpDrafts.forEach((kind) => { current[kind] = clone(initial[kind]); });
    const body = element('div');
    const state = element('p', { class: 'or-muted', role: 'status' });
    const validation = element('p', { class: 'or-validation', role: 'status' });
    const latestArea = element('div');
    const form = element('form', { class: 'or-form' });
    const save = button('save', () => {}, '', { type: 'submit', disabled: true });
    let editor;
    let valid = false;
    let restored = false;
    let hasEdits = !!saved;
    const refresh = (persist = true) => {
      try {
        current = editor.read();
        editor.validate?.(current);
        valid = form.checkValidity();
        validation.textContent = t(valid ? 'valid' : 'invalid');
        validation.classList.remove('or-error');
      } catch (error) {
        valid = false;
        let key = section === 'games' ? 'invalidGame' : 'invalid';
        if (error.message === 'sanctionInvalid') key = error.message;
        if (['invalid', 'invalidLevelRoles', 'invalidActivity', 'invalidProduct', 'invalidGame', 'invalidPvpGame', 'pvpUpdateRequired', 'gamePrecision', 'gameProbabilities', 'missingRoleHelp', 'categoryInvalid', 'categoryNotEmpty', 'invalidLogChannel', 'invalidForumRewards', 'quizInvalid', 'personalRoleInvalid']
          .includes(error.message)) key = error.message;
        validation.textContent = `${error.gameKind ? `${t(error.gameKind)}: ` : ''}${t(key)}`;
        if (section === 'personalroles' && error.message === 'personalRoleInvalid') {
          validation.textContent = error.validationMessage || t(key);
        }
        validation.classList.add('or-error');
      }
      const changed = canonical(current) !== canonical(initial) || (!valid && hasEdits)
        || Boolean(editor.changed?.());
      this.markDirty(id, changed);
      state.textContent = t(changed ? 'dirty' : 'unchanged');
      save.disabled = !changed || !valid || this.busy;
      if (persist) {
        try {
          this.client.draft(id, {
            version, value: current, rawValues: formValues(body), layout: editor.draftLayout,
          });
        } catch (error) {
          save.disabled = true;
          this.error(error);
        }
      }
    };
    const rebuild = () => {
      editor = build(clone(current), clone(initial));
      body.replaceChildren(...editor.nodes);
      if (!restored && saved?.rawValues) {
        if (!editor.draftLayout || saved.layout === editor.draftLayout) {
          restoreValues(body, saved.rawValues);
        } else if (section === 'personalroles'
          && saved.layout?.replace('personalroles-v5:', 'personalroles-v6:') === editor.draftLayout) {
          const added = new Set(['personalRoleCreationCost', 'personalRoleCreationEnabled']);
          const defaults = formValues(body);
          let index = 0;
          restoreValues(body, formInputs(body).map((control, position) => {
            if (added.has(control.name)) return defaults[position];
            const value = saved.rawValues[index];
            index += 1;
            return value;
          }));
        }
        editor.update?.();
        restored = true;
      }
      refresh(false);
    };
    rebuild();
    const discard = button('discard', async () => {
      if (!(await confirmAction('discard', p('dirty')))) return;
      this.client.clearDraft(id);
      version = baselineVersion;
      current = clone(initial);
      restored = true;
      hasEdits = false;
      rebuild();
    }, 'or-secondary');
    form.append(body, validation, state, element('div', { class: 'or-actions' }, [save, discard]), latestArea);
    form.addEventListener('input', () => { restored = true; hasEdits = true; refresh(); });
    form.addEventListener('change', () => { restored = true; hasEdits = true; refresh(); });
    if (product) {
      form.addEventListener('productorderchange', ({ detail }) => {
        if (version !== detail.previousVersion) return;
        const sort = form.querySelector('[name="sortOrder"]');
        if (sort.value === String(initial.sortOrder)) sort.value = String(detail.sortOrder);
        initial.sortOrder = detail.sortOrder;
        const category = form.querySelector('[name="categoryId"]');
        if (category.value === initial.categoryId) category.value = detail.categoryId;
        initial.categoryId = detail.categoryId;
        version = detail.version;
        baselineVersion = detail.version;
        refresh();
      });
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      refresh();
      if (!valid || !form.reportValidity() || this.busy || save.disabled) return;
      save.disabled = true;
      try {
        const request = product ? { product: current, version }
          : { version, patch: current, ...editor.request?.() };
        const result = await this.mutate(id, path, request, {
          method,
          keyed: product,
          title: ['access', 'lifecycle', 'rolepolicy', 'activity', 'levelroles', 'forumrewards', 'sanctions'].includes(section) ? 'danger' : 'save',
          preview: editor.preview ? editor.preview(current) : [
            p(section === 'access' ? 'accessHelp' : 'danger'), details(current),
          ],
        });
        if (result) {
          this.client.clearDraft(id);
          if (section === 'activity') await this.loadMember();
          this.success('saved');
          await this.render();
        }
      } catch (error) {
        if (error.status === 409) {
          const compare = button('reloadLatest', async () => {
            compare.disabled = true;
            try {
              const latestPath = product
                ? `/api/shop?manage=true&productId=${encodeURIComponent(record.value.id)}`
                : '/api/settings';
              const latestResponse = await this.client.request(latestPath);
              const items = latestResponse.items || [];
              const latest = product
                ? items.find(({ id: productId }) => productId === record.value.id)
                : latestResponse.sections?.[section];
              if (!latest) throw new Error(t('error'));
              const latestValue = product ? latest : latest.value;
              latestArea.replaceChildren(
                heading('latest', 3),
                ...(['logs', 'activity'].includes(section)
                  ? build(clone(latestValue), clone(latestValue)).preview(latestValue)
                  : [details(latestValue)]),
                p('rebaseHelp'),
                element('div', { class: 'or-actions' }, [
                  button('useLatest', async () => {
                    if (!(await confirmAction('useLatest', p('dirty')))) return;
                    this.client.forget(id);
                    version = latest.version;
                    baselineVersion = latest.version;
                    initial = editableValue(latestValue);
                    current = editableValue(latestValue);
                    hasEdits = false;
                    this.client.clearDraft(id);
                    rebuild();
                    latestArea.replaceChildren();
                    this.renderPending();
                  }, 'or-secondary'),
                  button('rebase', async () => {
                    if (!(await confirmAction('rebase', [
                      p('rebaseHelp'),
                      ...(section === 'personalroles' ? editor.preview(current) : [details(current)]),
                    ]))) return;
                    this.client.forget(id);
                    version = latest.version;
                    baselineVersion = latest.version;
                    initial = editableValue(latestValue);
                    refresh();
                    latestArea.replaceChildren();
                    this.renderPending();
                  }),
                ]),
              );
            } catch (latestError) { this.error(latestError); } finally { compare.disabled = false; }
          }, 'or-secondary');
          latestArea.replaceChildren(p('stale'), compare);
        }
      } finally {
        if (form.isConnected) refresh(false);
      }
    });
    if (saved && canonical(section === 'personalroles' ? current : saved.value) !== canonical(initial)) {
      let message = legacySlotDraft ? 'slotDraftUpdated' : 'restoreDraft';
      if (section === 'personalroles') message = 'personalRoleDraftRestored';
      if (legacyPvpDrafts.length) message = 'pvpDraftUpdated';
      this.success(message);
      this.markDirty(id, true);
    }
    return card([form]);
  }

  static personalRoleFields(value, roles, channels, {
    names = {}, initialOwners = value.owners,
  } = {}) {
    const cost = numeric('personalRoleCost', value.promotionCostXp, 1, 1000000000);
    const shopValue = {
      creationCostXp: PERSONAL_ROLE_SHOP_DEFAULTS.creationCostXp,
      creationEnabled: PERSONAL_ROLE_SHOP_DEFAULTS.creationEnabled,
      ...(value.shop ?? PERSONAL_ROLE_SHOP_DEFAULTS),
    };
    const creationCost = numeric('personalRoleCreationCost', shopValue.creationCostXp, 1, 1000000000);
    const creationEnabled = toggle('personalRoleCreationEnabled', shopValue.creationEnabled);
    const quotaCost = numeric('personalRoleQuotaCost', shopValue.quotaCostXp, 1, 1000000000);
    const channelCost = numeric('personalRoleChannelCost', shopValue.channelCostXp, 1, 1000000000);
    const quotaMaximum = numeric(
      'personalRoleQuotaMaximum',
      Object.hasOwn(shopValue, 'quotaMaxRecipients')
        ? shopValue.quotaMaxRecipients : PERSONAL_ROLE_SHOP_DEFAULTS.quotaMaxRecipients,
      1,
      1000,
    );
    quotaMaximum.node.classList.add('or-personal-shop-limit');
    const channelMinimum = numeric(
      'personalRoleChannelMinimum',
      Object.hasOwn(shopValue, 'channelMinRecipients')
        ? shopValue.channelMinRecipients : PERSONAL_ROLE_SHOP_DEFAULTS.channelMinRecipients,
      1,
      1000,
    );
    channelMinimum.node.classList.add('or-personal-shop-limit');
    const promotionEnabled = toggle('personalRolePromotionEnabled', shopValue.promotionEnabled);
    const quotaEnabled = toggle('personalRoleQuotaEnabled', shopValue.quotaEnabled);
    const channelEnabled = toggle('personalRoleChannelEnabled', shopValue.channelEnabled);
    const channelItems = channels.map((channel) => ({
      id: channel.id,
      name: `#${channel.name}`,
      disabled: !channel.sendable && !value.channelIds.includes(channel.id),
    }));
    value.channelIds.filter((id) => !channels.some((channel) => channel.id === id))
      .forEach((id) => channelItems.push({ id, name: t('personalRoleChannelUnavailable') }));
    const allowed = roleField('personalRoleChannels', value.channelIds, channelItems, {
      multiple: true,
      searchKey: 'channelSearch',
      noMatchesKey: 'noChannelMatches',
      emptyKey: 'allChannels',
      countKey: 'channelCount',
    });
    const sorted = [...roles].sort((a, b) => b.position - a.position
      || (a.id.length - b.id.length) || a.id.localeCompare(b.id));
    const upper = sorted.findIndex((role) => role.id === '1575755637856403456');
    const lower = sorted.findIndex((role) => role.id === '1559964813814272020');
    const shared = upper >= 0 && lower > upper ? sorted.slice(upper + 1, lower) : [];
    const selectable = roles.map((role) => ({
      ...role,
      dangerous: role.dangerous || role.productRegistered
        || ['1522533166554943628', '1575755637856403456', '1559964813814272020'].includes(role.id),
    }));
    const sharedIds = new Set([
      ...shared.map((role) => role.id), ...value.owners.map((owner) => owner.sharedRoleId),
    ]);
    const personalRoles = selectable.filter((role) => !sharedIds.has(role.id));
    const priorRoles = new Map(initialOwners.map((owner) => [owner.userId, owner.personalRoleId]));
    const savedOwners = new Map(initialOwners.map((owner) => [
      owner.userId, { ...PERSONAL_ROLE_OWNER_DEFAULTS, ...owner },
    ]));
    const list = element('div', { class: 'or-table-scroll' });
    const editorArea = element('div');
    let rows = value.owners.map((owner) => ({ ...PERSONAL_ROLE_OWNER_DEFAULTS, ...clone(owner) }));
    let active;
    const ownerName = (owner) => names[owner.userId] || t('personalRoleNamePending');
    const roleName = (id) => (
      id ? roles.find((role) => role.id === id)?.name || t('roleUnavailable') : '—'
    );
    const notify = () => list.dispatchEvent(new Event('input', { bubbles: true }));
    const readOwner = () => ({
      userId: active.user.input.value.trim(),
      personalRoleId: active.personal.read(),
      sharedRoleId: active.share.read() || null,
      maxRecipients: active.maximum.input.value.trim() ? active.maximum.read() : null,
      hasDedicatedChannel: active.dedicated.read(),
      dedicatedChannelId: active.welcomeChannel.read() || null,
      welcomeMessage: active.welcomeMessage.input.value.trim(),
    });
    const read = () => ({
      promotionCostXp: cost.read(),
      shop: {
        creationCostXp: creationCost.read(),
        creationEnabled: creationEnabled.read(),
        quotaCostXp: quotaCost.read(),
        channelCostXp: channelCost.read(),
        quotaMaxRecipients: quotaMaximum.read(),
        channelMinRecipients: channelMinimum.read(),
        promotionEnabled: promotionEnabled.read(),
        quotaEnabled: quotaEnabled.read(),
        channelEnabled: channelEnabled.read(),
      },
      channelIds: allowed.read(),
      owners: rows.map((owner, index) => (active?.index === index ? readOwner() : clone(owner))),
    });
    const validate = (next) => {
      const labels = {
        userId: 'personalRoleOwner',
        personalRoleId: 'personalRolePersonal',
        sharedRoleId: 'personalRoleShared',
        maxRecipients: 'personalRoleMaximum',
        dedicatedChannelId: 'personalRoleWelcomeChannel',
        welcomeMessage: 'personalRoleWelcomeMessage',
        promotionCostXp: 'personalRoleCost',
        quotaCostXp: 'personalRoleQuotaCost',
        channelCostXp: 'personalRoleChannelCost',
        creationCostXp: 'personalRoleCreationCost',
        quotaMaxRecipients: 'personalRoleQuotaMaximum',
        channelMinRecipients: 'personalRoleChannelMinimum',
        shop: 'personalRoleShop',
        channelIds: 'personalRoleChannels',
        owners: 'personalRoleOwners',
      };
      const registration = (index) => {
        const name = names[next.owners?.[index]?.userId];
        return `${t('personalRoleRegistration')} ${number(index + 1)}${name ? ` (${name})` : ''}`;
      };
      const invalid = (issue) => {
        const context = [
          issue.ownerIndex === undefined ? null : registration(issue.ownerIndex),
          labels[issue.field] ? t(labels[issue.field]) : null,
        ].filter(Boolean).join(' · ');
        const reason = t(issue.key)
          .replace('{other}', () => registration(issue.otherOwnerIndex))
          .replace('{field}', () => t(labels[issue.otherField]))
          .replace('{role}', () => roleName(issue.roleId))
          .replace('{channel}', () => channels.find((channel) => channel.id === issue.channelId)?.name
            || `${t('personalRoleChannelUnavailable')} (${issue.channelId})`);
        throw Object.assign(new Error('personalRoleInvalid'), {
          validationMessage: `${context ? `${context}: ` : ''}${reason}`,
        });
      };
      const issue = personalRoleSettingsIssue(next);
      if (issue) invalid(issue);
      const unavailable = next.channelIds.find((id) => (
        !channels.some((channel) => channel.id === id && channel.sendable)
      ));
      if (unavailable) {
        invalid({ key: 'personalRoleChannelInvalid', field: 'channelIds', channelId: unavailable });
      }
      next.owners.forEach((owner, index) => {
        if (owner.dedicatedChannelId
          && !channels.some(
            (channel) => channel.id === owner.dedicatedChannelId && channel.sendable,
          )) {
          invalid({
            key: 'personalRoleChannelInvalid',
            field: 'dedicatedChannelId',
            channelId: owner.dedicatedChannelId,
            ownerIndex: index,
          });
        }
        ['personalRoleId', 'sharedRoleId'].forEach((roleFieldName) => {
          const id = owner[roleFieldName];
          if (!id) return;
          const role = roles.find((item) => item.id === id);
          const failRole = (key) => invalid({
            key, field: roleFieldName, ownerIndex: index, roleId: id,
          });
          if (!role) failRole('personalRoleMissingRole');
          if (role.productRegistered) failRole('personalRoleProductConflict');
          if (role.managed) failRole('personalRoleManagedRole');
          if (role.manageable === false) failRole('personalRoleUnmanageableRole');
          if (role.dangerous) failRole('personalRoleUnsafeRole');
          if (!safeRole(role)) failRole('personalRoleProtectedRole');
          if (roleFieldName === 'personalRoleId' && sharedIds.has(id)
            && priorRoles.get(owner.userId) !== id) failRole('personalRolePersonalInSharedRange');
          if (roleFieldName === 'sharedRoleId' && !shared.some((item) => item.id === id)) {
            failRole('personalRoleSharedRange');
          }
        });
      });
    };
    const add = button('personalRoleAdd', () => {
      rows.push({
        userId: '',
        personalRoleId: '',
        sharedRoleId: null,
        maxRecipients: 0,
        hasDedicatedChannel: false,
        dedicatedChannelId: null,
        welcomeMessage: '',
      });
      open(rows.length - 1, true);
      notify();
    }, 'or-secondary');
    function paint() {
      add.disabled = !!active || rows.length >= 100;
      list.replaceChildren(rows.length ? element('table', {}, [
        element('thead', {}, [element('tr', {}, [
          'personalRoleOwnerName', 'personalRolePersonal', 'personalRoleShared',
          'personalRoleMaximum', 'personalRoleDedicatedChannel', 'personalRoleSaveStatus', 'personalRoleEdit',
        ].map((key) => element('th', { scope: 'col', text: t(key) })))]),
        element('tbody', {}, rows.map((owner, index) => {
          let status = canonical(owner) === canonical(savedOwners.get(owner.userId))
            ? 'personalRoleSaved' : 'personalRoleUnsaved';
          if (active?.index === index) status = 'personalRoleEditing';
          return element('tr', {}, [
            element('td', { text: ownerName(owner) }),
            element('td', { text: roleName(owner.personalRoleId) }),
            element('td', { text: roleName(owner.sharedRoleId) }),
            element('td', { text: owner.maxRecipients === null ? '—' : number(owner.maxRecipients) }),
            element('td', { text: t(owner.hasDedicatedChannel ? 'personalRoleChannelOwned' : 'personalRoleChannelNotOwned') }),
            element('td', { text: t(status) }),
            element('td', {}, [button('personalRoleEdit', () => open(index), 'or-secondary', { disabled: !!active })]),
          ]);
        })),
      ]) : p('personalRoleNoOwners'));
    }
    function close() {
      active = null;
      editorArea.replaceChildren();
      paint();
      notify();
    }
    function open(index, isNew = false) {
      const owner = rows[index];
      const used = new Set(rows.filter((item, rowIndex) => rowIndex !== index)
        .flatMap((item) => [item.personalRoleId, item.sharedRoleId]).filter(Boolean));
      const choices = (items) => items.map((role) => ({
        ...role,
        name: used.has(role.id) ? `${role.name} · ${t('personalRoleInUse')}` : role.name,
        disabled: used.has(role.id),
      }));
      const user = field('personalRoleOwner', owner.userId, {
        required: true, pattern: '\\d{17,20}', maxlength: 20,
      });
      const personal = roleField('personalRolePersonal', owner.personalRoleId, choices(personalRoles), {
        restricted: true, searchable: true,
      });
      const share = roleField('personalRoleShared', owner.sharedRoleId || '', choices(selectable.filter(
        (role) => shared.some((item) => item.id === role.id),
      )), { restricted: true, searchable: true });
      const maximum = numeric('personalRoleMaximum', owner.maxRecipients, 0, 1000);
      const dedicated = toggle('personalRoleDedicatedChannel', owner.hasDedicatedChannel);
      const welcomeChannels = channels.map((channel) => ({
        id: channel.id,
        name: `#${channel.name}`,
        disabled: !channel.sendable && channel.id !== owner.dedicatedChannelId,
      }));
      if (owner.dedicatedChannelId && !channels.some((channel) => channel.id === owner.dedicatedChannelId)) welcomeChannels.push({ id: owner.dedicatedChannelId, name: t('personalRoleChannelUnavailable') });
      const welcomeChannel = field('personalRoleWelcomeChannel', owner.dedicatedChannelId || '', {
        type: 'select',
        items: [
          { id: '', label: t('personalRoleNoWelcomeChannel') },
          ...welcomeChannels.map((item) => ({
            id: item.id, label: item.name, disabled: item.disabled,
          })),
        ],
      });
      const welcomeMessage = field('personalRoleWelcomeMessage', owner.welcomeMessage, {
        type: 'textarea', maxlength: 2000, rows: 3,
      });
      welcomeMessage.input.placeholder = t('personalRoleWelcomePlaceholder');
      const node = element('fieldset', { class: 'or-level-role' }, [
        element('legend', { text: t('personalRoleRegistration') }),
        user.node, personal.node, share.node, maximum.node, dedicated.node,
        welcomeChannel.node, welcomeMessage.node, p('personalRoleWelcomeHelp', 'or-muted'),
      ]);
      active = {
        index, user, personal, share, maximum, dedicated, welcomeChannel, welcomeMessage,
      };
      const error = element('p', { class: 'or-validation or-error', role: 'status' });
      node.addEventListener('input', () => { error.textContent = ''; });
      node.addEventListener('change', () => { error.textContent = ''; });
      node.append(error, element('div', { class: 'or-actions' }, [
        button('personalRoleFinish', () => {
          const next = read();
          try { validate(next); } catch (validationError) {
            if (validationError.message !== 'personalRoleInvalid') throw validationError;
            error.textContent = validationError.validationMessage;
            return;
          }
          rows = next.owners;
          close();
        }, 'or-secondary'),
        button('cancel', () => {
          if (isNew) rows.splice(index, 1);
          close();
        }, 'or-secondary'),
        button('personalRoleDelete', () => {
          rows.splice(index, 1);
          close();
        }, 'or-secondary'),
      ]));
      editorArea.replaceChildren(node);
      paint();
    }
    paint();
    return {
      nodes: [
        p('personalRoleHelp'), heading('personalRoleShop', 3),
        quotaMaximum.node, p('personalRoleQuotaMaximumHelp', 'or-muted'),
        element('div', { class: 'or-personal-shop-row' }, [cost.node, promotionEnabled.node]),
        p('personalRolePromotionHelp', 'or-muted'),
        element('div', { class: 'or-personal-shop-row' }, [quotaCost.node, quotaEnabled.node]),
        element('div', { class: 'or-personal-shop-row' }, [channelCost.node, channelEnabled.node]),
        element('div', { class: 'or-personal-shop-row' }, [creationCost.node, creationEnabled.node]),
        p('personalRoleCreationHelp', 'or-muted'),
        channelMinimum.node, p('personalRoleChannelMinimumHelp', 'or-muted'),
        p('personalRoleShopHelp', 'or-muted'),
        allowed.node, p('personalRoleChannelsHelp', 'or-muted'),
        p('personalRoleQuotaHelp', 'or-muted'), heading('personalRoleOwners', 3),
        p('personalRoleTableHelp', 'or-muted'), list, add, editorArea,
      ],
      get draftLayout() { return `personalroles-v6:${active?.index ?? 'list'}`; },
      read,
      validate,
      preview: (next) => [
        p('personalRoleConfirm'),
        pairs([
          ['personalRoleCost', xpNumber(next.promotionCostXp)],
          ['personalRoleQuotaCost', xpNumber(next.shop.quotaCostXp)],
          ['personalRoleChannelCost', xpNumber(next.shop.channelCostXp)],
          ['personalRoleCreationCost', xpNumber(next.shop.creationCostXp)],
          ['personalRoleCreationEnabled', t(next.shop.creationEnabled ? 'enabled' : 'disabled')],
          ['personalRoleQuotaMaximum', number(next.shop.quotaMaxRecipients)],
          ['personalRoleChannelMinimum', number(next.shop.channelMinRecipients)],
          ['personalRolePromotionEnabled', t(next.shop.promotionEnabled ? 'enabled' : 'disabled')],
          ['personalRoleQuotaEnabled', t(next.shop.quotaEnabled ? 'enabled' : 'disabled')],
          ['personalRoleChannelEnabled', t(next.shop.channelEnabled ? 'enabled' : 'disabled')],
        ]),
        ...next.owners.flatMap((owner) => [element('p', {
          text: `${ownerName(owner)} · ${roleName(owner.personalRoleId)} · ${roleName(owner.sharedRoleId)} · ${number(owner.maxRecipients)} · ${t(owner.hasDedicatedChannel ? 'personalRoleChannelOwned' : 'personalRoleChannelNotOwned')}`,
        }), pairs([
          ['personalRoleWelcomeChannel', channels.find((channel) => channel.id === owner.dedicatedChannelId)?.name || t('personalRoleNoWelcomeChannel')],
          ['personalRoleWelcomeMessage', owner.welcomeMessage || t('personalRoleWelcomeOff')],
        ])]),
      ],
    };
  }

  async personalRoleMovesPanel(roles = []) {
    const path = '/api/personalroles/moves';
    const list = element('div');
    const load = async () => {
      const data = await this.client.request(path);
      if (!Array.isArray(data.items)) throw new Error(t('invalid'));
      list.replaceChildren(...(data.items.length ? data.items.map((move) => {
        const recoveryRole = move.product === 'creation' && !move.roleId
          ? roleField('personalRoleRecoveryRole', '', roles.filter((role) => role.name === move.roleName))
          : null;
        return card([
          element('p', { text: `${move.userId} · ${move.roleName || move.roleId || t('roleUnavailable')} · ${xpNumber(move.amountXp)}` }),
          ...(move.product === 'creation' ? [
            p('personalRoleCreationRecoveryHelp', 'or-muted'),
            ...(recoveryRole ? [recoveryRole.node] : []),
          ] : []),
          ...[['complete', 'personalRoleComplete'], ['refund', 'personalRoleRefund']].map(([resolution, label]) => (
            button(label, async (event) => {
              const control = event.currentTarget;
              control.disabled = true;
              try {
                const result = await this.mutate(
                  `personalroles:review:${move.requestId}`,
                  '/api/personalroles/review',
                  {
                    requestId: move.requestId,
                    resolution,
                    ...(resolution === 'complete' && recoveryRole?.read()
                      ? { roleId: recoveryRole.read() } : {}),
                  },
                  {
                    title: label, preview: p('personalRoleReviewConfirm'), keyed: false,
                  },
                );
                if (result) await load();
              } catch (error) { this.error(error, path); } finally { control.disabled = false; }
            }, 'or-secondary')
          )),
        ]);
      }) : [p('personalRoleNoPending', 'or-muted')]));
    };
    await load();
    return card([heading('personalRolePending'), p('personalRolePendingHelp'), list]);
  }

  static levelRoleFields(value, roles) {
    const selectableRoles = roles.map((role) => ({
      ...role, dangerous: role.dangerous || role.productRegistered,
    }));
    const enabled = toggle('enabled', value.enabled);
    const list = element('div');
    const rows = [];
    const notify = () => list.dispatchEvent(new Event('input', { bubbles: true }));
    const add = button('addLevelRole', () => {
      if (rows.length >= 100) return;
      append({ roleId: '', fromLevel: 0, removeLevel: null });
      notify();
    }, 'or-secondary');
    function append(rule) {
      const role = roleField('levelRole', rule.roleId, selectableRoles, { restricted: true, searchable: true });
      const from = numeric('fromLevel', rule.fromLevel);
      const remove = field('removeLevel', rule.removeLevel, {
        type: 'number', min: 1, max: Number.MAX_SAFE_INTEGER, step: 1,
      });
      const node = element('fieldset', { class: 'or-level-role' }, [
        element('legend', { text: t('levelRoleRule') }), role.node, from.node, remove.node,
      ]);
      const row = {
        node, role, from, remove,
      };
      node.append(button('removeLevelRole', () => {
        rows.splice(rows.indexOf(row), 1);
        node.remove();
        add.disabled = rows.length >= 100;
        notify();
      }, 'or-secondary'));
      rows.push(row);
      list.append(node);
      add.disabled = rows.length >= 100;
    }
    value.rules.forEach(append);
    return {
      nodes: [p('levelrolesHelp'), enabled.node, list, add],
      draftLayout: 'level-role-ranges-v1',
      read: () => ({
        enabled: enabled.read(),
        rules: rows.map((row) => ({
          roleId: row.role.read(),
          fromLevel: row.from.read(),
          removeLevel: row.remove.input.value.trim() === '' ? null : row.remove.read(),
        })),
      }),
      validate: (next) => {
        if (!validLevelRoleSettings(next) || rows.some((row) => (
          !integer(row.from.input.value)
          || (row.remove.input.value.trim() !== '' && !integer(row.remove.input.value, 1))
          || !row.from.input.checkValidity() || !row.remove.input.checkValidity()
          || (next.enabled && !safeRole(selectableRoles.find(({ id }) => id === row.role.read())))
        ))) throw new Error('invalidLevelRoles');
      },
      preview: (next) => [
        p('levelrolesConfirm'),
        pairs([['enabled', t(next.enabled ? 'enabled' : 'disabled')]]),
        ...next.rules.map((rule) => element('p', {
          text: `${roles.find(({ id }) => id === rule.roleId)?.name || t('roleUnavailable')}: ${number(rule.fromLevel)}${t('levelUnit')} → ${rule.removeLevel === null ? t('levelRoleNoRemoval') : `${number(rule.removeLevel)}${t('levelUnit')} ${t('levelRoleRemoval')}`}`,
        })),
      ],
    };
  }

  quizRewardHistory(roles) {
    const app = this;
    const { generation } = this;
    const path = '/api/quiz/rewards';
    const columns = ['id', 'createdAt', 'quizRewardKind', 'quizRewardMember', 'quizRewardAttempts', 'amountXp', 'quizRewardHistoryRoles', 'santaReplayTitle'];
    const controls = {
      kind: field('quizRewardKind', '', {
        type: 'select',
        items: [{ id: '', label: t('auditAll') }, { id: 'quiz', label: t('quiz') }, { id: 'santa', label: t('quizRewardSanta') }],
      }),
      q: field('quizRewardSearch', '', { maxlength: 200 }),
      from: field('auditFrom', '', { type: 'datetime-local', step: 1 }),
      to: field('auditTo', '', { type: 'datetime-local', step: 1 }),
      rewarded: field('quizRewardGranted', '', {
        type: 'select',
        items: [{ id: '', label: t('auditAll') }, { id: 'yes', label: t('quizRewardGrantedYes') }, { id: 'no', label: t('quizRewardGrantedNo') }],
      }),
    };
    controls.q.input.setAttribute('placeholder', t('quizRewardSearchHelp'));
    const tbody = element('tbody');
    const table = element('table', { class: 'or-audit-table' }, [
      element('caption', { class: 'or-sr-only', text: t('quizRewardHistory') }),
      element('thead', {}, [element('tr', {}, columns.map((key) => element('th', { scope: 'col', text: t(key) })))]),
      tbody,
    ]);
    const status = element('p', { class: 'or-audit-status', role: 'status', 'aria-live': 'polite' });
    const errorBox = element('p', { class: 'or-error', role: 'alert', hidden: true });
    const pageText = element('span', { class: 'or-audit-page-number' });
    let cursors = [null];
    let applied = {};
    let revision = 0;
    let pageIndex = 0;
    let nextCursor = null;
    let loaded = false;
    let loading = false;
    let lastAttempt = { cursor: null, index: 0 };
    const previous = button('auditPrevious', () => load(cursors[pageIndex - 1], pageIndex - 1), 'or-secondary', { disabled: true });
    const next = button('auditNext', () => load(nextCursor, pageIndex + 1), 'or-secondary', { disabled: true });
    const refresh = button('refresh', () => load(null, 0), 'or-secondary');
    const retry = button('retry', () => load(lastAttempt.cursor, lastAttempt.index), 'or-secondary', { hidden: true });
    const filters = element('div', {
      class: 'or-audit-filters',
      onkeydown: (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          apply();
        }
      },
    }, [
      ...Object.values(controls).map((control) => control.node),
      element('div', { class: 'or-actions or-audit-filter-actions' }, [
        button('auditApply', apply, 'or-secondary'),
        button('auditReset', () => {
          Object.values(controls).forEach((control) => { control.input.value = ''; });
          return apply();
        }, 'or-secondary'),
      ]),
    ]);
    const view = element('details', { class: 'or-card or-audit' }, [
      element('summary', { text: t('quizRewardHistory') }),
      p('quizRewardHistoryHelp', 'or-muted'),
      filters,
      errorBox,
      element('div', { class: 'or-audit-toolbar' }, [
        status, element('div', { class: 'or-actions' }, [previous, pageText, next, refresh, retry]),
      ]),
      element('div', {
        class: 'or-audit-scroll', tabindex: 0, role: 'region', 'aria-label': t('quizRewardHistory'),
      }, [table]),
    ]);
    async function load(cursor, index) {
      revision += 1;
      const requestRevision = revision;
      loading = true;
      lastAttempt = { cursor, index };
      previous.disabled = true; next.disabled = true; refresh.disabled = true;
      errorBox.hidden = true; retry.hidden = true;
      status.textContent = t('loading');
      tbody.replaceChildren();
      table.setAttribute('aria-busy', 'true');
      try {
        const query = new URLSearchParams({ limit: '50' });
        Object.entries(applied).forEach(([key, value]) => {
          if (value) query.set(key, ['from', 'to'].includes(key) ? new Date(value).toISOString() : value);
        });
        if (cursor) query.set('before', cursor);
        const data = await app.client.request(`${path}?${query}`);
        if (requestRevision !== revision || generation !== app.generation) return;
        if (!Array.isArray(data.items)
          || !(data.nextCursor === null
            || (Number.isSafeInteger(data.nextCursor) && data.nextCursor > 0))
          || data.items.some((item) => !Number.isSafeInteger(item.id) || item.id < 1
            || !['quiz', 'santa'].includes(item.kind)
            || !Number.isSafeInteger(item.attempts) || item.attempts < 0
            || typeof item.userId !== 'string' || !/^\d{17,20}$/.test(item.userId)
            || !Number.isSafeInteger(item.amountXp) || item.amountXp < 0
            || !Number.isSafeInteger(item.createdAt)
            || !Number.isFinite(new Date(item.createdAt).getTime())
            || (item.replayId != null && (item.kind !== 'santa'
              || typeof item.replayId !== 'string' || !/^[a-f0-9]{32}$/.test(item.replayId)))
            || (item.replayExpiresAt != null && (!Number.isSafeInteger(item.replayExpiresAt)
              || item.replayExpiresAt <= 0
              || !Number.isFinite(new Date(item.replayExpiresAt).getTime())
              || !item.replayId))
            || !Array.isArray(item.rewardRoleIds)
            || item.rewardRoleIds.some((id) => typeof id !== 'string' || !/^\d{17,20}$/.test(id)))) {
          throw new Error(t('quizRewardHistoryInvalid'));
        }
        tbody.replaceChildren(...data.items.map((item) => element('tr', { 'data-quiz-reward-id': item.id }, [
          element('td', { class: 'or-audit-id', text: item.id }),
          element('td', {}, [element('time', { datetime: new Date(item.createdAt).toISOString(), text: date(item.createdAt) })]),
          element('td', { text: t(item.kind === 'santa' ? 'quizRewardSanta' : 'quizRewardCompletion') }),
          element('td', {}, [element('span', { class: 'or-audit-actor', title: item.userId }, [
            element('span', { class: 'or-audit-name', text: memberDisplayName(item) }),
            element('code', { text: item.userId }),
          ])]),
          element('td', { text: `${number(item.attempts)}${t('quizRewardAttemptUnit')}` }),
          element('td', { text: `${xpNumber(item.amountXp)} ${t('xpUnit')}` }),
          element('td', { class: 'or-audit-summary', text: item.rewardRoleIds.map((id) => roles.find((role) => role.id === id)?.name || id).join(', ') || '—' }),
          element('td', {}, [
            item.kind === 'santa' && /^[a-f0-9]{32}$/.test(item.replayId)
              && Number.isSafeInteger(item.replayExpiresAt) && item.replayExpiresAt > Date.now()
              ? element('a', {
                href: `/events/santa#replay=${item.replayId}`,
                target: '_blank',
                rel: 'noopener noreferrer',
                text: t('santaReplayOpen'),
              })
              : element('span', { text: item.replayId ? t('santaReplayExpired') : '—' }),
          ]),
        ])));
        if (!data.items.length) {
          tbody.append(element('tr', {}, [
            element('td', { colspan: columns.length, class: 'or-audit-empty', text: t('empty') }),
          ]));
        }
        pageIndex = index;
        cursors[index] = cursor;
        nextCursor = data.nextCursor;
        pageText.textContent = `${number(index + 1)} ${t('auditPage')}`;
        status.textContent = `${t('auditShowing')} ${number(data.items.length)}${t('auditRows')}`;
        loaded = true;
      } catch (error) {
        if (requestRevision !== revision || generation !== app.generation) return;
        if (error.status === 401) { app.error(error, path); return; }
        status.textContent = t('quizRewardHistoryLoadFailed');
        errorBox.textContent = error.message || t('quizRewardHistoryLoadFailed');
        errorBox.hidden = false;
        retry.hidden = false;
      } finally {
        if (requestRevision === revision && generation === app.generation) {
          loading = false;
          table.setAttribute('aria-busy', 'false');
          previous.disabled = pageIndex === 0;
          next.disabled = !nextCursor;
          refresh.disabled = false;
        }
      }
    }
    async function apply() {
      if (!Object.values(controls).every((control) => control.input.reportValidity())) return;
      const values = Object.fromEntries(Object.entries(controls)
        .map(([key, control]) => [key, String(control.read()).trim()]));
      if (values.from && values.to && new Date(values.from) > new Date(values.to)) {
        errorBox.textContent = t('auditInvalidDateRange');
        errorBox.hidden = false;
        return;
      }
      applied = values;
      cursors = [null];
      pageIndex = 0;
      nextCursor = null;
      loaded = false;
      await load(null, 0);
    }
    view.addEventListener('toggle', async () => {
      if (view.open && !loaded && !loading) await load(null, 0);
    });
    return view;
  }

  static quizFields(value, roles, rewardHistory = null) {
    const enabled = toggle('enabled', value.enabled);
    const hintLimit = numeric('quizHintLimit', value.hintLimit, 0, 20);
    const duration = numeric('quizHintDuration', value.hintDurationSeconds, 1, 120);
    const xp = numeric('quizRewardXp', value.rewardXp, 0, 1000000);
    const ending = value.ending ?? { content: t('quizEndingDefault') };
    const showEndingForCompleted = toggle(
      'quizShowEndingForCompleted',
      value.showEndingForCompleted ?? false,
    );
    const endingContent = field('quiz-ending-content', ending.content, {
      type: 'textarea', label: t('quizEndingContent'), maxlength: 4096,
    });
    const endingImage = field('quiz-ending-image', ending.imageUrl, {
      type: 'url', label: t('quizEndingImage'), maxlength: 2048,
    });
    const endingNode = element('fieldset', {}, [
      element('legend', { text: t('quizEnding') }), p('quizEndingHelp', 'or-muted'),
      endingContent.node, endingImage.node,
      showEndingForCompleted.node, p('quizShowEndingForCompletedHelp', 'or-muted'),
    ]);
    const selectable = roles.map((role) => ({
      ...role, dangerous: role.dangerous || role.productRegistered,
    }));
    const rewardRoles = roleField('quizRewardRoles', value.rewardRoleIds, selectable, {
      multiple: true, restricted: true,
    });
    const list = element('div');
    const rows = [];
    let sequence = 0;
    const notify = () => list.dispatchEvent(new Event('input', { bubbles: true }));
    const add = button('quizAddQuestion', () => {
      if (rows.length >= 20) return;
      appendQuestion({ prompt: '', answer: '', hint: '' });
      notify();
    }, 'or-secondary');
    function appendQuestion(question) {
      sequence += 1;
      const prompt = field(`quiz-prompt-${sequence}`, question.prompt, {
        type: 'textarea', label: t('quizPrompt'), maxlength: 500, required: true,
      });
      const image = field(`quiz-image-${sequence}`, question.imageUrl, {
        type: 'url', label: t('quizImage'), maxlength: 2048,
      });
      const answer = field(`quiz-answer-${sequence}`, question.answer, {
        label: t('quizAnswer'), maxlength: 100, required: true,
      });
      const hint = field(`quiz-hint-${sequence}`, question.hint, {
        type: 'textarea', label: t('quizHint'), maxlength: 300, rows: 2,
      });
      const node = element('fieldset', {}, [prompt.node, image.node, answer.node, hint.node]);
      const row = {
        node, prompt, image, answer, hint,
      };
      node.append(button('quizRemoveQuestion', () => {
        rows.splice(rows.indexOf(row), 1);
        node.remove();
        add.disabled = false;
        notify();
      }, 'or-secondary'));
      rows.push(row);
      list.append(node);
      add.disabled = rows.length >= 20;
    }
    value.questions.forEach(appendQuestion);
    return {
      draftLayout: `quiz-v4:${value.questions.length}`,
      nodes: [
        p('quizHelp'), p('quizRewardHelp'), p('quizHintHelp'), enabled.node, hintLimit.node, duration.node,
        xp.node, rewardRoles.node, p('quizRoleHelp', 'or-muted'),
        ...(rewardHistory ? [rewardHistory] : []), p('quizImageHelp', 'or-muted'), list, add,
        endingNode,
      ],
      read: () => ({
        enabled: enabled.read(),
        showEndingForCompleted: showEndingForCompleted.read(),
        hintLimit: hintLimit.read(),
        hintDurationSeconds: duration.read(),
        rewardXp: xp.read(),
        rewardRoleIds: rewardRoles.read(),
        ending: {
          content: endingContent.read().trim(),
          ...(endingImage.read().trim() ? { imageUrl: endingImage.read().trim() } : {}),
        },
        questions: rows.map((row) => ({
          prompt: row.prompt.read().trim(),
          ...(row.image.read().trim() ? { imageUrl: row.image.read().trim() } : {}),
          answer: row.answer.read().trim(),
          hint: row.hint.read().trim(),
        })),
      }),
      validate: (next) => {
        if (!validQuizSettings(next) || next.rewardRoleIds.some((id) => (
          !safeRole(selectable.find((role) => role.id === id))
        ))) throw new Error('quizInvalid');
      },
      preview: (next) => [
        p('quizSaveHelp'),
        pairs([
          ['enabled', t(next.enabled ? 'enabled' : 'disabled')],
          ['quizShowEndingForCompleted', t(next.showEndingForCompleted ? 'enabled' : 'disabled')],
          ['quizQuestionCount', number(next.questions.length)],
          ['quizHintLimit', number(next.hintLimit)],
          ['quizHintDuration', number(next.hintDurationSeconds)],
          ['quizRewardXp', xpNumber(next.rewardXp)],
        ]),
        element('p', { text: next.rewardRoleIds.map((id) => roles.find((role) => role.id === id)?.name || t('roleUnavailable')).join(', ') }),
      ],
    };
  }

  static forumRewardFields(value, roles, forums) {
    const selectableRoles = roles.map((role) => ({
      ...role, dangerous: role.dangerous || role.productRegistered,
    }));
    const forumLabel = (forum) => (
      forum ? `${forum.categoryName ? `${forum.categoryName} · ` : ''}#${forum.name}` : t('forumUnavailable')
    );
    const enabled = toggle('enabled', value.enabled);
    const admins = roleField('forumAdminRoles', value.adminRoleIds, roles, { multiple: true });
    const list = element('div');
    const entries = [];
    const notify = () => list.dispatchEvent(new Event('input', { bubbles: true }));
    const addForum = button('addForumReward', () => {
      if (entries.length >= 20) return;
      appendForum({ channelId: '', roleMode: 'keep', tiers: [{ count: 10, xp: 0, roleId: null }] });
      notify();
    }, 'or-secondary');
    function appendTier(entry, tier) {
      const count = numeric('forumTierCount', tier.count, 1, 1000);
      const xp = numeric('forumTierXp', tier.xp, 0, 1000000);
      const role = roleField('forumTierRole', tier.roleId || '', selectableRoles, { restricted: true });
      role.input.options[0].textContent = t('forumNoRole');
      const node = element('div', { class: 'or-forum-tier' }, [count.node, xp.node, role.node]);
      const row = {
        node, count, xp, role,
      };
      node.append(button('removeForumTier', () => {
        if (entry.tiers.length <= 1) return;
        entry.tiers.splice(entry.tiers.indexOf(row), 1);
        node.remove();
        entry.addTier.disabled = entry.tiers.length >= 20;
        notify();
      }, 'or-secondary'));
      entry.tiers.push(row);
      entry.tierList.append(node);
      entry.addTier.disabled = entry.tiers.length >= 20;
    }
    function appendForum(forum) {
      const items = [
        { id: '', label: t('chooseForum') },
        ...forums.map((item) => ({
          id: item.id,
          label: `${forumLabel(item)}${item.readable ? '' : ` (${t('forumUnreadable')})`}`,
          disabled: !item.readable,
        })),
      ];
      if (forum.channelId && !items.some((item) => item.id === forum.channelId)) {
        items.push({ id: forum.channelId, label: t('forumUnavailable'), disabled: true });
      }
      const channel = field('forumRewardForum', forum.channelId, { type: 'select', items, required: true });
      const mode = field('forumRoleMode', forum.roleMode, {
        type: 'select',
        items: [
          { id: 'keep', label: t('forumRoleModeKeep') },
          { id: 'highest', label: t('forumRoleModeHighest') },
        ],
      });
      const tierList = element('div', { class: 'or-forum-tiers' });
      const node = element('fieldset', { class: 'or-level-role or-forum-reward' }, [
        element('legend', { text: t('forumRewardRule') }), channel.node, mode.node,
        element('span', { class: 'or-field-label', text: t('forumTier') }), tierList,
      ]);
      const entry = {
        node, channel, mode, tierList, tiers: [], original: forum,
      };
      entry.addTier = button('addForumTier', () => {
        if (entry.tiers.length >= 20) return;
        const last = entry.tiers.at(-1);
        const count = (last ? Number(last.count.input.value) || 0 : 0) + 10;
        appendTier(entry, { count, xp: 0, roleId: null });
        notify();
      }, 'or-secondary');
      node.append(entry.addTier, button('removeForumReward', () => {
        entries.splice(entries.indexOf(entry), 1);
        node.remove();
        addForum.disabled = entries.length >= 20;
        notify();
      }, 'or-secondary'));
      forum.tiers.forEach((tier) => appendTier(entry, tier));
      entries.push(entry);
      list.append(node);
      addForum.disabled = entries.length >= 20;
    }
    value.forums.forEach(appendForum);
    const read = () => ({
      enabled: enabled.read(),
      adminRoleIds: admins.read(),
      forums: entries.map((entry) => {
        const channelId = entry.channel.read();
        const next = {
          channelId,
          roleMode: entry.mode.read(),
          tiers: entry.tiers.map((row) => ({
            count: row.count.read(),
            xp: row.xp.read(),
            roleId: row.role.read() || null,
          })),
        };
        if (entry.original.addedAt !== undefined && entry.original.channelId === channelId) {
          next.addedAt = entry.original.addedAt;
        }
        return next;
      }),
    });
    return {
      nodes: [
        p('forumrewardsHelp'), p('forumrewardsRules'), p('forumrewardsActivation'),
        enabled.node, admins.node, p('forumAdminRolesHelp', 'or-muted'), list, addForum,
      ],
      draftLayout: 'forum-rewards-v1',
      read,
      validate: (next) => {
        const invalid = next.forums.length > 20
          || new Set(next.forums.map((forum) => forum.channelId)).size !== next.forums.length
          || next.forums.some((forum, index) => {
            const entry = entries[index];
            const known = forums.find((item) => item.id === forum.channelId);
            const unchanged = forum.channelId && forum.channelId === entry.original.channelId;
            return !forum.channelId || (!unchanged && !known?.readable)
              || !forum.tiers.length || forum.tiers.length > 20
              || new Set(forum.tiers.map((tier) => tier.roleId).filter(Boolean)).size
                !== forum.tiers.filter((tier) => tier.roleId).length
              || forum.tiers.some((tier, position) => (
                !integer(tier.count, 1) || tier.count > 1000
                || !integer(tier.xp) || tier.xp > 1000000
                || (position > 0 && tier.count <= forum.tiers[position - 1].count)
                || (tier.xp === 0 && !tier.roleId)
                || (next.enabled && tier.roleId
                  && !safeRole(selectableRoles.find(({ id }) => id === tier.roleId)))
              ));
          });
        if (invalid) throw new Error('invalidForumRewards');
      },
      preview: (next) => [
        p('forumrewardsConfirm'),
        pairs([['enabled', t(next.enabled ? 'enabled' : 'disabled')]]),
        ...next.forums.flatMap((forum) => [
          element('p', {
            text: `${forumLabel(forums.find(({ id }) => id === forum.channelId))} · ${t(forum.roleMode === 'highest' ? 'forumRoleModeHighest' : 'forumRoleModeKeep')}`,
          }),
          ...forum.tiers.map((tier) => element('p', {
            class: 'or-muted',
            text: `${number(tier.count)} · ${xpNumber(tier.xp)}${tier.roleId ? ` · ${roles.find(({ id }) => id === tier.roleId)?.name || t('roleUnavailable')}` : ''}`,
          })),
        ]),
      ],
    };
  }

  async forumRewardsPanel(forums) {
    const data = await this.client.request('/api/forumrewards/status');
    const forumName = (id) => {
      const forum = forums.find((item) => item.id === id);
      return forum ? `#${forum.name}` : t('forumUnavailable');
    };
    let access = p('forumContentUnknown', 'or-muted');
    if (data.contentAccess === false) access = p('forumContentMissing', 'or-error');
    if (data.contentAccess === true) access = null;
    return card([
      heading('forumRewardStatus'),
      access,
      pairs([
        ['forumTrackedPosts', number(data.posts)],
        ['forumRevokedPosts', number(data.revoked)],
        ['forumPendingChecks', number(data.pending)],
      ]),
      heading('forumRecent', 3),
      data.recent.length ? element('div', {}, data.recent.map((item) => element('p', {
        text: [
          memberDisplayName(item),
          forumName(item.forumId),
          `${number(item.threshold)}`,
          item.xp ? xpNumber(item.xp) : null,
          t(item.revokedAt ? 'forumRevoked' : 'forumAwarded'),
          date(item.revokedAt || item.awardedAt),
        ].filter(Boolean).join(' · '),
      }))) : p('forumNoRecent', 'or-muted'),
    ]);
  }

  async levelRolesPanel() {
    const data = await this.client.request('/api/levelroles/jobs');
    const { counts } = data;
    return card([
      heading('levelRoleSync'),
      p(data.sweep.active ? 'levelRoleSyncRunning' : 'levelRoleSyncHelp'),
      pairs([
        ['levelRolePending', number((counts.pending || 0) + (counts.processing || 0))],
        ['levelRoleReview', number(counts.review || 0)],
        ['levelRoleCompleted', number(counts.completed || 0)],
      ]),
      counts.review ? p('levelRoleReviewHelp', 'or-error') : null,
      button('levelRoleRetry', async () => {
        try {
          const result = await this.mutate('levelroles:sync', '/api/levelroles/sync', {}, {
            title: 'levelRoleRetry', preview: p('levelrolesConfirm'), keyed: false,
          });
          if (result) await this.render();
        } catch (error) { this.error(error); }
      }),
    ]);
  }

  async casinoBansPage() {
    const path = '/api/casinobans';
    const [settings, data] = await Promise.all([
      this.settingsPage('casinoban'), this.client.request(path),
    ]);
    const list = element('div');
    const append = (items) => items.forEach((item) => {
      const seconds = Math.ceil(item.remainingMs / 1000);
      const remaining = item.remainingMs === null ? t('casinoBanContactAdmin')
        : t('casinoBanDuration')
          .replace('{시간}', number(Math.floor(seconds / 3600)))
          .replace('{분}', number(Math.floor(seconds / 60) % 60))
          .replace('{초}', number(seconds % 60));
      list.append(card([
        element('h3', { text: memberDisplayName(item) }),
        pairs([
          ['casinoBanRemaining', remaining],
          ['status', t({
            granting: 'casinoBanGranting', active: 'casinoBanActive', removing: 'casinoBanRemoving',
          }[item.state])],
        ]),
        item.errorCode ? p('casinoBanRetry', 'or-error') : null,
      ]));
    });
    append(data.items);
    const view = element('div', {}, [
      p('casinoBansHelp'), p('casinoBansManual'), settings,
      can(this.me, 'access.manage')
        ? element('a', { href: '#/admin/access', text: t('access') }) : null,
      p('casinoBansSnapshot', 'or-muted'),
      list,
      data.items.length ? null : p('casinoBansEmpty', 'or-muted'),
    ]);
    this.appendMore(view, data, path, append, 'after');
    return view;
  }

  static sanctionFields(value, roles) {
    const threshold = numeric('sanctionThreshold', value.banThreshold, 0, 1000000);
    const apply = toggle('sanctionApplyExisting', false);
    const commands = ['warn', 'deduct', 'kick', 'ban', 'check', 'timeout'];
    const controls = commands.map((command) => (
      roleField(`sanction_${command}`, value.commandRoles[command], roles, { multiple: true })
    ));
    const verbalViewers = roleField('sanctionVerbalCheckRoles', value.verbalCheckRoles, roles, { multiple: true });
    return {
      nodes: [p('sanctionsHelp'), threshold.node, p('sanctionThresholdHelp', 'or-muted'),
        apply.node, p('sanctionApplyExistingHelp', 'or-muted'), p('sanctionRolesHelp'),
        ...controls.slice(0, -1).map((control) => control.node),
        verbalViewers.node, p('sanctionVerbalCheckHelp', 'or-muted'),
        controls.at(-1).node, p('sanctionTimeoutHelp', 'or-muted')],
      draftLayout: 'sanctions-v1',
      read: () => ({
        banThreshold: threshold.read(),
        verbalCheckRoles: verbalViewers.read(),
        commandRoles: Object.fromEntries(commands.map((key, index) => (
          [key, controls[index].read()]
        ))),
      }),
      changed: () => apply.read(),
      request: () => ({ applyExisting: apply.read() }),
      validate: (next) => {
        if (!validSanctionSettings(next) || !threshold.input.value.trim()
          || [...Object.values(next.commandRoles).flat(), ...next.verbalCheckRoles]
            .some((id) => !roles.some((role) => role.id === id))) {
          throw new Error('sanctionInvalid');
        }
      },
      preview: (next) => [
        p('sanctionRolesHelp'),
        pairs([['sanctionThreshold', number(next.banThreshold)],
          ['sanctionApplyExisting', t(apply.read() ? 'enabled' : 'disabled')]]),
        ...commands.map((key) => element('p', {
          text: `${t(`sanction_${key}`)}: ${next.commandRoles[key].map((id) => roles.find((role) => role.id === id)?.name).join(', ') || t('sanctionEveryone')}`,
        })),
        element('p', {
          text: `${t('sanctionVerbalCheckRoles')}: ${next.verbalCheckRoles.map((id) => roles.find((role) => role.id === id)?.name).join(', ') || t('sanctionNoVerbalViewers')}`,
        }),
      ],
    };
  }

  async sanctionsPage() {
    const path = '/api/sanctions';
    const [settings, warnings, history] = await Promise.all([
      this.settingsPage('sanctions'), this.client.request(path),
      this.client.request(`${path}/history`),
    ]);
    const warningRows = element('tbody');
    let rank = 0;
    const historyLabels = ['createdAt', 'sanctionMember', 'sanctionKind', 'sanctionAmount',
      'sanctionCountAfter', 'reason', 'sanctionActor', 'status'];
    const makeTable = (labels, body) => element('div', { class: 'or-table-scroll' }, [
      element('table', {}, [element('thead', {}, [element('tr', {}, labels.map((key) => (
        element('th', { scope: 'col', text: t(key) })
      )))]), body]),
    ]);
    const historyRows = element('tbody');
    const duration = (milliseconds) => t('sanctionDuration')
      .replace('{days}', Math.floor(milliseconds / 86400000))
      .replace('{hours}', Math.floor(milliseconds / 3600000) % 24)
      .replace('{minutes}', Math.floor(milliseconds / 60000) % 60);
    const systemReason = (reason) => ({
      kick: t('sanction_kind_kick'),
      ban: t('sanction_kind_ban'),
      timeout: t('sanction_kind_timeout'),
      SANCTION_THRESHOLD_CHANGED: t('sanctionThresholdChanged'),
      SANCTION_THRESHOLD_REACHED: t('sanctionThresholdReached'),
    }[reason] || reason);
    const appendHistory = (items, rows = historyRows) => items.forEach((item) => {
      const retry = item.state === 'failed' ? button('sanctionRetry', async () => {
        try {
          const result = await this.mutate(`sanctions:retry:${item.id}`, `${path}/retry`, { id: item.id }, {
            title: 'sanctionRetry', preview: [p('sanctionRetryHelp')],
          });
          if (result) await this.render();
        } catch (error) { this.error(error); }
      }, 'or-secondary') : null;
      rows.append(element('tr', {}, [
        element('td', { text: date(item.createdAt) }),
        element('td', { text: memberDisplayName(item) }),
        element('td', { text: t(`sanction_kind_${item.warningType === 'verbal' ? `verbal_${item.kind}` : item.kind}`) }),
        element('td', { text: item.kind === 'timeout' ? duration(item.durationMs) : number(item.amount) }),
        element('td', { text: number(item.countAfter) }),
        element('td', { text: systemReason(item.reason) }),
        element('td', { text: memberDisplayName(item, 'actorId') }),
        element('td', {}, [t(`sanction_state_${item.state}`),
          item.errorCode ? p({
            SANCTION_TARGET_PROTECTED: 'sanctionProtectedError',
            SANCTION_TARGET_CHANGED: 'sanctionChangedError',
            SANCTION_FORBIDDEN: 'sanctionForbiddenError',
            SANCTION_BOT_PERMISSION: 'sanctionBotPermissionError',
          }[item.errorCode] || 'sanctionDeliveryError', 'or-error') : null, retry]),
      ]));
    });
    const appendWarnings = (items) => items.forEach((item) => {
      rank += 1;
      const memberDetails = element('div', { id: `or-sanction-history-${item.userId}` });
      const detailRow = element('tr', {}, [element('td', { colspan: 5 }, [memberDetails])]);
      detailRow.hidden = true;
      let expanded = false;
      let loaded = false;
      let toggleHistory;
      const historyPath = `${path}/history?userId=${encodeURIComponent(item.userId)}`;
      const load = async () => {
        toggleHistory.disabled = true;
        memberDetails.replaceChildren(p('loading'));
        try {
          const data = await this.client.request(historyPath);
          const rows = element('tbody');
          appendHistory(data.items, rows);
          const panel = card([heading('sanctionMemberHistory', 3),
            makeTable(historyLabels, rows),
            data.items.length ? null : p('sanctionMemberHistoryEmpty')]);
          this.appendMore(panel, data, historyPath, (records) => appendHistory(records, rows));
          memberDetails.replaceChildren(panel);
          loaded = true;
        } catch (error) {
          memberDetails.replaceChildren(
            p('sanctionMemberHistoryError', 'or-error'),
            button('retry', load, 'or-secondary'),
          );
          this.error(error);
        } finally { toggleHistory.disabled = false; }
      };
      toggleHistory = button('sanctionShowHistory', async () => {
        expanded = !expanded;
        toggleHistory.setAttribute('aria-expanded', String(expanded));
        toggleHistory.textContent = t(expanded ? 'sanctionHideHistory' : 'sanctionShowHistory');
        detailRow.hidden = !expanded;
        if (expanded && !loaded) await load();
      }, 'or-secondary', { 'aria-expanded': 'false', 'aria-controls': memberDetails.id });
      warningRows.append(element('tr', {}, [
        element('td', { text: number(rank) }),
        element('td', {}, [memberDisplayName(item), ' ', toggleHistory]),
        element('td', { text: number(item.count) }),
        element('td', { text: number(item.verbalCount) }),
        element('td', { text: date(item.updatedAt) }),
      ]), detailRow);
    });
    appendWarnings(warnings.items);
    const next = button('loadMore', async () => {
      next.disabled = true;
      try {
        const cursor = warnings.nextCursor;
        const result = await this.client.request(`${path}?count=${cursor.count}&userId=${encodeURIComponent(cursor.userId)}`);
        appendWarnings(result.items);
        warnings.nextCursor = result.nextCursor;
        next.hidden = !result.nextCursor;
      } catch (error) { this.error(error); } finally { next.disabled = false; }
    }, 'or-secondary', { hidden: !warnings.nextCursor });
    appendHistory(history.items);
    const historyCard = card([heading('sanctionHistory', 2),
      makeTable(historyLabels, historyRows),
      history.items.length ? null : p('sanctionHistoryEmpty')]);
    this.appendMore(historyCard, history, `${path}/history`, (items) => appendHistory(items));
    return element('div', {}, [settings, card([
      heading('sanctionWarnings', 2), p('sanctionWarningsHelp'),
      makeTable(['rank', 'sanctionMember', 'sanctionWarningCount', 'sanctionVerbalCount', 'sanctionUpdatedAt'], warningRows),
      warnings.items.length ? null : p('sanctionEmpty'), next,
    ]), historyCard]);
  }

  simpleFields(section, value, roles) {
    let fields = [];
    let help = `${section}Help`;
    if (section === 'attendance') fields = [numeric('rewardXp', value.rewardXp)];
    if (section === 'lifecycle') fields = [toggle('resetOnLeave', value.resetOnLeave)];
    if (section === 'gift') {
      fields = [toggle('enabled', value.enabled), numeric('feePercent', value.feePercent, 0, 100, 0.01)];
    }
    if (section === 'casinoban') {
      help = 'casinoBansAdmins';
      fields = [roleField('adminRoleIds', value.adminRoleIds, roles, {
        multiple: true, labelKey: 'casinoBanAdminRoles',
      })];
    }
    if (section === 'shop') {
      fields = [
        toggle('enabled', value.enabled),
        field('intro', value.intro, { type: 'textarea', maxlength: 4096, rows: 3 }),
      ];
    }
    if (section === 'nickname') {
      fields = [
        toggle('enabled', value.enabled), field('template', value.template, { maxlength: 32, required: true }),
        roleField('excludedRoleIds', value.excludedRoleIds, roles, { multiple: true }),
      ];
    }
    if (section === 'raffle') {
      help = 'raffleHelp';
      fields = [
        roleField('adminRoleIds', value.adminRoleIds, roles, { multiple: true }),
        toggle('feeEnabled', value.feeEnabled),
        numeric('feePercent', value.feePercent, 0, 100, 0.01),
        numeric('maxAmountXp', value.maxAmountXp, 1, 1000000),
        numeric('maxDurationMinutes', value.maxDurationMinutes, 1, 10080),
      ];
    }
    const preview = element('div', { class: 'or-preview' });
    const updatePreview = () => {
      if (section === 'nickname') {
        const name = `${fields[1].read().replaceAll('{레벨}', number(this.me.profile?.level))} ${this.me.user.displayName}`;
        preview.replaceChildren(heading('nicknamePreview', 3), element('p', { text: name }));
      }
      if (section === 'gift') {
        const fee = Math.floor(Math.round(fields[1].read() * 100) / 100);
        preview.replaceChildren(pairs([['amount', `100 ${t('xpUnit')}`], ['fee', xpNumber(fee)], ['recipientGets', xpNumber(100 - fee)]]));
      }
    };
    fields.forEach(({ input }) => input.addEventListener('input', updatePreview));
    updatePreview();
    return {
      nodes: [...(section === 'shop' ? [] : [p(help)]), ...fields.map((item) => item.node), preview],
      read: () => ({
        ...value,
        ...Object.fromEntries(fields.map((item) => [item.input.name, item.read()])),
      }),
      validate: (next) => {
        fields.forEach(({ input }) => {
          if (!input.checkValidity()) throw new Error('invalid');
        });
        const templateLength = [...String(next.template).replaceAll('{레벨}', '99999999')].length;
        if (section === 'nickname'
          && (next.template.split('{레벨}').length !== 2 || templateLength > 24
            || /[\r\n]/.test(next.template))) {
          throw new Error('invalid');
        }
      },
    };
  }

  static activityFields(value, baseline, roles = []) {
    if (!validActivitySettings(baseline)) throw new Error('invalidActivity');
    const message = numeric('messageXp', value.messageXp, 0, 1000000);
    const voice = numeric('voiceXp', value.voiceXp, 0, 1000000);
    const muteReduction = numeric('voiceMuteReductionPercent', value.voiceMuteReductionPercent, 0, 100);
    const cooldown = numeric('messageCooldownSeconds', value.messageCooldownMs / 1000, 0, 86400, 0.001);
    const coefficients = [
      numeric('quadratic', value.levelFormula.quadratic, 1, 1000000),
      numeric('linear', value.levelFormula.linear, 0, 1000000),
      numeric('constant', value.levelFormula.constant, -1000000, 0),
      numeric('divisor', value.levelFormula.divisor, 1, 1000000),
    ];
    const fields = [message, voice, muteReduction, cooldown, ...coefficients];
    const tipFields = [
      numeric('casinoMinPlays', value.levelTips.casinoMinPlays, 1, 10000),
      numeric('voiceMaxMinutes', value.levelTips.voiceMaxMinutes, 0, 1440),
      numeric('chatMaxMessages', value.levelTips.chatMaxMessages, 0, 1000000),
      ...['casinoText', 'voiceText', 'chatText', 'steadyText'].map((key) => (
        field(key, value.levelTips[key], {
          type: 'textarea', maxlength: 300, rows: 3, required: true,
        })
      )),
    ];
    const excludedRoles = roleField('activityExcludedRoleIds', value.excludedRoleIds, roles, { multiple: true });
    const read = () => ({
      messageXp: message.read(),
      voiceXp: voice.read(),
      voiceMuteReductionPercent: muteReduction.read(),
      messageCooldownMs: Math.round(cooldown.read() * 1000),
      levelFormula: Object.fromEntries(coefficients.map((item) => [item.input.name, item.read()])),
      excludedRoleIds: excludedRoles.read(),
      levelTips: Object.fromEntries(tipFields.map((item) => [item.input.name, item.read()])),
    });
    const valid = (next) => validActivitySettings(next)
      && [...fields, ...tipFields].every(({ input }) => input.checkValidity())
      && Math.abs(cooldown.read() * 1000 - next.messageCooldownMs) < 1e-7;
    const preview = element('div', { class: 'or-preview', 'aria-live': 'polite' });
    const formulaText = (formula) => t('levelFormulaText')
      .replace('{a}', number(formula.quadratic)).replace('{b}', number(formula.linear))
      .replace('{c}', number(formula.constant))
      .replace('{d}', number(formula.divisor));
    const rows = (next) => [0, 1, 2, 3, 5, 10, 20, 50, 100].map((level) => (
      element('tr', {}, [
        element('th', { scope: 'row', text: number(level) }),
        element('td', { text: xpNumber(xpForLevel(level, baseline.levelFormula)) }),
        element('td', { text: xpNumber(xpForLevel(level, next.levelFormula)) }),
        element('td', {
          text: number(level === 0 ? 0
            : xpForLevel(level, next.levelFormula) - xpForLevel(level - 1, next.levelFormula)),
        }),
      ])
    ));
    const update = () => {
      const next = read();
      if (!valid(next)) {
        preview.replaceChildren(p('invalidActivity', 'or-error'));
        return;
      }
      preview.replaceChildren(
        heading('levelFormulaPreview', 3),
        pairs([
          ['currentFormula', formulaText(baseline.levelFormula)],
          ['editedFormula', formulaText(next.levelFormula)],
        ]),
        element('div', { class: 'or-table-scroll' }, [
          element('table', {}, [
            element('caption', { text: t('levelThresholdTable') }),
            element('thead', {}, [element('tr', {}, [
              'level', 'currentLevelXp', 'editedLevelXp', 'levelStepXp',
            ].map((key) => element('th', { scope: 'col', text: t(key) })))]),
            element('tbody', {}, rows(next)),
          ]),
        ]),
      );
    };
    [...fields, ...tipFields].forEach(({ input }) => input.addEventListener('input', update));
    update();
    return {
      nodes: [
        heading('activityRewards', 2), p('activityHelp'),
        voice.node, muteReduction.node, p('voiceMuteReductionHelp'), message.node, cooldown.node,
        excludedRoles.node, p('activityExcludedRolesHelp'),
        heading('levelFormula', 3), p('levelFormulaHelp'),
        ...coefficients.map((item) => item.node), preview,
        heading('levelTips', 3), p('levelTipsHelp'), ...tipFields.map((item) => item.node),
      ],
      read,
      update,
      draftLayout: 'activity-level-tips-v4',
      validate: (next) => { if (!valid(next)) throw new Error('invalidActivity'); },
      preview: (next) => [
        p('activityChangeWarning'),
        pairs([
          ['voiceXp', `${xpNumber(next.voiceXp)} ${t('xpUnit')}`],
          ['voiceMuteReductionPercent', `${number(next.voiceMuteReductionPercent)}%`],
          ['messageXp', `${xpNumber(next.messageXp)} ${t('xpUnit')}`],
          ['messageCooldownSeconds', number(next.messageCooldownMs / 1000)],
          ['activityExcludedRoleIds', next.excludedRoleIds.map((id) => (
            roles.find((role) => role.id === id)?.name || `${t('roleUnavailable')} (${id})`
          )).join(', ') || t('noRoleSelection')],
          ['editedFormula', formulaText(next.levelFormula)],
          ['casinoMinPlays', number(next.levelTips.casinoMinPlays)],
          ['voiceMaxMinutes', number(next.levelTips.voiceMaxMinutes)],
          ['chatMaxMessages', number(next.levelTips.chatMaxMessages)],
          ...['casinoText', 'voiceText', 'chatText', 'steadyText'].map((key) => [key, next.levelTips[key]]),
        ]),
      ],
    };
  }

  accessFields(value, roles) {
    const catalog = this.me.permissionCatalog || [];
    const ids = catalog.map((item) => (typeof item === 'string' ? item : item.id));
    const list = element('div', { class: 'or-settings-list' });
    const controls = [];
    const editableRoles = [...roles];
    Object.keys(value.adminRoles || {}).filter((id) => !roles.some((role) => role.id === id))
      .forEach((id) => editableRoles.push({ id, name: `${t('missingRole')} · ${id}`, missing: true }));
    ids.forEach((id) => {
      if (OWNER_PERMISSIONS.includes(id)) {
        list.append(element('div', { class: 'or-settings-row' }, [
          element('span', { class: 'or-field-label', text: t(permissionLabel(id)) }),
          badge('ownerOnly'),
        ]));
        return;
      }
      const selected = Object.entries(value.adminRoles || {})
        .filter(([, permissions]) => permissions.includes(id)).map(([roleId]) => roleId);
      const control = roleField(permissionLabel(id), selected, editableRoles, { multiple: true });
      control.node.dataset.permission = id;
      controls.push({ permission: id, control });
      list.append(control.node);
    });
    const missing = editableRoles.filter((role) => role.missing);
    const cleanup = missing.length ? element('div', { class: 'or-missing-roles' }, [
      p('missingRoleHelp'),
      ...missing.map((role) => element('div', { class: 'or-settings-row' }, [
        element('span', { class: 'or-field-label', text: role.name }),
        button('removeRole', async () => {
          if (!(await confirmAction('removeRole', p('missingRoleHelp')))) return;
          controls.forEach(({ control }) => {
            [...control.input.options].filter((option) => option.value === role.id)
              .forEach((option) => { option.selected = false; });
            control.input.dispatchEvent(new Event('input'));
          });
          controls[0]?.control.input.dispatchEvent(new Event('input', { bubbles: true }));
        }, 'or-secondary'),
      ])),
    ]) : null;
    return {
      draftLayout: 'permission-roles-v1',
      nodes: [
        p('accessHelp'), p('accessTrust'),
        cleanup,
        list,
      ].filter(Boolean),
      read: () => ({
        ...value,
        adminRoles: adminRolesFromPermissions(
          value.adminRoles || {},
          Object.fromEntries(controls.map(({ permission, control }) => (
            [permission, control.read()]
          ))),
        ),
      }),
      validate: (next) => {
        if (Object.entries(next.adminRoles).some(([id, permissions]) => (
          !roles.some((role) => role.id === id) && permissions.length
        ))) throw new Error('missingRoleHelp');
      },
    };
  }

  static gameItemFields(kind, initial) {
    const list = element('div', { class: 'or-game-items' });
    const rows = [];
    const notify = () => list.dispatchEvent(new Event('input', { bubbles: true }));
    const add = element('button', { type: 'button', class: 'or-button', text: t('addGameItem') });
    const limits = () => {
      add.disabled = rows.length >= 25;
      rows.forEach((row) => { if (row.remove) row.remove.disabled = rows.length <= 2; });
    };
    const append = (item) => {
      const probability = numeric('symbolProbability', item.weight / 100, 0, 100, 0.01);
      const multiplier = numeric(kind === 'slots' ? 'tripleMultiplier' : 'multiplier', item.multiplierMilli / 1000, 0, 1000, 0.001);
      const pair = kind === 'slots' ? numeric('pairMultiplier', item.pairMultiplierMilli / 1000, 0, 1000, 0.001) : null;
      probability.input.required = true;
      multiplier.input.required = true;
      if (pair) pair.input.required = true;
      const name = kind === 'wheel' ? field('gameItemName', item.name, { required: true, maxlength: 32 }) : null;
      const emoji = kind === 'wheel' ? field('gameItemEmoji', item.emoji, { required: true, maxlength: 64 }) : null;
      const controls = [name, emoji, probability, pair, multiplier].filter(Boolean);
      const node = element('fieldset', { class: 'or-game-item' }, [
        element('legend', { text: kind === 'slots' ? `${SLOT_SYMBOLS.find(({ id }) => id === item.id).emoji} ${t(item.id)}` : t('gameItem') }),
        ...controls.map((control) => control.node),
      ]);
      const row = {
        id: item.id,
        node,
        controls,
        read: () => {
          const weight = probability.read() * 100;
          const payout = multiplier.read() * 1000;
          const pairPayout = pair ? pair.read() * 1000 : null;
          if (!probability.input.value || Math.abs(weight - Math.round(weight)) > 1e-8) throw new Error('gameProbabilities');
          if (!multiplier.input.value || Math.abs(payout - Math.round(payout)) > 1e-8) throw new Error('gamePrecision');
          if (pair && (!pair.input.value || Math.abs(pairPayout - Math.round(pairPayout)) > 1e-8)) throw new Error('gamePrecision');
          return ({
            id: item.id,
            weight: Math.round(weight),
            multiplierMilli: Math.round(payout),
            ...(pair ? { pairMultiplierMilli: Math.round(pairPayout) } : {}),
            ...(kind === 'wheel' ? { name: name.read(), emoji: emoji.read() } : {}),
          });
        },
      };
      if (kind === 'wheel') {
        row.remove = element('button', {
          type: 'button',
          class: 'or-button or-secondary',
          text: t('removeGameItem'),
          onclick: () => {
            rows.splice(rows.indexOf(row), 1);
            node.remove();
            limits();
            notify();
          },
        });
        node.append(row.remove);
      }
      rows.push(row);
      list.append(node);
      limits();
    };
    add.addEventListener('click', () => {
      if (rows.length >= 25) return;
      append({
        id: `item_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`, name: t('newGameItem'), emoji: '🎁', weight: 0, multiplierMilli: 0,
      });
      notify();
    });
    const node = element('div', {}, [p(kind === 'slots' ? 'slotProbabilityHelp' : 'wheelItemHelp'), list, ...(kind === 'wheel' ? [add] : [])]);
    const set = (items) => {
      rows.splice(0);
      list.replaceChildren();
      items.forEach(append);
    };
    set(initial);
    return {
      node,
      set,
      read: () => rows.map((row) => row.read()),
      activate: (active) => {
        node.hidden = !active;
        rows.forEach((row) => row.controls.forEach((control) => {
          control.input.disabled = !active;
        }));
        limits();
        add.disabled ||= !active;
      },
    };
  }

  static pvpGameFields(kind, game, roles) {
    if (!game || game.mode !== 'pvp'
      || ['feePercent', 'waitSeconds', ...(kind === 'dice' ? ['drawFeePercent', 'decisionSeconds'] : [])]
        .some((key) => !Object.hasOwn(game, key))) {
      return {
        kind,
        node: card([heading(kind), p('pvpUpdateRequired', 'or-error')]),
        read: () => { throw new Error('pvpUpdateRequired'); },
        update: () => {},
      };
    }
    const enabled = toggle('enabled', game.enabled);
    const fee = field('feePercent', game.feePercent, {
      type: 'number', min: 0, max: 100, step: 0.01, required: true, label: t('pvpWinFeePercent'),
    });
    const wait = numeric('waitSeconds', game.waitSeconds, 10, 3600);
    const minimum = numeric('minBetXp', game.minBetXp, 1, 1000000);
    const maximum = numeric('maxBetXp', game.maxBetXp, 1, 1000000);
    const allowedRoles = roleField('allowedRoleIds', game.allowedRoleIds, roles, { multiple: true, all: true });
    const channels = field('allowedChannelIds', game.allowedChannelIds.join(', '));
    const drawFee = kind === 'dice' ? numeric('drawFeePercent', game.drawFeePercent, 0, 100, 0.01) : null;
    const decision = kind === 'dice' ? numeric('decisionSeconds', game.decisionSeconds, 10, 3600) : null;
    const sample = numeric('betPreview', game.minBetXp, 1, 1000000);
    const preview = element('div', { class: 'or-game-preview', 'aria-live': 'polite' });
    const read = () => ({
      ...game,
      enabled: enabled.read(),
      feePercent: fee.read(),
      waitSeconds: wait.read(),
      minBetXp: minimum.read(),
      maxBetXp: maximum.read(),
      allowedRoleIds: allowedRoles.read(),
      allowedChannelIds: channels.read().split(',').map((id) => id.trim()).filter(Boolean),
      ...(kind === 'dice' ? { drawFeePercent: drawFee.read(), decisionSeconds: decision.read() } : {}),
    });
    const update = () => {
      try {
        const next = read();
        validateGame(next, kind);
        const calculated = gamePreview(next, sample.read(), kind);
        preview.replaceChildren(pairs([
          ['pvpWinProfit', `${xpNumber(calculated.winProfitXp)} ${t('xpUnit')}`],
          ['pvpLoss', `${xpNumber(calculated.lossXp)} ${t('xpUnit')}`],
          ...(kind === 'dice' ? [
            ['pvpDrawReturn', `${xpNumber(calculated.drawReturnXp)} ${t('xpUnit')}`],
            ['drawFeePercent', `${number(next.drawFeePercent)}%`],
          ] : []),
        ]));
      } catch (error) {
        if (error.message !== 'invalidGame') throw error;
        preview.replaceChildren(p('invalidPvpGame', 'or-error'));
      }
    };
    const controls = [enabled, fee, minimum, maximum, wait, allowedRoles, channels,
      ...(kind === 'dice' ? [drawFee, decision] : []), sample];
    const group = element('fieldset', { class: 'or-game-fields' }, [
      element('legend', { text: `${t(kind)} · ${t('gameRecordsPvp')}` }),
      p(kind === 'dice' ? 'pvpDiceRules' : 'pvpParityRules'), p('pvpFeeHelp'),
      ...(kind === 'dice' ? [p('pvpDoubleHelp')] : []),
      ...controls.map((item) => item.node), preview,
    ]);
    group.addEventListener('input', update);
    group.addEventListener('change', update);
    update();
    return {
      kind, node: group, read, update,
    };
  }

  static rpsGameFields(game, roles) {
    if (!game || game.mode !== 'pve') {
      return {
        kind: 'rps',
        node: card([heading('rps'), p('rpsUpdateRequired', 'or-error')]),
        read: () => { throw new Error('rpsUpdateRequired'); },
        update: () => {},
      };
    }
    const enabled = toggle('enabled', game.enabled);
    const minimum = numeric('minBetXp', game.minBetXp, 1, 1000000);
    const maximum = numeric('maxBetXp', game.maxBetXp, 1, 1000000);
    const multiplier = numeric('rpsWinMultiplier', game.winMultiplierMilli / 1000, 1, 1000, 0.001);
    const allowedRoles = roleField('allowedRoleIds', game.allowedRoleIds, roles, { multiple: true, all: true });
    const channels = field('allowedChannelIds', game.allowedChannelIds.join(', '));
    const sample = numeric('betPreview', game.minBetXp, 1, 1000000);
    const preview = element('div', { class: 'or-game-preview', 'aria-live': 'polite' });
    const read = () => ({
      ...game,
      enabled: enabled.read(),
      minBetXp: minimum.read(),
      maxBetXp: maximum.read(),
      winMultiplierMilli: Math.round(multiplier.read() * 1000),
      allowedRoleIds: allowedRoles.read(),
      allowedChannelIds: channels.read().split(',').map((id) => id.trim()).filter(Boolean),
    });
    const update = () => {
      try {
        const next = read();
        validateGame(next, 'rps');
        const result = gamePreview(next, sample.read(), 'rps');
        preview.replaceChildren(pairs([
          ['rpsFee', `${xpNumber(result.feeXp)} ${t('xpUnit')}`],
          ['rpsStake', `${xpNumber(result.stakeXp)} ${t('xpUnit')}`],
          ['rpsWinPayout', `${xpNumber(result.winPayoutXp)} ${t('xpUnit')}`],
          ['rpsStopReturn', `${xpNumber(result.drawReturnXp)} ${t('xpUnit')}`],
        ]));
      } catch (error) {
        if (error.message !== 'invalidGame') throw error;
        preview.replaceChildren(p('invalidGame', 'or-error'));
      }
    };
    const group = element('fieldset', { class: 'or-game-fields' }, [
      element('legend', { text: `${t('rps')} · ${t('gameRecordsPve')}` }),
      p('rpsRules'), p('rpsFeeHelp'), p('rpsDoubleHelp'), p('rpsStopHelp'),
      ...[enabled, minimum, maximum, multiplier, allowedRoles, channels, sample]
        .map((item) => item.node),
      preview,
    ]);
    group.addEventListener('input', update);
    group.addEventListener('change', update);
    update();
    return {
      kind: 'rps', node: group, read, update,
    };
  }

  static gameFields(value, roles) {
    const editors = ['slots', 'wheel', 'oddEven', 'dice', 'rps'].map((kind) => {
      if (kind === 'rps') return Dashboard.rpsGameFields(value.rps, roles);
      if (['oddEven', 'dice'].includes(kind)) return Dashboard.pvpGameFields(kind, value[kind], roles);
      const game = { ...value[kind] };
      delete game.cooldownSeconds;
      const enabled = toggle('enabled', game.enabled);
      const mode = field('mode', game.mode, {
        type: 'select',
        items: [
          ...(kind === 'slots' ? [{ id: 'reels', label: t('slotReelMode') }]
            : [{ id: 'basic', label: t('basic') }, { id: 'advanced', label: t('advanced') }]),
          ...(kind === 'wheel' ? [{ id: 'items', label: t('wheelItemMode') }] : []),
        ],
      });
      if (kind === 'slots') {
        mode.node.hidden = true;
        mode.input.disabled = true;
      }
      const target = numeric('targetRtp', game.targetRtp, 0, 100, 0.001);
      const minimum = numeric('minBetXp', game.minBetXp, 1, 1000000);
      const maximum = numeric('maxBetXp', game.maxBetXp, 1, 1000000);
      const cap = numeric('maxPayoutXp', game.maxPayoutXp, 1, 1000000000);
      const allowedRoles = roleField('allowedRoleIds', game.allowedRoleIds, roles, {
        multiple: true, all: true,
      });
      const channels = field('allowedChannelIds', (game.allowedChannelIds || []).join(', '));
      const outcomes = field('outcomes', JSON.stringify(game.outcomes, null, 2), { type: 'textarea', rows: 10 });
      const wheelItems = (table) => {
        const total = table.reduce((sum, item) => sum + item.weight, 0);
        const scaled = table.map((item) => ({ ...item, exact: (item.weight / total) * 10000 }));
        const remaining = 10000 - scaled.reduce((sum, item) => sum + Math.floor(item.exact), 0);
        const largest = [...scaled].sort((a, b) => (b.exact % 1) - (a.exact % 1));
        return scaled.map((item) => ({
          id: item.id,
          weight: Math.floor(item.exact) + Number(largest.indexOf(item) < remaining),
          multiplierMilli: item.multiplierMilli,
          name: item.name ?? outcomeLabel(item.id),
          emoji: item.emoji ?? ({
            blank: '💀', one: '⭐', two: '🔥', eight: '💎',
          }[item.id] || '🎁'),
        }));
      };
      const slotItems = game.outcomes;
      const items = ['slots', 'wheel'].includes(kind)
        ? Dashboard.gameItemFields(kind, kind === 'slots' ? slotItems : wheelItems(game.outcomes))
        : null;
      const sample = numeric('betPreview', game.minBetXp, 1);
      const choice = field('choice', game.outcomes[0]?.id, {
        type: 'select', items: game.outcomes.map(({ id }) => ({ id, label: outcomeLabel(id) })),
      });
      const preview = element('div', { class: 'or-game-preview', 'aria-live': 'polite' });
      let acceptedMode = game.mode;
      let editorGuide;
      const read = () => {
        let table;
        if (mode.read() === 'basic') table = basicOutcomes(game, target.read(), kind);
        else if (['reels', 'items'].includes(mode.read())) table = items.read();
        else table = JSON.parse(outcomes.read());
        return {
          ...game,
          enabled: enabled.read(),
          mode: mode.read(),
          targetRtp: mode.read() === 'basic' ? target.read() : game.targetRtp,
          minBetXp: minimum.read(),
          maxBetXp: maximum.read(),
          maxPayoutXp: cap.read(),
          allowedRoleIds: allowedRoles.read(),
          allowedChannelIds: channels.read().split(',').map((id) => id.trim()).filter(Boolean),
          outcomes: table,
        };
      };
      const update = () => {
        outcomes.node.hidden = mode.read() !== 'advanced';
        items?.activate(['reels', 'items'].includes(mode.read()));
        target.input.disabled = mode.read() !== 'basic';
        target.node.querySelector('label').textContent = t(mode.read() === 'basic' ? 'targetRtp' : 'theoreticalRtp');
        choice.node.hidden = !['oddEven', 'dice'].includes(kind);
        if (editorGuide) editorGuide.hidden = ['reels', 'items'].includes(mode.read());
        try {
          const next = read();
          const calculated = gamePreview(next, sample.read(), kind, choice.read());
          if (mode.read() !== 'basic') target.input.value = calculated.theoretical;
          preview.replaceChildren(
            ...(editorGuide ? [editorGuide] : []),
            pairs([
              ['actualRtp', `${number(calculated.actual)}%`], ['maxLoss', xpNumber(calculated.maxLoss)],
              ['maxWin', xpNumber(calculated.maxWin)],
            ]),
            element('div', { class: 'or-table-scroll' }, [
              element('table', {}, [
                element('caption', { text: t(kind) }),
                element('thead', {}, [element('tr', {}, ['result', ...(mode.read() === 'reels' ? ['symbolProbability', 'matchProbability'] : ['probability']), 'multiplier', 'payout'].map((key) => element('th', { scope: 'col', text: t(key) })))]),
                element('tbody', {}, calculated.rows.map((row) => element('tr', {}, [
                  element('th', { scope: 'row', text: row.name ? `${row.emoji} ${row.name}` : `${SLOT_SYMBOLS.find(({ id }) => id === row.id)?.emoji || ''} ${outcomeLabel(row.id)}${row.matchCount ? ` · ${t(row.matchCount === 2 ? 'pairMatch' : 'tripleMatch')}` : ''}` }),
                  ...(mode.read() === 'reels' ? [element('td', { text: `${number(row.appearanceProbability * 100)}%` })] : []),
                  element('td', { text: `${number(row.probability * 100, { maximumFractionDigits: 10 })}%` }),
                  element('td', { text: number(row.multiplierMilli / 1000) }),
                  element('td', { text: `${xpNumber(row.payout)} ${t('xpUnit')}` }),
                ]))),
              ]),
            ]),
          );
          validateGame(next, kind);
        } catch (error) {
          preview.replaceChildren(...(editorGuide ? [editorGuide] : []), element('p', {
            class: 'or-error',
            text: t(['gamePrecision', 'gameProbabilities'].includes(error.message) ? error.message : 'invalidGame'),
          }));
        }
      };
      const changeMode = async (requestedMode) => {
        mode.input.value = acceptedMode;
        if (!(await confirmAction('mode', p('modeConfirm')))) return false;
        if (['advanced', 'items', 'reels'].includes(requestedMode)) {
          try {
            if (requestedMode === 'reels') items.set(SLOT_SYMBOLS);
            else {
              const table = acceptedMode === 'basic' ? basicOutcomes(game, target.read(), kind) : read().outcomes;
              if (requestedMode === 'items') items.set(wheelItems(table));
              else {
                const legacy = table.map(({ id, weight, multiplierMilli }) => ({
                  id, weight, multiplierMilli,
                }));
                outcomes.input.value = JSON.stringify(legacy, null, 2);
              }
            }
          } catch (error) {
            preview.replaceChildren(element('p', { class: 'or-error', text: t(error.message === 'gamePrecision' ? 'gamePrecision' : 'invalidGame') }));
            return false;
          }
        }
        acceptedMode = requestedMode;
        mode.input.value = requestedMode;
        update();
        mode.input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      };
      mode.input.addEventListener('change', () => changeMode(mode.read()));
      if (items && kind === 'wheel') {
        const edit = button(kind === 'slots' ? 'editSlotProbabilities' : 'editWheelItems', async () => {
          if (!(await changeMode(kind === 'slots' ? 'reels' : 'items'))) return;
          items.node.scrollIntoView({ behavior: 'smooth', block: 'start' });
          items.node.querySelector('input:not(:disabled)')?.focus({ preventScroll: true });
        });
        editorGuide = element('div', { class: 'or-game-editor-entry' }, [p('gamePreviewReadOnly'), edit]);
      }
      const controls = [
        enabled, mode, target, ...(items ? [items] : []), minimum, maximum, cap,
        allowedRoles, channels, outcomes, sample, choice,
      ];
      const group = element('fieldset', { class: 'or-game-fields' }, [
        element('legend', { text: t(kind) }), ...controls.map((item) => item.node),
        ...(kind === 'slots' ? [button('slotDefaults', () => {
          items.set(SLOT_SYMBOLS);
          update();
          group.dispatchEvent(new Event('input', { bubbles: true }));
        }, 'or-secondary')] : []),
        preview,
      ]);
      group.addEventListener('input', update);
      group.addEventListener('change', update);
      update();
      return {
        kind, node: group, read, update,
      };
    });
    const tabs = element('div', { class: 'or-tabs or-management-tabs', role: 'tablist', 'aria-label': t('gameKind') });
    editors.forEach((editor) => {
      editor.panel = element('div', {
        id: `or-game-panel-${editor.kind}`, role: 'tabpanel', 'aria-labelledby': `or-game-tab-${editor.kind}`,
      }, [editor.node]);
    });
    const show = (kind) => {
      editors.forEach((editor) => { editor.panel.hidden = editor.kind !== kind; });
      [...tabs.children].forEach((tab) => {
        const selected = tab.dataset.kind === kind;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });
    };
    editors.forEach(({ kind }, index) => {
      const tab = button(kind, () => show(kind), 'or-secondary', {
        id: `or-game-tab-${kind}`, role: 'tab', 'aria-controls': `or-game-panel-${kind}`,
      });
      tab.dataset.kind = kind;
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        let next = (index + (event.key === 'ArrowRight' ? 1 : editors.length - 1)) % editors.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = editors.length - 1;
        tabs.children[next].focus();
        show(editors[next].kind);
      });
      tabs.append(tab);
    });
    show(editors[0].kind);
    return {
      draftLayout: 'game-pvp-v1',
      nodes: [p('gameHelp'), p('gameExecutionHelp'), p('gameSelectionHelp'), p('gameTestModeHelp'), tabs,
        ...editors.map(({ panel }) => panel)],
      update: () => editors.forEach((editor) => editor.update()),
      read: () => Object.fromEntries(editors.map(({ kind, read }) => {
        try {
          return [kind, read()];
        } catch (error) {
          show(kind);
          error.gameKind = kind;
          throw error;
        }
      })),
      validate: (next) => Object.entries(next).forEach(([kind, game]) => {
        try {
          validateGame(game, kind);
          const controls = editors.find((editor) => editor.kind === kind).node
            .querySelectorAll('input[name], textarea[name], select[name]');
          if (![...controls].every((input) => input.checkValidity())) throw new Error('invalidGame');
          if (game.allowedChannelIds.length > 100 || game.allowedRoleIds.length > 100
            || game.allowedChannelIds.some((id) => !/^\d{15,20}$/.test(id))
            || new Set(game.allowedChannelIds).size !== game.allowedChannelIds.length) {
            throw new Error('invalid');
          }
        } catch (error) {
          show(kind);
          if (['oddEven', 'dice'].includes(kind) && error.message === 'invalidGame') {
            error.message = 'invalidPvpGame';
          }
          error.gameKind = kind;
          throw error;
        }
      }),
    };
  }

  nicknameSyncPanel() {
    const status = element('p', { role: 'status' });
    const sync = button('sync', async () => {
      sync.disabled = true;
      status.textContent = '';
      try {
        const result = await this.mutate('jobs:sync:first', '/api/jobs/sync', {}, {
          title: 'sync', preview: p('syncHelp'), keyed: false,
        });
        if (result) status.textContent = t('syncRequested');
      } catch { /* mutate displays the error and retains the request for retry. */ } finally {
        sync.disabled = false;
      }
    });
    return card([
      heading('nicknameSync'), p('syncHelp'),
      element('div', { class: 'or-actions' }, [
        sync, element('a', { href: '#/admin/nickname/logs', text: t('viewLogs') }),
      ]),
      status,
    ]);
  }

  async nicknameLogs() {
    const data = await this.client.request('/api/jobs');
    const json = (value) => element('pre', { class: 'or-json', text: JSON.stringify(value, null, 2) });
    const pages = element('div', {}, [json(data)]);
    const panel = card([
      element('a', { href: '#/admin/nickname', text: t('backToNickname') }),
      pages,
    ]);
    this.appendMore(panel, data, '/api/jobs', (items, next) => {
      pages.append(json(next));
    });
    return panel;
  }

  async products() {
    this.roles = null;
    const [data, roles, settings] = await Promise.all([
      this.client.request('/api/shop?manage=true'), this.getRoles(), this.client.request('/api/settings'),
    ]);
    const seen = new Set();
    while (data.nextCursor) {
      if (seen.has(data.nextCursor)) throw new Error(t('error'));
      seen.add(data.nextCursor);
      // Reordering needs a complete snapshot, including products on later pages.
      // eslint-disable-next-line no-await-in-loop
      const page = await this.client.request(`/api/shop?manage=true&after=${encodeURIComponent(data.nextCursor)}`);
      data.items.push(...page.items);
      data.nextCursor = page.nextCursor;
    }
    let products = data.items || [];
    const categories = shopCategories(data);
    const view = element('div', { class: 'or-product-management' });
    const editorArea = element('div', { class: 'or-product-editor' });
    let activeEditor; let
      categoryEditor;
    const requestId = 'products:reorder';
    let saving = false;
    const available = () => !saving && !this.busy && !this.client.state.requests[requestId];
    const open = async (product, restoring = false) => {
      if (!restoring && this.dirty && !(await confirmAction('dirty', p('leaveConfirm')))) return;
      const value = product || {
        title: '',
        description: '',
        roleId: '',
        priceXp: 1,
        enabled: false,
        categoryId: categories[0].id,
        sortOrder: nextProductSortOrder(products, categories[0].id),
      };
      const id = `product:${product?.id || 'new'}`;
      this.client.draft('products:editor', { id: product?.id || 'new' });
      const editor = this.settingEditor('products', { version: product?.version ?? 0, value }, (draft) => (
        Dashboard.productFields(draft, product, roles, categories, () => products)
      ), {
        id,
        path: product ? `/api/products/${encodeURIComponent(product.id)}` : '/api/products',
        method: product ? 'PUT' : 'POST',
        product: true,
      });
      editorArea.replaceChildren(heading(product ? 'editProduct' : 'addProduct'), editor);
      const remove = product ? button('removeProduct', async () => {
        if (!available()) return;
        try {
          const current = products.find((item) => item.id === product.id);
          if (!current) throw new Error(t('stale'));
          const result = await this.mutate(`${id}:remove`, `/api/products/${encodeURIComponent(product.id)}`, {
            version: current.version,
          }, {
            method: 'DELETE',
            title: 'removeProduct',
            actionLabel: 'removeProduct',
            draftId: id,
            preview: [element('p', { text: current.title }), p('removeProductConfirm')],
          });
          if (result) {
            if (this.client.draft('products:editor')?.id === product.id) {
              this.client.clearDraft('products:editor');
            }
            this.success('productRemoved');
            await this.render();
          }
        } catch (error) { this.error(error); }
      }, 'or-secondary or-danger') : null;
      if (remove) editorArea.append(element('div', { class: 'or-actions' }, [remove]));
      activeEditor = product ? { id: product.id, form: editor.querySelector('form'), remove } : null;
      updateControls();
      editorArea.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const list = element('div', { class: 'or-category-groups' });
    const cards = new Map();
    let dragging;
    function updateControls() {
      list.setAttribute('aria-busy', String(saving));
      if (activeEditor) activeEditor.remove.disabled = !available();
      cards.forEach((node) => {
        node.setAttribute('draggable', String(available()));
      });
      categoryEditor?.update();
    }
    const clearDrag = () => {
      dragging = null;
      cards.forEach((node) => node.classList.remove('or-drop-target', 'or-dragging'));
      list.querySelectorAll('.or-category-group').forEach((node) => node.classList.remove('or-drop-target'));
    };
    let reorder;
    const paintOrder = () => {
      list.replaceChildren(...categories.map((category) => {
        const items = products.filter((product) => product.categoryId === category.id);
        const grid = element(
          'div',
          { class: 'or-grid or-product-grid' },
          items.length ? items.map(({ id }) => cards.get(id)) : [p('empty')],
        );
        const group = element('section', {
          class: 'or-category-group', 'data-category-id': category.id,
        }, [element('h2', { text: category.name }), grid]);
        group.addEventListener('dragover', (event) => {
          if (!dragging || !available()) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          group.classList.add('or-drop-target');
        });
        group.addEventListener('dragleave', (event) => {
          if (!group.contains(event.relatedTarget)) group.classList.remove('or-drop-target');
        });
        group.addEventListener('drop', (event) => {
          event.preventDefault();
          group.classList.remove('or-drop-target');
          if (!dragging) return undefined;
          const from = products.findIndex(({ id }) => id === dragging);
          const last = products.findLastIndex((product) => product.categoryId === category.id);
          const to = last < 0 ? products.length - 1 : last + Number(from > last);
          const result = reorder(from, to, category.id);
          clearDrag();
          return result;
        });
        return group;
      }));
    };
    reorder = async (from, to, categoryId) => {
      if (!available() || from < 0 || to < 0 || to >= products.length
        || (from === to && products[from].categoryId === categoryId)) return;
      const previous = products;
      const next = [...products];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, { ...moved, categoryId });
      const items = next.map(({ id, version, categoryId: category }) => (
        { id, version, categoryId: category }
      ));
      products = next;
      paintOrder();
      saving = true;
      clearDrag();
      updateControls();
      try {
        const result = await this.mutate(requestId, '/api/products/reorder', { items }, {
          confirm: false, title: 'sortOrder',
        });
        if (!result) {
          products = previous;
          paintOrder();
          return;
        }
        result.items.forEach((item) => {
          const product = products.find(({ id }) => id === item.id);
          const previousVersion = product.version;
          Object.assign(product, item);
          product.categoryName = categories.find(({ id }) => id === product.categoryId).name;
          if (activeEditor?.id === item.id) {
            activeEditor.form.dispatchEvent(new CustomEvent('productorderchange', {
              detail: { ...item, previousVersion },
            }));
          }
        });
      } catch (error) {
        products = previous;
        paintOrder();
        this.error(error, '/api/products/reorder');
        if (error.status === 409) {
          this.client.forget(requestId);
          this.renderPending();
          if (!this.dirty && this.currentRoute === 'admin/products') await this.render();
        }
        // Uncertain requests remain available for an idempotent retry.
      } finally {
        saving = false;
        updateControls();
      }
    };
    products.forEach((product) => {
      const node = card([
        element('h3', { text: product.title }),
        element('p', { class: 'or-description', text: product.description }),
        pairs([
          ['price', `${xpNumber(product.priceXp)} ${t('xpUnit')}`],
          ['role', product.roleName || roles.find(({ id }) => id === product.roleId)?.name || t('roleUnavailable')],
        ]), product.roleLocked ? badge('roleLocked') : null,
        button('edit', () => open(products.find(({ id }) => id === product.id)), 'or-secondary'),
      ], 'or-product');
      node.setAttribute('data-product-id', product.id);
      node.addEventListener('dragstart', (event) => {
        if (!available()) { event.preventDefault(); return; }
        dragging = product.id;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', product.id);
        node.classList.add('or-dragging');
      });
      node.addEventListener('dragover', (event) => {
        if (!dragging || dragging === product.id || !available()) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        node.classList.add('or-drop-target');
      });
      node.addEventListener('dragleave', (event) => {
        if (!node.contains(event.relatedTarget)) node.classList.remove('or-drop-target');
      });
      node.addEventListener('drop', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const target = products.find((item) => item.id === product.id);
        const result = dragging
          ? reorder(
            products.findIndex(({ id }) => id === dragging),
            products.indexOf(target),
            target.categoryId,
          )
          : undefined;
        clearDrag();
        return result;
      });
      node.addEventListener('dragend', clearDrag);
      cards.set(product.id, node);
    });
    paintOrder();
    updateControls();
    if (settings.sections?.shop) {
      view.append(this.settingEditor('shop', settings.sections.shop, (value) => {
        const simple = this.simpleFields('shop', value, roles);
        const category = Dashboard.categoryFields(value.categories, () => products, available);
        categoryEditor = category;
        return {
          nodes: [...simple.nodes, ...category.nodes],
          read: () => ({ ...simple.read(), categories: category.read() }),
          validate: (next) => { simple.validate(next); category.validate(next.categories); },
          update: category.update,
        };
      }));
    }
    view.append(
      element('div', { class: 'or-actions or-product-toolbar' }, [
        button('addProduct', () => open()), p('productReorderHelp', 'or-muted'),
      ]),
      list,
      editorArea,
    );
    const savedEditor = this.client.draft('products:editor');
    if (savedEditor) {
      const saved = this.client.draft(`product:${savedEditor.id}`);
      if (saved) {
        const product = (data.items || []).find(({ id }) => id === savedEditor.id);
        await open(savedEditor.id === 'new' ? null : product || saved.value, true);
      }
    }
    return view;
  }

  static categoryFields(categories, getProducts = () => [], available = () => true) {
    const list = element('div', { class: 'or-category-editor' });
    const controls = [];
    let add;
    const update = () => {
      if (add) add.disabled = controls.length >= 100 || !available();
      controls.forEach(({ id, remove, note }) => {
        let reason = controls.length <= 1 ? 'categoryLast' : null;
        if (getProducts().some((product) => product.categoryId === id)) reason = 'categoryNotEmpty';
        remove.disabled = Boolean(reason) || !available();
        remove.title = reason ? t(reason) : '';
        note.textContent = reason ? t(reason) : '';
        note.hidden = !reason;
      });
    };
    const append = (category) => {
      const name = field('categoryName', category.name, { required: true, maxlength: 100 });
      const note = p('categoryLast', 'or-muted');
      const node = element('div', { class: 'or-category-row' });
      const remove = button('removeCategory', () => {
        update();
        if (remove.disabled) return;
        controls.splice(controls.findIndex(({ id }) => id === category.id), 1);
        node.remove();
        update();
        list.dispatchEvent(new Event('input', { bubbles: true }));
      }, 'or-secondary or-danger');
      controls.push({
        id: category.id, name, remove, note,
      });
      node.append(name.node, remove, note);
      list.append(node);
      update();
      return name.input;
    };
    categories.forEach(append);
    add = button('addCategory', () => {
      const input = append({ id: crypto.randomUUID(), name: '' });
      update();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }, 'or-secondary', { disabled: categories.length >= 100 });
    update();
    return {
      nodes: [heading('categories'), p('categoryHelp', 'or-muted'), list, add],
      read: () => controls.map(({ id, name }) => ({ id, name: name.read().trim() })),
      validate: (next) => {
        if (next.length < 1 || next.length > 100
          || next.some(({ name }) => !name || name.length > 100)
          || new Set(next.map(({ name }) => name)).size !== next.length) {
          throw new Error('categoryInvalid');
        }
        const retained = new Set(next.map(({ id }) => id));
        if (getProducts().some(({ categoryId }) => !retained.has(categoryId))) {
          throw new Error('categoryNotEmpty');
        }
      },
      update,
    };
  }

  static productFields(value, original, roles, categories, getProducts = () => []) {
    const availableRoles = roles.filter((role) => (
      !role.productRegistered || role.id === original?.roleId
    ));
    const title = field('title', value.title, { required: true, maxlength: 100 });
    const description = field('description', value.description, { type: 'textarea', maxlength: 4096, rows: 6 });
    const category = field('categoryId', value.categoryId ?? categories[0].id, {
      type: 'select',
      required: true,
      items: [{ id: '', label: t('chooseCategory') }, ...categories.map(({ id, name }) => ({ id, label: name }))],
    });
    const role = roleField('role', value.roleId, availableRoles, {
      locked: original?.roleLocked, restricted: true, searchable: true,
    });
    const price = numeric('price', value.priceXp, 1, 1000000000);
    const sort = numeric('sortOrder', value.sortOrder, -1000000, 1000000);
    const enabled = toggle('enabled', value.enabled);
    const fields = [title, description, role, price, sort, category, enabled];
    const preview = element('div', { class: 'or-preview-grid' });
    const read = () => ({
      title: title.read().trim(),
      description: description.read(),
      roleId: role.read(),
      priceXp: price.read(),
      sortOrder: sort.read(),
      categoryId: category.read(),
      enabled: enabled.read(),
    });
    const update = () => {
      const product = read();
      const roleName = roles.find(({ id }) => id === product.roleId)?.name
        || (product.roleId ? t('roleUnavailable') : '—');
      preview.replaceChildren(
        card([
          heading('discordPreview', 3), heading('selectPreview', 4),
          element('div', { class: 'or-select-preview' }, [
            element('strong', { text: product.title || t('title') }),
            element('p', { text: shortDescription(product.description) }),
          ]),
          heading('embedPreview', 4),
          element('div', { class: 'or-embed-preview' }, [
            element('strong', { text: product.title || t('title') }),
            element('p', { class: 'or-description', text: product.description }),
            pairs([['price', `${xpNumber(product.priceXp)} ${t('xpUnit')}`], ['role', roleName]]),
          ]),
        ]),
        card([
          heading('webPreview', 3), element('h4', { text: product.title || t('title') }),
          element('p', { class: 'or-description', text: product.description }),
          element('strong', { class: 'or-price', text: `${xpNumber(product.priceXp)} ${t('xpUnit')}` }),
          element('span', { text: roleName }),
        ], 'or-product or-web-product-preview'),
      );
    };
    fields.forEach(({ input }) => input.addEventListener('input', update));
    category.input.addEventListener('change', () => {
      if (!original) {
        sort.input.value = String(nextProductSortOrder(getProducts(), category.read()));
      }
      update();
    });
    update();
    return {
      draftLayout: 'product-categories-v1',
      nodes: [
        p('unsafeRole'), p('productRoleHelp'), ...fields.map((item) => item.node),
        original?.roleLocked ? p('roleLocked') : null, preview,
      ].filter(Boolean),
      read,
      validate: (product) => {
        if (!validateProduct(product, original, availableRoles, categories)) throw new Error('invalidProduct');
      },
    };
  }
}

function permissionLabel(id) {
  const labels = {
    'activity.manage': 'activity',
    'attendance.manage': 'attendance',
    'lifecycle.manage': 'lifecycle',
    'access.manage': 'access',
    'rolepolicy.manage': 'rolePolicy',
    'gift.manage': 'gift',
    'nickname.manage': 'nickname',
    'levelroles.manage': 'levelroles',
    'forumrewards.manage': 'forumrewards',
    'quiz.manage': 'quiz',
    'personalroles.manage': 'personalroles',
    'sanctions.manage': 'sanctions',
    'embeds.manage': 'embeds',
    'games.manage': 'games',
    'casinoban.manage': 'casinoban',
    'raffle.manage': 'raffle',
    'raffle.execute': 'executeRaffle',
    'xp.adjust': 'xp',
    'shop.manage': 'products',
    'orders.manage': 'orders',
    'admin.view': 'summary',
    'audit.view': 'audit',
    'logs.manage': 'logs',
  };
  return labels[id] || id;
}

function outcomeLabel(id) {
  const labels = {
    lose: 'lose', pair: 'pair', triple: 'triple', blank: 'blank', one: 'one', two: 'two', eight: 'eight',
  };
  return t(labels[id] || id);
}

function translatedStatus(status) {
  const map = {
    pending: 'pending',
    queued: 'queued',
    complete: 'completed',
    completed: 'completed',
    failed: 'failed',
    retrying: 'retrying',
    refunded: 'refunded',
    refund_forfeited: 'refundForfeited',
    review: 'needsReview',
    needs_review: 'needsReview',
    processing: 'pending',
  };
  return status ? t(Object.hasOwn(map, status) ? map[status] : 'unknown') : undefined;
}

export async function mountDashboard(widget, { client } = {}) {
  document.title = t('brand');
  let root = widget.querySelector('.off-record-root');
  if (!root) {
    root = element('div', { class: 'off-record-root' });
    widget.replaceChildren(root);
  }
  let connection = client;
  try { connection ||= new OffRecordClient({ origin: API_ORIGIN }); } catch {
    root.replaceChildren(card([heading('setupTitle', 1), p('configInvalid')], 'or-state'));
    return null;
  }
  const app = new Dashboard(root, connection);
  await app.initialize();
  return app;
}
