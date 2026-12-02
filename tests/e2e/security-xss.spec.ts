import { ACCOUNTS } from '../../fixtures/apiHelper';
import { test, expect, resetAppState } from '../../fixtures/testFixtures';

test.describe('PulseBill Frontend Security (Stored XSS)', () => {
  test.beforeEach(async ({ request }) => {
    await resetAppState(request);
  });

  test('member name input escapes HTML and blocks Stored XSS execution across reloads', async ({
    page,
    authenticateAs,
    dashboardPage,
  }) => {
    const xssPayload = `<img src="x" onerror="window.__xssTriggered = true">`;

    await authenticateAs(ACCOUNTS.admin);
    await dashboardPage.expectLoaded();

    // Submit malicious payload as a team member's name
    await dashboardPage.addMember(xssPayload, 'xss@acme.io', 'member');
    await expect(dashboardPage.membersTable).toContainText('xss@acme.io');

    // Reload to confirm Stored XSS does not fire when rendering persisted rows
    await page.reload();
    await dashboardPage.expectLoaded();

    // Payload must render strictly as escaped plain text, never as an injected DOM element
    await expect(dashboardPage.membersTable).toContainText(xssPayload);
    await expect(dashboardPage.membersTable.locator('img')).toHaveCount(0);

    const xssExecuted = await page.evaluate(() =>
      Boolean((window as unknown as { __xssTriggered?: boolean }).__xssTriggered)
    );
    expect(xssExecuted, 'Stored XSS payload executed in browser context').toBe(false);
  });
});