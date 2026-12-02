import { test as base } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { loginViaApi, resetAppState } from './apiHelper';

interface AccountCredentials {
  email: string;
  password: string;
}

interface CustomFixtures {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  authenticateAs: (account: AccountCredentials) => Promise<void>;
}

export const test = base.extend<CustomFixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },

  dashboardPage: async ({ page }, use) => {
    await use(new DashboardPage(page));
  },

  authenticateAs: async ({ page, request }, use) => {
    const helper = async (account: AccountCredentials) => {
      const { token, user } = await loginViaApi(request, account);
      await page.goto('/');
      await page.evaluate(
        ({ authToken, authUser }) => {
          localStorage.setItem('pulsebill_token', authToken);
          localStorage.setItem('pulsebill_user', JSON.stringify(authUser));
        },
        { authToken: token, authUser: user }
      );
      await page.reload();
    };
    await use(helper);
  },
});

export { expect } from '@playwright/test';
export { resetAppState };