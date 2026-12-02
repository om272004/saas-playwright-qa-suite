# SaaS Playwright QA Suite

A TypeScript test suite built with Playwright and Zod. It covers REST API contract validation, role-based access control (RBAC), cross-browser E2E billing workflows, browser-level network fault injection, and stored XSS regression testing against PulseBill, a self-contained B2B SaaS portal.

Playwright starts and stops the local Express staging app through `webServer`, and each test resets state through an API hook, so tests do not depend on each other. In GitHub Actions the run uploads the HTML report and Trace Viewer artifacts.

## Test coverage (20 automated checks)

| Project | Test file | Count | What it verifies |
| :--- | :--- | :---: | :--- |
| `api-contracts` | `tests/api/contracts.spec.ts` | 4 | Zod schema validation on every response, `401` for unauthenticated requests, `403` for member RBAC, `400`/`404`/`409` validation errors, `402` at the 3-seat cap, and the `LAUNCH20` (-20%) discount in upgrade billing. |
| `chromium-e2e` | `tests/e2e/billing-and-team.spec.ts` | 4 | Login errors and logout; the Starter 3-seat cap, the Pro upgrade (a `$63.20` invoice), and the 4th seat unlocking afterward; live counter updates when a member is added or removed; disabled UI controls for the Member role. |
| `chromium-e2e` | `tests/e2e/network-faults.spec.ts` | 3 | `page.route()` fault injection for a `500` payment gateway outage (the promo input is kept and the retry succeeds), `429` rate limiting on invites, and a `503` billing outage with no uncaught `pageerror` exceptions. |
| `chromium-e2e` | `tests/e2e/security-xss.spec.ts` | 1 | Stored XSS regression: malicious HTML and JS in a member name renders as escaped plain text across page reloads, with nothing injected into the DOM. |
| `firefox-e2e` | `tests/e2e/*.spec.ts` | 8 | The same E2E journeys, network fault specs, and XSS test, run on Firefox. |

## Defect caught and fixed

### BUG-01 (P1, security): stored XSS through an unescaped team member name

The bug allowed arbitrary JavaScript to run in authenticated admin and member sessions, which is why it is rated P1. `app/public/index.html` put `m.name`, `m.email`, and invoice fields into `.innerHTML` without HTML entity encoding.

To reproduce it, add a team member named `<img src="x" onerror="window.__xssTriggered = true">` and reload the dashboard.

The fix adds an `escapeHtml()` output-encoding step before DOM insertion in `app/public/index.html` (commit `3cd4eda`). The regression test in `tests/e2e/security-xss.spec.ts` runs on both browsers and checks that no `<img>` node is injected and that `window.__xssTriggered === false`.

[Pull Request #1](https://github.com/om272004/saas-playwright-qa-suite/pull/1) shows the failing CI run on commit `ca62947`, with the uploaded Playwright traces and screenshots, followed by a green 20/20 run after the patch in `3cd4eda`.

To reproduce the pre-fix failure locally:

```bash
git checkout ca62947
npx playwright test tests/e2e/security-xss.spec.ts --project=chromium-e2e
git checkout main
```

## Engineering patterns

- Page objects in `pages/LoginPage.ts` and `pages/DashboardPage.ts` find elements with `getByRole`, `getByLabel`, and `getByTestId`, so the suite has no XPath or long CSS chains to break.
- Custom `test.extend()` fixtures in `fixtures/testFixtures.ts` inject `loginPage`, `dashboardPage`, and an `authenticateAs` helper. The helper signs in through `/api/auth/login`, so tests skip the UI login.
- Every REST response is checked against a `zod` schema inside Playwright's `APIRequestContext`, in addition to its HTTP status, which catches silent payload drift.
- `page.route()` and `page.unroute()` simulate `500`, `429`, and `503` backend failures in the browser, with no changes to server code.
- The config uses `trace: 'retain-on-failure'` and `screenshot: 'only-on-failure'`, and the GitHub Actions workflow uploads `playwright-report/` as an artifact.

## Repository structure

```text
saas-playwright-qa-suite/
├── app/
│   ├── server.ts                       # Self-contained PulseBill SaaS API (HMAC auth, RBAC, billing)
│   └── public/index.html               # Single-page SaaS Billing & Team dashboard
├── fixtures/
│   ├── apiHelper.ts                    # Shared accounts, Bearer auth headers, API login & reset hooks
│   └── testFixtures.ts                 # Custom Playwright fixtures (POM injection + API auth seeding)
├── pages/
│   ├── LoginPage.ts                    # Login screen Page Object
│   └── DashboardPage.ts                # Billing, invoices, and team management Page Object
├── tests/
│   ├── api/contracts.spec.ts           # Zod API contracts, RBAC, and billing rule specs
│   └── e2e/
│       ├── billing-and-team.spec.ts    # Core cross-browser SaaS E2E user journeys
│       ├── network-faults.spec.ts      # 500 / 429 / 503 network interception & recovery tests
│       └── security-xss.spec.ts        # Cross-browser Stored XSS security regression test
├── playwright.config.ts                # Multi-project config (API, Chromium, Firefox) + webServer
└── .github/workflows/playwright.yml    # GitHub Actions CI with HTML report & trace uploads
```

## Quick start

```bash
# 1. Install dependencies and browsers
npm install
npx playwright install chromium firefox

# 2. Typecheck TypeScript
npm run typecheck

# 3. Run the full suite (API contracts + Chromium + Firefox)
npm test

# Optional targeted runs
npm run test:api     # REST API contract & RBAC tests only
npm run test:e2e     # Cross-browser E2E, fault injection & XSS tests only
npm run report       # Open the interactive Playwright HTML report
```