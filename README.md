# off-record-bot-site

## 공개 전 필수 설정

`scripts/off-record-config.js`:

```js
export const API_ORIGIN = 'https://off-record-xp-api.cbycdy2.workers.dev';
export const APP_PATH = '/dashboard';
export const ALLOW_LOCALHOST_API = false;
```

- `API_ORIGIN`은 실제로 확보한 고정 HTTPS API Origin을 사용합니다.
  경로, 쿼리, 해시, 사용자명, 비밀번호는 허용하지 않습니다.
  현재 주소는 전용 `workers.dev` Worker이며, Workers VPC와 비공개 Tunnel을
  통해 Oracle API로 연결합니다. 별도 도메인 구매나 Oracle API 포트 공개는 필요 없습니다.
- `APP_PATH`는 로그인 복귀가 허용된 정확한 경로입니다. 기본 진입점은
  `/dashboard`입니다. 다른 경로를 쓰려면 API 복귀 주소 허용 목록도 함께 바꿉니다.
  빈 문자열은 현재 페이지의 실제 경로를 사용합니다.
- HTTP는 `ALLOW_LOCALHOST_API=true`일 때 `localhost`, `127.0.0.1`, `::1` 개발 서버만
  허용합니다. 운영 설정에서는 켜지 않습니다.
- 봇 토큰, Discord OAuth 비밀키, Tunnel 자격 증명, 세션 비밀값은 절대 넣지 않습니다.
  저장소의 파일은 공개 제공됩니다.

## 운영 연결 준비

1. 전용 `workers.dev` HTTPS 호스트 → Workers VPC → Cloudflare Tunnel →
   Oracle 루프백 API를 연결합니다. Workers VPC는 현재 베타 기간 무료이며,
   Workers 무료 플랜의 계정 전체 일일 10만 요청 한도가 적용됩니다.
2. Discord 애플리케이션의 OAuth 콜백을 실제 API 콜백 주소로 등록합니다.
3. API의 공식 사이트 Origin을
   `https://main--off-record-bot-site--shawn2dev.aem.live`로 정확히 제한합니다.
4. 로그인 `return_to` 허용 주소를
   `https://main--off-record-bot-site--shawn2dev.aem.live/dashboard`로 등록합니다.
   쿼리·해시는 붙지 않습니다. 임의 브랜치 미리보기 주소는 운영에 허용하지 않습니다.
5. API CORS에서 `Authorization`, `Content-Type`, GET/POST/PUT/OPTIONS를 허용하고
   `Retry-After`를 노출합니다. 인증 응답은 `Cache-Control: no-store`여야 합니다.
6. 별도 개발 API와 정확한 로컬/미리보기 Origin·복귀 주소 허용 목록을 준비한 후
   실제 로그인·멤버/권한 변경·만료·로그아웃을 검증합니다.

공개 API 주소 설정만으로 운영 연결이 완료되지는 않습니다. Discord Redirect 등록,
Oracle API와 Tunnel 실행, 아래 콘텐츠 발행 후 실제 로그인으로 검증해야 합니다.
로컬 테스트 fixture는 실제 로그인이나 운영 API 검증을 대신하지 않습니다.

Authenticated initialization stays hidden and token expiry silently keeps the
existing view while restoration is pending, without login or progress messages.
Preserved controls are temporarily inert until restoration finishes or fails.
A redirect is started
only once per page even when multiple requests expire; new route reads pause,
and older responses cannot overwrite the preserved view. Temporary identity or
restoration errors show an explicit retry action without discarding identity,
drafts or pending mutations. Login remains available for a refused restoration,
an explicit logout or a confirmed authentication failure. Bearer tokens remain
memory-only; the existing cookie/PKCE flow and 30-second restore guard are unchanged.

## 로컬에서 실제 API 사용

`http://localhost:3000/dashboard`에서 운영 HTTPS API를 사용하려면 API 서버에
다음 값을 명시적으로 설정합니다. 운영 로그인 주소는 그대로 유지합니다.

```dotenv
XP_DASHBOARD_ALLOWED_URLS=https://main--off-record-bot-site--shawn2dev.aem.live/dashboard,http://localhost:3000/dashboard
XP_API_ALLOWED_SITE_ORIGINS=https://main--off-record-bot-site--shawn2dev.aem.live,http://localhost:3000
XP_API_ALLOW_HTTP_LOCAL=true
```

사이트의 `API_ORIGIN`은 기존 HTTPS 주소를 유지하며 `ALLOW_LOCALHOST_API`도
변경하지 않습니다. 이 설정은 HTTP 로컬 API를 사용할 때만 필요합니다.
Discord OAuth 콜백 주소 역시 기존 HTTPS API의 `/auth/callback`을 유지합니다.

이 방식은 화면만 로컬이며, 설정 변경·구매 등의 요청은 실제 활성 서버의 데이터에
반영됩니다. 다른 포트·호스트·경로는 별도로 허용하지 않는 한 사용할 수 없습니다.
Worker의 `XP_API_ALLOWED_SITE_ORIGINS`에도 같은 Origin을 등록해야 연결 오류를
로컬 화면에서 확인할 수 있습니다. 테스트가 끝나면 API와 Worker 설정에서 로컬
URL과 Origin을 제거하고 HTTP 허용을 끕니다.

## da.live에서 한 번만 작성·발행

1. `da.live`에서 조직 `shawn2dev`, 저장소 `off-record-bot-site`를 엽니다.
2. 루트에 **`dashboard` 페이지**를 만듭니다. AEM 경로는 `/dashboard`입니다.
3. 본문에 다음 URL로 연결되는 **일반 링크 하나만, 단독 문단으로** 넣습니다.
   별도 블록 표나 하위 설정 문서는 만들지 않습니다.

   ```text
   /widgets/off-record/off-record.html
   ```

   링크 표시 텍스트도 같은 URL로 두면 됩니다. 절대 URL을 요구하는 편집기에서는
   `https://main--off-record-bot-site--shawn2dev.aem.live/widgets/off-record/off-record.html`
   을 사용합니다. 경로는 같아야 합니다.
4. 저장한 뒤 AEM Sidekick에서 **Preview**를 실행합니다.
5. 코드가 해당 브랜치에 동기화된 뒤 다음 미리보기에서 확인합니다.
   `https://{branch}--off-record-bot-site--shawn2dev.aem.page/dashboard`
6. 본문을 **Publish**합니다. 실제 공개 진입 주소는 다음과 같습니다.

   **https://main--off-record-bot-site--shawn2dev.aem.live/dashboard**

코드 배포와 콘텐츠 발행은 별개입니다. 코드의 `main` 반영은 코드 배포이며
da.live 콘텐츠를 자동 발행하지 않습니다.

실제 `.plain.html`의 최소 형태:

```html
<div>
  <p><a href="/widgets/off-record/off-record.html">/widgets/off-record/off-record.html</a></p>
</div>
```

발행 후에는 다음 명령으로 실제 작성 마크업을 확인합니다.

```sh
curl https://main--off-record-bot-site--shawn2dev.aem.live/dashboard.plain.html
```

## Owner-only shop permission policy

The owner navigation includes **상품 권한 차단** (`#/owner/rolepolicy`).
It lists all distinct Discord permissions returned by
`GET /api/owner/role-policy` with Korean labels, search, a selected count and
default-policy badges. Checking a permission blocks roles with that permission.
Search preserves hidden selections. **기본 차단 목록으로 되돌리기** only changes
the draft; the normal save confirmation applies the versioned update.
Permission previews use Korean names rather than internal identifiers.
The existing 15 restrictions stay selected by default. Unchecking **전체 멘션**
allows that permission unless another blocked permission or independent role
restriction applies. Administrator inherits all permissions, so it remains
blocked while any permission is blocked. Already granted roles are not revoked.
Unavailable-role products cannot be purchased from the web or bot shop.

`rolepolicy.manage` is owner-only in both navigation and access assignment.
The backend independently enforces this restriction; hiding a page is not the
authorization boundary. Saves use `PUT /api/settings/rolepolicy` with the
standard conflict, confirmation and draft-recovery flow.

## Category-local product ordering

Product order numbers are independent within each category. Dragging reassigns
zero-based positions in both the source and destination categories and saves
immediately. New products default to the selected category's highest saved
position plus one, including disabled products and later pages; an empty
category starts at zero. Selecting another category in a new-product form
updates the default without clearing other fields. Existing product editors
retain manually edited order values.
Management cards include product descriptions. The member shop keeps category
headings but omits the redundant category label from each product card.
The matching backend upgrades legacy ordering metadata to schema v8; deploy
the backend before the frontend and retain a compatible source/database backup.

## Discord log channel settings

**서버 운영 → 로그 설정** (`#/admin/logs`) is available to the owner and
administrators explicitly granted `logs.manage`. The owner can assign this
capability from the existing role/permission management page.

Four selectors configure purchase, raffle, experience gift and administrator XP
adjustment logs. They fetch `GET /api/channels`, show channel/category names
instead of IDs, disable channels without bot sending permissions, and preserve
missing saved selections as unavailable until cleared or replaced. Multiple log
types may select the same channel. **전송 안 함** disables new events.
The standard versioned save, confirmation, draft restoration and conflict flow
applies. Reloading the page refreshes the current guild's channel list and
`GET /api/logs` pending/retrying counts.

Only final purchase completion/refund and raffle result/cancellation events are
recorded; gifts and add/remove/set adjustments are logged after success.
Pending deliveries retain their original channel and automatically retry without
repeating the economy action. No historical logs are backfilled. The bot must have
View Channel, Send Messages and Embed Links in the selected text/announcement
channel. Deploy the schema-v9 backend before this frontend and keep a compatible
source/database backup.

## 개발·검증

```sh
npm ci
npm run lint
npm test
```

개발 의존성은 기존 lint 도구뿐입니다. 설치된 stylelint 18은
Node 22.22.2+ 또는 24.15+를 권장합니다. Node 22.14에서도 현재 lint/순수 테스트를
검증했으나 의존성의 엔진 경고는 환경 업그레이드로 해결합니다.

실제 AEM 콘텐츠 개발은 기존 AEM CLI가 있는 환경에서 `aem up`을 사용합니다.
이미 발행된 `/dashboard` 콘텐츠와 로컬 코드를 조합해 확인합니다.

의존성 없는 UI 검증용 서버:

```sh
node test/browser-server.mjs
# http://127.0.0.1:4173/dashboard     실제 AEM 자동 블록 + 빈 API 설정
# http://127.0.0.1:4173/test/fixture#/shop
# 두 번째 주소만 명시적인 테스트 fixture입니다.
```

`test/` 전체는 `.hlxignore`로 공개 제공에서 제외됩니다. 브라우저 검증 후 서버를 종료합니다.
실제 로그인/역할 지급/Oracle 쓰기를 확인하려면 위의 운영 연결 준비가 먼저 필요합니다.

역할 선택 UI는 체크박스뿐 아니라 역할 이름을 눌러 선택·해제되는지도 확인합니다.
이름 클릭 중 포커스가 바깥으로 이동하면 목록이 먼저 닫힐 수 있으므로,
마우스·터치·키보드 선택과 Escape/외부 포커스 이동을 함께 검증합니다.
상점 상품에 등록된 역할은 관리자용으로 지정할 수 없습니다. 설정 저장 오류는
문제가 된 역할 이름과 상품 충돌/역할 삭제 여부를 구분하여 안내합니다.
Discord 관리자 권한이나 봇보다 높은 역할 위치 자체는 관리자 설정의 차단 사유가 아닙니다.

Member navigation is ordered personal history, rankings, then the experience
shop. Shop cards, product-management cards and the web-product preview use the
same compact card styling, with card typography reduced by 2px and smaller
padding/gaps; other dashboard panels and 44px button touch targets are unchanged.
Product management reloads role metadata when opened. New product role options
exclude `productRegistered` roles from `GET /api/roles`, including disabled
products and products outside the current shop page. Editing retains the
original product's role, while stale drafts are validated against available
roles. The backend independently rejects duplicate role registration.
Product cards display role names and omit the product version. The new-product
toolbar and editor heading have separate spacing. Product management loads all
shop pages before enabling drag-and-drop; dropping a card saves the entire order
immediately, without confirmation. There is no separate ordering button;
keyboard users can edit the product's numeric sort order. New products default
to the highest current sort order plus one, including disabled products and
later pages (zero for an empty shop). Ordering is shared with the member shop
and Discord shop. Saves use
the existing pending-request/idempotency flow; failed saves restore the displayed
order, and stale snapshots are refreshed without discarding dirty editors.
An open product editor adopts its updated ordering version while retaining
unsaved field changes. The searchable single-role picker follows Discord's
top-to-bottom role hierarchy after all role pages are loaded, retaining disabled
unsafe options, duplicate-role filtering and locked existing selections.

The shop settings form above **새 상품** edits the shop introduction and creates
or renames categories. Category names are unique, 1–100 characters; 1–100
categories can be saved. Save category changes before selecting them for a
product. Every product requires a saved category. Schema v7 assigns existing
uncategorized products to the editable first/default category **열람권** without changing
their roles, XP prices or purchase history. Management displays category
headings with their products underneath, including empty categories as drop
targets. Dropping a product into another category atomically saves membership
and order; failed drops restore both. An open product editor adopts the new
version and category unless the user has already edited that field.
The member shop defaults to **전체 표시** and supports category selection.
Both all-products and filtered views retain category headings; pagination uses
the selected category on every page. The edited introduction is displayed as
plain text, preserving line breaks without executing HTML.
The API must be upgraded before shipping this frontend. An older API that lacks
category metadata displays an explicit upgrade-required error instead of a
JavaScript property-access failure.

Manual nickname synchronization is dashboard-only. Nickname settings do not fetch
job history; the **로그 보기** link opens `#/admin/nickname/logs` and displays
paginated JSON from `GET /api/jobs`. It requires `nickname.manage` (or owner
access), just like the sync action. A direct API URL cannot carry the dashboard's
in-memory bearer token; the viewer uses the existing authenticated client without
putting credentials in URLs or making logs public. Verify that saving settings
and level changes still schedule automatic nickname updates.

Experience adjustment has individual and role target modes. The role mode selects
one role, shows the server-verified human member count in the confirmation, and
applies add/remove/set per member. Removal floors insufficient experience at zero.
The preview and execution use `/api/xp/adjust/role/preview` and
`/api/xp/adjust/role`; both require `xp.adjust`. Pending requests retain the original
membership fingerprint and idempotency key. Verify role membership changes reject
an uncommitted batch, retry does not apply twice, and individual mode still works.

The owner-only **대상 서버 변경** entry uses `#/owner/guild`. It previews a
server ID through `/api/owner/guild/preview`, then confirms the destination and
cancellation/refund of active raffles before a versioned POST to `/api/owner/guild`.
Only the fixed owner is authorized; `guild.manage` is a UI guard, not a delegable
permission. The backend verifies bot/owner membership and preserves each guild's
own data/settings. The bot runtime briefly reloads after the response.

After switching, all users must sign in again. Tokens are revoked on the server,
and the client clears guild-bound pending requests/drafts and role/name caches.
On the next login, `/api/me.guildId` also isolates state for users who were not
online during the change. Legacy drafts without a known guild are discarded on
their first guild-aware login to prevent accidental cross-server writes.
For UI-only checks use the fixture with mocked owner endpoints; never point
automated server-switch tests at the live API.
