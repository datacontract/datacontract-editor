import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';

// A contract can come from someone else, e.g. through a share link (?data=...).
const contract = `apiVersion: v3.1.0
kind: DataContract
id: markdown-preview
name: Markdown preview
version: 1.0.0
status: draft
description:
  purpose: '**bold** <img src="missing.png" onerror="window.__executed = true">'
  usage: '[link](javascript:window.__executed=true) <a href="https://example.com">ok</a>'
  limitations: '<svg onload="window.__executed = true"></svg><iframe srcdoc="<script>parent.__executed = true</script>"></iframe>'
`;

test('markdown preview does not run code from the contract', async ({ page }) => {
  await page.goto(`/?data=${encodeURIComponent(Buffer.from(contract).toString('base64'))}#/terms-of-use`);

  const editors = page.locator('.EasyMDEContainer');
  await expect(editors).toHaveCount(3);
  for (const editor of await editors.all()) {
    await editor.locator('button.preview').click();
  }

  const previews = page.locator('.editor-preview-active');
  await expect(previews).toHaveCount(3);
  await expect(previews.nth(0).locator('strong')).toHaveText('bold');
  await expect(previews.nth(1).locator('a[href="https://example.com"]')).toHaveText('ok');

  await expect(previews.locator('[onerror], [onload], [href^="javascript:"], iframe, script')).toHaveCount(0);
  // The broken image has had time to fail and fire onerror.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__executed)).toBeUndefined();
});
