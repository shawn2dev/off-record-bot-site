import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard, embedPreview, resolveEmbedDocument } from '../scripts/off-record-dashboard.js';
import {
  can, routeFor, adminRolesFromPermissions, ROUTES, MANAGEMENT_GROUPS, managementTabs,
} from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

const OLD = '858648961811873824';
const NEXT = '1448354755012333713';
class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
    this.style = { setProperty: (key, value) => { this.style[key] = value; } };
    this.dataset = {};
    this.classList = { add() {} };
  }
  setAttribute(key, value) { this[key] = String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  get childNodes() { return this.children; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  reportValidity() { return true; }
  setCustomValidity(message) { this.validationMessage = message; }
  focus() {}
  contains(node) { return this === node || this.children.some((child) => child.contains(node)); }
}
async function withDom(callback) {
  const savedDocument = globalThis.document;
  const savedNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    documentElement: {},
    body: new TestNode('body'),
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = savedDocument;
    globalThis.Node = savedNode;
  }
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const find = (node, tag) => descendants(node).find((child) => child.tagName === tag);

test('embed builder places fields immediately after the body before media and footer', async () => {
  await withDom(async () => {
    const app = new Dashboard(new TestNode('div'), { draft: () => undefined });
    app.embedTemplates = async () => [];
    app.getEmbedMetadata = async () => ({ roles: [], emojis: [] });
    const view = await app.embedBuilderPage();
    const headings = descendants(find(view, 'FORM'))
      .filter((node) => node.tagName === 'H2')
      .map((node) => node.textContent);
    assert.deepEqual(headings, [
      'embedAppearance', 'embedBody', 'embedFields', 'embedMedia', 'embedFooter',
    ].map(t));
  });
});

test('embed inputs display application emojis while preserving the original editable draft text', async () => {
  await withDom(async () => {
    const source = '공지 :bot_dance: <:bot_dance:123456789012345010> `:bot_dance:`';
    const app = new Dashboard(new TestNode('div'), {
      draft: () => ({ name: '공지', document: { content: '', embed: { description: source }, timestamp: false } }),
    });
    app.embedTemplates = async () => [];
    app.getEmbedMetadata = async () => ({
      roles: [], emojis: [{ id: '123456789012345010', name: 'bot_dance', animated: true, source: 'application' }],
    });
    const view = await app.embedBuilderPage();
    const nodes = descendants(view);
    const textarea = nodes.find((node) => node.name === 'embedDescription');
    assert.equal(textarea.value, source);
    assert.equal(textarea.hidden, true);
    const editor = nodes.find((node) => node.id === `${textarea.id}-editor`);
    const images = descendants(editor).filter((node) => node.tagName === 'IMG');
    assert.equal(images.length, 2);
    assert.ok(images.every((node) => node.src.includes('.gif?')));
    assert.deepEqual(images.map((node) => node['data-emoji-token']), [
      ':bot_dance:', '<:bot_dance:123456789012345010>',
    ]);
  });
});

async function withEmojiPicker(callback, names) {
  await withDom(async () => {
    document.getSelection = () => null;
    const labels = names ?? Array.from({ length: 95 }, (_, index) => String(index).padStart(2, '0'));
    const emojis = ['guild', 'application'].flatMap((source, group) => (
      labels.map((name, index) => ({
        id: `${group + 1}2345678901234${String(index).padStart(4, '0')}`,
        name: `${source}_${name}`,
        source,
        animated: false,
      }))
    ));
    const original = structuredClone(emojis);
    let reads = 0;
    const app = new Dashboard(new TestNode('div'), { draft: () => undefined });
    app.embedTemplates = async () => [];
    app.getEmbedMetadata = async () => { reads += 1; return { roles: [], emojis }; };
    const view = await app.embedBuilderPage();
    const nodes = descendants(view);
    const dialog = find(view, 'DIALOG');
    dialog.showModal = () => {};
    const open = nodes.find((node) => node.tagName === 'BUTTON' && node.textContent === t('embedEmojiPick'));
    open.listeners.click();
    const grid = nodes.find((node) => node.className === 'or-emoji-grid');
    const scroll = (top) => {
      Object.assign(grid, { scrollHeight: 1000, clientHeight: 300, scrollTop: top });
      grid.listeners.scroll();
    };
    await callback({
      grid,
      nodes,
      open,
      scroll,
      emojis: original,
      choices: () => grid.children.filter((node) => node.tagName === 'BUTTON'),
      groups: () => grid.children.filter((node) => node.tagName === 'H3').map((node) => node.textContent),
      search: nodes.find((node) => node.name === 'embedEmojiSearch'),
      source: nodes.find((node) => node.name === 'embedEmojiSource'),
    });
    assert.equal(reads, 1);
    assert.deepEqual(emojis, original);
  });
}

test('emoji scrolling adds source headings once across batches without replacing choices', async () => {
  await withEmojiPicker(({
    grid, nodes, scroll, emojis, choices, groups,
  }) => {
    assert.equal(nodes.some((node) => node.tagName === 'BUTTON' && node.textContent === t('embedMore')), false);
    assert.equal(choices().length, 80);
    assert.deepEqual(groups(), [t('embedEmojiApplication')]);
    const first = choices()[0];
    scroll(400);
    assert.equal(choices().length, 80);
    scroll(680);
    assert.equal(choices().length, 160);
    assert.equal(choices()[0], first);
    assert.equal(grid.scrollTop, 680);
    scroll(680);
    assert.equal(choices().length, 190);
    scroll(680);
    assert.equal(choices().length, 190);
    assert.deepEqual(groups(), [t('embedEmojiApplication'), t('embedEmojiGuild')]);
    const boundary = grid.children.findIndex((node) => node.tagName === 'H3' && node.textContent === t('embedEmojiGuild'));
    assert.equal(grid.children[boundary - 1], choices()[94]);
    assert.equal(grid.children[boundary + 1], choices()[95]);
    const expected = [...emojis.slice(95), ...emojis.slice(0, 95)];
    assert.deepEqual(choices().map((node) => node['aria-label']), expected.map((emoji) => `:${emoji.name}:`));
  });
});

test('emoji source headings do not consume choices when a source starts a new scroll batch', async () => {
  await withEmojiPicker(({
    grid, scroll, choices, groups,
  }) => {
    assert.equal(choices().length, 80);
    assert.deepEqual(groups(), [t('embedEmojiApplication')]);
    scroll(680);
    assert.equal(choices().length, 160);
    assert.deepEqual(groups(), [t('embedEmojiApplication'), t('embedEmojiGuild')]);
    assert.equal(grid.children[81].textContent, t('embedEmojiGuild'));
    assert.equal(choices()[80]['aria-label'], ':guild_00:');
    assert.equal(choices()[159]['aria-label'], ':guild_79:');
  }, Array.from({ length: 80 }, (_, index) => String(index).padStart(2, '0')));
});

test('emoji names sort alphabetically ignoring case within bot-first, source-filtered and search lists', async () => {
  await withEmojiPicker(({ choices, source, search }) => {
    const names = ['Alpha', 'alpha', 'beta', 'zulu'];
    const labels = (id, values = names) => values.map((name) => `:${id}_${name}:`);
    const namesInOrder = () => choices().map((node) => node['aria-label']);
    assert.deepEqual(namesInOrder(), [...labels('application'), ...labels('guild')]);
    ['application', 'guild'].forEach((id) => {
      source.value = id;
      source.listeners.input();
      assert.deepEqual(namesInOrder(), labels(id));
    });
    source.value = '';
    source.listeners.input();
    search.value = 'AL';
    search.listeners.input();
    assert.deepEqual(namesInOrder(), [
      ...labels('application', ['Alpha', 'alpha']), ...labels('guild', ['Alpha', 'alpha']),
    ]);
  }, ['zulu', 'beta', 'Alpha', 'alpha']);
});

test('emoji search, source changes and reopening reset scroll loading and handle no matches', async () => {
  await withEmojiPicker(({
    grid, open, scroll, search, source, emojis, choices, groups,
  }) => {
    scroll(680);
    source.value = 'guild';
    source.listeners.input();
    assert.equal(choices().length, 80);
    assert.deepEqual(groups(), [t('embedEmojiGuild')]);
    assert.equal(grid.scrollTop, 0);
    scroll(680);
    assert.deepEqual(choices().map((node) => node['aria-label']), emojis.slice(0, 95).map((emoji) => `:${emoji.name}:`));
    source.value = '';
    source.listeners.input();
    search.value = 'APPLICATION_';
    search.listeners.input();
    assert.equal(choices().length, 80);
    assert.deepEqual(groups(), [t('embedEmojiApplication')]);
    assert.equal(grid.scrollTop, 0);
    scroll(680);
    assert.equal(choices().length, 95);
    search.value = emojis[0].id;
    search.listeners.input();
    assert.deepEqual(choices().map((node) => node['aria-label']), [':guild_00:']);
    search.value = 'missing-emoji';
    search.listeners.input();
    scroll(680);
    assert.equal(grid.textContent, t('embedEmojiEmpty'));
    assert.deepEqual(groups(), []);
    search.value = '';
    search.listeners.input();
    scroll(680);
    open.listeners.click();
    assert.equal(choices().length, 80);
    assert.deepEqual(groups(), [t('embedEmojiApplication')]);
    assert.equal(grid.scrollTop, 0);
  });
});

async function withEmbedManager(callback) {
  const savedWindow = globalThis.window;
  try {
    await withDom(async () => {
      const timers = [];
      globalThis.window = { setInterval: (handler) => { timers.push(handler); return timers.length; } };
      globalThis.document.querySelector = () => null;
      globalThis.document.createElement = (tag) => {
        const node = new TestNode(tag);
        if (tag === 'select') node.append = (...children) => {
          node.children.push(...children);
          node.value = (node.children.find((child) => Object.hasOwn(child, 'selected'))
            || node.children[0])?.value || '';
        };
        return node;
      };
      const drafts = new Map();
      const calls = [];
      const mutations = [];
      const posts = [1, 2].map((id) => ({
        id: String(id), name: `post-${id}`, templateId: '1', channelId: 'channel',
        messageId: `message-${id}`, version: 1, state: 'synced', deleting: false,
      }));
      const app = new Dashboard(new TestNode('div'), {
        draft(id, value) {
          if (value !== undefined) drafts.set(id, value);
          return drafts.get(id);
        },
        clearDraft: (id) => drafts.delete(id),
        async request(path) {
          calls.push(path);
          return path.endsWith('/channels')
            ? { items: [{ id: 'channel', name: 'notice', sendable: true }] }
            : { items: structuredClone(posts), nextCursor: null };
        },
      });
      app.me = { guildId: 'guild' };
      app.embedTemplates = async () => [
        { id: '1', name: 'template-1' }, { id: '2', name: 'template-2' },
      ];
      app.actionForm = () => new TestNode('form');
      app.error = (error) => { throw error; };
      app.mutate = async (id, path, body) => {
        mutations.push({ path, body });
        const post = posts.find((item) => path.endsWith(`/${item.id}`));
        assert.equal(body.version, post.version);
        Object.assign(post, body, { version: post.version + 1 });
        app.client.clearDraft(id);
        app.markDirty(id, false);
        return { id: post.id, version: post.version };
      };
      const view = await app.embedManagerPage();
      const rows = () => find(view, 'TBODY').children;
      const input = (row, name) => descendants(row).find((node) => node.name === name);
      await callback({ app, view, rows, input, posts, drafts, calls, mutations, timers });
    });
  } finally { globalThis.window = savedWindow; }
}

test('posted embeds edit names inline with a separate second-column link and preserve other drafts', async () => {
  await withEmbedManager(async ({
    app, view, rows, input, drafts, mutations,
  }) => {
    drafts.set('embed:post:2', {
      name: 'obsolete-rename', originalName: 'post-2',
      templateId: '2', originalTemplateId: '1', version: 1,
    });
    const refresh = descendants(view).find((node) => node.tagName === 'BUTTON' && node.textContent === t('embedRefresh'));
    await refresh.listeners.click();
    const [first, second] = rows();
    assert.equal(first.children.length, 6);
    assert.equal(find(first.children[1], 'A').textContent, '보기');
    assert.equal(find(first, 'A').href, 'https://discord.com/channels/guild/channel/message-2');
    assert.equal(descendants(view).some((node) => node.name === 'embedMessageId'), false);
    input(first, 'embedPostName').value = 'renamed-post';
    first.listeners.input();
    input(second, 'embedPostName').value = 'other-draft';
    input(second, 'embedTemplate').value = '2';
    second.listeners.input();
    const form = find(first, 'FORM');
    assert.equal(input(first, 'embedPostName').form, form.id);
    assert.equal(input(first, 'embedTemplate').form, form.id);
    await form.listeners.submit({ preventDefault() {} });
    assert.deepEqual(mutations, [{
      path: '/api/embeds/posts/2', body: { version: 1, name: 'renamed-post', templateId: '2' },
    }]);
    assert.equal(drafts.has('embed:post:2'), false);
    assert.equal(app.dirtyForms.has('embed:post:2'), false);
    assert.equal(drafts.get('embed:post:1').templateId, '2');
    assert.equal(drafts.get('embed:post:1').name, 'other-draft');
    assert.equal(app.dirtyForms.has('embed:post:1'), true);
  });
});

test('posted embed template drafts pause polling and require reverting before stale edits can save', async () => {
  await withEmbedManager(async ({
    app, view, rows, input, posts, calls, mutations, timers,
  }) => {
    const row = rows()[0];
    input(row, 'embedPostName').value = 'draft-name';
    input(row, 'embedTemplate').value = '2';
    row.listeners.input();
    const before = calls.length;
    timers[0]();
    assert.equal(calls.length, before);
    posts[1].name = 'server-update';
    posts[1].version = 2;
    const refresh = descendants(view).find((node) => node.tagName === 'BUTTON' && node.textContent === t('embedRefresh'));
    await refresh.listeners.click();
    const stale = rows()[0];
    assert.equal(input(stale, 'embedPostName').value, 'draft-name');
    assert.equal(input(stale, 'embedTemplate').value, '2');
    const form = find(stale, 'FORM');
    const save = form.children.find((node) => node.textContent === t('embedSavePost'));
    assert.equal(save.disabled, true);
    await form.listeners.submit({ preventDefault() {} });
    assert.equal(mutations.length, 0);
    form.children.find((node) => node.textContent === t('embedResetPost')).listeners.click();
    assert.equal(input(rows()[0], 'embedPostName').value, 'server-update');
    assert.equal(input(rows()[0], 'embedTemplate').value, '1');
    assert.equal(app.dirtyForms.has('embed:post:2'), false);
  });
});

test('unposted embeds keep editable names without a premature Discord viewing link', async () => {
  await withEmbedManager(async ({
    app, view, rows, input, posts,
  }) => {
    Object.assign(posts[1], { templateId: '2', version: 2, messageId: null, state: 'pending' });
    const refresh = descendants(view).find((node) => node.tagName === 'BUTTON' && node.textContent === t('embedRefresh'));
    await refresh.listeners.click();
    const row = rows()[0];
    assert.equal(input(row, 'embedPostName').value, 'post-2');
    assert.equal(find(row.children[1], 'A'), undefined);
    assert.equal(input(row, 'embedTemplate').value, '2');
    assert.equal(app.dirtyForms.has('embed:post:2'), false);
  });
});

test('embed previews keep unsafe URLs and markup inert while displaying inline fields and media', async () => {
  await withDom(() => {
    const preview = embedPreview({
      embed: {
        title: '<script>alert(1)</script>', url: 'javascript:alert(1)',
        description: '**강조** [링크](https://user:password@example.com/) <img onerror=alert(1)>',
        thumbnail: { url: 'data:image/svg+xml,<svg onload=alert(1)>' },
        image: { url: 'https://example.com/image.png' },
        fields: [{ name: '필드', value: '내용', inline: true }],
      },
    });

    const nodes = descendants(preview);
    assert.equal(nodes.some((node) => ['SCRIPT', 'A', 'SVG'].includes(node.tagName)), false);
    assert.ok(preview.textContent.includes('<script>alert(1)</script>'));
    assert.ok(nodes.some((node) => node.tagName === 'STRONG' && node.textContent === '강조'));
    assert.ok(nodes.some((node) => node.className === 'or-embed-preview-inline'));
    const images = nodes.filter((node) => node.tagName === 'IMG');
    assert.equal(images.length, 1);
    assert.equal(images[0].src, 'https://example.com/image.png');
    assert.equal(images[0].referrerpolicy, 'no-referrer');
  });
});

const embedMetadata = {
  roles: [{ id: '111111111111111111', name: '운영진', color: 0x9b59b6 }],
  emojis: [
    { id: '222222222222222222', name: 'party', animated: false },
    { id: '333333333333333333', name: 'dance', animated: true },
  ],
};

test('embed previews render Discord headings, subtext, quotes and nested lists only at valid line starts', async () => {
  await withDom(() => {
    const description = '# 제목\n## 부제목\n### 작은 제목\n-# 작은 설명\n'
      + '앞 # 일반 텍스트\n#### 미지원 제목\n\\# 이스케이프\n#공백 없음\n'
      + '> **인용**\n> __다음 줄__\n- 항목\n  * 하위 항목\n일반\n3. 세 번째\n'
      + '>>> 여러 줄\n두 번째 줄\n**마지막 줄**';
    const source = { content: '# 메시지 제목', embed: { description } };
    const before = structuredClone(source);
    const nodes = descendants(embedPreview(source));
    assert.deepEqual(nodes.filter((node) => /^H[123]$/.test(node.tagName))
      .map((node) => node.textContent), ['메시지 제목', '제목', '부제목', '작은 제목']);
    assert.equal(find(nodes.find((node) => node.className === 'or-embed-description'), 'SMALL').textContent, '작은 설명');
    const quotes = nodes.filter((node) => node.tagName === 'BLOCKQUOTE');
    assert.deepEqual(quotes.map((node) => node.textContent), ['인용\n다음 줄', '여러 줄\n두 번째 줄\n마지막 줄']);
    const lists = nodes.filter((node) => node.tagName === 'UL');
    assert.equal(lists.length, 2);
    assert.equal(lists[0].children[0].children[1], lists[1]);
    assert.match(nodes[0].textContent, /인용\n다음 줄항목하위 항목일반/);
    assert.equal(find(embedPreview(source), 'OL').children[0].value, '3');
    assert.match(nodes.find((node) => node.className === 'or-embed-description').textContent,
      /앞 # 일반 텍스트\n#### 미지원 제목\n# 이스케이프\n#공백 없음/);
    assert.deepEqual(source, before);
  });
});

test('embed previews combine emphasis, underline, strike, spoilers, links, roles and emoji while preserving code and escapes', async () => {
  await withDom(() => {
    const description = '__**굵게 *기울임***__ ~~취소~~ ***둘 다*** _기울임_ '
      + '||**비밀** :dance:|| [**링크**](https://example.com/:dance:) '
      + '**<@&111111111111111111> :party:** \\*\\*그대로\\*\\* '
      + '`**코드** :dance:`\n```js\n# 코드 제목\n**코드** :dance:\n```';
    const nodes = descendants(embedPreview({ embed: { description } }, embedMetadata));
    const underline = nodes.find((node) => node.tagName === 'U');
    assert.equal(find(underline, 'STRONG').textContent, '굵게 기울임');
    assert.equal(find(underline, 'EM').textContent, '기울임');
    assert.ok(nodes.some((node) => node.tagName === 'S' && node.textContent === '취소'));
    assert.ok(nodes.some((node) => node.tagName === 'EM' && node.textContent === '둘 다'));
    assert.equal(nodes.filter((node) => node.className === 'or-embed-custom-emoji').length, 2);
    assert.equal(nodes.filter((node) => node.className === 'or-embed-role').length, 1);
    assert.equal(find(embedPreview({ embed: { description } }, embedMetadata), 'A').textContent, '링크');
    assert.ok(nodes.some((node) => node.tagName === 'CODE' && node.textContent === '**코드** :dance:'));
    assert.ok(nodes.some((node) => node.tagName === 'CODE' && node.textContent === '# 코드 제목\n**코드** :dance:'));
    assert.equal(nodes.filter((node) => /^H[123]$/.test(node.tagName)).length, 0);
    assert.ok(nodes[0].textContent.includes('**그대로**'));
    assert.equal(nodes.some((node) => ['STRONG', 'EM'].includes(node.tagName)
      && node.textContent === '그대로'), false);
    const spoiler = nodes.find((node) => node.className === 'or-embed-spoiler');
    assert.equal(spoiler['aria-expanded'], 'false');
    spoiler.listeners.click();
    assert.equal(spoiler['aria-expanded'], 'true');
    assert.equal(spoiler.children[0]['aria-hidden'], 'false');
    spoiler.listeners.keydown({ key: ' ', preventDefault() {} });
    assert.equal(spoiler['aria-expanded'], 'false');
  });
});

test('embed previews retain multiline emphasis and escaped delimiters without treating code spans as fenced blocks', async () => {
  await withDom(() => {
    const preview = embedPreview({ embed: {
      description: '**첫 줄\n둘째 줄**\n___밑줄과 기울임___\n**별표\\** 포함**\n'
        + '` ```코드``` **그대로** `\n** 미완성\n##공백 없음',
      fields: [{ name: '**이름**', value: '> ~~필드 인용~~', inline: false }],
    } });
    const nodes = descendants(preview);
    assert.ok(nodes.some((node) => node.tagName === 'STRONG' && node.textContent === '첫 줄\n둘째 줄'));
    assert.ok(nodes.some((node) => node.tagName === 'STRONG' && node.textContent === '별표** 포함'));
    assert.ok(nodes.some((node) => node.tagName === 'U' && find(node, 'EM')?.textContent === '밑줄과 기울임'));
    assert.equal(nodes.filter((node) => node.tagName === 'PRE').length, 0);
    assert.equal(find(preview, 'CODE').textContent, ' ```코드``` **그대로** ');
    assert.match(preview.textContent, /\*\* 미완성\n##공백 없음/);
    assert.equal(find(find(preview, 'BLOCKQUOTE'), 'S').textContent, '필드 인용');
  });
});

test('embed previews keep fenced code and subsequent text inside single and multiline quotes', async () => {
  await withDom(() => {
    const preview = embedPreview({ embed: { description:
      '> ```js\n> # 코드 제목\n> ```\n일반 본문\n'
      + '>>> **전체 인용**\n```txt\n## 코드 제목\n```\n마지막 인용',
    } });
    const quotes = descendants(preview).filter((node) => node.tagName === 'BLOCKQUOTE');
    assert.equal(quotes.length, 2);
    assert.equal(find(quotes[0], 'CODE').textContent, '# 코드 제목');
    assert.equal(find(quotes[1], 'CODE').textContent, '## 코드 제목');
    assert.match(quotes[1].textContent, /마지막 인용$/);
    assert.equal(quotes[0].textContent.includes('일반 본문'), false);
    assert.ok(preview.textContent.includes('일반 본문'));
    assert.equal(descendants(preview).filter((node) => /^H[123]$/.test(node.tagName)).length, 0);
  });
});

test('embed previews resolve colored roles and animated emoji aliases without interpreting code or link URLs', async () => {
  await withDom(() => {
    const description = '**<@&111111111111111111> :dance:** <:dance:333333333333333333> :party:'
      + ' `<@&111111111111111111> :dance:` [링크](https://example.com/:dance:)'
      + '\n```:dance: <@&111111111111111111>```';
    const preview = embedPreview({ embed: { description } }, embedMetadata);
    const nodes = descendants(preview);
    const mentions = nodes.filter((node) => node.className === 'or-embed-role');
    assert.equal(mentions.length, 1);
    assert.equal(mentions[0].textContent, '@운영진');
    assert.equal(mentions[0].style.color, '#9b59b6');
    const images = nodes.filter((node) => node.className === 'or-embed-custom-emoji');
    assert.equal(images.length, 3);
    assert.equal(images.filter((node) => node.src.includes('.gif?')).length, 2);
    assert.equal(find(preview, 'A').href, 'https://example.com/:dance:');
    assert.equal(nodes.filter((node) => node.tagName === 'CODE').length, 2);
    assert.ok(nodes.some((node) => node.tagName === 'CODE' && node.textContent.includes(':dance:')));
  });
});

test('embed mentions render in every text area and emoji resolution preserves author input and URLs', async () => {
  await withDom(() => {
    const value = '<@&111111111111111111> :party:';
    const documentValue = {
      content: value, timestamp: false,
      embed: {
        title: value, description: value, author: { name: value },
        footer: { text: value }, fields: [{ name: value, value, inline: true }],
        image: { url: 'https://example.com/:party:' },
      },
    };
    const before = structuredClone(documentValue);
    const nodes = descendants(embedPreview(documentValue, embedMetadata));
    assert.equal(nodes.filter((node) => node.className === 'or-embed-role').length, 7);
    assert.equal(nodes.filter((node) => node.className === 'or-embed-custom-emoji').length, 7);
    const resolved = resolveEmbedDocument(documentValue, embedMetadata);
    assert.equal(resolved.content, '<@&111111111111111111> <:party:222222222222222222>');
    assert.equal(resolved.embed.image.url, documentValue.embed.image.url);
    assert.deepEqual(documentValue, before);
    assert.equal(resolveEmbedDocument({
      ...documentValue, content: ':missing: `<:dance:333333333333333333>`',
    }, embedMetadata).content, ':missing: `<:dance:333333333333333333>`');
    assert.throws(() => resolveEmbedDocument(documentValue, {
      ...embedMetadata,
      emojis: [...embedMetadata.emojis, { id: '444444444444444444', name: 'party', animated: true }],
    }), /같은 이름/);
  });
});

const makeApp = () => {
  const calls = [];
  const mutations = [];
  const errors = [];
  let changed = false;
  return {
    calls, mutations, errors, changed: () => changed,
    client: {
      draft: () => ({ guildId: NEXT }),
      request: async (path, options) => {
        calls.push([path, options]);
        const current = { guildId: OLD, guildName: '테스트 서버', version: 3, pendingRaffles: 2 };
        return path.endsWith('/preview')
          ? { ...current, target: { guildId: NEXT, guildName: '운영 서버', memberCount: 450 } }
          : current;
      },
    },
    markDirty() {},
    mutate: async (...args) => { mutations.push(args); return { guildId: NEXT }; },
    guildChanged: () => { changed = true; },
    error: (...args) => errors.push(args),
  };
};

test('brand and error-page home links open personal history while explicit shop routes still render the shop', async () => {
  const previousWindow = globalThis.window;
  try {
    await withDom(async () => {
      globalThis.window = { location: { hash: '' } };
      const app = new Dashboard(new TestNode('div'), {});
      app.navigation = () => {};
      app.shell();
      const brand = descendants(app.root).find((node) => node.className === 'or-brand');
      assert.equal(brand.href, '#/me');
      app.me = { permissions: [] };
      const rendered = [];
      app.profile = async () => { rendered.push('me'); return new TestNode('section'); };
      app.shop = async () => { rendered.push('shop'); return new TestNode('section'); };
      for (const [hash, expected] of [['', 'me'], ['#/', 'me'], ['#/shop', 'shop'], ['#/me', 'me']]) {
        globalThis.window.location.hash = hash;
        await app.render();
        assert.equal(app.currentRoute, expected);
        assert.equal(rendered.at(-1), expected);
        assert.equal(globalThis.document.title, `${t(expected)} · ${t('brand')}`);
      }
      for (const hash of ['#/unknown', '#/admin']) {
        globalThis.window.location.hash = hash;
        await app.render();
        assert.equal(find(app.content, 'A').href, '#/me');
      }
      assert.deepEqual(rendered, ['me', 'me', 'shop', 'me']);
    });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('member navigation shows separate XP history between personal records and rankings for all account types', async () => {
  await withDom(async () => {
    for (const account of [{ permissions: [] }, { permissions: ['admin.view'] }, { owner: true }]) {
      const app = {
        me: { ...account, user: { displayName: '회원' } },
        nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
        currentRoute: 'ranking',
        client: { hasDrafts: () => false },
      };
      Dashboard.prototype.navigation.call(app);
      const heading = app.nav.children.findIndex((child) => child.textContent === t('member'));
      const links = app.nav.children.slice(heading + 1);
      assert.deepEqual(links.map((child) => [child.href, child.textContent]), [
        ['#/me', t('me')], ['#/ledger', t('ledgerTitle')], ['#/ranking', t('ranking')], ['#/shop', t('shop')],
      ]);
      assert.equal(links[2]['aria-current'], 'page');
    }
  });
});

test('server operations navigation sorts Korean titles while preserving other groups, permissions and routes', async () => {
  const originalRoutes = ROUTES.map((route) => [...route]);
  const ownerRoutes = [
    'admin/lifecycle', 'admin/personalroles', 'admin/games', 'admin/xp', 'admin/audit',
    'admin/nickname', 'admin/logs', 'admin/gift', 'admin/products', 'admin', 'admin/embeds', 'admin/attendance',
  ];
  await withDom(async () => {
    for (const [account, expected] of [
      [{ owner: true }, ownerRoutes],
      [{
        permissions: ['xp.adjust', 'nickname.manage', 'logs.manage', 'attendance.manage', 'guild.manage'],
      }, ['admin/xp', 'admin/nickname', 'admin/logs', 'admin/attendance']],
    ]) {
      const app = {
        me: { ...account, user: { displayName: '회원' } },
        nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
        currentRoute: 'admin/xp',
        client: { hasDrafts: () => false },
      };
      Dashboard.prototype.navigation.call(app);
      assert.deepEqual(
        app.nav.children.filter((child) => child.tagName === 'P').map((child) => child.textContent),
        (account.owner ? ['ownerGroup', 'management', 'member'] : ['management', 'member']).map((key) => t(key)),
      );
      const management = app.nav.children.findIndex((child) => child.textContent === t('management'));
      const member = app.nav.children.findIndex((child) => child.textContent === t('member'));
      const links = app.nav.children.slice(management + 1, member);
      assert.deepEqual(links.map((child) => child.href.slice(2)), expected);
      assert.equal(links.find((child) => child.href === '#/admin/xp')['aria-current'], 'page');
      assert.deepEqual(
        app.nav.children.slice(member + 1).map((child) => child.href),
        ['#/me', '#/ledger', '#/ranking', '#/shop'],
      );
      if (account.owner) {
        assert.equal(links.length, 12);
        assert.deepEqual(links.map((child) => child.textContent), [
          'lifecycle', 'personalroles', 'games', 'xp', 'audit',
          'levelAutomation', 'logs', 'commandSettings', 'shopManagement', 'summary', 'embeds', 'activityRewards',
        ].map((key) => t(key)));
        assert.deepEqual(
          app.nav.children.slice(1, management).map((child) => child.href),
          ['#/admin/access', '#/owner/guild', '#/owner/rolepolicy', '#/owner/hosting'],
        );
      }
      assert.equal(app.nav.children.some((child) => child.href === '#/admin/nickname/logs'), false);
    }
  });
  assert.deepEqual(ROUTES, originalRoutes);
});

test('grouped menus open permitted tabs and stay active for direct and nested routes', async () => {
  await withDom(async () => {
    for (const group of MANAGEMENT_GROUPS) {
      for (const [id] of group.tabs) {
        const app = {
          me: { permissions: [routeFor(`#/${id}`)[2]], user: { displayName: '관리자' } },
          nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
          currentRoute: id,
          client: { hasDrafts: () => false },
        };
        Dashboard.prototype.navigation.call(app);
        const management = app.nav.children.findIndex((child) => child.textContent === t('management'));
        const member = app.nav.children.findIndex((child) => child.textContent === t('member'));
        const links = app.nav.children.slice(management + 1, member);
        assert.deepEqual(links.map((child) => [child.href, child.textContent]), [[`#/${id}`, t(group.title)]]);
        assert.equal(links[0]['aria-current'], 'page');
        app.currentRoute = group.tabs.find(([path]) => path !== id)[0];
        Dashboard.prototype.navigation.call(app);
        if (routeFor(`#/${app.currentRoute}`)[2] === routeFor(`#/${id}`)[2]) {
          const selected = app.nav.children.find((child) => child.href === `#/${app.currentRoute}`);
          assert.equal(selected['aria-current'], 'page');
        } else {
          const denied = app.nav.children.find((child) => child.href === `#/${id}`);
          assert.equal(denied['aria-current'], undefined);
        }
      }
    }
    for (const currentRoute of ['admin/forumrewards', 'admin/levelroles', 'admin/orders', 'admin/nickname/logs']) {
      const app = {
        me: { owner: true, user: { displayName: '오너' } },
        nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
        currentRoute,
        client: { hasDrafts: () => false },
      };
      Dashboard.prototype.navigation.call(app);
      const group = MANAGEMENT_GROUPS.find(({ tabs }) => (
        tabs.some(([id]) => currentRoute === id || currentRoute.startsWith(`${id}/`))
      ));
      const selected = app.nav.children.find((child) => child.textContent === t(group.title));
      assert.equal(selected['aria-current'], 'page');
      assert.equal(selected.href, `#/${currentRoute === 'admin/nickname/logs' ? 'admin/nickname' : currentRoute}`);
    }
  });
});

test('grouped pages render only their selected tab and preserve direct route titles and permissions', async () => {
  const previousWindow = globalThis.window;
  try {
    await withDom(async () => {
      globalThis.window = { location: { hash: '' } };
      const app = new Dashboard(new TestNode('div'), { hasDrafts: () => false });
      app.me = { owner: true, user: { displayName: '오너' } };
      app.renderPending = () => {};
      app.shell();
      const loaded = [];
      app.settingsPage = async (id) => { loaded.push(id); return new TestNode('section'); };
      app.products = async () => { loaded.push('products'); return new TestNode('section'); };
      app.orderPage = async () => { loaded.push('orders'); return new TestNode('section'); };
      app.embedBuilderPage = async () => { loaded.push('embeds'); return new TestNode('section'); };
      app.embedManagerPage = async () => { loaded.push('embedposts'); return new TestNode('section'); };
      app.nicknameLogs = async () => { loaded.push('nickname/logs'); return new TestNode('section'); };
      app.casinoBansPage = async () => {
        loaded.push('casinobans');
        return new TestNode('section');
      };
      for (const group of MANAGEMENT_GROUPS) {
        for (const [id] of group.tabs) {
          globalThis.window.location.hash = `#/${id}`;
          await app.render();
          assert.equal(loaded.at(-1), id.slice('admin/'.length));
          assert.equal(app.currentRoute, id);
          assert.equal(globalThis.document.title, `${t(routeFor(`#/${id}`)[1])} · ${t('brand')}`);
          assert.equal(find(app.content.children[0], 'H1').textContent, t(group.title));
          const tabs = app.content.children[1];
          assert.equal(tabs.tagName, 'NAV');
          assert.equal(tabs['aria-label'], t(group.title));
          assert.deepEqual(tabs.children.map((child) => child.href), group.tabs.map(([path]) => `#/${path}`));
          assert.deepEqual(tabs.children.filter((child) => child['aria-current'] === 'page').map((child) => child.href), [`#/${id}`]);
        }
      }
      assert.equal(loaded.length, 13);
      globalThis.window.location.hash = '#/admin/personalroles';
      await app.render();
      assert.equal(loaded.at(-1), 'personalroles');
      assert.equal(find(app.content.children[0], 'H1').textContent, t('personalroles'));
      assert.notEqual(app.content.children[1].tagName, 'NAV');
      globalThis.window.location.hash = '#/admin/nickname/logs';
      await app.render();
      assert.equal(loaded.at(-1), 'nickname/logs');
      assert.equal(app.content.children[1].children[0]['aria-current'], 'page');
      app.me = {
        permissions: ['orders.manage'], user: { displayName: '관리자' },
      };
      globalThis.window.location.hash = '#/admin/orders';
      await app.render();
      assert.deepEqual(app.content.children[1].children.map((child) => child.href), ['#/admin/orders']);
      const readCount = loaded.length;
      globalThis.window.location.hash = '#/admin/products';
      await app.render();
      assert.equal(loaded.length, readCount);
      assert.match(app.content.textContent, new RegExp(t('forbidden')));
      assert.equal(descendants(app.content).some((child) => child.className?.includes('or-management-tabs')), false);
      const shopGroup = MANAGEMENT_GROUPS.find(({ title }) => title === 'shopManagement');
      assert.deepEqual(managementTabs(shopGroup, app.me).map(([id]) => id), ['admin/orders']);
    });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('grouped tabs stay available during slow reads and read failures', async () => {
  const previousWindow = globalThis.window;
  try {
    await withDom(async () => {
      globalThis.window = { location: { hash: '#/admin/attendance' } };
      const app = new Dashboard(new TestNode('div'), { hasDrafts: () => false });
      app.me = { owner: true, user: { displayName: '오너' } };
      app.renderPending = () => {};
      app.shell();
      let finish;
      app.settingsPage = () => new Promise((resolve) => { finish = resolve; });
      const rendering = app.render();
      assert.equal(app.content['aria-busy'], 'true');
      assert.equal(app.content.children[1].children.length, 3);
      finish(new TestNode('section'));
      await rendering;
      app.settingsPage = async () => { throw Object.assign(new Error('read failed'), { status: 503 }); };
      await app.render();
      assert.equal(app.content['aria-busy'], 'false');
      assert.equal(app.content.children[1].children.length, 3);
      assert.match(app.content.children[2].textContent, new RegExp(t('error')));
      assert.equal(app.readError, true);
    });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('server management is owner-only and cannot be delegated through administrator permissions', async () => {
  const route = routeFor('#/owner/guild');
  assert.equal(route[2], 'guild.manage');
  assert.equal(can({ owner: true }, route[2]), true);
  assert.equal(can({ permissions: ['guild.manage', 'access.manage'] }, route[2]), false);
  assert.equal(can({ permissions: ['admin.view'] }, route[2]), false);
  assert.deepEqual(adminRolesFromPermissions({}, { 'guild.manage': ['role'] }), {});
  await withDom(async () => {
    const app = {
      me: { owner: true, user: { displayName: '오너' } },
      nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
      client: { hasDrafts: () => false },
    };
    Dashboard.prototype.navigation.call(app);
    const ownerHeader = app.nav.children.findIndex((child) => child.textContent === t('ownerGroup'));
    const guildLink = app.nav.children.findIndex((child) => child.href === '#/owner/guild');
    const managementHeader = app.nav.children.findIndex((child) => child.textContent === t('management'));
    assert.ok(ownerHeader < guildLink && guildLink < managementHeader);
    app.me = { user: { displayName: '관리자' }, permissions: ['admin.view', 'guild.manage'] };
    Dashboard.prototype.navigation.call(app);
    assert.equal(app.nav.children.some((child) => child.href === '#/owner/guild'), false);
  });
});

test('owner server settings show current ID, preview the validated destination and require explicit confirmation', async () => {
  await withDom(async () => {
    const app = makeApp();
    const view = await Dashboard.prototype.guildSettings.call(app);
    assert.ok(view.textContent.includes(OLD));
    assert.ok(view.textContent.includes(t('guildSwitchWarning')));
    const input = find(view, 'INPUT');
    assert.equal(input.value, NEXT);
    assert.equal(input.required, '');
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.deepEqual(app.calls, [
      ['/api/owner/guild', undefined],
      ['/api/owner/guild/preview', { method: 'POST', body: { guildId: NEXT } }],
    ]);
    const [id, path, body, options] = app.mutations[0];
    assert.equal(id, 'guild:change');
    assert.equal(path, '/api/owner/guild');
    assert.deepEqual(body, { guildId: NEXT, version: 3 });
    assert.equal(options.keyed, false);
    const confirmation = options.preview.map((node) => node.textContent).join('');
    for (const value of ['테스트 서버', '운영 서버', OLD, NEXT, '450', '2', t('guildSwitchWarning')])
      assert.ok(confirmation.includes(value));
    assert.equal(app.changed(), true);
  });
});

test('invalid IDs, preview failures and cancelled confirmation never trigger a successful server change', async () => {
  await withDom(async () => {
    let app = makeApp();
    let view = await Dashboard.prototype.guildSettings.call(app);
    find(view, 'INPUT').value = 'bad-id';
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.calls.length, 1);
    assert.equal(app.mutations.length, 0);
    assert.equal(app.errors.length, 1);
    app = makeApp();
    view = await Dashboard.prototype.guildSettings.call(app);
    app.client.request = async () => { throw Object.assign(new Error('봇이 가입되어 있지 않아요'), { status: 400 }); };
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.mutations.length, 0);
    assert.equal(app.errors.length, 1);
    assert.equal(find(view, 'BUTTON').disabled, false);
    app = makeApp();
    app.mutate = async () => null;
    view = await Dashboard.prototype.guildSettings.call(app);
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.changed(), false);
  });
});

test('completed guild change removes stale role/member caches and returns to a clear re-login screen', async () => {
  await withDom(async () => {
    let reset = false;
    let loginMessage;
    const app = {
      client: { resetForGuildChange: () => { reset = true; } },
      generation: 4, roles: [{ id: 'old-role' }], memberNames: { user: 'old-name' },
      notice: new TestNode('div'),
      login: (message) => { loginMessage = message; },
    };
    Dashboard.prototype.guildChanged.call(app);
    assert.equal(reset, true);
    assert.equal(app.generation, 5);
    assert.equal(app.roles, null);
    assert.deepEqual(app.memberNames, {});
    assert.equal(loginMessage, 'guildChanged');
  });
});
