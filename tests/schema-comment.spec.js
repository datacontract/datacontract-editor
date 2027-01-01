import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';

const open = async (page, comment) => {
  const contract = `${comment}apiVersion: v3.1.0\nkind: WrongKind\nid: schema-comment\nversion: 1.0.0\nstatus: draft\n`;
  // Answered here, so that the test does not depend on the network.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({
    json: { type: 'object', properties: { kind: { type: 'string', enum: ['DataContract'] } } },
  }));
  await page.goto(`/?data=${encodeURIComponent(Buffer.from(contract).toString('base64'))}`);
  await page.getByRole('button', { name: 'YAML', exact: true }).click();
};

test('the schema of the editor marks a wrong value', async ({ page }) => {
  await open(page, '');
  await expect(page.locator('.squiggly-error, .squiggly-warning').first()).toBeVisible();
});

test('a schema comment in the contract does not call its address', async ({ page }) => {
  const requests = [];
  await page.route('https://schema.example.com/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: {} });
  });
  await open(page, '# yaml-language-server: $schema=https://schema.example.com/schema.json\n');

  await expect(page.locator('.view-line').first()).toContainText('schema.example.com');
  await page.waitForTimeout(2000);
  expect(requests).toEqual([]);
});
