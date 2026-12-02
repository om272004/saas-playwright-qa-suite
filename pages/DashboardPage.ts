import { Locator, Page, expect } from '@playwright/test';

export class DashboardPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly userBadge: Locator;
  readonly logoutButton: Locator;
  readonly alertBanner: Locator;

  // Billing section
  readonly currentPlan: Locator;
  readonly seatUsage: Locator;
  readonly promoCodeInput: Locator;
  readonly upgradeButton: Locator;
  readonly invoicesTable: Locator;

  // Team section
  readonly memberNameInput: Locator;
  readonly memberEmailInput: Locator;
  readonly memberRoleSelect: Locator;
  readonly addMemberButton: Locator;
  readonly membersTable: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { name: 'PulseBill Dashboard' });
    this.userBadge = page.getByTestId('user-badge');
    this.logoutButton = page.getByRole('button', { name: 'Log Out' });
    this.alertBanner = page.getByRole('alert');

    this.currentPlan = page.getByTestId('current-plan');
    this.seatUsage = page.getByTestId('seat-usage');
    this.promoCodeInput = page.getByLabel('Promo Code (optional)');
    this.upgradeButton = page.locator('#upgrade-btn');
    this.invoicesTable = page.getByTestId('invoices-table');

    this.memberNameInput = page.getByLabel('Full Name');
    this.memberEmailInput = page.getByLabel('Member Email');
    this.memberRoleSelect = page.getByLabel('Role');
    this.addMemberButton = page.getByRole('button', { name: 'Add Member' });
    this.membersTable = page.getByTestId('members-table');
  }

  async expectLoaded(): Promise<void> {
    await expect(this.heading).toBeVisible();
    await expect(this.currentPlan).not.toHaveText('—');
  }

  async addMember(name: string, email: string, role: 'member' | 'admin' = 'member'): Promise<void> {
    await this.memberNameInput.fill(name);
    await this.memberEmailInput.fill(email);
    await this.memberRoleSelect.selectOption(role);
    await this.addMemberButton.click();
  }

  async removeMember(email: string): Promise<void> {
    await this.page.getByRole('button', { name: `Remove ${email}` }).click();
  }

  async upgradeToPro(promoCode?: string): Promise<void> {
    if (promoCode) {
      await this.promoCodeInput.fill(promoCode);
    }
    await this.upgradeButton.click();
  }
}