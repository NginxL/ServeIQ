# Starter issues

GitHub CLI is not installed in this workspace, so these are ready to paste into
**New issue** from the browser. Create the labels in **Settings → Labels** first:
`bug`, `enhancement`, `documentation`, `good first issue`, `help wanted`,
`P0`, `P1`, `P2`, `needs repro`, `dependencies`.

Security items from the audit must **not** be public issues. Report them via
**Security → Report a vulnerability** as described in [SECURITY.md](../SECURITY.md).

Evidence for every issue is in [SYSTEM_AUDIT_REPORT.md](../SYSTEM_AUDIT_REPORT.md).

---

## Private security advisories (do not open public issues)

1. Customer login has no secret — `src/utils/helper/authHelper.ts:55–105`
2. Cross-tenant AI menu disclosure — `src/app/api/chat/route.ts:19–30`
3. Cross-tenant recipe write — `src/app/api/admin/inventory/route.ts:30–41`
4. No rate limiting or CSRF on state-changing routes — whole `src/app/api/**`

---

## P0 bugs

### P0: database unique/index constraints are never created
**Labels:** `bug`, `P0`
**Body:**
`src/utils/database/connect.ts:16` sets `autoIndex: false` and no code anywhere
calls `createIndex`/`syncIndexes`. Every `unique: true` in the 12 Mongoose
models is therefore inert.
Acceptance: indexes are created explicitly (startup migration or script);
`restaurantID` paths used in tenant filters are indexed; add a check that
fails if a required index is missing.

### P0: stock release ignores the transaction session and events fire before commit
**Labels:** `bug`, `P0`
**Body:**
`src/utils/database/helper/inventory.ts:48` calls `releaseStock` without the
session used by the decrements at `:42–46`. `src/app/api/order/place/route.ts:53,63`
publishes inside `withTransaction` (`:67–69`) before commit, and `:70–73`
falls back to a non-transactional path matched by regex on the error message.
Acceptance: same session passed to compensation; publish only after commit;
fallback decided by capability, not error text; add a test that simulates a
failed reservation and asserts stock is unchanged.

### P0: restore-demo.mjs deletes data it does not restore
**Labels:** `bug`, `P0`
**Body:**
`scripts/restore-demo.mjs:25–27` deletes `orders`, `ingredients`, `recipes`,
`reviews`, `expenses`, `staffmembers`, but `:34–66` restores only profile,
kitchens, tables, menus, account. Acceptance: script only deletes collections
it restores, or requires an explicit backup + confirmation before deleting
anything else.

---

## Good first issues

### Remove dead "Proceed to Pay" UI
**Labels:** `good first issue`, `bug`
**Body:**
`src/app/[restaurant]/_components/Menu/CartPage.tsx:129` shows "Proceed to Pay"
when the cart selection is empty. Its handler calls `placeOrder([])`, which
`src/app/api/order/place/route.ts:17` rejects with 400. There is no payment
feature. Acceptance: remove the misleading label/handler or replace with a
clear "no payment available" state; no 400 toast on a normal click.

### Fix customer order-history collapsible no-op
**Labels:** `good first issue`, `bug`
**Body:**
`src/app/[restaurant]/_components/Menu/CartPage.tsx:84` passes
`setExpand={() => {}}`, so clicking the header (`Collapsible.tsx:14`) does
nothing. Acceptance: wire real state so the section expands and collapses.

### Add missing PWA icons
**Labels:** `good first issue`, `documentation`
**Body:**
`src/app/manifest.ts:13–16` references `/icon-192.png` and `/icon-512.png`;
neither exists in `public/`. Acceptance: add both icons and verify the manifest
route returns no 404s.

### Make cart quantity controls keyboard accessible
**Labels:** `good first issue`, `bug`
**Body:**
`src/components/base/QuantityButton.tsx:15,25` and
`src/app/[restaurant]/_components/Menu/CartPage.tsx:100–105` use clickable
`div`s. Acceptance: use real `<button>` elements with aria-labels; verify
keyboard operation.

### Show an error instead of "No reviews yet" when reviews fail to load
**Labels:** `good first issue`, `bug`
**Body:**
`src/app/[restaurant]/_components/PageContainer.tsx:26–32` does not check
`response.ok`, so an API error body is rendered as an empty review list.
Acceptance: surface an error state and retry.

### Add a no-results state to the menu filter
**Labels:** `good first issue`, `enhancement`
**Body:**
`src/app/[restaurant]/_components/Menu/OrderPage.tsx:43–44,202–212` renders
nothing when search/category filters match no items. Acceptance: show a clear
"No matching items" message with a clear-filters action.

### Remove unused props and dead state
**Labels:** `good first issue`, `documentation`
**Body:**
`src/components/layout/NavTopBar.tsx:29,43–52` props are never passed by
`PageContainer.tsx:33`; `src/components/context/Admin.tsx:35–36` has unused
`_tab`/`_subTab`; `src/app/[restaurant]/page.tsx:76` declares unused
`searchParams`. Acceptance: remove them without changing behavior; `pnpm test`
and `pnpm exec tsc --noEmit` pass.

---

## Help wanted

### Protect `/dashboard` on the server
**Labels:** `help wanted`, `bug`, `P1`
**Body:**
`src/app/dashboard/page.tsx:22` and `layout.tsx:12–20` have no session check;
only a client redirect exists (`_components/PageContainer.tsx:24–27`). The
kitchen page does it correctly (`src/app/kitchen/page.tsx:8–12`). Acceptance:
server-side `getServerSession` + redirect in the dashboard layout.

### Make the SWR fetcher reject error responses
**Labels:** `help wanted`, `bug`, `P1`
**Body:**
`src/utils/helper/common.ts:4` never checks `response.ok`, so error JSON
becomes SWR data. `src/app/dashboard/_components/Finance/Finance.tsx:84,121,162,177`
then calls `.map` on an error object and crashes. Acceptance: `fetcher` throws
on non-2xx; Finance/Admin/Restaurant render error states; tests cover the
failure path.

### Validate order state transitions
**Labels:** `help wanted`, `bug`, `P1`
**Body:**
`src/app/api/admin/order/action/route.ts:29–43` has no transition matrix;
`:34–37` can release stock without changing state; mixed orders appear in two
dashboard buckets (`Admin.tsx:44–47`). Acceptance: explicit allowed transitions,
reject always changes state, single-bucket logic, add tests.

### Add database-backed tests for stock and tenancy
**Labels:** `help wanted`, `P1`
**Body:**
`src/app/api/order/place/__tests__/stock.test.ts:5–19` replaces Mongo's atomic
`updateOne` with JS state, so it proves nothing about real concurrency.
Acceptance: integration tests against a real MongoDB (Docker) covering
concurrent reservations, cross-tenant order IDs, and cross-tenant recipe IDs.
