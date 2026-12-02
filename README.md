# SaaS Playwright QA Suite

A TypeScript test suite built with Playwright and Zod. It covers REST API contract validation, role-based access control (RBAC), cross-browser E2E billing workflows, and browser-level network fault injection against PulseBill, a self-contained B2B SaaS portal.

Playwright starts and stops the local Express staging app through `webServer`, and each test resets state through an API hook, so tests do not depend on each other. In GitHub Actions the run uploads the HTML report and Trace Viewer artifacts.

## Test coverage (18 automated checks)

| Project | Test file | Count | What it verifies |
| :--- | :--- | :---: | :--- |
| `api-contracts` | `tests/api/contracts.spec.ts` | 4 | Zod schema validation on every response, `401` for unauthenticated requests, `403` for member RBAC, `400`/`404`/`409` validation errors, `402` at the 3-seat cap, and the `LAUNCH20` (-20%) discount in upgrade billing. |
| `chromium-e2e` | `tests/e2e/billing-and-team.spec.ts` | 4 | Login errors and logout; the Starter 3-seat cap, the Pro upgrade (a `$63.20` invoice), and the 4th seat unlocking afterward; live counter updates when a member is added or removed; disabled UI controls for the Member role. |
| `chromium-e2e` | `tests/e2e/network-faults.spec.ts` | 3 | `page.route()` fault injection for a `500` payment gateway outage (the promo input is kept and the retry succeeds), `429` rate limiting on invites, and a `503` billing outage with no uncaught `pageerror` exceptions. |
| `firefox-e2e` | `tests/e2e/*.spec.ts` | 7 | The same E2E journeys and network fault specs, run on Firefox. |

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
│       └── network-faults.spec.ts      # 500 / 429 / 503 network interception & recovery tests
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
npm run test:e2e     # Cross-browser E2E & fault injection only
npm run report       # Open the interactive Playwright HTML report
```

## Push to GitHub and verify CI

1. Run `git status` first and confirm that `node_modules/`, `playwright-report/`, and `test-results/` are ignored:

   ```powershell
   git init
   git status
   ```

2. Create a public repo on GitHub named `saas-playwright-qa-suite`. Leave the README and `.gitignore` options unchecked.

3. Commit and push:

   ```powershell
   git add .
   git commit -m "Add TypeScript Playwright E2E, Zod API contract, and network fault-injection QA suite"
   git branch -M main
   git remote add origin https://github.com/om272004/saas-playwright-qa-suite.git
   git push -u origin main
   ```

4. Click the gear icon next to About on the repo page and fill in:
   - Description: `TypeScript Playwright QA suite with Zod REST API contract testing, Page Object Model, cross-browser E2E flows (Chromium/Firefox), and network fault injection.`
   - Topics: `playwright` `typescript` `qa-automation` `e2e-testing` `api-testing` `zod` `page-object-model` `github-actions`

5. Pin `saas-playwright-qa-suite` next to `llm-qa-eval-harness` on your GitHub profile. Then open the Actions tab and confirm that all 18 tests pass and that the `playwright-report` artifact uploads.