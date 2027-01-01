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

for (const address of ['https://schema.example.com/schema.json', './schema.json']) {
  test(`a schema comment with ${address} is not loaded, the schema of the editor still applies`, async ({ page }) => {
    const requests = [];
    page.on('request', (request) => {
      if (/schema\.json/.test(request.url())) requests.push(request.url());
    });
    await open(page, `# yaml-language-server: $schema=${address}\n`);

    await expect(page.locator('.view-line').first()).toContainText('schema.json');
    await expect(page.locator('.squiggly-error, .squiggly-warning').first()).toBeVisible();
    await page.getByRole('button', { name: /^Validation/ }).first().click();
    await expect(page.getByText('Valid values: "DataContract"').first()).toBeVisible();
    await expect(page.getByText('Unable to load schema')).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}
