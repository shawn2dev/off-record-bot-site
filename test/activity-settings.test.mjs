import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import {
  can, routeFor, DEFAULT_LEVEL_FORMULA, levelForXp, validActivitySettings, validQuizSettings, xpForLevel,
} from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';
import { levelTips } from './fixtures.mjs';

const defaults = {
  messageXp: 4,
  voiceXp: 20,
  voiceMuteReductionPercent: 50,
  messageCooldownMs: 1000,
  levelFormula: { ...DEFAULT_LEVEL_FORMULA },
  excludedRoleIds: [],
  levelTips,
};
const roles = [
  { id: '123456789012345001', name: '활동 제한' },
  { id: '123456789012345002', name: '휴식 회원' },
];

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
    this.classList = {
      add: (...names) => { this.className = [...new Set([...(this.className || '').split(' '), ...names])].join(' '); },
      remove: (...names) => { this.className = (this.className || '').split(' ').filter((name) => !names.includes(name)).join(' '); },
    };
  }

  setAttribute(key, value) { this[key] = key === 'selected' ? true : String(value); }

  get options() { return this.children.filter((child) => child.tagName === 'OPTION'); }

  get selectedOptions() { return this.options.filter((child) => child.selected); }

  set textContent(value) { this.text = String(value); }

  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }

  append(...children) {
    children.forEach((child) => { child.parentNode = this; });
    this.children.push(...children);
  }

  remove() { this.parentNode.children = this.parentNode.children.filter((child) => child !== this); }

  replaceChildren(...children) { this.children = children; }

  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }

  dispatchEvent(event) { this.listeners[event.type]?.forEach((listener) => listener(event)); }

  querySelectorAll(selector) {
    const nodes = this.children.flatMap(descendants);
    if (selector === 'form') return nodes.filter((node) => node.tagName === 'FORM');
    return nodes.filter((node) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName) && node.name);
  }

  querySelector(selector) { return this.querySelectorAll(selector)[0]; }

  scrollIntoView() {}

  checkValidity() {
    if (this.tagName === 'FORM') return this.querySelectorAll('input').every((node) => node.checkValidity());
    if (this.tagName !== 'INPUT' || this.type !== 'number') return true;
    if (this.required !== undefined && this.value === '') return false;
    const value = Number(this.value);
    const base = Number(this.min ?? 0);
    const steps = (value - base) / Number(this.step ?? 1);
    return Number.isFinite(value) && value >= base && value <= Number(this.max)
      && Math.abs(steps - Math.round(steps)) < 1e-7;
  }
}

async function withDom(callback) {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = previousDocument;
    globalThis.Node = previousNode;
  }
}

const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const inputs = (editor) => new Map(editor.nodes.flatMap(descendants)
  .filter((node) => ['INPUT', 'TEXTAREA'].includes(node.tagName)).map((node) => [node.name, node]));

test('quiz settings edit ordered questions, hint controls and once-only rewards with add/remove validation', async () => {
  await withDom(() => {
    const value = {
      enabled: true,
      hintLimit: 3,
      hintDurationSeconds: 10,
      rewardXp: 100,
      rewardRoleIds: [],
      ending: { content: t('quizEndingDefault') },
      questions: [{ prompt: '질문', answer: '답', hint: '힌트' }],
    };
    const history = document.createElement('details');
    const editor = Dashboard.quizFields(value, [], history);
    const roleIndex = editor.nodes.findIndex((node) => node.textContent.includes(t('quizRewardRoles')));
    const questionIndex = editor.nodes.findIndex((node) => descendants(node)
      .some((child) => child.name === 'quiz-prompt-1'));
    assert.ok(roleIndex >= 0);
    assert.ok(editor.nodes.indexOf(history) > roleIndex);
    assert.ok(editor.nodes.indexOf(history) < questionIndex);
    assert.deepEqual(editor.read(), { ...value, showEndingForCompleted: false });
    editor.validate(editor.read());
    const nodes = () => editor.nodes.flatMap(descendants);
    const add = nodes().find((node) => node.tagName === 'BUTTON' && node.textContent === t('quizAddQuestion'));
    add.listeners.click[0]();
    assert.equal(editor.read().questions.length, 2);
    assert.throws(() => editor.validate(editor.read()), /quizInvalid/);
    const fields = inputs(editor);
    fields.get('quiz-prompt-2').value = '다음 문제';
    fields.get('quiz-answer-2').value = '다음 답';
    fields.get('quizHintLimit').value = '1';
    fields.get('quizHintDuration').value = '12';
    editor.validate(editor.read());
    assert.deepEqual(editor.read().questions[1], { prompt: '다음 문제', answer: '다음 답', hint: '' });
    assert.equal(editor.read().hintLimit, 1);
    const remove = nodes().filter((node) => node.tagName === 'BUTTON' && node.textContent === t('quizRemoveQuestion'))[0];
    remove.listeners.click[0]();
    assert.equal(editor.read().questions.length, 1);
    assert.equal(editor.read().questions[0].prompt, '다음 문제');
    assert.equal(validQuizSettings({
      ...value,
      questions: Array.from({ length: 20 }, () => ({
        prompt: '가'.repeat(500), answer: '나'.repeat(100), hint: '다'.repeat(300),
      })),
    }), false);
    assert.deepEqual(routeFor('#/admin/quiz'), ['admin/quiz', 'quiz', 'quiz.manage']);
    assert.equal(can({ permissions: ['quiz.manage'] }, 'quiz.manage'), true);
    assert.equal(can({ permissions: ['audit.view'] }, 'quiz.manage'), false);
  });
});

test('activity settings route and delegated permission belong to administrator operations, not owner-only pages', () => {
  assert.deepEqual(routeFor('#/admin/activity'), ['admin/activity', 'activity', 'activity.manage']);
  assert.equal(can({ owner: true }, 'activity.manage'), true);
  assert.equal(can({ owner: false, permissions: ['activity.manage'] }, 'activity.manage'), true);
  assert.equal(can({ owner: false, permissions: ['attendance.manage'] }, 'activity.manage'), false);
});

test('quiz image URLs round-trip independently, support removal and enforce URL and combined byte limits', async () => {
  await withDom(() => {
    const value = {
      enabled: true, hintLimit: 3, hintDurationSeconds: 10, rewardXp: 0, rewardRoleIds: [],
      ending: { content: t('quizEndingDefault') },
      questions: [
        { prompt: '첫 문제', answer: '첫 답', hint: '' },
        { prompt: '다음 문제', answer: '다음 답', hint: '' },
      ],
    };
    const editor = Dashboard.quizFields(value, []);
    const fields = inputs(editor);
    const first = fields.get('quiz-image-1');
    const second = fields.get('quiz-image-2');
    assert.equal(first.type, 'url');
    assert.equal(first.maxlength, '2048');
    assert.deepEqual(editor.read(), { ...value, showEndingForCompleted: false });
    const prefix = 'https://images.example.test/question.png?padding=';
    const boundary = prefix + 'a'.repeat(2048 - prefix.length);
    for (const imageUrl of ['http://images.example.test/first.png', boundary]) {
      first.value = ` ${imageUrl} `;
      editor.validate(editor.read());
      assert.equal(editor.read().questions[0].imageUrl, imageUrl);
      assert.equal(Object.hasOwn(editor.read().questions[1], 'imageUrl'), false);
    }
    for (const imageUrl of [
      'not an image URL', '//images.example.test/question.png', 'javascript:alert(1)',
      'data:image/png;base64,aGVsbG8=', 'file:///tmp/question.png', 'attachment://question.png',
      'ftp://images.example.test/question.png', 'https://user:password@images.example.test/question.png',
      'https://user@images.example.test/question.png', `${boundary}a`,
    ]) {
      first.value = imageUrl;
      assert.throws(() => editor.validate(editor.read()), /quizInvalid/);
    }
    first.value = 'https://images.example.test/first.png';
    second.value = 'https://images.example.test/second.gif';
    const next = editor.read();
    assert.deepEqual(Dashboard.quizFields(next, []).read(), next);
    const remove = editor.nodes.flatMap(descendants).find((node) => (
      node.tagName === 'BUTTON' && node.textContent === t('quizRemoveQuestion')
    ));
    remove.listeners.click[0]();
    assert.equal(editor.read().questions[0].imageUrl, second.value);
    second.value = '  ';
    assert.equal(Object.hasOwn(editor.read().questions[0], 'imageUrl'), false);
    editor.validate(editor.read());
    const oversized = {
      ...value,
      questions: Array.from({ length: 20 }, () => ({
        ...value.questions[0], imageUrl: prefix + 'a'.repeat(1200),
      })),
    };
    assert.ok(new TextEncoder().encode(JSON.stringify(oversized)).length > 24000);
    assert.equal(validQuizSettings(oversized), false);
    for (const imageUrl of [null, 123, {}, '']) {
      assert.equal(validQuizSettings({
        ...value, questions: [{ ...value.questions[0], imageUrl }],
      }), false);
    }
  });
});

test('legacy quiz drafts retain structured edits without restoring obsolete positional fields over image inputs', async () => {
  await withDom(() => {
    const initial = {
      enabled: true, hintLimit: 3, hintDurationSeconds: 10, rewardXp: 0, rewardRoleIds: [],
      ending: { content: t('quizEndingDefault') },
      questions: [{ prompt: '저장된 문제', answer: '정답', hint: '' }],
    };
    const draft = structuredClone(initial);
    draft.questions[0].prompt = '수정 중인 문제';
    delete draft.ending;
    let saved = {
      version: 2, value: draft, layout: 'quiz-v1:1',
      rawValues: Array(12).fill('obsolete positional value'),
    };
    const app = {
      client: { draft: (key, value) => { if (value) saved = value; return saved; } },
      markDirty() {},
      success() {},
      error: (error) => { throw error; },
    };
    const panel = Dashboard.prototype.settingEditor.call(
      app, 'quiz', { version: 2, value: initial }, (value) => Dashboard.quizFields(value, []),
    );
    panel.querySelector('form').dispatchEvent(new Event('input'));
    assert.deepEqual(saved.value, {
      ...draft, ending: initial.ending, showEndingForCompleted: false,
    });
  });
});

test('repeat-ending switch defaults off, persists both values and validates booleans while legacy drafts inherit the current setting', async () => {
  await withDom(() => {
    const value = {
      enabled: true, hintLimit: 3, hintDurationSeconds: 10, rewardXp: 0, rewardRoleIds: [],
      questions: [{ prompt: '문제', answer: '정답', hint: '' }],
      ending: { content: t('quizEndingDefault') },
    };
    const editor = Dashboard.quizFields(value, []);
    const toggle = inputs(editor).get('quizShowEndingForCompleted');
    assert.equal(toggle.type, 'checkbox');
    assert.equal(editor.read().showEndingForCompleted, false);
    assert.equal(validQuizSettings(value), true);
    for (const enabled of [true, false]) {
      toggle.checked = enabled;
      const next = editor.read();
      assert.equal(next.showEndingForCompleted, enabled);
      editor.validate(next);
      assert.deepEqual(Dashboard.quizFields(next, []).read(), next);
      assert.ok(editor.preview(next).some((node) => node.textContent
        .includes(t(enabled ? 'enabled' : 'disabled'))));
      assert.deepEqual(next.ending, value.ending);
      assert.deepEqual(next.questions, value.questions);
    }
    for (const showEndingForCompleted of [null, 0, 'true', {}]) {
      assert.equal(validQuizSettings({ ...value, showEndingForCompleted }), false);
    }
    let saved = { version: 2, value, layout: 'quiz-v3:1', rawValues: Array(10).fill('old') };
    const app = {
      client: { draft: (key, draft) => { if (draft) saved = draft; return saved; } },
      markDirty() {}, success() {}, error: (error) => { throw error; },
    };
    const panel = Dashboard.prototype.settingEditor.call(app, 'quiz', {
      version: 2, value: { ...value, showEndingForCompleted: true },
    }, (current) => Dashboard.quizFields(current, []));
    panel.querySelector('form').dispatchEvent(new Event('input'));
    assert.equal(saved.value.showEndingForCompleted, true);
    assert.equal(saved.value.questions[0].prompt, '문제');
    assert.equal(saved.layout, 'quiz-v4:1');
  });
});

test('quiz endings edit title-free body and optional image without changing answers and reject empty or oversized endings', async () => {
  await withDom(() => {
    const value = {
      enabled: true, hintLimit: 3, hintDurationSeconds: 10, rewardXp: 0, rewardRoleIds: [],
      questions: [{ prompt: '문제', answer: '정답', hint: '' }],
      ending: { content: t('quizEndingDefault') },
    };
    const editor = Dashboard.quizFields(value, []);
    const fields = inputs(editor);
    const content = fields.get('quiz-ending-content');
    const image = fields.get('quiz-ending-image');
    content.value = '수고했어요!\n다음에 또 만나요.';
    image.value = 'https://images.example.test/ending.png';
    editor.validate(editor.read());
    assert.deepEqual(editor.read().ending, { content: content.value, imageUrl: image.value });
    assert.deepEqual(editor.read().questions, value.questions);
    assert.deepEqual(Dashboard.quizFields(editor.read(), []).read(), editor.read());
    assert.ok(editor.nodes.at(-1).textContent.includes(t('quizEnding')));
    content.value = '';
    editor.validate(editor.read());
    image.value = '';
    assert.throws(() => editor.validate(editor.read()), /quizInvalid/);
    content.value = 'x'.repeat(4096);
    editor.validate(editor.read());
    content.value += 'x';
    assert.throws(() => editor.validate(editor.read()), /quizInvalid/);
    content.value = '완료';
    image.value = 'javascript:alert(1)';
    assert.throws(() => editor.validate(editor.read()), /quizInvalid/);
    image.value = '';
    assert.deepEqual(editor.read().ending, { content: '완료' });
  });
});

test('quadratic preview matches default thresholds and exact custom boundaries including zero and the largest supported balance', () => {
  for (const [level, xp] of [[0, 0], [1, 32], [2, 132], [3, 299], [5, 832], [100, 333332]]) {
    assert.equal(xpForLevel(level), xp);
  }
  for (const formula of [
    DEFAULT_LEVEL_FORMULA,
    {
      quadratic: 1, linear: 0, constant: 0, divisor: 1,
    },
    {
      quadratic: 7, linear: 20, constant: -5, divisor: 3,
    },
    {
      quadratic: 1, linear: 1000000, constant: 0, divisor: 1000000,
    },
  ]) {
    assert.equal(levelForXp(0, formula), 0);
    for (let level = 1; level <= 100; level += 1) {
      const threshold = xpForLevel(level, formula);
      assert.equal(levelForXp(threshold, formula), level);
      assert.equal(levelForXp(threshold - 0.001, formula), level - 1);
    }
    const maximumXp = Math.floor(Number.MAX_SAFE_INTEGER / 1000);
    const level = levelForXp(maximumXp, formula);
    assert.ok(xpForLevel(level, formula) <= maximumXp);
    assert.ok(xpForLevel(level + 1, formula) > maximumXp);
  }
});

test('activity page reads authenticated settings before loading available Discord roles', async () => {
  await withDom(async () => {
    const calls = [];
    let section;
    const app = {
      me: { owner: true, permissionCatalog: ['activity.manage'] },
      client: {
        request: async (path) => {
          calls.push(path);
          return { sections: { activity: { version: 1, value: defaults } } };
        },
      },
      getRoles: async () => { calls.push('/api/roles'); return roles; },
      settingEditor: (name, record, build) => {
        section = name;
        const form = new TestNode('form');
        form.append(...build(record.value, record.value).nodes);
        return form;
      },
    };
    await Dashboard.prototype.settingsPage.call(app, 'activity');
    assert.equal(section, 'activity');
    assert.deepEqual(calls, ['/api/settings', '/api/roles']);
  });
});

test('older activity responses fail explicitly before requesting roles or allowing changes', async () => {
  const legacy = structuredClone(defaults);
  delete legacy.excludedRoleIds;
  const app = {
    client: { request: async () => ({ sections: { activity: { version: 1, value: legacy } } }) },
    getRoles: () => { throw new Error('Unsupported settings must not request roles'); },
    settingEditor: () => { throw new Error('Unsupported settings must not be editable'); },
  };
  await assert.rejects(Dashboard.prototype.settingsPage.call(app, 'activity'), new RegExp(t('activityRoleUpdateRequired')));
});

test('activity responses without configurable mute reduction require an API update before editing', async () => {
  const legacy = structuredClone(defaults);
  delete legacy.voiceMuteReductionPercent;
  const app = {
    client: { request: async () => ({ sections: { activity: { version: 1, value: legacy } } }) },
    getRoles: () => { throw new Error('Unsupported settings must not request roles'); },
    settingEditor: () => { throw new Error('Unsupported settings must not be editable'); },
  };
  await assert.rejects(Dashboard.prototype.settingsPage.call(app, 'activity'), new RegExp(t('activityMuteUpdateRequired')));
});

test('role lookup failures are visible and do not silently replace selections with an empty list', async () => {
  const app = {
    client: { request: async () => ({ sections: { activity: { version: 1, value: defaults } } }) },
    getRoles: async () => { throw new Error('Discord role lookup failed'); },
    settingEditor: () => { throw new Error('Failed lookups must not build the editor'); },
  };
  await assert.rejects(Dashboard.prototype.settingsPage.call(app, 'activity'), /Discord role lookup failed/);
});

test('an owner using the new activity page against an older API gets an update error, not a permission error or an editable fallback', async () => {
  await withDom(async () => {
    const calls = [];
    const app = {
      me: { owner: true, permissionCatalog: ['access.manage', 'attendance.manage'] },
      client: {
        request: async (path) => {
          calls.push(path);
          return { sections: { attendance: { version: 1, value: {} } } };
        },
      },
      settingEditor: () => { throw new Error('Unsupported settings must not be editable'); },
    };
    assert.equal(can(app.me, 'activity.manage'), true);
    await assert.rejects(
      Dashboard.prototype.settingsPage.call(app, 'activity'),
      new RegExp(t('activityUpdateRequired')),
    );
    assert.deepEqual(calls, ['/api/settings']);
  });
});

test('a supported API that omits activity settings still shows permission denial without bypassing authorization', async () => {
  await withDom(async () => {
    const app = {
      me: { owner: false, permissionCatalog: ['activity.manage'], permissions: ['activity.manage'] },
      client: { request: async () => ({ sections: {} }) },
      settingEditor: () => { throw new Error('Denied settings must not be editable'); },
    };
    const view = await Dashboard.prototype.settingsPage.call(app, 'activity');
    assert.equal(view.textContent, t('forbidden'));
  });
});

test('the unified slot editor requires pair support from the actual API instead of inventing editable defaults', async () => {
  await withDom(async () => {
    const app = {
      client: {
        request: async () => ({
          sections: {
            games: {
              value: {
                slots: { mode: 'reels', outcomes: [{ id: 'cherry', weight: 6000, multiplierMilli: 4000 }] },
              },
            },
          },
        }),
      },
      getRoles: async () => [],
      settingEditor: () => { throw new Error('An older slot API must not be editable'); },
    };
    await assert.rejects(Dashboard.prototype.settingsPage.call(app, 'games'), new RegExp(t('slotUpdateRequired')));
  });
});

test('editor shows current values, edits seconds without changing the millisecond contract, and compares old/new thresholds', async () => {
  await withDom(async () => {
    const editor = Dashboard.activityFields(structuredClone(defaults), structuredClone(defaults));
    const fields = inputs(editor);
    assert.equal(editor.nodes[0].textContent, t('activityRewards'));
    const help = editor.nodes.map((node) => node.textContent).join('');
    assert.ok(help.includes('혼자 있어도 잠수방에 있어도 5분마다 정산'));
    assert.ok(help.includes('인원수와 관계없이 본인 음소거 시 지급 감소율을 적용'));
    assert.ok(help.includes('모든 음성 채널'));
    assert.ok(help.includes('경험치 지급 불가 역할'));
    assert.ok(!help.includes('AFK·제외 채널'));
    assert.ok(!help.includes('최소 2명'));
    assert.equal(Number(fields.get('messageCooldownSeconds').value), 1);
    assert.equal(fields.get('messageCooldownSeconds').step, '0.001');
    assert.deepEqual(editor.read(), defaults);
    fields.get('quadratic').value = '200';
    fields.get('messageCooldownSeconds').value = '1.001';
    fields.get('voiceXp').value = '50';
    fields.get('voiceMuteReductionPercent').value = '75';
    editor.update();
    const next = editor.read();
    assert.equal(next.messageCooldownMs, 1001);
    assert.equal(next.voiceXp, 50);
    assert.equal(next.voiceMuteReductionPercent, 75);
    assert.equal(next.levelFormula.quadratic, 200);
    assert.doesNotThrow(() => editor.validate(next));
    const body = editor.nodes.flatMap(descendants).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(body.children[1].children.map((node) => node.textContent), ['1', '32', '66', '66']);
    assert.deepEqual(body.children[2].children.map((node) => node.textContent), ['2', '132', '266', '200']);
    const confirmation = editor.preview(next).map((node) => node.textContent).join('');
    assert.match(confirmation, /이미 지급된 경험치는 변경하지/);
    assert.ok(confirmation.includes('75%'));
    assert.equal(Object.hasOwn(next, 'messageCooldownSeconds'), false);
  });
});

test('restored drafts preserve edited values while the preview retains the latest saved baseline', async () => {
  await withDom(async () => {
    const draft = { ...defaults, voiceXp: 80, levelFormula: { ...DEFAULT_LEVEL_FORMULA, quadratic: 50 } };
    const editor = Dashboard.activityFields(draft, defaults);
    assert.deepEqual(editor.read(), draft);
    const body = editor.nodes.flatMap(descendants).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(body.children[1].children.map((node) => node.textContent), ['1', '32', '16', '16']);
    const latest = { ...defaults, levelFormula: { ...DEFAULT_LEVEL_FORMULA, quadratic: 200 } };
    const rebased = Dashboard.activityFields(draft, latest);
    const newBody = rebased.nodes.flatMap(descendants).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(newBody.children[1].children.map((node) => node.textContent), ['1', '66', '16', '16']);
  });
});

test('daily tip fields round-trip with drafts and confirmation and reject unsafe thresholds or oversized copy', async () => {
  await withDom(() => {
    const editor = Dashboard.activityFields(structuredClone(defaults), defaults);
    const fields = inputs(editor);
    fields.get('casinoMinPlays').value = '20';
    fields.get('voiceMaxMinutes').value = '90';
    fields.get('chatMaxMessages').value = '100';
    fields.get('voiceText').value = '음챗도 즐겨 봐요. 단, 본인 음소거·헤드셋 음소거 중에는 획득량이 {감소율}% 줄어들어요.';
    const next = editor.read();
    assert.doesNotThrow(() => editor.validate(next));
    assert.equal(next.levelTips.casinoMinPlays, 20);
    assert.equal(next.levelTips.voiceMaxMinutes, 90);
    assert.equal(next.levelTips.chatMaxMessages, 100);
    assert.equal(next.levelTips.voiceText, fields.get('voiceText').value);
    assert.equal(fields.has('muteText'), false);
    assert.equal(Object.hasOwn(next.levelTips, 'muteText'), false);
    assert.equal(t('voiceText'), '음챗 팁 문구 (감소율 표시: {감소율})');
    assert.ok(editor.preview(next).map((node) => node.textContent).join('').includes(next.levelTips.voiceText));
    assert.deepEqual(Dashboard.activityFields(next, defaults).read(), next);
    for (const [name, value] of [
      ['casinoMinPlays', '0'], ['casinoMinPlays', '10001'], ['voiceMaxMinutes', '1441'],
      ['chatMaxMessages', '-1'], ['casinoText', ' '], ['voiceText', 'x'.repeat(301)],
      ['voiceText', '{unknown}'], ['chatText', '{감소율}'],
    ]) {
      const previous = fields.get(name).value;
      fields.get(name).value = value;
      assert.throws(() => editor.validate(editor.read()), /invalidActivity/);
      fields.get(name).value = previous;
    }
  });
});

test('an activity API without tip settings cannot silently overwrite saved text', async () => {
  const legacy = structuredClone(defaults);
  delete legacy.levelTips;
  await assert.rejects(Dashboard.prototype.settingsPage.call({
    client: { request: async () => ({ sections: { activity: { version: 1, value: legacy } } }) },
    getRoles: () => { throw new Error('Unsupported settings must not request roles'); },
  }, 'activity'), new RegExp(t('activityTipsUpdateRequired')));
});

test('activity roles support multiple selections, search without edits, missing-role removal and named confirmation', async () => {
  await withDom(() => {
    const missing = '999999999999999999';
    const value = { ...defaults, excludedRoleIds: [missing] };
    const editor = Dashboard.activityFields(value, defaults, roles);
    let nodes = editor.nodes.flatMap(descendants);
    const search = nodes.find((node) => node.type === 'search');
    search.value = '휴식';
    let stopped = false;
    search.dispatchEvent({ type: 'input', stopPropagation: () => { stopped = true; } });
    assert.equal(stopped, true);
    assert.deepEqual(editor.read().excludedRoleIds, [missing]);
    assert.deepEqual(nodes.filter((node) => node.className === 'or-role-option').map((node) => node.hidden), [true, false, true]);
    for (const role of roles) {
      const checkbox = nodes.find((node) => node.type === 'checkbox' && node.value === role.id);
      checkbox.checked = true;
      checkbox.dispatchEvent({ type: 'input', stopPropagation() {} });
    }
    assert.deepEqual(new Set(editor.read().excludedRoleIds), new Set([...roles.map((role) => role.id), missing]));
    assert.doesNotThrow(() => editor.validate(editor.read()));
    const preview = editor.preview(editor.read()).map((node) => node.textContent).join('');
    for (const role of roles) assert.ok(preview.includes(role.name));
    assert.ok(preview.includes(t('roleUnavailable')));
    assert.ok(nodes.some((node) => node.textContent.includes('/출석')));
    const reloaded = Dashboard.activityFields(editor.read(), defaults, roles);
    assert.deepEqual(reloaded.read(), editor.read());
    nodes = reloaded.nodes.flatMap(descendants);
    const missingCheckbox = nodes.find((node) => node.type === 'checkbox' && node.value === missing);
    missingCheckbox.checked = false;
    missingCheckbox.dispatchEvent({ type: 'input', stopPropagation() {} });
    assert.deepEqual(reloaded.read().excludedRoleIds, roles.map((role) => role.id));
    nodes.find((node) => node.tagName === 'BUTTON' && node.textContent === t('clearSelection'))
      .dispatchEvent(new Event('click'));
    assert.deepEqual(reloaded.read().excludedRoleIds, []);
  });
});

test('legacy drafts preserve saved exclusions and ignore obsolete positional form restoration', async () => {
  await withDom(() => {
    const initial = { ...defaults, excludedRoleIds: [roles[0].id], voiceMuteReductionPercent: 25 };
    const legacy = { ...defaults, voiceXp: 80 };
    delete legacy.excludedRoleIds;
    delete legacy.voiceMuteReductionPercent;
    let saved = { version: 2, value: legacy, rawValues: [{ index: 0, value: '999999' }] };
    const app = {
      client: { draft: (key, value) => { if (value) saved = value; return saved; } },
      markDirty() {},
      success() {},
      error: (error) => { throw error; },
    };
    const panel = Dashboard.prototype.settingEditor.call(
      app,
      'activity',
      { version: 2, value: initial },
      (value, baseline) => Dashboard.activityFields(value, baseline, roles),
    );
    panel.querySelector('form').dispatchEvent(new Event('input'));
    assert.deepEqual(saved.value.excludedRoleIds, initial.excludedRoleIds);
    assert.equal(saved.value.messageXp, 4);
    assert.equal(saved.value.voiceXp, 80);
    assert.equal(saved.value.voiceMuteReductionPercent, 25);
    assert.equal(saved.layout, 'activity-level-tips-v4');
  });
});

test('invalid, nonmonotonic and fractional input shows an explicit error and never produces a valid save payload', async () => {
  await withDom(async () => {
    const editor = Dashboard.activityFields(structuredClone(defaults), defaults);
    const fields = inputs(editor);
    for (const [name, value] of [
      ['divisor', '0'], ['constant', '1'], ['quadratic', '0'], ['voiceXp', '1.5'],
      ['messageCooldownSeconds', '0.0001'],
      ['voiceMuteReductionPercent', '-1'], ['voiceMuteReductionPercent', '101'],
      ['voiceMuteReductionPercent', '0.5'],
    ]) {
      const previous = fields.get(name).value;
      fields.get(name).value = value;
      editor.update();
      assert.throws(() => editor.validate(editor.read()), /invalidActivity/);
      assert.ok(editor.nodes.some((node) => node.textContent.includes(t('invalidActivity'))));
      fields.get(name).value = previous;
    }
    assert.equal(validActivitySettings({
      ...defaults,
      levelFormula: {
        quadratic: 1, linear: 0, constant: 0, divisor: 10,
      },
    }), false);
    assert.equal(validActivitySettings({ ...defaults, unexpected: 1 }), false);
    for (const voiceMuteReductionPercent of [0, 25, 50, 100]) {
      assert.equal(validActivitySettings({ ...defaults, voiceMuteReductionPercent }), true);
    }
    for (const voiceMuteReductionPercent of [null, '50', -1, 101, 0.5, Number.NaN]) {
      assert.equal(validActivitySettings({ ...defaults, voiceMuteReductionPercent }), false);
    }
    for (const excludedRoleIds of [null, roles[0].id, [roles[0].id, roles[0].id], ['bad-id'], [Number(roles[0].id)]]) {
      assert.equal(validActivitySettings({ ...defaults, excludedRoleIds }), false);
    }
    assert.equal(validActivitySettings({ ...defaults, excludedRoleIds: Array.from({ length: 101 }, (_, index) => String(123456789012345000n + BigInt(index))) }), false);
  });
});
