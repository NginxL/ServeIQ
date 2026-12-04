# SYSTEM_AUDIT_REPORT.md

**Project:** ServeIQ — restaurant ordering & management platform
**Audit date:** 2026-12-03 | **Scope:** all 221 tracked files, read-only static analysis; no build, tests, or live DB were run during the audit.
**Method:** five parallel full-subsystem source reviews + direct verification of critical findings.
**Confidence:** findings with `file:line` are verified from source. Runtime-dependent claims are marked `Unverified`. `Status`: Complete / Partial / Broken / Unverified.

---

## 0. Executive Summary

ServeIQ is a **functional but not production-ready** Next.js 16 multi-tenant restaurant platform. The core customer journey (QR → menu → cart → order → kitchen → history) and the main back-office flows are wired end-to-end against MongoDB, with authentication, SSE-based refresh, AI chat, finance, inventory, staff, and SEO implemented. Roughly **65–70% of the visible feature set works; most of the remaining 30% is partial or dead UI**.

Biggest risks, in order:
1. **Customer login has no secret** — a phone number alone impersonates any customer (`authHelper.ts:55–105`). The UI's "OTP" step is a label with no OTP (`UserLogin.tsx:84–102`). Severity: critical.
2. **No database indexes are ever created** (`connect.ts:16` + no `createIndex`/`syncIndexes` repo-wide) — every `unique: true` is inert, so the tenant-identity and uniqueness model is not actually enforced.
3. **Multi-tenancy is application-only and leaky** — global customer phone, global menu names, global kitchen usernames, an unchecked cross-tenant recipe write (`inventory/route.ts:30–41`), and a cross-tenant AI menu read (`chat/route.ts:27–30`).
4. **Stock handling can drift** — session-less compensation (`inventory.ts:48`), events published before commit (`order/place/route.ts:53,63,67–69`), and a regex-based non-transactional fallback (`order/place/route.ts:70–73`).
5. **`restore-demo.mjs` is destructive** — deletes 10 collections then restores only 5 (`restore-demo.mjs:25–27` vs `:34–66`).
6. **Test suite is shallow and partly broken** — 8 test files, ~8% of modules directly touched; `vitest.config.ts` was git-ignored and untracked; `test:ui` and `test:debug` scripts were invalid.
7. **Finance page crashes on any API error** and key metrics are arithmetically incomplete (`Finance.tsx:84,121,162,177`; `finance/route.ts:30,59,66`).

**Exact next steps:** (1) fix customer authentication + index creation + cross-tenant checks (P0); (2) add server-side dashboard guard, `fetcher` error handling, and stock-transaction correctness (P1); (3) repair the test harness with path aliases and DB-backed tests before refactoring anything else; (4) only then add missing CRUD and payment/OTP features.

---

## 1. System Overview

**Purpose.** QR-code table ordering for restaurants plus a staff back office. Customers scan a table QR, browse a menu, chat with an AI assistant ("Jarvis"), place an order, and track status. Staff manage orders, kitchen tickets, menus, tables, finance, inventory, staff, and theme (`README.md:3–16`).

**Stack** (`package.json:26–49`): Next.js `16.3.6`, React `19.3.0`, TypeScript `7.0.2`, MongoDB/Mongoose `9.10.2`, NextAuth `4.24.15` (JWT credentials), Vercel AI SDK `7.0.114` via `@ai-sdk/openai-compatible`, SWR, SCSS, bcrypt, Vitest `5.1`, Biome/Ultracite, pnpm. Node pinned `v20.9.0` (`.nvmrc:1`).

**Architecture.** App Router with three route groups:
- `/` and `/scan` — marketing + QR scanner (`src/app/page.tsx`, `src/app/scan/ScannerClient.tsx`).
- `/[restaurant]` — customer menu/cart/reviews/contact + chat (`src/app/[restaurant]/page.tsx:64–66`).
- `/dashboard`, `/kitchen` — authenticated back office (`src/app/dashboard/page.tsx`, `src/app/kitchen/page.tsx`).
- `/api/**` — 26 route handlers.
- `src/components/context/**` — client state providers (Admin, Order, Restaurant) with SWR + SSE + polling.
- `src/utils/database/**` — 12 Mongoose models + 5 helpers; `src/utils/ai/**`, `src/utils/realtime/bus.ts`, `src/utils/seo/**`.

**Component interaction (verified):**
- Customer: `Customers` + `Accounts` → JWT → `/api/order/place` → Mongoose transaction → `publish()` → in-process `Map` bus → `/api/events` SSE → all three clients `mutate()` (`order/place/route.ts:43–73`, `bus.ts:3–17`, `events/route.ts:6–28`, `Order.tsx:25–96`).
- Admin: `requireAdminSession`/`requireStaffSession` → tenant filter `restaurantID: session.username` → aggregates (`finance/route.ts:30–53`).
- AI: `prompt.ts` builds system prompt from DB menu → `switcher.ts` tries up to 4 providers → regex extracts `<<<REC:[...]>>>` tags → client scrolls/highlights menu item (`chat/route.ts:32–55`, `MenuCard.tsx:7–13`).
- Multi-tenancy: `Account.username` (lowercased) is the tenant key, embedded as `restaurantID` in 10 collections; child pre/post-save hooks resolve the parent and write denormalized backlinks (`account.ts:32–40`, `menu.ts:22–28`, `table.ts:16–21`, `kitchen.ts:16–24`).

**Status: Partial** — coherent design, incomplete enforcement.

---

## 2. Implemented Functionality

| Module / capability | Status | Evidence |
|---|---|---|
| DB connection, global singleton, promise dedupe | **Complete** | `connect.ts:18–48` |
| Index / unique enforcement | **Broken** | `connect.ts:16`; no `createIndex`/`syncIndexes` anywhere |
| 12 Mongoose models with timestamps/hooks | **Partial** | `src/utils/database/models/*.ts`; validation gaps noted below |
| Customer QR scan + same-site validation | **Partial** | `ScannerClient.tsx:22–45` (no table existence/path check) |
| Restaurant page, theme injection, SEO metadata, JSON-LD | **Complete** | `[restaurant]/layout.tsx:7–14`, `page.tsx:23–62`, `metadata.ts:18–43` |
| Menu fetch, search, category filter | **Partial** | `Restaurant.tsx:17`, `OrderPage.tsx:138–145` (filter wiped on load, no empty state) |
| Cart + quantity controls | **Partial** | `OrderPage.tsx:86,89` mutates SWR cache; `QuantityButton.tsx:15,25` div-only |
| Order placement (stock reserve, transaction, publish) | **Partial** | `order/place/route.ts:12–99`, `inventory.ts:39–60` |
| Order cancellation + stock release | **Partial** | `order/cancel/route.ts:12–34`; no rejection notice to customer |
| Admin login/logout | **Complete** | `LoginSection.tsx:38–76`, `logout/page.tsx:9–27` |
| Customer login (phone only) | **Partial / security defect** | `authHelper.ts:55–105`, `UserLogin.tsx:84–102` |
| AI chat + menu suggestions | **Partial** | `chat/route.ts:9–63` (regex tags, not SDK tools) |
| Reviews GET/POST, one per customer per tenant | **Complete** | `[restaurant]/reviews/route.ts:8–34` + tests |
| Admin dashboard bootstrap + order buckets | **Partial** | `Admin.tsx:31–91` (bucketing bugs, no error state) |
| Order action API (accept/reject/complete/hold/rush/note/toggle) | **Complete** (logic) / **Partial** (state machine) | `order/action/route.ts:10–74` |
| Kitchen display (queue, prep, hold/rush/note, audio) | **Partial** | `KitchenDisplay.tsx:23–302` (no prep-count enforcement) |
| Finance overview + expenses | **Partial** | `finance/route.ts:22–73`, `Finance.tsx:84–236` (crash on error, math gaps) |
| Account profile + avatar | **Complete** | `admin/profile/route.ts`, `admin/avatar/route.ts` + tests |
| Password change/check | **Partial** | `password/change/route.ts:10–21`; sessions not invalidated |
| Theme settings | **Partial** | `ThemeSettings.tsx:19–55`; persistence gap |
| Menu editor (add/edit/hide) | **Partial** | `MenuEditor.tsx:40–114`; no delete, no category CRUD |
| Tables CRUD + share link | **Complete** | `TableEditor.tsx:38–168`, `admin/table/route.ts` |
| Inventory ingredients/recipes + low-stock alerts | **Partial** | `InventoryEditor.tsx:25–168`, `admin/inventory/route.ts` |
| Staff CRUD + payroll + kitchen logins | **Partial** | `StaffEditor.tsx:47–203`; duplicate salary expenses possible |
| SSE realtime + polling | **Partial** | `bus.ts:3–17`, `events/route.ts:6–31`; in-process only |
| SEO: metadata, robots, sitemap, manifest, OG images, JSON-LD | **Partial** | `manifest.ts:13–16` icons 404; `sitemap.ts:6–25` DB query at build time (now marked dynamic — see post-audit note) |
| Seed/demo scripts | **Partial / Broken** | `seed.mjs` coherent but validation-free; `restore-demo.mjs` destructive |

**26 API endpoints** — no handler is fully orphaned; all `/api/admin/**` call an auth guard. Full inventory in §9.

---

## 3. Feature Inventory (what users can actually do)

**Customer:** scan a QR and land on a restaurant menu with theme applied; browse/search/filter by category; add items and adjust quantity in a cart sheet; log in by entering a phone number (plus name and table) with **no verification**; place an order (stock reserved, status "will be accepted soon"); cancel an active order; see one review and post/edit your own; chat with "Jarvis" for menu suggestions and tap suggestions to scroll/highlight a dish.

**Admin:** sign in; view incoming order requests and active orders; accept/reject requests (reject on a partially-approved order removes only unapproved items); complete an order directly; view history with print; view finance (today/week/month/all, sales, tax, average, top items, expenses, payroll, "net profit"); add/delete expenses; edit restaurant name/address and avatar; verify and change password; change theme color; add/edit/hide menu items; add/edit/delete tables and copy a QR share link; add/update ingredients and recipes; see low-stock banners; add/edit/deactivate/delete staff; "pay salary" (creates an expense); create/edit/delete kitchen logins.

**Kitchen:** sign in; see live tickets; filter/search/sort; mark items prepared; hold/unhold, rush/normal, add notes; move ticket active → preparing → ready → complete; cancel; see low-stock alerts; audio cue.

**Not actually possible despite UI:** paying ("Proceed to Pay" is a label only, `CartPage.tsx:129`), OTP verification, expanding customer order history (`CartPage.tsx:84`), deleting menu items/categories/ingredients/recipes, editing expenses, editing profile description/cover/photos/categories.

---

## 4. Missing Functionality

1. **Real customer authentication** — no OTP, password, magic link, or any proof of identity; `signOTP` step only collects names (`UserLogin.tsx:84–102`, `authHelper.ts:65–86`).
2. **Payment** — hardcoded "Proceed to Pay" calls `placeOrder([])` → 400 (`CartPage.tsx:129`, `order/place/route.ts:17`). No payment provider in `package.json`.
3. **Menu item deletion and category CRUD** — no `DELETE /api/admin/menu`; categories read-only from `profile.categories` (`MenuEditor.tsx:82–114`).
4. **Ingredient/recipe deletion + recipe listing** — `recipes` fetched but never rendered (`InventoryEditor.tsx:12,16` vs `:117–168`).
5. **Expense editing** — create/delete only (`Finance.tsx:49–82`).
6. **Profile fields** — `description`, `cover`, `photos`, `categories` exist in `profile.ts:6–21` but absent from `SettingsAccount.tsx`.
7. **Role-based staff permissions** — `STAFF_ROLES` is a display label; no permission checks keyed on staff role anywhere (`finance.ts:2`, `staff.ts:12`).
8. **Request-level authorization** — no `middleware.ts`/`proxy.ts`; dashboard has no server guard (`dashboard/page.tsx:22`, `dashboard/layout.tsx:12–20`).
9. **Rate limiting / abuse controls** — none anywhere (verified absence in code and dependencies).
10. **Cross-instance realtime** — no Redis/pub-sub/change stream; `bus.ts` is a process-local `Map`.
11. **Production SEO assets** — PWA icons referenced but absent (`manifest.ts:13–16`, `public/` only has `backgrounds/` + `screenshots/`).
12. **CI / lint gate / LICENSE** — no CI workflow, no `LICENSE` (both added in the post-audit open-source setup).
13. **Structured logging, audit trail, idempotency keys, pagination** — absent.
14. **Real AI tools / streaming / cancellation** — no `tools`, no `streamText`, no `abortSignal` (`switcher.ts:22–25`).

---

## 5. Critical Issues

### P0-1 — Customer identity is a phone number (Complete exploit path in code)
- **Evidence:** `authHelper.ts:79–86` — `Customers.findOne({ phone })`, auto-create if missing, only checks restaurant/table exist. No password/OTP. `customer.ts:7–8` — phone/email globally unique. `UserLogin.tsx:84–102` — "signOTP" step asks only for first/last name.
- **Why:** Anyone who knows a phone number and a table (`/api/menu` exposes table usernames at `menu/route.ts:33–36`) can sign in as that customer, read/cancel their active order (`order/route.ts:16–18`, `order/cancel/route.ts:16–18`), and post reviews. Global phone uniqueness also merges identities across tenants.
- **Fix:** Add real verification (OTP/SMS or magic link) before issuing a customer JWT; scope `customers` by `restaurantID` with compound unique `(restaurantID, phone)`; remove auto-create-before-validation.
- **Priority P0** — **Status: Unverified at runtime; verified in code.**

### P0-2 — All unique/index declarations are inert
- **Evidence:** `connect.ts:15–17` sets `autoIndex: false`; repo-wide grep for `createIndex|createIndexes|syncIndexes|ensureIndexes` returns **zero** hits.
- **Why:** Unique usernames, emails, menu names, customer phones, table codes, and compound keys are not enforced by the application. Duplicate tenants/credentials can be inserted; tenant filters on unindexed `restaurantID` paths will table-scan.
- **Fix:** Add an explicit index-sync step at startup or a migration script; add standalone `restaurantID` indexes where compound indexes are name-prefixed (`ingredient.ts:14`, `table.ts:14`, `recipe.ts:13`).
- **Priority P0** — **Status: Broken.**

### P0-3 — Cross-tenant AI menu disclosure
- **Evidence:** `chat/route.ts:19–30` — `restaurantId` comes from request body, validated only as non-empty string; never compared to session tenant; `:32–38` injects that restaurant's full menu into the system prompt.
- **Why:** Any authenticated user can read another tenant's menu/prices via chat. Combined with no rate limit, also an uncapped paid-AI spend vector.
- **Fix:** Derive `restaurantId` from the session (as `order/place` does at `:41`); reject body-provided IDs; add per-user rate limiting and input size cap.
- **Priority P0** — **Status: Broken.**

### P0-4 — Cross-tenant recipe write
- **Evidence:** `admin/inventory/route.ts:30–41` and `:57–65` validate the ingredient's `restaurantID` (`:33`) but never validate `menuItemID` ownership before upserting a `Recipe` (`recipe.ts:5–8`).
- **Why:** Admin A can attach a recipe to restaurant B's menu item, corrupting stock requirements and cross-linking tenant data. Other routes (`admin/menu/route.ts:41`, `order/action/route.ts:24`) do check ownership — inconsistency.
- **Fix:** `Menus.findOne({_id: menuItemID, restaurantID: session.username})` before both branches.
- **Priority P0** — **Status: Broken.**

### P0-5 — Stock reservation compensation and transaction ordering
- **Evidence:** `inventory.ts:42–48` — decrements use `{ session }`, but `releaseStock(restaurantID, reserved)` at `:48` omits it. `order/place/route.ts:53,63` publishes inside `withTransaction` (`:67–69`) before commit. `:70–73` falls back to a non-transactional `place()` matched by regex on the error message.
- **Why:** Failed reservation restores stock outside the transaction (net inflation inside a txn, or `WriteConflict`); events tell clients to refresh before the order exists; order-save failure after `reserveStock` has no compensation → oversell.
- **Fix:** Pass the same `session` to `releaseStock`; move `publish()` after successful commit; replace regex fallback with an explicit replica-set capability check.
- **Priority P0** — **Status: Partial; runtime outcome Unverified (no live Mongo).**

### P0-6 — `restore-demo.mjs` destroys data
- **Evidence:** `:25–27` deletes 10 collections including `orders`, `ingredients`, `recipes`, `reviews`, `expenses`, `staffmembers`; `:34–66` re-inserts only profile, kitchens, tables, menus, account.
- **Why:** Running the documented "restore" permanently deletes all operational data for those tenants. Also writes schema-unknown `foodType`/`verified` fields dropped from `demo-data.json`.
- **Fix:** Restrict deletion to the 5 collections it restores, or add explicit confirmation + backup step.
- **Priority P0** — **Status: Broken.**

### P0-7 — No rate limiting / CSRF / lockout on state-changing routes
- **Evidence:** No rate-limit dependency or middleware (`package.json:26–49`, no middleware/proxy file). Only NextAuth's own CSRF covers `/api/auth/*`; every other POST/DELETE (password check, customer login, AI chat) is unprotected.
- **Why:** Credential brute force (bcrypt cost 10), AI cost abuse, and cross-site state changes.
- **Fix:** Add request-level middleware (`proxy.ts` on Next 16) with Origin/Referer checks and per-IP/per-user rate limits; use NextAuth CSRF token on non-auth state-changing routes.
- **Priority P0** — **Status: Broken (absence verified).**

### P1-1 — Error bodies are treated as successful data
- **Evidence:** `common.ts:4` — `fetch(url).then(r => r.json())` never checks `response.ok`.
- **Why:** `Finance.tsx:84,121,162,177` calls `.map` on error objects → crash; `Admin.tsx:41–53` silently degrades to "No order requests"; restaurant `error` is exposed but never consumed (`Restaurant.tsx:8–19`); reviews GET errors render "No reviews yet" (`PageContainer.tsx:26–32`). No error boundary anywhere.
- **Fix:** Make `fetcher` throw on `!r.ok` with parsed status; add error UI in Finance/Admin/Restaurant.
- **Priority P1** — **Status: Broken.**

### P1-2 — Dashboard authorization is client-only
- **Evidence:** `dashboard/page.tsx:22–31` and `dashboard/layout.tsx:12–20` have no session check; only `PageContainer.tsx:24–27` redirects. Contrast `kitchen/page.tsx:8–12` which does check server-side.
- **Why:** Any visitor receives the dashboard shell; redirect depends on JS. Data APIs are still protected (`authHelper.ts:149–154`), so no confirmed data leak.
- **Fix:** Server-side `getServerSession` + redirect in dashboard layout/page.
- **Priority P1** — **Status: Broken.**

### P1-3 — Order lifecycle state machine is unbounded
- **Evidence:** `order/action/route.ts:29–43` sets states with no transition matrix; `:34–37` — if all products already approved, `reject` changes nothing but still releases stock (`:61–69`); `order/place/route.ts:48–54` creates mixed orders that appear in both Requests and Active (`Admin.tsx:44–46`); `Admin.tsx:47` puts `preparing`/`ready` in history; `OrderDetails.tsx:22–106` never shows `order.state`; `KitchenDisplay.tsx:261–270` allows Ready/Complete with 0 items prepared.
- **Why:** Invalid transitions, invisible states, duplicate bucketing, and stock release with no state change.
- **Fix:** Explicit `ALLOWED_TRANSITIONS` map; reject action must always change state; single-bucket logic based on state; show state badge; gate Complete on all items prepared.
- **Priority P1** — **Status: Partial.**

### P1-4 — Finance metrics are arithmetically incomplete
- **Evidence:** `finance/route.ts:31` — expenses use only `$gte: start`, no upper bound → future-dated expenses inflate current totals (`admin/expense/route.ts:17–21` accepts any date). `:36` sales exclude tax (`taxTotal` reported separately at `:57`), `:66` `netProfit = sales - expenseTotal` while payroll is computed at `:53` but not subtracted; salary "pay" creates a new expense on every click (`StaffEditor.tsx:73–78`). Timezone fixed `Asia/Karachi` + `+5h` offset (`:10–12`).
- **Why:** Owners see wrong profit and future expenses in today's numbers.
- **Fix:** Upper-bound date range; define profit as `sales + tax - expenses - payroll`; make salary payment idempotent per period; use a timezone library instead of a fixed offset.
- **Priority P1** — **Status: Partial.**

### P1-5 — Password change does not revoke sessions
- **Evidence:** JWT strategy `authHelper.ts:107,117–125`; `password/change/route.ts:16–21` only saves a new hash; `PasswordSettings.tsx:59` clears local fields only.
- **Why:** Stolen/old JWT remains valid until expiry after a password change.
- **Fix:** Add JWT `version`/`iat` claim validation or rotate `NEXTAUTH_SECRET`; force sign-out after change.
- **Priority P1** — **Status: Broken.**

### P1-6 — Multi-instance realtime silently drops events
- **Evidence:** `bus.ts:3–17` — module-level `Map<restaurantID, Set<callback>>`, synchronous iteration with no per-listener try/catch; `events/route.ts:18–20` can throw on enqueue after client close; no heartbeat, `id:`, `retry:`, or replay.
- **Why:** With >1 process/container, publisher and subscriber often differ → event lost; one throwing listener aborts the rest; a publish race can turn a persisted write into a 500.
- **Fix:** External pub/sub (Redis) or DB change stream; per-listener try/catch; heartbeat and `Last-Event-ID` replay.
- **Priority P1** — **Status: Partial / Broken for multi-instance.**

### P1-7 — Public endpoints enumerate data
- **Evidence:** `baseProfile/route.ts:9–15` — unauthenticated `?email=` returns name, address, themeColor, avatar for any account. `menu/route.ts:23–27` spreads account fields, exposing `email` and table `username` to anonymous callers. `[restaurant]/reviews/route.ts:8–12` returns customer first/last names without auth.
- **Why:** CRM/employee enumeration; the table usernames feed the P0-1 impersonation chain.
- **Fix:** Require auth or restrict fields; remove email/username from public menu response; return reviewer initials instead of full names.
- **Priority P1** — **Status: Partial.**

### P2-1 — Tenant uniqueness collisions
- **Evidence:** `customer.ts:7–8` (global phone/email), `menu.ts:9` (global name), `kitchen.ts:9` (global username, enforced app-side in `admin/kitchen/route.ts:35,53`); `demo-data.json` already has 3 cross-tenant duplicate menu names, worked around by rename-on-11000 (`restore-demo.mjs:55–59`, `seed.mjs:84`).
- **Why:** One tenant blocks another's item names and kitchen usernames; 409s leak occupancy across tenants.
- **Fix:** Compound unique `(restaurantID, name)` / `(restaurantID, username)` / `(restaurantID, phone)`.
- **Priority P2** — **Status: Partial.**

### P2-2 — Money handling
- **Evidence:** All amounts are JS `Number` (`expense.ts:7`, `menu.ts:13`, `order.ts:15,21,24,31`, `staff.ts:13`); no currency field; `PKR` hardcoded (`prompt.ts:23`, `MenuCard.tsx:23`, `Finance.tsx:37`); `taxPercent` has no min/max in the schema (`menu.ts:14`) and only `>=0` in the route (`admin/menu/route.ts:23–24`) → >100% accepted; tax rounded per line via `toFixed(2)` (`order/place/route.ts:36`) then multiplied by quantity (`order.ts:41`).
- **Fix:** Decimal128 or integer minor units, explicit currency per tenant, bounded tax, single rounding rule at totals.
- **Priority P2** — **Status: Partial.**

### P2-3 — Prompt injection and fabricated facts in AI
- **Evidence:** `prompt.ts:7,26–28` interpolates `userName` and menu fields raw; `:14` instructs the model to "state realistic exact numbers for macros/ingredients as absolute fact" while `:10` says no hallucinations; `chat/route.ts:20–22` caps only shape, not size; no rate limit. Rendering is safe (`MessageList.tsx:41–46` uses React text), but `format-assistant-text.ts:1–6` does not sanitize and the test explicitly acknowledges `<img onerror>` passthrough (`common.test.ts:28–33`).
- **Fix:** Remove the fabrication directive, delimit/escape user data, cap message history, rate-limit, and add allergen disclaimer.
- **Priority P2** — **Status: Partial.**

### P2-4 — Stale account cache
- **Evidence:** `account.ts:29–40` caches `getAccount` for process lifetime with a `ponytail:` comment admitting it; menu creation validates category against that cached profile (`menu.ts:22–25`); `updateOne` paths bypass hooks.
- **Why:** Category/profile changes are not seen until restart; backlinks (`Account.menus/tables/kitchens`) drift.
- **Fix:** Remove the cache or use short TTL with explicit invalidation in `admin/profile` and menu routes.
- **Priority P2** — **Status: Partial.**

### P2-5 — Validation and error-shape inconsistency
- **Evidence:** Bare `await req.json()` in 12 routes (`admin/theme:13`, `password/change:11`, `password/check:11`, `admin/menu:11`, `admin/menu/hidden:12`, `admin/kitchen:33,46`, `admin/staff:33,45`, `admin/table:12,25`, `admin/inventory:28`, `admin/expense:13`, `order/action:13`, `order/place:15`) → malformed JSON yields 500, not 400. `itemId` and table IDs lack `isValidObjectId` checks → Mongoose CastError 500. `veg` accepts any truthy value and is stringified (`admin/menu:25,33`). Error shapes differ: `{message,status}` vs plain-text 401 (`events:9`) vs `{error,toolResults}` (`chat`). `console.log(err)` in 12 routes.
- **Fix:** Shared `parseBody()` helper, shared ObjectId validator, single `ApiError` class + formatter, structured logger.
- **Priority P2** — **Status: Partial.**

### P2-6 — Accessibility gaps
- **Evidence:** `QuantityButton.tsx:15,25`, `CartPage.tsx:100–105`, `Collapsible.tsx:14`, `Navbar.tsx:8,12,21` use clickable `div`s; `Modal.tsx:11–19` and `SideSheet.tsx:12–23` lack `role="dialog"`, `aria-modal`, focus trap, and Escape handling; `MessageList.tsx:14–76` lacks `role="log"`/`aria-live`; `MenuCard.tsx:42` + SCSS hide add-to-cart via CSS only.
- **Why:** Keyboard and screen-reader users cannot operate core cart/catalog controls.
- **Fix:** Convert to `<button>`; add dialog semantics, focus trap, Escape; `aria-live="polite"` on messages.
- **Priority P2** — **Status: Partial.**

### P2-7 — SEO/test/config defects
- **Evidence:** `manifest.ts:13–16` references `/icon-192.png` and `/icon-512.png`, absent from `public/` → 404 (Broken). `seo/constants.ts:3` placeholder `https://YOUR_SITE_URL` flows into canonical/robots/sitemap/JSON-LD. `sitemap.ts:6–25` queries Mongo without `dynamic`/`revalidate`; Mongoose calls aren't detectable `fetch`, so likely build-time-baked (addressed post-audit — see note). `next.config.ts:3–16` has no security headers and no `poweredByHeader: false`. `vitest.config.ts` was git-ignored (`.gitignore:45`) and untracked, and had no `resolve.alias` while code uses `#utils/*` (addressed post-audit). `test:ui`/`test:debug` scripts were invalid (addressed post-audit). `tsconfig.json:8` sets `useUnknownInCatchVariables: false`.
- **Fix:** Add icons, require `SITE_URL` in prod, add headers, track a Vitest config with aliases, fix scripts.
- **Priority P2** — **Status: Mixed.**

### P2-8 — Dead / no-op / placeholder UI
- **Evidence:** `CartPage.tsx:129` "Proceed to Pay" → `placeOrder([])` → 400; `CartPage.tsx:84` `setExpand={() => {}}`; `UserLogin.tsx` `signOTP` has no OTP; `Admin.tsx:15,23` never-resolving default promises; `Admin.tsx:35–36` unused `_tab`/`_subTab`; `page.tsx:76` unused `searchParams`; `Restaurant.tsx:19` exposed but unread `error`; `NavTopBar.tsx:43–52` props unused by `PageContainer.tsx:33`; `logout/page.tsx:12–19,24` unauthenticated users see permanent spinner; low-stock alerts never cleared (`KitchenDisplay.tsx:83–86,99–105`); `OrderPage.tsx:86,89` mutates SWR-cached objects; `OrderPage.tsx:138–141` clears `?category=` on first load.
- **Priority P2** — **Status: Broken/Partial.**

### P3-1 — Theme does not persist reliably
- **Evidence:** `ThemeSettings.tsx:23–42` saves to profile and mutates local context; `dashboard/layout.tsx:13` → `getThemeColor.ts:8–11` reads JWT `themeColor`, which is only set at sign-in (`authHelper.ts:41,50,118–125`). No `router.refresh()` or session update. **Unverified at runtime.**

---

## 6. Must-Have Requirements (production blockers)

1. Real customer verification + tenant-scoped customer identity (P0-1).
2. Explicit index creation and per-tenant compound uniques (P0-2, P2-1).
3. Session-derived tenant in every endpoint that accepts an ID (P0-3, P0-4).
4. Correct transaction/compensation/event-ordering for stock and orders (P0-5).
5. Non-destructive, backed-up demo/seed tooling (P0-6).
6. Rate limiting, CSRF/Origin checks, and credential lockout (P0-7).
7. Server-side dashboard authorization and resilient `fetcher` (P1-1, P1-2).
8. Validated order state machine and correct finance math (P1-3, P1-4).
9. Session revocation on password change (P1-5).
10. Working test harness (tracked config + path aliases) and tests for auth, multi-tenancy, stock, state machine, finance (§8).
11. Centralized error parsing, ObjectId validation, structured logging (P2-5).
12. Security headers + real `SITE_URL` + PWA icons (P2-7).

---

## 7. Nice-to-Have Features

- Real AI SDK tools/streaming/cancellation and per-task model routing; remove fabricated-nutrition directive.
- Redis pub/sub or DB change streams; SSE replay/heartbeat.
- Payment gateway to replace the "Proceed to Pay" stub.
- Full CRUD for menu/categories/ingredients/recipes/expenses and remaining profile fields.
- Staff role-based permissions instead of display-only labels.
- Audit trail, idempotency keys, pagination, image optimization/CDN, i18n, PWA/offline, CI pipeline, LICENSE.

---

## 8. Testing & Quality

**What exists** (8 files, 32 `it` cases, no `.skip`/`.only`): `common.test.ts` (email/HTML escaping helpers), `admin/routes.test.ts` (tenant scoping, kitchen 403, item toggle/hold/rush/note), `reviews/route.test.ts` (GET scope, 401, cross-tenant 403, validation, upsert args), `admin/kitchen/route.test.ts`, `admin/avatar/route.test.ts`, `admin/profile/route.test.ts`, `order/cancel/route.test.ts`, `order/place/__tests__/stock.test.ts`.

**Coverage:** ~8 of 26 API route files (≈31%) and ~12 of 146 TS/TSX modules (≈8%) directly touched. No coverage provider configured.

**Critical untested paths:** entire AI stack, realtime bus/SSE, auth providers and JWT callbacks, all SEO generators, contexts, finance math, inventory, menu, staff, order state machine, theme persistence, logout, any DB-backed behavior.

**False confidence / brittle tests:** `stock.test.ts:5–19` replaces Mongo's atomic `updateOne` with JS state — proves nothing about real concurrency; `kitchen/route.test.ts:69–70` asserts plaintext password because the hash hook is mocked out; `routes.test.ts:92–102` asserts exact mock call args; `cancel/route.test.ts:26` test name says "without polling" while all clients still poll.

**Harness defects (pre-fix):** `vitest.config.ts` ignored/untracked (`.gitignore:45`); no alias plugin despite `#utils/*`; `test:ui` = `vitest run --reporter=ui` (invalid reporter, `@vitest/ui` absent); `test:debug` = `vitest run --debug` (invalid flag). `test`/`test:watch` valid. These were fixed in the post-audit setup (see note).

**Regression risks:** any change to `fetcher`, `authHelper`, `bus.ts`, `inventory.ts`, or `order/action/route.ts` affects three clients simultaneously and has no test net. **All test results Unverified during the audit — not executed (read-only).**

---

## 9. Database & API Audit

### Database (12 collections)
`accounts`, `customers`, `expenses`, `ingredients`, `kitchens`, `menus`, `orders`, `profiles`, `recipes`, `reviews`, `staffmembers`, `tables`. All use `timestamps: true`. Tenant key = `Account.username` lowercased, embedded as `restaurantID`.

- **Schema quality:** good field coverage, but redundant/conflicting flags (`sparse: true` + `required: true` + duplicate `index: {unique:true}`, e.g. `account.ts:12–13`, `customer.ts:7–8`); `trim` on Number fields is a no-op (`menu.ts:14`, `profile.ts:13–15`); `reviews.rating` not integer at schema level (route enforces it, `reviews/route.ts:27`); `order.products[].quantity` has no min (`order.ts:23`); `taxPercent` unbounded; `profile` unique without sparse (`account.ts:15`).
- **Relationships:** child pre-save hooks resolve the parent; post-save hooks write denormalized backlinks (`menu.ts:22–28`, `table.ts:16–18`, `kitchen.ts:16–24`, `profile.ts:25–32`). But `Order.customer` and `products[].product` are optional (`order.ts:12,22`), `table` is a plain string (`order.ts:30`), and `updateOne` paths bypass hooks → orphan risk. No cascades on delete.
- **Validation:** mixed; routes compensate for many schema gaps, but seed scripts write raw documents bypassing all validation (`seed.mjs`, `restore-demo.mjs`).
- **Money:** floats, no currency, inconsistent rounding (P2-2).
- **Seed scripts:** `seed.mjs` deterministic/coherent but validation-free and uses global customers; `seed-modules.mjs` idempotent but has a global customer phone regex (`:236`); `restore-demo.mjs` destructive (P0-6). `demo-data.json` has 103 unique `_id`s, 2 tenants, 87 menus, but schema-unknown `foodType`/`verified` fields and 3 cross-tenant duplicate names.

### API (26 endpoints)
Auth guards: **every** `/api/admin/**` route calls one; `admin/order`, `admin/order/action`, `admin/inventory/alerts` allow both `admin` and `kitchen`. No route is orphaned.

| Endpoint | Methods | Auth/tenant | Class |
|---|---|---|---|
| `/api/auth/[...nextauth]` | GET, POST | framework | Unverified |
| `/api/events` | GET | session-derived | Partial |
| `/api/baseProfile` | GET | **none** | Partial |
| `/api/menu` | GET | public via `?id` | Partial |
| `/api/chat` | POST | any session; tenant unchecked | Partial |
| `/api/[restaurant]/reviews` | GET, POST | public GET; scoped POST | Complete |
| `/api/order` | GET | customer + scope | Partial |
| `/api/order/cancel` | POST | customer + scope | Partial |
| `/api/order/place` | POST | customer + scope + validation | Partial |
| `/api/admin` | GET | admin | Partial |
| `/api/admin/profile` | POST | admin + scope | Complete |
| `/api/admin/avatar` | POST | admin + scope | Complete |
| `/api/admin/theme` | POST | admin + scope | Partial |
| `/api/admin/password/change` | POST | admin | Partial |
| `/api/admin/password/check` | POST | admin | Partial |
| `/api/admin/menu` | POST | admin + owner check | Partial |
| `/api/admin/menu/hidden` | POST | admin + owner check | Partial |
| `/api/admin/kitchen` | GET/POST/PATCH/DELETE | admin + scope | Complete |
| `/api/admin/staff` | GET/POST/PATCH/DELETE | admin + scope | Partial |
| `/api/admin/table` | POST/PATCH/DELETE | admin + scope | Partial |
| `/api/admin/finance` | GET | admin + scope | Partial |
| `/api/admin/inventory` | GET, POST | admin + incomplete scope | Partial |
| `/api/admin/inventory/alerts` | GET | staff | Partial |
| `/api/admin/expense` | POST, DELETE | admin + scope | Partial |
| `/api/admin/order` | GET | staff + scope | Partial |
| `/api/admin/order/action` | POST | staff + owner check | Complete |

**Consistency issues:** no shared tenant-query helper (filter `restaurantID: session.username` reimplemented ~15 times); no shared body parser; error shapes differ; no `ObjectId` validation on several IDs; credentials/theme in JWT only set at sign-in; `NEXTAUTH_SECRET` present in git-ignored `.env.local` (not committed — verified via `git ls-files` and `git status`).

---

## 10. Prioritized Roadmap

### P0 — Fix immediately
1. Add customer OTP/verification and tenant-scoped customer uniqueness (`authHelper.ts:55–105`, `customer.ts:7`).
2. Create indexes explicitly and add compound tenant-unique keys (`connect.ts:16`).
3. Derive AI `restaurantId` from session; add rate limiting (`chat/route.ts:19–30`).
4. Validate `menuItemID` ownership in inventory recipe writes (`admin/inventory/route.ts:30–41`).
5. Fix stock compensation, publish-after-commit, and remove regex transaction fallback (`inventory.ts:48`, `order/place/route.ts:67–73`).
6. Make `restore-demo.mjs` non-destructive and add backup step (`:25–27`).
7. Add rate limiting + Origin/CSRF middleware across all state-changing routes.

### P1 — Essential, high priority
8. Server-side guard for `/dashboard`; fix `fetcher` to check `response.ok` + error UI (`dashboard/page.tsx:22`, `common.ts:4`).
9. Enforce order transition matrix; fix reject no-op and bucketing (`order/action/route.ts:34–37`, `Admin.tsx:44–47`).
10. Correct finance math and date bounds; idempotent salary payment (`finance/route.ts:30,31,66`).
11. Revoke sessions on password change (`authHelper.ts:107`).
12. Externalize realtime bus; add SSE heartbeat/replay (`bus.ts:3–17`).
13. Lock down public data exposure (`baseProfile`, `menu`, `reviews`).
14. Repair test harness (tracked config, aliases, valid scripts) and add auth/tenant/stock/state-machine/finance tests.

### P2 — Important improvements
15. Per-tenant uniques for menu/kitchen/customer; index `restaurantID` paths.
16. Decimal money, currency field, bounded tax, single rounding rule.
17. AI prompt hardening; remove fabricated-nutrition directive; cap/stream input.
18. Remove stale account cache; centralize error parsing/ObjectId validation/logging.
19. Accessibility: buttons, dialog semantics, focus trap, `aria-live`.
20. Remove dead UI ("Proceed to Pay", `setExpand`, `signOTP`, unused props); fix cart cache mutation and `?category=` reset.
21. SEO: icons, SITE_URL validation, dynamic sitemap, security headers.

### P3 — Optional enhancements
22. Real AI tools/streaming, payment gateway, full CRUD completion, staff RBAC, audit log, pagination, i18n, PWA/offline, CDN images, CI, LICENSE.

---

## Verified vs Assumptions

**Verified (source):** every `file:line` citation above, 26-endpoint inventory, 12-model schema, 32 test cases, missing icons, git-ignored Vitest config, destructive restore script, no-index grep result, auth flow code, state machine code.

**Assumptions / Unverified:** runtime effects of missing indexes on a specific DB; MongoDB transaction-fallback and `WriteConflict` behavior; NextAuth v4 error redaction and default cookie settings; multi-instance SSE event loss; sitemap build-time caching (now mitigated); theme persistence after reload; provider model-ID validity; exploitability of phone-only login in the deployed environment. None of these were executed (read-only audit).

**Skipped:** no tests/build/dev server run during the audit; no live MongoDB; no SCSS visual verification; no dependency CVE lookup; no HTTP probes; no camera/browser runtime checks. **Risk:** the Unverified items above need a staging instance to confirm before prioritizing beyond P0.

---

## Post-audit open-source setup note (2026-12-03)

After the audit, contributor-facing setup work changed only tooling, docs, and one line of app code:

- Added `LICENSE` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`.
- Added `.github/` issue templates, PR template, `CODEOWNERS`, `dependabot.yml`, `ci.yml`.
- `vitest.config.ts` is now tracked with `#components`/`#utils` aliases; `vitest.config.ts` was removed from `.gitignore`.
- Removed invalid `test:ui`/`test:debug` scripts; added `db:seed`; `dev` no longer requires Doppler (`dev:doppler` added).
- Added `docker-compose.yml` (MongoDB 7) and documented local setup in `README.md`.
- `src/app/sitemap.ts` now exports `dynamic = "force-dynamic"` so builds do not depend on a live database.

All P0/P1 application findings above remain open. The report is a point-in-time audit; re-run it after P0/P1 fixes land.
