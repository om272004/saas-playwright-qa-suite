import { ACCOUNTS } from '../../fixtures/apiHelper';
import { test, expect, resetAppState } from '../../fixtures/testFixtures';

test.describe('PulseBill Network Fault Injection & Recovery', () => {
  test.beforeEach(async ({ request }) => {
    await resetAppState(request);
  });

  test('billing upgrade handles 500 server error gracefully, preserves promo code, and recovers on retry', async ({
    page,
    authenticateAs,
    dashboardPage,
  }) => {
    await authenticateAs(ACCOUNTS.admin);
    await dashboardPage.expectLoaded();

    // Inject a 500 failure on the upgrade endpoint
    await page.route('**/api/billing/upgrade', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Upstream payment gateway timeout' }),
      });
    });

    await dashboardPage.upgradeToPro('LAUNCH20');

    // UI shows safe error message, keeps Starter plan, and preserves entered promo code
    await expect(dashboardPage.alertBanner).toBeVisible();
    await expect(dashboardPage.alertBanner).toContainText(
      'Service temporarily unavailable. Please try again later.'
    );
    await expect(dashboardPage.currentPlan).toHaveText('Starter');
    await expect(dashboardPage.promoCodeInput).toHaveValue('LAUNCH20');
    await expect(dashboardPage.upgradeButton).toBeEnabled();

    // Remove fault and verify clean recovery on retry
    await page.unroute('**/api/billing/upgrade');
    await dashboardPage.upgradeButton.click();

    await expect(dashboardPage.alertBanner).toContainText('Workspace upgraded to Pro plan!');
    await expect(dashboardPage.currentPlan).toHaveText('Pro');
    await expect(dashboardPage.invoicesTable).toContainText('$63.20');
  });

  test('team invite handles 429 rate limiting without mutating seat counts', async ({
    page,
    authenticateAs,
    dashboardPage,
  }) => {
    await authenticateAs(ACCOUNTS.admin);
    await dashboardPage.expectLoaded();

    // Intercept only POST /api/members so GET requests continue normally
    await page.route('**/api/members', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Rate limit exceeded' }),
        });
        return;
      }
      await route.continue();
    });

    await dashboardPage.addMember('Samira Khan', 'samira@acme.io', 'member');

    await expect(dashboardPage.alertBanner).toBeVisible();
    await expect(dashboardPage.alertBanner).toContainText(
      'Too many requests. Please wait and retry.'
    );
    await expect(dashboardPage.seatUsage).toHaveText('2 / 3');
    await expect(dashboardPage.membersTable).not.toContainText('samira@acme.io');
  });

  test('dashboard survives 503 billing outage with zero uncaught console exceptions', async ({
    page,
    authenticateAs,
    dashboardPage,
  }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    await authenticateAs(ACCOUNTS.admin);

    await page.route('**/api/billing', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Billing database unavailable' }),
      });
    });

    await page.reload();

    await expect(dashboardPage.heading).toBeVisible();
    await expect(dashboardPage.alertBanner).toBeVisible();
    await expect(dashboardPage.alertBanner).toContainText(
      'Service temporarily unavailable. Please try again later.'
    );
    expect(pageErrors).toEqual([]);
  });
});