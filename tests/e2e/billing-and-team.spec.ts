import { ACCOUNTS } from '../../fixtures/apiHelper';
import { test, expect, resetAppState } from '../../fixtures/testFixtures';

test.describe('PulseBill E2E Journeys', () => {
  test.beforeEach(async ({ request }) => {
    await resetAppState(request);
  });

  test('login UI shows error on bad password, logs in admin, and logs out cleanly', async ({
    loginPage,
    dashboardPage,
  }) => {
    await loginPage.goto();

    // Negative path: invalid password
    await loginPage.login(ACCOUNTS.admin.email, 'WrongPass999!');
    await expect(loginPage.alertBanner).toBeVisible();
    await expect(loginPage.alertBanner).toContainText('Invalid email or password');

    // Happy path: valid admin login
    await loginPage.login(ACCOUNTS.admin.email, ACCOUNTS.admin.password);
    await dashboardPage.expectLoaded();
    await expect(dashboardPage.userBadge).toContainText('Maya Patel (admin)');
    await expect(dashboardPage.currentPlan).toHaveText('Starter');
    await expect(dashboardPage.seatUsage).toHaveText('2 / 3');

    // Logout returns to login screen
    await dashboardPage.logoutButton.click();
    await expect(loginPage.heading).toBeVisible();
  });

  test('admin hits 3-seat cap, upgrades to Pro with LAUNCH20 discount, and unlocks 4th seat', async ({
    authenticateAs,
    dashboardPage,
  }) => {
    await authenticateAs(ACCOUNTS.admin);
    await dashboardPage.expectLoaded();

    // Fill 3rd seat on Starter plan
    await dashboardPage.addMember('Jordan Lee', 'jordan@acme.io', 'member');
    await expect(dashboardPage.alertBanner).toContainText('Team member added successfully.');
    await expect(dashboardPage.seatUsage).toHaveText('3 / 3');

    // 4th member is blocked by Starter plan seat limit
    await dashboardPage.addMember('Taylor Brooks', 'taylor@acme.io', 'member');
    await expect(dashboardPage.alertBanner).toContainText('Seat limit reached (3)');
    await expect(dashboardPage.membersTable).not.toContainText('taylor@acme.io');

    // Upgrade to Pro with LAUNCH20 (-20% -> $63.20)
    await dashboardPage.upgradeToPro('LAUNCH20');
    await expect(dashboardPage.alertBanner).toContainText('Workspace upgraded to Pro plan!');
    await expect(dashboardPage.currentPlan).toHaveText('Pro');
    await expect(dashboardPage.seatUsage).toHaveText('3 / 10');
    await expect(dashboardPage.upgradeButton).toBeDisabled();
    await expect(dashboardPage.upgradeButton).toHaveText('Pro Plan Active');

    // Verify discounted invoice row rendered
    await expect(dashboardPage.invoicesTable).toContainText('Pro Plan Upgrade (LAUNCH20 -20%)');
    await expect(dashboardPage.invoicesTable).toContainText('$63.20');

    // 4th member now succeeds
    await dashboardPage.addMember('Taylor Brooks', 'taylor@acme.io', 'admin');
    await expect(dashboardPage.seatUsage).toHaveText('4 / 10');
    await expect(dashboardPage.membersTable).toContainText('taylor@acme.io');
  });

  test('admin can add and remove a team member with live seat counter updates', async ({
    authenticateAs,
    dashboardPage,
  }) => {
    await authenticateAs(ACCOUNTS.admin);
    await dashboardPage.expectLoaded();

    await dashboardPage.addMember('Priya Nair', 'priya@acme.io', 'member');
    await expect(dashboardPage.seatUsage).toHaveText('3 / 3');
    await expect(dashboardPage.membersTable).toContainText('priya@acme.io');

    await dashboardPage.removeMember('priya@acme.io');
    await expect(dashboardPage.alertBanner).toContainText('Team member removed.');
    await expect(dashboardPage.seatUsage).toHaveText('2 / 3');
    await expect(dashboardPage.membersTable).not.toContainText('priya@acme.io');
  });

  test('RBAC UI: standard member sees workspace data with admin controls disabled', async ({
    authenticateAs,
    dashboardPage,
  }) => {
    await authenticateAs(ACCOUNTS.member);
    await dashboardPage.expectLoaded();

    await expect(dashboardPage.userBadge).toContainText('Alex Rivera (member)');
    await expect(dashboardPage.upgradeButton).toBeDisabled();
    await expect(dashboardPage.addMemberButton).toBeDisabled();
    await expect(dashboardPage.membersTable.getByRole('button', { name: /Remove/ })).toHaveCount(0);
  });
});