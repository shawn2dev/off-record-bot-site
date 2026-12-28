# off-record-bot-site

## Santa survival mini-game

The separate `/events/santa` page hosts a Canvas bullet-hell game,
not a dashboard navigation route. In da.live, add a standalone normal link to
`/widgets/santa-game/santa-game.html` in the page body, then preview and publish
the content. The existing widget autoblock loads its HTML, CSS and JavaScript;
no block table or changes to the generic widget loader are required. A plain
paragraph containing only that exact widget path is also recognized.

The official Cloudflare dashboard also serves the game at
`https://dashboard.off-record-bot.workers.dev/events/santa`. Its standalone
`santa.html` shell reuses the same member gate and game modules without AEM
bootstrap or a redirect. The existing AEM page remains supported. Package and
deploy the dashboard Worker as described below, and explicitly allow the new
full game return URL on the API server; its existing dashboard origin is reused.
Keep `.santa-game` below `body`, wrapping the existing widget markup exactly as
on AEM; putting it on `body` prevents scoped portrait, ending and button styles
from matching.

The page uses the existing Discord sign-in flow and checks `/api/me` before
loading or mounting gameplay. Keep the canonical `XP_DASHBOARD_URL` unchanged.
Before enabling sign-in, add the exact published game URL (including its
`/events/santa` path) to private `XP_DASHBOARD_ALLOWED_URLS`, and its origin to
`XP_API_ALLOWED_SITE_ORIGINS` on both the API server and Worker. If using a
separate AEM preview host, explicitly allow its full game URL and origin too.
These are exact allowlists, not wildcards. The dashboard client still requires
its root path; only the separate game client supplies its own return path.

Use arrow keys or touch/pen drag to flee as a gift thief. Drag anywhere on the
running canvas for relative movement, without jumping to the finger position.
Touch targets use the same normalized speed and arena bounds as the keyboard;
nearby targets do not overshoot. Only one primary pointer controls movement.
Lifting/canceling the pointer or pausing clears movement; capture keeps a drag
consistent outside the canvas. Only the canvas suppresses native touch scrolling,
so the surrounding page remains scrollable. The pause button works on mobile.

Aimed gift-box fans, side crossfire, curtains, rotating rings, telegraphed
Rudolph charges and radial gift bombs use a gentler half-speed difficulty ramp.
The half-speed base ramp reaches the original 90-second stage at three minutes.
A further 5% attack-pace reduction slows projectile/charge speeds and reduces
attack frequency proportionally, without changing volley sizes.
The shared-reward update reduces the current attack pace by another 6%,
including both bomb velocity components, while preserving the two-minute
success cutoff, introductions, warnings, scaling and existing rankings.
The first gift, Rudolph and bomb attacks begin at 2, 36 and
90 seconds; shorter warnings and double bombs also arrive later.
Rudolph targets the player's
warned position, including corners, while leaving adjacent escape lanes.
Attack speeds continue increasing after three minutes, with a gentler overtime
acceleration that never plateaus. This rebalance preserves existing rankings.
The top-right timer
counts active simulated play only. There is no notification or automatic ending
at two minutes: a hit before 120 seconds fails, while a hit at or after
120 seconds shows the success ending. The difficulty ramp and its three-minute
overtime acceleration are unchanged by this threshold update.
The supplied portrait, success and failure illustrations are separate local
768-by-840 JPEGs, avoiding expiring attachment URLs. The portrait adds about
230 KiB on first load and is reused in the introduction and boss frame.
Only the applicable ending loads its additional roughly 230 KiB illustration.
Endings keep the full image inside the existing responsive frame.

The simulation runs locally without gameplay polling.
Beyond existing authentication and one membership request on entry, each round
adds one `POST /api/santa/runs` before play and one `POST /api/santa/results`
after a hit or the ten-minute successful limit. The result response includes the top 20 and the player's own
personal best/rank, including ranks below 20. Both endings show these rankings;
worse attempts never replace a personal best. All displayed times use whole
seconds; stored scores keep millisecond precision and exact ties share a rank.
Names come from the existing server-nickname cache;
departed members are excluded until they rejoin.

Both requests include `rulesVersion: 4`. This update preserves
existing runs, personal bests and lifetime reward claims. Old three-minute
clients are rejected with an explicit hard-refresh instruction.
Deploy the schema-28 bot/API and its targeted 1 MiB result-body allowance before
publishing this frontend. The server-issued random seed and change-only actual
keyboard/mobile inputs reproduce the fixed 60-Hz simulation; native gzip
compression submits one bounded replay at the end, including unsuccessful runs.
Browsers without native compression display an explicit error rather than
starting an unrecorded round. Ten minutes ends successfully without changing
the existing two-minute reward threshold.
Replay links in the quiz reward history and suspicious-input reports open
`/events/santa#replay=<id>` for `quiz.manage` administrators/owners only.
Reward-history links select the member's highest personal-best round, retaining
the first-achieved best on ties, without changing the original payout information.
A missing/expired best replay is not replaced with a lower-scoring round.
The game page restores the saved replay fragment after OAuth before choosing
the replay viewer, and displays the API's already-localized suspicion reasons
as text instead of treating them as internal detection codes.
Playback ignores live movement, supports pause/restart, makes no start/result
requests and reports any mismatch against the saved result. It displays the
player ID, recorded time, attempt count and suspected patterns. Replays expire
after 30 days; historical rounds have no replay. Suspicious patterns do not
prove automation or automatically remove rewards. There is no continuous upload.
Members must fully complete `/퀴즈` in the same server before playing Santa,
even if no quiz reward is configured. The page uses the existing `/api/me`
eligibility field and offers an explicit completion recheck, without polling.
The prerequisite notice links to the event ticket channel before running `/퀴즈`.
The backend independently blocks starts and owned results until qualification.
Verified historical completions qualify; deleted no-reward sessions may require
completing again. Existing scores/rewards are not removed.
The first new successful result after this update awards 1,225 XP and role
`1583495223873376358` once per guild/member, including existing winners who
successfully play again. Historical scores alone are not rewarded or reset.
The score, XP ledger, reward claim and pending role work commit atomically.
Identical result retries report the same award; later successful runs never
pay again. The role uses the existing durable queue and displays its server
name as red-to-green gradient text, not a Discord mention. Pending delivery
is explicitly labeled; the optional reward-status button retries the same
result without re-awarding XP or polling. Once delivered or already present,
manual role removal is respected across restarts and later wins.

Server-started runs
expire after 24 hours; a new round invalidates the member's earlier tab.
Unchanged start/result retries are idempotent. Server elapsed-time bounds and
normal authenticated write limits reject obvious inflation and changed replays,
but cannot prove that a browser actually dodged bullets. Paused time is excluded
from the score, not the run's expiry. Save failures remain visible and retryable;
starting over may discard an unsaved attempt.

The server stores one current/recent run and one best per guild/member, not
full attempt histories. Each start/finish follows existing live membership
checks; ranking names do not add per-row Discord calls. Its modules are
lazy-loaded only after that check. Dashboard pages load none of the game
modules, image or game-specific stylesheet.
The BGM synthesizes an original arrangement of the public-domain
[Jingle Bells melody](https://www.loc.gov/item/2023812429/), with the complete
verse and refrain at 200 BPM and bass accompaniment, not a modern commercial
recording. The full 128-beat, 38.4-second instrumental melody loops
only after both sections, including the phrase rest before the refrain.
The verse is checked against this
[public-domain score](https://ia601508.us.archive.org/12/items/Cantorion_sheet_music_collection/42f1adfea735963984fe8629974a36b0.pdf).
Gift, Rudolph and bomb effects, a descending failure cue and a rising success
fanfare also use Web Audio synthesis, with no downloaded audio or extra server requests.
A player gesture unlocks
audio before the start request. The sound button mutes both music and effects.
An unsupported or blocked audio context produces a visible warning without
preventing silent play. Voices are capped at 24 with per-effect throttling.
Pause/backgrounding stops scheduled audio; logout/disposal also closes the context.
The ending heading receives focus while records save, so disabling the restart
button does not move focus outside the game and cut off the ending cue.

Physics uses fixed 60 Hz ticks, swept collision detection, normalized diagonal
movement and a 480-projectile cap. Moving focus outside the game, hiding the
tab or a long rendering stall pauses attacks, time and audio. Escape toggles
pause/resume; holding it does not repeatedly toggle.
Leaving the page or logging out cancels the animation and input listeners.
Code publishing, private login allowlist configuration and da.live content
publishing are separate steps. The game itself is served by AEM, not by the
dashboard Worker's asset allowlist.

## Warning and sanctions settings

**서버 운영 → 제재 설정** (`#/admin/sanctions`) requires `sanctions.manage`.
The versioned editor controls the automatic-ban threshold (0 disables it) and
separate multi-role lists for `/경고`, `/경고차감`, `/추방`, `/차단`, `/타임아웃` and
`/제재기록` (replacing `/경고확인` without resetting its check-role list).
An empty list deliberately allows every server member to use that
command. Each save offers a one-time existing-member enforcement checkbox;
unchecked changes apply only when a new warning is issued.
The separate **구두경고 조회 관리자 역할** picker controls which roles may see
verbal counts and events in `/제재기록`; an empty list allows nobody, unlike the
command-role lists. Matching members must still pass the ordinary check-command
role gate. Legacy drafts inherit the current viewer list without losing other
edits. Deploy the matching backend defaults and validator before this frontend;
schema 33 and the updated guild commands are required. The timeout control is
appended after existing controls so legacy positional drafts retain their edits
and inherit the currently configured timeout-role list.

The warning table lists all current members with positive ordinary or verbal
warning counts, in separate columns, ordered by ordinary count descending and
user ID ascending with 50-row cursor pagination (including zero ordinary counts).
Each member row expands into detailed ordinary/verbal warning, deduction and timeout
history, including reasons, operators, times and count-after values. History loads
only on expansion, retains its member filter when paginating and is cached until
the page reloads. Failed reads show an explicit error and a retry button.
Verbal warnings never contribute to automatic bans. A second
table shows server-wide typed event history, reasons, operators, count-after values,
delivery failures and retry actions. Timeout durations use `x일 x시간 x분`, with
a 1-minute to 28-day total; retries retain the recorded expiry rather than
extending the timeout. Counts survive leave/rejoin. API-provided
member names remain presentation-only. Publish the schema-33 backend and register
the new guild commands before publishing this dashboard.

## Personal and shared role management

The standalone **서버 운영 → 갠역 관리** page (`#/admin/personalroles`) is authorized
independently by `personalroles.manage`. Register the owner's user ID, required
personal role, optional shared role and recipient limit with searchable role
pickers. Saved registrations appear in a server-nickname table with an edit
button. Personal-role choices exclude the shared-role interval. Shared-role choices stay exclusively between the configured fixed
marker roles. Limits include every actual holder, including the owner, manual
grants and bots. Owners can optionally give the shared role to themselves within
that same quota or remove it; registration does not grant it automatically.
The owner editor always starts collapsed, including restored or invalid drafts;
use the row's edit button to continue. Table rows distinguish server-saved
registrations from unsaved changes. **목록에 반영** stages browser-only changes;
**변경사항 저장** is required to persist them on the server. Duplicate owners or
roles, invalid IDs or limits, unavailable channels and unsafe role selections
identify the affected registration and field instead of a catch-all error.
Roles used by another registration are disabled in the role picker. Empty
recipient limits stay invalid across draft restoration rather than becoming zero.
API-provided `displayName` fields are presentation-only. The editor excludes them
from saved baselines, restored drafts, conflict reloads and write payloads without
discarding registration edits or relaxing validation of actual settings fields.
Empty command-channel selection allows all server channels, including threads;
an explicitly allowed parent permits its threads. Registration never grants
or removes the owner's roles automatically.

The versioned settings editor controls promotion cost (default 25,000 XP) and
allowed channels using searchable multi-channel checkboxes. Nicknames use the
existing cached member-name endpoint in batches of at most 50, without Discord
member scans or periodic refreshes. A promotion moves one adjacent role, remains below the upper
marker and is available once per owner per 12 hours after success. No XP or
cooldown is consumed at the top or for definite failures. Uncertain operations
appear separately with confirmed completion/refund actions; administrators must
inspect Discord's actual role order before resolving them. Refreshing this
panel does not discard unsaved registration edits.

The same page includes **갠역 상점 관리**: promotion price and availability,
quota-upgrade price (default 100,000 XP) and availability, and dedicated-channel
price (default 500,000 XP) and availability. Registrations show **전용 채널 유무**
as **O** when owned and **X** otherwise,
which administrators can edit for existing channels. Purchases increase the
quota by one or mark the dedicated channel as owned; actual creation is manual,
with an automatic administrator mention in the purchase channel.
Dedicated-channel purchases require a minimum registered recipient quota
(default 5, adjustable from 1 to 1,000 on this page). The bot shop and
confirmation embed show this minimum; actual recipient count is not the
condition. Existing channel ownership is unaffected. Legacy drafts inherit
the current server minimum without resetting it or shifting positional inputs.
All controls use the existing save, confirmation, draft and conflict handling.
A purchase increments the settings version, so older dashboard drafts cannot
overwrite its upgraded quota or channel status.
The configurable quota-purchase cap defaults to 15 and accepts 1–1,000;
changing it does not lower existing owner quotas. Legacy drafts preserve the
current server cap. Compact price inputs and their sale checkboxes share one
row on desktop and mobile instead of filling the entire screen.
The **나눔역 개설** price defaults to 100,000xp with a configurable sale checkbox.
The product creates `{personal role name} 나눔`, places it last in the shared-role
order and automatically registers it without granting it to the owner. Existing
shared-role owners cannot buy creation; quota upgrades require a shared role.
Ambiguous creations appear in the existing review panel. An unknown role can be
confirmed by selecting its matching name; returning XP never blindly deletes an
unverified role. The v6 draft layout preserves v5 named raw inputs around the new
controls, while older value drafts inherit current creation settings.

Each owner editor also provides a dedicated-channel selector and welcome
textarea. O owners, including manually registered channels, can edit the same
template through **입장 환영 메시지** in `/갠역관리`. The exact placeholder is
`{유저}님 {채널}에 어서오세요!`. A configured channel, nonempty template and O
status are all required for delivery; X owners may preconfigure these fields.
New shared-role recipients, including manual Discord grants, receive a
recipient mentions and plain channel-name text. `{역할}` expands to the registered
shared-role mention and notifies all its holders. All three tokens are explained
in the dashboard and command modal. Role notifications require a mentionable
role or the bot's MentionEveryone permission; unrelated mentions remain blocked.
Existing startup holders
are not welcomed again. Delivery is queued at most once per second with retry
backoff. Clearing the template disables delivery. Confirmation previews include
both fields. Legacy drafts inherit omitted fields from current server settings;
the v5 layout ignores obsolete positional inputs without losing value edits.

Deploy schema-36 bot/API before this frontend; `/갠역관리` must be registered.
The bot requires current dashboard registration without a separate eligibility
role. Commands, buttons and modal submissions recheck registration. Its panels,
selection lists, results and errors are public with owner-bound controls
(native Discord input modals remain invoker-only),
and supports edits to both personal/shared names, colors and supported icons,
shared-role giving/removal, promotion confirmation and clickable rankings.

## Quiz command settings

The command-settings group includes `#/admin/quiz`, authorized by `quiz.manage`.
The editor manages the enable switch, ordered question/answer/optional-hint rows,
the shared hint allowance, hint lifetime (1–120 seconds), all-correct XP and up to
five reward roles. It validates question limits and the 24,000-byte configuration
budget locally before submitting the existing versioned settings API request.
Drafts and save confirmation use the standard settings workflow.
Each question has an optional HTTP(S) image URL (up to 2,048 characters), shown
as that question's Discord embed image. Leave it blank to omit or remove the
image. URLs must point to publicly accessible images and count toward the same
24,000-byte configuration limit. Files are not uploaded or fetched by the bot.
Existing image-free settings and drafts remain compatible; obsolete positional
draft fields are ignored when restoring the updated editor layout.
An **Ending** section after the questions configures a title-free completion
embed with up to 4,096 body characters and an optional image URL. At least text
or an image is required. Existing settings and drafts inherit a default ending
without rewriting saved configuration; ending URLs share question-image rules.
Each question permits the initial answer plus two retries. Wrong answers show
a quoted retry notice under the same question. A third wrong answer replaces the
question with a fixed failure message, removes images and controls, and awards
nothing. Correct answers reset the retry allowance for the next question.
Disabling hides `/퀴즈` from the guild command list; enabling restores it.
The bot synchronizes after saving and on restart, retrying Discord API failures.
Client-side command caches may briefly lag; disabled commands remain blocked
internally even if an old command is still visible.

Deploy with the schema-22 bot/API and re-register guild slash commands before use.
Quizzes start disabled. Discord uses public questions, endings and disappearing
hints with owner-bound controls and private answer modals. Starts are limited to
once per minute per guild/member, surviving restarts; rejected starts
privately show the remaining time without resetting the cooldown or active quiz.
Changing settings invalidates active attempts.
The **Ending** section includes **완주한 회원에게 엔딩 바로 표시**, off by default.
When enabled, already-qualified members invoking `/퀴즈` see the current ending
body/image immediately, without question buttons or the start cooldown. This
display adds no attempt, completion row/log or reward and leaves existing
sessions untouched. Turning it off restores normal quiz starts. Legacy settings
and drafts retain off unless the saved server setting is already on.
Deploy the matching backend before this toggle; no schema migration is required.
The bot permanently records one reward per guild/member, even across retries,
configuration changes or leaving/rejoining. A deliberate full experience reset
also clears these claims. The confirmation summary does not display answer keys.

Log settings include a shared quiz/minigame reward channel. Between reward roles and
questions, a default-collapsed **reward payout list** uses the audit-table layout.
It fetches up to 50 immutable snapshots only when expanded, with
previous/next pages, refresh and visible retryable errors.
Kind, cached server nickname/ID, start/end time, and actual reward filters are
applied server-side before pagination. Applying/resetting returns to page one;
pages, refresh and retry retain applied conditions, not unsaved filter drafts.
Filters do not submit the surrounding quiz settings form.
Every fully correct quiz completion and existing Santa first-success claims share
this list, with a reward-kind
column and chronological pagination. New first-success Santa rewards use the
same Discord log channel and durable delivery worker as quiz rewards; retries
and later wins do not log again, and old claims are not retroactively logged.
Every fully correct quiz completion also logs **퀴즈 완수**, even without a new
reward; failed/partial quizzes do not. Repeat/practice completion rows contain
only newly paid XP and queued roles, normally zero XP/no roles. XP/roles remain
once-only per member; no-reward completions do not consume future entitlement.
The attempt column tracks every accepted new quiz start and Santa round from
their respective counter deployments onward, including later attempts.
Historical attempts are not inferred; list counts keep accumulating and logs
snapshot the count when written.
Role-only payouts and disabled quizzes retain their history; role columns show
the recorded reward entitlement, whose asynchronous delivery may still be queued.
Viewing or paging the list does not change settings or drafts.

## Embed builder and manager

Server management now includes an embed page with builder (`#/admin/embeds`)
and post-management (`#/admin/embedposts`) tabs. The owner grants `embeds.manage`
in role/permission management to authorize both. Deploy the schema-18 backend,
API Worker and dashboard Worker together before enabling these routes.

The builder has a live Discord-style preview beside the form, sticky while
scrolling; narrow screens place a compact sticky preview above the editor.
It supports author, title, links, description, color/HEX, media, footer,
timestamp and up to 25 fields. Drafts survive reloads. Load a named template,
overwrite it to update all linked posts, or save an independent named copy.
Form sections place fields directly after the body, before media and footer.
Discord text controls display custom emojis inline while retaining the original
text in drafts, saves and plain-text clipboard operations. The **이모지** button
opens a shared, searchable server/application picker; **코드 보기** switches back
to the native input for raw editing. URL, color and dashboard-only name controls
remain plain inputs. The editor supports atomic emoji deletion, selection
insertion, undo/redo, line breaks and Korean IME without interpreting pasted HTML.
Validation counts the stored Discord codes, not the number of displayed images.

The picker also offers **봇 이모지 업로드** to anyone with `embeds.manage`.
Uploads create application-owned emojis, not server emojis. Names accept 2–32
ASCII letters/digits/underscores; PNG, JPEG, GIF and WebP files must be at most
256 KiB. Files are sent only on explicit upload and are not stored in browser
drafts. Successful uploads are immediately available for insertion. Metadata is
cached for one minute; the targeted list refresh preserves the current form.
Search and automatic scroll loading happen locally, with at most 80 additional
image buttons near the end of the list and direct Discord CDN images. The all-source
view separates bot/application and server emojis with full-width source headings
and dividers, listing bot emojis first and sorting names alphabetically without
case sensitivity within each source. Headings do not consume the 80-choice scroll
batch or repeat when a group continues into the next batch. Search/source changes
and reopening the picker reset the list to the top. Empty sources are omitted.
Unknown upload outcomes are not retried
automatically; refresh the list before trying again. Emoji deletion and renaming
remain in the Developer Portal. Deploy the matching bot/API before this UI.
Markdown preview supports Discord's three heading levels (`#`, `##`, `###`),
subtext (`-#`), bold, italics, underline, strike, nested emphasis, single/multiline
quotes, nested bullet/numbered lists, clickable/keyboard-accessible spoilers,
masked links and code spans/blocks. Block markers require a line-start space;
escaped markers and fenced code stay literal. Images load directly from supplied
HTTPS URLs without referrers; input does not call the bot API. Typography is
Discord-like, without language-specific code syntax highlighting.
Role mentions (`<@&ID>`) display guild role names and colors. Guild custom
emojis accept `:name:`, `<:name:ID>` and `<a:name:ID>`; animation is inferred
from guild metadata, including when the `a` prefix is missing. Known aliases
are expanded only for preview and delivery, preserving the saved author input.
Code spans/blocks, URL destinations and unknown aliases remain unchanged.
Duplicate guild emoji names require an explicit ID. Resolved strings must still
fit Discord's per-field and aggregate limits. Preview metadata is cached for
one minute per guild, never requested per keystroke.

Post management publishes a chosen template to an available text/announcement
channel and assigns an internal name not shown in Discord. The vertically centered
posted-message table edits names and linked templates inline, with save/delete
actions at the right edge. A separate second-column link labeled `보기` opens the
Discord message once its ID is available. Channels and delivery status are
read-only; there is no search field or message ID column. Row drafts
survive reloads; revert discards a draft. Version conflicts never
silently overwrite newer changes. Failed posts retain explicit retry controls.
The list refreshes every five seconds only while visible, on this route and
without unsaved row edits or active table interaction.
Updates are queued serially; Discord mentions never notify. Inspect Discord
before retrying uncertain first sends and manually remove an existing untracked
message to avoid duplicates. Arbitrary pre-existing messages cannot be imported.
Templates still referenced by posts cannot be deleted.

## Profile-inspired dashboard theme

The dashboard uses the same six tiers as `/프로필`. `GET /api/me.profileTheme`
returns the tier and representative hidden-role color using the bot's shared
lightweight identity rules. Dashboard ownership does not imply God tier; the
profile administrator role does. Theme metadata is calculated only on existing
member-information reads using the cached role catalog. There is no profile
image rendering, animation loop, extra polling, remote font or schema change.
Tier frames/emblems remain independent of role-colored accents. Primary action
text retains at least 4.5:1 contrast. Missing profile role configuration is logged
and explicitly announced while the dashboard remains usable with its default
theme; an outdated backend also displays an update-required notice.

The sidebar displays the canonical `/프로필` SVG emblem above a centered,
single-line English tier name. Emblems are 96px wide, with trimmed vertical SVG
whitespace and a 6px layout gap above the name. The name scales down with its
container width without wrapping or truncation. The top badge uses **일반**,
**고급**, **희귀**, **서사**, **전설**, **신화**. There is no sidebar tier counter
or theme caption. `scripts/off-record-profile-emblems.js` is generated from the
bot's profile renderer with `npm run dashboard:build -- --generate-profile-emblems`
in the backend repository; normal builds reject stale generated icons. The
checked-in module supports the local frontend without a build step. Icons are
static browser SVGs, requiring no Oracle API calls or server-side rendering.

### Local design comparison

Run `node test/browser-server.mjs` and open
`http://127.0.0.1:4173/test/fixture?theme=epic#/admin` to compare six profile-inspired
themes using actual dashboard components and fixture data. The selector covers
Common, Uncommon, Rare, Epic, Legendary and God. An optional `accent=ffb400`
query value previews a representative hidden-role color independently of the
tier frame and ornament. The controls change local CSS variables only, with no
additional API requests. All lighting is static CSS; there are no generated
profile images, remote fonts or animation loops.

The comparison controls and example identity are loaded exclusively by the local
fixture route, not the public dashboard. They reuse the production theme helper
and styles. Dialogs and forms share the dark theme while managed embed previews
retain their Discord colors. Deploy the matching backend before the frontend.

## Root dashboard entry point

**서버 운영 → 명령어 설정** groups **선물**, **경험치 추첨** and **카지노 금지**
as permission-aware tabs. Existing routes, settings drafts and independent
`gift.manage`, `raffle.manage` and `casinoban.manage` permissions are preserved.
The sidebar opens the current accessible tab, or the first accessible tab.

The **카지노 금지** tab (`#/admin/casinobans`) lists restricted
members and their remaining hours/minutes/seconds at fetch time, with pagination
and manual refresh (no additional polling). Direct Discord role grants are
indefinite and show **관리자 문의**. Pending role work and retry warnings remain
visible. The **카지노 금지 관리자 역할** selector independently controls who can
target other members through `/카지노금지`; the owner is always authorized.
The owner delegates `casinoban.manage` as **카지노 금지 설정** in role/permission
management, granting access to this editor and list but not command administration.
Explicit self-targets are available to everyone. Grant and remaining-time replies
are public; early-release confirmations and payments remain private.
Timed grants default to one rolling 24-hour day. Deploy the
matching schema-v17 bot/API and re-register commands before this frontend.

XP calculations and current balances use rounded whole XP. Fees round first,
then payments use the integer remainder. Existing fractional balances receive
a one-time **정수 반올림 조정** ledger entry; original transactions and monthly
summaries remain available for reconciliation.

## Compacted history

Game and activity lifetime totals combine monthly summaries with recent 30-day
details. **내 기록 → 경험치 기록 보기** loads one ledger request on demand.
**내 경험치 기록** displays retained entries and separate monthly
kind/count/net-XP summaries; older individual transactions are unavailable.
Current XP, permissions, entitlements and unfinished order state are unchanged.
The backend preserves attendance totals/streaks and the current calendar.

Persistent mutation keys include their issue timestamp. Requests at least
30 days old are rejected locally without a fetch and remain visible until
explicitly dismissed. The server independently checks key age, even if saved
browser metadata is altered. Retryable recent failures retain the same key/body.
Deploy the schema-v17 backend first.

**서버 운영 → 활동 경험치** includes a searchable multi-role
**경험치 지급 불가 역할** selector. Holding any selected role blocks message
and voice XP as well as attendance records/rewards, including for the owner.
It does not restrict gifts, administrator grants, shops, games or raffle payouts.
Message/voice statistics are retained; excluded voice time is never paid later.
An eligibility change starts a fresh incomplete voice interval after settling
previously earned mature intervals. Confirmation lists selected role names.
Selected missing roles remain removable. Owners and administrators delegated
`activity.manage` can edit it. Legacy drafts preserve the latest saved exclusions
and cannot restore outdated positional form values over the new role controls.
Deploy the matching runtime/API first; an older API shows an update-required
error instead of an editable fallback.

The owner-only **봇 설정** page (`#/owner/guild`, formerly target-server settings)
includes separate pause/resume buttons, each using an explicit confirmation.
It preserves the target-server form. A high-contrast amber top-bar warning is
visible to every signed-in member while paused, including on mobile. Status
refreshes every 30 seconds while visible and when the window regains focus.
Pending pause/resume requests retain their expected version for explicit retry;
they never silently overwrite newer changes.

The matching bot runtime enforces pause for all non-owner XP earning/spending,
including delegated administrator adjustments. Owner activity and owner-initiated
actions targeting other members are exempt. Existing operations drain and pending
orders/PVP/raffles are completed or cancelled/refunded before pause commits;
cancelled work and paused-time activity are not replayed. Read-only records,
rankings/catalogues and authorized settings remain available. Automatic
leave/rejoin XP resets are skipped during pause. Pause persists across restarts.
Deploy the matching runtime/API before the frontend; do not activate pause merely
to validate a production deployment.

The owner navigation includes **호스팅 서버 관리** (`#/owner/hosting`):
filesystem usage, newest-first DB-only backups, authenticated SQLite downloads,
server-backup selection and chunked PC uploads (maximum 256 MiB). Preparation
does not modify live data. Full restoration requires typing `복구` and confirming
the safety-backup/service-interruption/login-revocation warning. The page reports
the last restore outcome after login. Already applied Discord side effects are
not reversed. Private environment files and deployment archives are never listed,
downloaded or restored. This route cannot be delegated through administrator roles.
Deploy the matching hosting-enabled bot and API Worker before this frontend.

The dashboard mounts at `/`, including the published AEM `index` page.
Opening the root without a hash shows **내 기록** after login. The brand and
error-page home links also open `#/me`. Explicit routes survive login as before;
the shop menu and the bot's web-shop button still open `#/shop`.
The official public Worker entry point is
`https://dashboard.off-record-bot.workers.dev/`.
The bot's dashboard and web-shop buttons point here. The explicitly allowed
AEM/localhost roots remain supported login origins. The original Worker's
HTTP/HTTPS hostname is disabled and removed from login/CORS allowlists;
its Worker resource is retained without public or preview URLs.
`/dashboard` is no longer an app entry point or login return URL; the Worker
returns 404 instead of redirecting it. Unpublish any old AEM `dashboard` content
separately, since a code deployment does not remove authored pages.
The sibling bot repository packages `dashboard.html`, `santa.html`, the
allowlisted app/game modules, widget stylesheets and original Santa JPEG using
`npm run dashboard:build`, then deploys `deploy/dashboard-public/wrangler.toml`
with the separate `off-record-dashboard` auth profile. The retired Worker's
`deploy/dashboard/wrangler.toml` in the original account must keep
`workers_dev=false` and `preview_urls=false`. Routine frontend updates deploy
only the official Worker, which serves app assets directly instead of proxying
authored AEM pages or their cache headers.
Only explicitly listed app assets are uploaded; AEM bootstrap, source metadata,
tests, repository files and authoring headers are not proxied to visitors.
The same AEM widget powers the published root page and authoring/preview. Its hostnames
are not secret and remain discoverable if the original site or source is public.

The Worker uses an external module entry point (no inline scripts), captures
and clears OAuth callback parameters, and mounts the same dashboard/UI.
The API origin and Discord OAuth callback remain unchanged. Set the API's
`XP_DASHBOARD_URL` to the canonical root URL and `XP_DASHBOARD_ALLOWED_URLS`
to the exact root URLs, including their trailing `/`,
and `XP_API_ALLOWED_SITE_ORIGINS` to its origin, in both private server
configuration and the API Worker's error-CORS configuration.
Publish and verify the frontend before switching these login allowlists.
Remove `/dashboard` entries from the login return allowlist. Existing tabs on
the removed path must open `/` instead; no compatibility alias is provided.
Worker static assets require their own deployment; an AEM `main` push alone
does not update them.
Worker packaging adds a shared content-derived version query to both shells,
all app/game imports and local stylesheet imports, preventing cached modules from mixing
with a new deployment. Sources remain unversioned for AEM and local tests.
When upgrading from a previously cached AEM-proxy HTML page, perform one hard
reload; subsequent packaged deployments use fresh module URLs automatically.

## 공개 전 필수 설정

`scripts/off-record-config.js`:

```js
export const API_ORIGIN = 'https://off-record-xp-api.cbycdy2.workers.dev';
export const APP_PATH = '/';
export const ALLOW_LOCALHOST_API = false;
```

- `API_ORIGIN`은 실제로 확보한 고정 HTTPS API Origin을 사용합니다.
  경로, 쿼리, 해시, 사용자명, 비밀번호는 허용하지 않습니다.
  현재 주소는 전용 `workers.dev` Worker이며, Workers VPC와 비공개 Tunnel을
  통해 Oracle API로 연결합니다. 별도 도메인 구매나 Oracle API 포트 공개는 필요 없습니다.
- `APP_PATH` is the exact login return path, `/`. Both initial login and session
  restoration reject `/dashboard` and other paths. The API must independently
  allow each exact root URL; changing this frontend constant alone is insufficient.
- Access and rotating renewal credentials stay only in page memory. The client
  renews short access tokens through `POST /auth/refresh` without navigation,
  sharing concurrent renewals and retaining the current view and drafts.
  Requests omit third-party cookies. Writes are never automatically replayed;
  failed renewal is reported explicitly. The backend defaults to a fixed 30-day
  session for new logins. Reloads and genuine expiration still use top-level
  cookie restoration, with a visible loading state.
- Accounts able to view at least one server-operations page receive a yellow
  **초안 전체 삭제** button between their name and logout. It is disabled without
  drafts or during writes/confirmation. Confirmation atomically clears only the
  current account/guild's sessionStorage drafts, resets unsaved editor inputs
  by reloading the current page, and preserves server settings, pending requests
  and cached drafts belonging to other accounts. Storage failures retain drafts
  and show the standard error. Member-only and owner-permission-only accounts
  do not receive the button.
- HTTP는 `ALLOW_LOCALHOST_API=true`일 때 `localhost`, `127.0.0.1`, `::1` 개발 서버만
  허용합니다. 운영 설정에서는 켜지 않습니다.
- 봇 토큰, Discord OAuth 비밀키, Tunnel 자격 증명, 세션 비밀값은 절대 넣지 않습니다.
  저장소의 파일은 공개 제공됩니다.

## 운영 연결 준비

1. 전용 `workers.dev` HTTPS 호스트 → Workers VPC → Cloudflare Tunnel →
   Oracle 루프백 API를 연결합니다. Workers VPC는 현재 베타 기간 무료이며,
   Workers 무료 플랜의 계정 전체 일일 10만 요청 한도가 적용됩니다.
2. Discord 애플리케이션의 OAuth 콜백을 실제 API 콜백 주소로 등록합니다.
3. Allow the official API client origin
   `https://dashboard.off-record-bot.workers.dev` explicitly. Preserve existing
   AEM/localhost origins when their logins must remain available; do not allow
   the retired Worker hostname.
4. 로그인 `return_to` 허용 주소를
   `https://dashboard.off-record-bot.workers.dev/`로 등록합니다.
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

`http://localhost:3000/`에서 운영 HTTPS API를 사용하려면 API 서버에
다음 값을 명시적으로 설정합니다. 운영 로그인 주소는 그대로 유지합니다.

```dotenv
XP_DASHBOARD_ALLOWED_URLS=https://dashboard.off-record-bot.workers.dev/,http://localhost:3000/
XP_API_ALLOWED_SITE_ORIGINS=https://dashboard.off-record-bot.workers.dev,http://localhost:3000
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

## AEM root authoring and preview

These steps publish the same dashboard at the AEM root; they do not deploy
the separate Worker dashboard. Substitute your private authoring
account and repository labels below.

1. `da.live`에서 해당 조직과 사이트 저장소를 엽니다.
2. Create or edit the root **`index` page**, which is served at `/`.
3. 본문에 다음 URL로 연결되는 **일반 링크 하나만, 단독 문단으로** 넣습니다.
   별도 블록 표나 하위 설정 문서는 만들지 않습니다.

   ```text
   /widgets/off-record/off-record.html
   ```

   링크 표시 텍스트도 같은 URL로 두면 됩니다. 절대 URL을 요구하는 편집기에서는
   `https://main--<repository>--<account>.aem.live/widgets/off-record/off-record.html`
   을 사용합니다. 경로는 같아야 합니다.
4. 저장한 뒤 AEM Sidekick에서 **Preview**를 실행합니다.
5. 코드가 해당 브랜치에 동기화된 뒤 다음 미리보기에서 확인합니다.
   `https://<branch>--<repository>--<account>.aem.page/`
6. 필요할 때 본문을 **Publish**합니다. AEM 미리보기 주소 형식은 다음과 같습니다.

   `https://main--<repository>--<account>.aem.live/`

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
curl 'https://main--<repository>--<account>.aem.live/index.plain.html'
```

## Activity XP settings

**서버 운영 → 활동 경험치** (`#/admin/activity`) shows and edits the
five-minute voice reward, per-message reward, message award cooldown, and
quadratic cumulative level formula. The owner can use it directly; delegated
roles require `activity.manage`, which also appears in the access editor.
The API independently enforces this permission.

The versioned editor uses `/api/settings/activity` and the existing draft,
confirmation, conflict/rebase and save flow. Cooldown seconds are converted
to integer `messageCooldownMs` with 0.001-second precision. Rewards can be
0-1,000,000, with zero disabling only the reward; voice intervals remain five
minutes. Mature voice intervals are settled before a reward change and
remaining partial intervals use the new reward at their next payout.
All voice channels, including solo and server-designated AFK channels, earn
rewards with the configured self-mute reduction still applied. Role-based
reward exclusions remain enforced; there are no channel-based exclusions.

The same editor configures daily `/프로필` tips: casino minimum plays (1–10,000),
voice maximum whole minutes (0–1,440), and chat maximum messages (0–1,000,000).
Only the first matching casino/voice/chat tip appears as small text in the
profile's XP panel, with its leading emoji removed, using today's Korean calendar
day; the steady-activity message appears only when none match. All four messages
are editable, at 1–300 characters each. The single voice-tip field supports
`{감소율}`, replaced with the current reduction including zero; no separate mute
warning is appended. Drafts,
validation, confirmation and conflict rebasing preserve these settings. An older
API without tip settings shows an update-required error rather than saving
invented defaults over existing configuration.

The self-mute reduction uses `voiceMuteReductionPercent`, defaulting to 50.
The field accepts whole percentages from 0 (no reduction) to 100 (no voice XP
while self-muted). It preserves the existing self-microphone/self-headset scope,
applies only once when both are muted, and ignores server mute/deafen.
Reduction changes apply to time after saving, preserving the previous weighting
of an unfinished interval. Old drafts inherit the latest saved reduction and
cannot restore obsolete positional field values. An API without this setting
shows an explicit update-required message rather than an editable fallback.

Formula controls edit the integer quadratic/linear/constant/divisor values.
The displayed formula and table compare current and edited cumulative XP
thresholds plus each level's incremental requirement. Invalid or nonmonotonic
curves disable saving. Formula changes keep XP balances unchanged and update
levels and automatic nickname prefixes; the member profile refreshes after
saving. Shop purchase previews use the backend's public `levelFormula`.
If an older API omits this section and its permission catalog does not include
`activity.manage`, the page reports that a server update is required instead
of displaying a misleading permission denial or editable default settings.
Deploy the matching backend before publishing this route.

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

Saved-product editors include **상품 제거**, with confirmation and a versioned,
idempotent DELETE request. Removal excludes the product from both shops and
management/reorder lists; purchase records, already granted roles and historical
role reservations remain intact. Unsaved new products have no removal action.
The action uses the latest version after drag-and-drop ordering.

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

## Manual slot and wheel configuration

Slots expose one independent-reel rule with editable cherry/lemon/seven
appearance percentages and separate pair/triple gross multipliers. The preview
shows all six match probabilities, rounded integer payouts, theoretical RTP
and actual RTP at the preview bet. Exactly two matches count in every position;
triples receive only the triple reward. Rare probabilities display up to ten
decimal places rather than rounding a jackpot chance to zero.
Default appearances are 60%/35.36%/4.64%, pair multipliers 0.5/0.96/7.76 and triple
multipliers 1.6/2.1/50. They yield exactly 94% RTP and a roughly one-in-10,010
777 jackpot. Multipliers include the stake; common pairs return only part
of it. Bets divisible by 50 preserve exact RTP after integer payout rounding;
10 XP bets have actual RTP of 94.994492416%. The preview distinguishes the two.
The default minimum bet is 10 XP and payout cap is 50,000 XP.
The defaults button restores only draft probabilities and multipliers;
versioned save and confirmation remain necessary.
Wheel items have editable names, Unicode/Discord emoji,
percentages and payouts, plus add/remove controls (2–25 items).
Percentages use 0.01% precision and must total 100%; a zero-percent wheel
item stays visible but cannot win. RTP is calculated, not automatically
maintained by changing payouts, and configurations above 100% are rejected.
New defaults yield 94% gross RTP.

The matching backend interprets old slot settings with unified defaults,
preserving restrictions and raising low minimum bets/caps as documented in
the bot README. Historical payouts are not rewritten. An older API without
pair settings shows an update-required error, not editable fabricated defaults.
Incompatible old slot drafts are explicitly replaced with current server slot
settings; other game draft values remain. The raw-input layout is versioned
to prevent old field positions from being restored into pair controls.
Wheel basic/advanced settings retain their probabilities. Switching wheel
modes requires confirmation and conversion rounds legacy
weights to basis points using largest remainders. Draft restoration,
discarding, version conflicts and `games.manage` authorization use the
existing settings editor.
The legacy wheel read-only preview includes an explicit edit button. It opens the
same mode-conversion confirmation, then scrolls to and focuses the editable
item fields; conversion does not save settings automatically.

Stock wheel labels use generic reward names instead of ordinal cell names;
administrator-customized names are preserved. Discord slot presentation uses
gray waiting, green paid-match and red losing emoji boxes. Legacy visual
patterns vary without changing the dashboard's probabilities or payouts.
New wheel rounds persist varied highlight paths: adjacent highlights and
consecutive starting highlights for the same user differ, without changing
the selected payout or configured probabilities. Replays retain the original
path. Slot artwork attribution uses a compact linked Discord subtext label.
Slots use one fixed-size, non-looping GIF during the three-second animation,
then replace it with a same-sized static PNG of the settled cells.
The result edit removes the GIF and embeds only the uploaded PNG, preventing
duplicate standalone images and animation replay when Discord redraws messages
or users switch windows. Final symbols are shown in the image only.

Discord displays **기대수익률** as a whole percent in slot probability-table
messages and below wheel titles, including while spinning. Wheel embeds omit
the item list and show only the selected outcome after the spin. The separate
wheel probability table shows the configured multiplier for items named `잭팟`
in its small footer as `잭팟: ×N`.
The slot table uses current settings at click time; wheel results use their
settled item snapshot. This is theoretical gross RTP, not realized net profit or
bet-specific payout-rounding RTP. The detailed dashboard preview is unchanged.

Slot and wheel result XP fields show net change and balance, without separate
bet/gross-payout fields. A settled slot's **확률·보상표** button opens a new public
message with a simple four-column image table: symbol, per-cell appearance probability,
two-match reward and three-match reward. Zero-payout probability is shown above it,
and all table numbers use at most two decimal places. Each click reads the current
dashboard settings; existing table messages are not automatically updated.
Slot titles show only the game, bet and result multiplier, such as
`🎰 슬롯 | 1000xp | ×0.96`.

The four XP, level, total-attendance and streak cards lead directly into game
records, without an extra plain-text rank/attendance definition list.

**내 기록** includes lifetime **게임전적** above purchase history: combined totals
first, then slots, wheel, odd/even and dice. Each shows total wagered XP, net profit
and profit rate (`net profit / wagered XP * 100`, or 0% before any wager).
**운영 요약** adds the same totals for every member in the guild, including departed
members, with profit from the players' perspective rather than house revenue.
XP amounts throughout the dashboard use `Math.round` to display whole XP,
including balances, rankings, records, results and previews. This only changes
presentation: API values, raw diagnostic details, financial calculations and
editable configuration values retain their precision. Net XP has no signed zero,
and rates and multipliers retain their existing decimal formatting.
Human-readable numbers use three-digit comma grouping, including counts in
management previews and level-role synchronization status. IDs, dates, links,
user-written text, raw diagnostic JSON and numeric input values are not rewritten.
The records include all historically committed game rounds across settings,
membership and XP resets, not just the current page or current settings.
Personal reads use `GET /api/games/records` and cannot target another member.
The all-game total remains first. Personal per-game tables are grouped into
**PVE** (slots and wheel) and **PVP** (odd/even and dice), matching Discord's
record display. Odd/even and dice now use actual two-player Discord duels;
historical solo records remain in the same aggregates.
Both personal and server totals include exact lifetime play counts, and each
personal game row shows its existing `roundCount`. Category sections have
horizontal dividers, consistent spacing and shared fixed five-column widths;
wide tables scroll inside their containers on small screens. Aggregate cards
fill available width without leaving empty grid tracks.

Web play offers slots and wheel only; odd/even and dice direct members to
Discord. Game settings have separate PVP controls for winner fees (15% odd/even,
5% dice), initial wager limits, role/channel restrictions and five-minute
participation deadlines. Dice also configures the 5% draw fee and decision
deadline. PVP previews show actual win/loss and draw returns rather than a
misleading single RTP. Both players must choose **묻고 더블**; the next equal stakes are
limited by the poorer player's wallet plus escrow, not the initial bet cap.
Either choosing draw or timing out settles the draw fee equally.
Each completed duel counts once per participant; the server's existing aggregate
counts two player participations. Intermediate rerolls do not add plays.
Deploy the matching schema-v10 bot and dashboard together, refresh cached assets,
and re-register slash commands. Older PVP settings show an explicit update error;
old raw control values are not restored into the new layout. Incompatible solo
PVP probability drafts are replaced with the current server's PVP settings with
an explicit notice; compatible PVE draft edits remain.
The dashboard subtitle emphasizes escapism and dopamine rather than accumulating
records: **일탈과 도파민, 삶의 비공식적인 순간들**. The subtitle is rendered at
9px on a single untruncated line, with room for the full text and a fixed-size logo.
Server totals use `GET /api/admin/summary` with existing `admin.view` authorization.
The overview places **상점에 사용한 경험치** (`shopSpentXp`) immediately after
**전체 보유 경험치**, replacing the **대기 주문** card. Shop spending is lifetime
guild order charges minus actual credited refunds, including already-charged
pending orders and departed members. It uses the standard whole-XP rounding;
zero remains visible, missing backend support shows an update-required notice,
and invalid totals surface an error. Deploy the matching backend first.
The overview also displays **평균 경험치** and **중앙값 경험치** from that response.
They summarize current active-member balances, including zero-XP members and
excluding departed members. For an even member count, the median is the mean of
the two middle balances; an empty population returns 0. These XP statistics use
the same whole-XP display rounding. Missing backend statistics show
an update-required notice instead of guessed or zero-filled values.
Deploy the matching backend and register its `/프로필` guild command to enable
the feature. Against an older backend, these sections show an explicit
update-required notice without hiding the other profile or summary information.

Discord's loading placeholder is client-controlled and may briefly appear
during either upload. Existing GIF result messages remain unchanged.
Interrupted animation is marked on the final PNG. Wheel presentations use four highlights.
Slots reach the settled frame in 3 seconds, with two brief vertical motion-blur
frames between each of four sharp spin states. Only moving glyphs blur; stopped
reels and boxes stay sharp and fixed-size. New slot attachments omit alternate
descriptions so Discord does not show the ALT/alternative-text badge.
The cooldown input is removed. One user may run only one game at a time across
all four games until the result response finishes; a stalled guard expires
after 10 seconds. The editor removes retired cooldown fields from restored
legacy drafts and accepts settings without that field. Publish this dashboard
revision before the matching backend, whose old partial settings merge remains
compatible with the new editor's payload.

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
Use the published `index` content with local code at `/`.

의존성 없는 UI 검증용 서버:

```sh
node test/browser-server.mjs
# http://127.0.0.1:4173/            AEM auto blocks and the configured API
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

Member navigation is ordered **내 기록**, **내 경험치 기록**, rankings, then the
experience shop. Only **서버 운영** menu links are sorted by their Korean labels using `ko`
collation. Its owner-visible entries are consolidated from 14 to 10:
**경험치 설정** contains attendance, activity XP and gift tabs;
**레벨 자동화** contains nickname and level-role tabs;
**상점 관리** contains product and order tabs.
Each tab keeps its existing route and independent permission. A grouped menu
opens the current permitted tab or the first permitted tab in the group.
Direct and nested nickname-log links remain supported. Tab links use normal
hash navigation, retaining unsaved-change confirmation and independent drafts;
only the selected page is loaded. Grouped tabs remain available during loading
and read errors, and wrap on mobile. Owner-only and member menu order remain
unchanged; administrator XP adjustment stays separate.
Shop cards, product-management cards and the web-product preview use the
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
or renames categories. Each category also has a delete control; occupied categories
(including disabled products) and the last remaining category cannot be deleted.
Deletion changes the local draft and only takes effect after saving; discarding
restores it. The complete product snapshot is checked, and moving products refreshes
delete availability. The server rechecks occupancy atomically against concurrent changes.
Category names are unique, 1–100 characters; 1–100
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

The **관리 기록** page (`#/admin/audit`) requires `audit.view` and uses a compact
one-line table with 50/100 rows per page, replacing rather than appending pages.
Each actor shows both the cached guild nickname and original Discord ID;
system/unknown actors are explicit. The detail dialog preserves full JSON and
original IDs rather than substituting member names into stored fields.

**내 경험치 기록** (`#/ledger`) is a separate member-space page, not an expandable
panel in **내 기록**. It uses the same table, filter layout, 50/100-row replacement
paging, detail dialog, date validation, stale-response protection and retry
behavior as management audit. Its applicable filters are search, transaction
kind and inclusive start/end dates. Detailed personal transactions are retained
for 30 days; older monthly kind/count/net totals appear in a separate table and
are not included in filtered counts. Every query and kind selector is scoped to
the authenticated user and current guild, including older reset generations.
The endpoint adds count and kind queries to its existing indexed member read;
there is no new polling or history retention change.

Each page has one heading **새로고침** action. Unlike a browser reload, it renews
member data, permissions and the current view without restarting the session,
and retains applied in-memory filters and stored drafts with unsaved-change
confirmation. Redundant summary/status-panel refresh buttons are removed.
**게시물 새로고침** remains in embed management: it updates just the posted-message
list without rebuilding the posting form or discarding its inputs.

Search defaults to 30 days, with a 180-day selector. Explicit start/end dates
override the default range; paging and retries retain exactly the applied range.
Separate monthly archived counts are not added to filtered search totals.
Server-side search covers retained action/detail text, actor IDs and cached
nicknames. Exact actor ID, action, source, severity and inclusive local-time
date controls can be combined; requests convert dates to UTC. The **오류·경고만
보기** shortcut excludes ordinary input/expired-state notices, which remain
separately selectable. Pagination preserves the applied filters, new filters
reset the cursor, stale responses are ignored, and failed requests clear old
rows while preserving inputs for retry. Filters survive in-page refresh, not
browser storage or the URL. Narrow screens scroll inside the table instead of
overflowing the document.

Deploy the matching schema-v17 backend first; old APIs show an explicit
update-required error. Audit originals older than 180 days become monthly
counts, except preserved configuration/migration/lifecycle metadata. Existing management
details are preserved, but previously uncollected journal diagnostics are not
backfilled. New diagnostics exclude raw exception messages, tokens, cookies,
headers and request bodies. Bot response timing and financial behavior are
unchanged. Browser fixtures contain 237 deterministic mixed-level records for
testing 50/100-row density, pagination, combined filters and original details.

The **레벨 역할** page (`#/admin/levelroles`) has its own delegatable
`levelroles.manage` permission. It supports multiple distinct roles, an inclusive
starting level and an exclusive removal level. For example, start 0/removal 10
grants levels 0–9; blank removal serializes as `null` with no upper limit.
Decreasing levels can remove or regrant roles as members cross the same bounds.
Saving automatically reconciles existing members. Disabling the feature or
deleting a rule removes its managed role, including manually assigned copies;
the confirmation explains this before saving. Shop and administrator roles
cannot be reused here. Pending cleanup continues across saves and bot restarts.
The sync card shows pending/review/completed counts and provides a confirmed
full retry. Requests use `/api/settings/levelroles`,
`GET /api/levelroles/jobs` and `POST /api/levelroles/sync` through the authenticated
client. Deploy the schema-v12 backend first; a missing settings section displays
an explicit update-required error. The feature is disabled by default.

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
