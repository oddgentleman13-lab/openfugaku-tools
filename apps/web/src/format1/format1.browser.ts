import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const web = fileURLToPath(new URL('../../', import.meta.url));
const preview = spawn(
  process.execPath,
  [
    resolve(web, 'node_modules/vite-plus/bin/vp'),
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    '5198',
    '--strictPort',
  ],
  { cwd: web, stdio: 'pipe' },
);
let previewOutput = '';
preview.stdout.on('data', (chunk) => (previewOutput += chunk));
preview.stderr.on('data', (chunk) => (previewOutput += chunk));

const base = 'http://127.0.0.1:5198/';
const fixture = `{
  "protected": false,
  "v": 1,
  "name": "Format One Browser Fixture",
  "author": "Browser test",
  "source_url": "",
  "source_attribution": "",
  "film_simulation": "Velvia",
  "dynamic_range": "dr400",
  "highlight": -2.0,
  "shadow": 1e0,
  "sharpness": 0,
  "high_iso_nr": 0,
  "iso": 800,
  "auto_iso1": {
    "base": 200,
    "maximum": 6400,
    "min_shutter_denominator": 125
  },
  "stock_choices": {
    "values": [{ "setting": "noise_reduction", "value": "luma_off" }]
  },
  "overrides": {
    "xprocessor4": { "unknown": [1.00, 2e+2] }
  },
  "vendor_extension": { "retained": true, "nested": ["untouched", 3e0] }
}`;
const fixtureBytes = Buffer.from(fixture);
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

try {
  let ready = false;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && preview.exitCode === null) {
    try {
      ready = (await fetch(base)).ok;
    } catch {
      /* The preview server is still starting. */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.ok(ready, `Web preview did not start: ${previewOutput}`);

  browser = await chromium.launch({ headless: true });
  for (const viewport of [
    { name: 'desktop', width: 1280, height: 900, isMobile: false },
    { name: 'mobile', width: 390, height: 844, isMobile: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.isMobile,
      hasTouch: viewport.isMobile,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const pageErrors: string[] = [];
    const mutationRequests: string[] = [];
    const downloads: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') pageErrors.push(message.text());
    });
    page.on('request', (request) => {
      if (!['GET', 'HEAD'].includes(request.method())) {
        mutationRequests.push(`${request.method()} ${request.url()}`);
      }
    });
    page.on('download', (download) => downloads.push(download.suggestedFilename()));

    await page.goto(new URL('format1/', base).href, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Format 1 editor', exact: true }).waitFor();
    const file = page.locator('input[type="file"]');
    await file.setInputFiles({
      name: 'fixture.JSN',
      mimeType: 'application/json',
      buffer: fixtureBytes,
    });
    await page
      .getByRole('heading', { name: 'Format One Browser Fixture', exact: true })
      .waitFor();

    const exportButton = page.getByRole('button', { name: 'Export edited .JSN', exact: true });
    await page.getByLabel('base', { exact: true }).fill('0');
    await page.getByRole('alert').getByText('positive integers').waitFor();
    await exportButton.click();
    await page.waitForTimeout(100);
    assert.equal(downloads.length, 0, 'Invalid Auto ISO values must block export');

    await page.getByLabel('base', { exact: true }).fill('400');
    assert.equal(await page.getByRole('alert').count(), 0, 'A valid edit clears the error');
    const editedDownload = page.waitForEvent('download');
    await exportButton.click();
    const edited = await editedDownload;
    assert.equal(edited.suggestedFilename(), 'fixture-edited.JSN');
    const editedPath = await edited.path();
    assert.ok(editedPath, 'The browser must produce an export file');
    const output = await readFile(editedPath, 'utf8');
    assert.match(output, /"base": 400/);
    assert.match(output, /"maximum": 6400/);
    assert.match(output, /"min_shutter_denominator": 125/);
    assert.match(output, /"highlight": -2\.0/);
    assert.match(output, /"shadow": 1e0/);
    assert.match(output, /"xprocessor4": \{"unknown": \[1\.00, 2e\+2\]\}/);
    assert.match(
      output,
      /"vendor_extension": \{"retained": true, "nested": \["untouched", 3e0\]\}/,
    );

    await file.setInputFiles({
      name: 'fixture.JSN',
      mimeType: 'application/json',
      buffer: fixtureBytes,
    });
    await page
      .getByRole('heading', { name: 'Format One Browser Fixture', exact: true })
      .waitFor();
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('.format1-field input')?.value === '200',
    );
    const untouchedDownload = page.waitForEvent('download');
    await exportButton.click();
    const untouched = await untouchedDownload;
    const untouchedPath = await untouched.path();
    assert.ok(untouchedPath, 'The unedited recipe must also export');
    assert.equal(await readFile(untouchedPath, 'utf8'), fixture);
    assert.equal(fixtureBytes.toString('utf8'), fixture, 'The source fixture remains unchanged');
    assert.deepEqual(mutationRequests, [], 'Recipe data must stay local to the browser');
    assert.deepEqual(pageErrors, [], 'The editor must not emit browser errors');

    console.log(
      `PASS Format 1 ${viewport.name}: load, validation, Auto ISO edit, loss-preserving export, untouched export, local-only handling`,
    );
    await context.close();
  }
} finally {
  await browser?.close();
  preview.kill();
  preview.stdout.destroy();
  preview.stderr.destroy();
}
