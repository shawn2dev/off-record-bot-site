import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import {
  can, routeFor, DEFAULT_LEVEL_FORMULA, levelForXp, validActivitySettings, xpForLevel,
} from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

const defaults = {
  messageXp: 4, voiceXp: 20, messageCooldownMs: 1000, levelFormula: { ...DEFAULT_LEVEL_FORMULA },
};

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
  }

  setAttribute(key, value) { this[key] = String(value); }

  set textContent(value) { this.text = String(value); }

  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }

  append(...children) { this.children.push(...children); }

  replaceChildren(...children) { this.children = children; }

  addEventListener(type, callback) { this.listeners[type] = callback; }

  checkValidity() {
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
  .filter((node) => node.tagName === 'INPUT').map((node) => [node.name, node]));

test('activity settings route and delegated permission belong to administrator operations, not owner-only pages', () => {
  assert.deepEqual(routeFor('#/admin/activity'), ['admin/activity', 'activity', 'activity.manage']);
  assert.equal(can({ owner: true }, 'activity.manage'), true);
  assert.equal(can({ owner: false, permissions: ['activity.manage'] }, 'activity.manage'), true);
  assert.equal(can({ owner: false, permissions: ['attendance.manage'] }, 'activity.manage'), false);
});

test('quadratic preview matches default thresholds and exact custom boundaries including zero and the largest supported balance', () => {
  for (const [level, xp] of [[0, 0], [1, 32], [2, 132], [3, 299], [5, 832], [100, 333332]]) {
    assert.equal(xpForLevel(level), xp);
  }
  for (const formula of [
    DEFAULT_LEVEL_FORMULA,
    { quadratic: 1, linear: 0, constant: 0, divisor: 1 },
    { quadratic: 7, linear: 20, constant: -5, divisor: 3 },
    { quadratic: 1, linear: 1000000, constant: 0, divisor: 1000000 },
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

test('activity page reads only authenticated settings and needs no Discord role lookup', async () => {
  await withDom(async () => {
    const calls = [];
    let section;
    const app = {
      me: { owner: true, permissionCatalog: ['activity.manage'] },
      client: { request: async (path) => {
        calls.push(path);
        return { sections: { activity: { version: 1, value: defaults } } };
      } },
      getRoles: () => { throw new Error('Unexpected role lookup'); },
      settingEditor: (name, record, build) => {
        section = name;
        const form = new TestNode('form');
        form.append(...build(record.value, record.value).nodes);
        return form;
      },
    };
    await Dashboard.prototype.settingsPage.call(app, 'activity');
    assert.equal(section, 'activity');
    assert.deepEqual(calls, ['/api/settings']);
  });
});

test('an owner using the new activity page against an older API gets an update error, not a permission error or an editable fallback', async () => {
  await withDom(async () => {
    const calls = [];
    const app = {
      me: { owner: true, permissionCatalog: ['access.manage', 'attendance.manage'] },
      client: { request: async (path) => {
        calls.push(path);
        return { sections: { attendance: { version: 1, value: {} } } };
      } },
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
      client: { request: async () => ({ sections: { games: { value: {
        slots: { mode: 'reels', outcomes: [{ id: 'cherry', weight: 6000, multiplierMilli: 4000 }] },
      } } } }) },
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
    assert.equal(Number(fields.get('messageCooldownSeconds').value), 1);
    assert.equal(fields.get('messageCooldownSeconds').step, '0.001');
    assert.deepEqual(editor.read(), defaults);
    fields.get('quadratic').value = '200';
    fields.get('messageCooldownSeconds').value = '1.001';
    fields.get('voiceXp').value = '50';
    editor.update();
    const next = editor.read();
    assert.equal(next.messageCooldownMs, 1001);
    assert.equal(next.voiceXp, 50);
    assert.equal(next.levelFormula.quadratic, 200);
    assert.doesNotThrow(() => editor.validate(next));
    const body = editor.nodes.flatMap(descendants).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(body.children[1].children.map((node) => node.textContent), ['1', '32', '66', '66']);
    assert.deepEqual(body.children[2].children.map((node) => node.textContent), ['2', '132', '266', '200']);
    assert.match(editor.preview(next).map((node) => node.textContent).join(''), /보유 경험치는 변경하지/);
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

test('invalid, nonmonotonic and fractional input shows an explicit error and never produces a valid save payload', async () => {
  await withDom(async () => {
    const editor = Dashboard.activityFields(structuredClone(defaults), defaults);
    const fields = inputs(editor);
    for (const [name, value] of [
      ['divisor', '0'], ['constant', '1'], ['quadratic', '0'], ['voiceXp', '1.5'],
      ['messageCooldownSeconds', '0.0001'],
    ]) {
      const previous = fields.get(name).value;
      fields.get(name).value = value;
      editor.update();
      assert.throws(() => editor.validate(editor.read()), /invalidActivity/);
      assert.match(editor.nodes.at(-1).textContent, new RegExp(t('invalidActivity')));
      fields.get(name).value = previous;
    }
    assert.equal(validActivitySettings({ ...defaults, levelFormula: { quadratic: 1, linear: 0, constant: 0, divisor: 10 } }), false);
    assert.equal(validActivitySettings({ ...defaults, unexpected: 1 }), false);
  });
});
