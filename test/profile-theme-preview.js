import { element } from '../scripts/off-record-dashboard.js';
import { PROFILE_THEMES, profileTheme } from '../scripts/off-record-core.js';

export const PREVIEW_TIERS = PROFILE_THEMES;
export const previewTheme = profileTheme;

export function mountThemePreview(app) {
  const url = new URL(window.location.href);
  let id = url.searchParams.get('theme');
  let roleColor = url.searchParams.has('accent') ? `#${url.searchParams.get('accent')}` : null;
  previewTheme(id, roleColor);
  const applyTheme = app.applyProfileTheme.bind(app);
  app.applyProfileTheme = () => {
    applyTheme({ tier: id, roleColor });
    app.accountTier.textContent = `${previewTheme(id).name} · 시안`;
  };
  const selector = element('select', { 'aria-label': '미리보기 티어' }, PREVIEW_TIERS.map((tier) => (
    element('option', { value: tier.id, selected: tier.id === id }, `${tier.name} · ${tier.id.toUpperCase()}`)
  )));
  const color = element('input', {
    type: 'color', value: roleColor || previewTheme(id).color, 'aria-label': '대표 히든역할 색상 시안',
  });
  const override = element('input', { type: 'checkbox', checked: roleColor !== null });
  const controls = element('section', { class: 'or-preview-controls', 'aria-label': '테마 시안 설정' }, [
    element('div', {}, [
      element('strong', { text: '프로필 테마 · 디자인 시안' }),
      element('small', { text: '예시 데이터 · 티어 장식과 역할 강조색을 따로 비교해 보세요.' }),
    ]),
    selector,
    element('label', { class: 'or-preview-role-color' }, [override, '역할 색상 적용', color]),
  ]);
  if (url.searchParams.get('capture') !== '1') {
    app.root.querySelector('.or-workspace').insertBefore(controls, app.notice);
  }
  const apply = () => {
    app.applyProfileTheme();
    if (!override.checked) color.value = previewTheme(id).color;
    url.searchParams.set('theme', id);
    if (roleColor) url.searchParams.set('accent', roleColor.slice(1));
    else url.searchParams.delete('accent');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${window.location.hash}`);
  };
  selector.addEventListener('change', () => { id = selector.value; apply(); });
  color.addEventListener('input', () => { override.checked = true; roleColor = color.value; apply(); });
  override.addEventListener('change', () => { roleColor = override.checked ? color.value : null; apply(); });
  apply();
}
