import { test, expect } from '@playwright/test';

test('editor opens with form on left and preview on right', async ({ page }) => {
  // Navigate to the app
  await page.goto('http://localhost:9091/');

  // Wait for the main heading to appear
  await expect(page.locator('h3').filter({ hasText: 'Fundamentals' })).toBeVisible({ timeout: 10000 });

  // Check that the left navigation is visible
  await expect(page.getByRole('link', { name: 'Fundamentals' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Schemas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'SLA' })).toBeVisible();

  // Check that form inputs are visible (left side)
  await expect(page.getByPlaceholder('Enter document name')).toBeVisible();
  await expect(page.getByLabel('ID')).toBeVisible();

  // Check that the preview section is visible on the right
  await expect(page.getByText('Example Data Contract').last()).toBeVisible(); // Select last because the selector is valid for input and headline
  await expect(page.getByText('draft').first()).toBeVisible();

  // Verify the Preview tab button is present
  await expect(page.getByRole('button', { name: 'Preview' })).toBeVisible();

  console.log('✓ Editor loaded successfully');
  console.log('✓ Form elements visible on the left');
  console.log('✓ Preview section visible on the right');
});

test('switches between the pricing form and the price section of YAML', async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.goto('/?lang=en');
  await page.getByRole('link', { name: 'Pricing', exact: true }).click();
  await page.getByLabel('Price Amount').fill('12');
  await expect(page.locator('.monaco-editor').first()).toBeAttached();

  await page.getByRole('button', { name: 'YAML', exact: true }).click();
  await expect(page.locator('.monaco-editor:visible')).toBeVisible();
  await page.getByRole('button', { name: 'Form', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Pricing', exact: true, level: 3 })).toBeVisible();
  await expect(page.getByLabel('Price Amount')).toHaveValue('12');
});

test('hides sidebar entries configured as hidden root properties', async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.route('**/config.json', (route) => route.fulfill({
    json: {
      customizations: {
        dataContract: {
          root: {
            standardProperties: [
              { property: 'price', hidden: true },
              { property: 'schema', hidden: true },
            ],
          },
        },
      },
    },
  }));
  await page.goto('/?lang=en');

  await expect(page.getByRole('link', { name: 'Fundamentals', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pricing', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Schemas', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Servers', exact: true })).toBeVisible();
});

test('hides Pricing and Roles when price and roles are hidden', async ({ page }) => {
  await page.route('https://**', (route) => route.abort());
  await page.route('**/config.json', (route) => route.fulfill({
    json: {
      customizations: {
        dataContract: {
          root: {
            standardProperties: [
              { property: 'price', hidden: true },
              { property: 'roles', hidden: true },
            ],
          },
        },
      },
    },
  }));
  await page.goto('/?lang=en');

  await expect(page.getByRole('link', { name: 'Fundamentals', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pricing', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Roles', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Schemas', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Servers', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Team', exact: true })).toBeVisible();
});
