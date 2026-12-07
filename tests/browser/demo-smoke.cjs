/* Run with Playwright installed: node tests/browser/demo-smoke.cjs
 * Optional: DEMO_URL, PLAYWRIGHT_MODULE (absolute module path), DEMO_ARTIFACTS.
 * Start quarry.api.demo:app on port 8100 first. No production data is used.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.PLAYWRIGHT_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE} : {})});
  const page = await browser.newPage({viewport:{width:1440,height:1100}, deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const artifacts = process.env.DEMO_ARTIFACTS || path.resolve('artifacts/demo');
  await fs.mkdir(artifacts,{recursive:true});
  const ready = async () => {
    await page.waitForFunction(() => document.querySelector('#drop-zone').getAttribute('aria-busy') === 'false' && !document.querySelector('#download-json').disabled);
  };
  const waitForParse = (action) => Promise.all([page.waitForResponse((r) => r.url().includes('/demo/api/parse') && r.status() === 200),action()]);
  const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Page must fit viewport');
  const screenshot = async (name) => {
    await page.evaluate(() => {
      document.activeElement?.blur();
      document.querySelector('#toast').hidden = true;
      window.scrollTo({top:0,behavior:'instant'});
    });
    await page.screenshot({path:path.join(artifacts,name),fullPage:true});
  };
  try {
    await page.goto(process.env.DEMO_URL || 'http://127.0.0.1:8100');
    await ready();
    await noOverflow();
    assert.ok(await page.locator('.chunk-card').count() >= 8);
    assert.match(await page.locator('#parse-notice').innerText(), /全部原文区间校验通过/);
    assert.equal(await page.locator('.chunk-card .kind-label').filter({hasText:'表格'}).count(),1);
    assert.equal(await page.locator('.chunk-card .kind-label').filter({hasText:'代码'}).count(),1);
    await screenshot('demo-desktop.png');

    await page.locator('.chunk-card').filter({has:page.locator('.kind-label',{hasText:'表格'})}).click();
    assert.match(await page.locator('#selection-position').innerText(), /秦始皇帝陵博物院/);
    assert.match((await page.locator('#source-content mark').allTextContents()).join(''), /示例价格/);
    assert.equal(await page.locator('.chunk-card.active').count(),1);
    await page.locator('.tree-item').filter({hasText:'西安城墙'}).click();
    assert.match(await page.locator('#selection-position').innerText(), /西安城墙/);
    await page.locator('#json-tab').click();
    assert.equal(await page.locator('#json-content').isVisible(),true);
    const parsed = JSON.parse(await page.locator('#json-content').innerText());
    assert.ok(parsed.sections.length > 0);
    assert.equal(parsed.stats.chunks,parsed.stats.verified_chunks);
    await page.locator('#source-tab').click();
    await waitForParse(() => page.selectOption('#chunk-size','200'));
    await ready();
    assert.equal(await page.evaluate(() => result.policy.max_child_size),200);
    const stableIDs = await page.evaluate(() => result.sections.flatMap((s) => s.children.map((c) => c.chunk_id)));
    await waitForParse(() => page.locator('#parse-button').click());
    await ready();
    assert.deepEqual(await page.evaluate(() => result.sections.flatMap((s) => s.children.map((c) => c.chunk_id))),stableIDs);
    const jsonDownloadEvent = page.waitForEvent('download');
    await page.locator('#download-json').click();
    assert.match((await jsonDownloadEvent).suggestedFilename(),/\.parsed\.json$/);

    await page.locator('#tab-migrate').click();
    await page.locator('[data-scenario="policy"]').click();
    assert.match(await page.locator('#integration-code').innerText(),/corp-policy/);
    assert.match(await page.locator('#scenario-query').innerText(),/报销/);
    await page.selectOption('#provider-select','private');
    assert.match(await page.locator('#env-code').innerText(),/models\.example\.com/);
    await page.selectOption('#code-language','http');
    assert.match(await page.locator('#integration-code').innerText(),/POST \/v1\/search/);
    await page.locator('#copy-code').click();
    await page.waitForFunction(() => /复制/.test(document.querySelector('#toast').textContent) && !document.querySelector('#toast').hidden);
    assert.match(await page.locator('#toast').innerText(),/复制/);
    const kitDownloadEvent = page.waitForEvent('download');
    await page.locator('#download-kit').click();
    const kitDownload = await kitDownloadEvent;
    assert.match(kitDownload.suggestedFilename(),/corp-policy/);
    const kit = JSON.parse(await fs.readFile(await kitDownload.path(),'utf8'));
    assert.equal(kit.collection,'corp-policy');
    assert.match(kit.files['search.http'],/Authorization: Bearer/);
    await screenshot('demo-migration.png');
    await waitForParse(() => page.locator('#parse-scenario').click());
    await ready();
    assert.equal(await page.locator('#filename').innerText(),'员工差旅管理制度.md');
    await waitForParse(() => page.locator('[data-sample="tech"]').click());
    await ready();
    assert.equal(await page.locator('#filename').innerText(),'检索服务接入规范.md');

    // Upload hostile text plus astral Unicode; it must display as text and use code-point offsets.
    const upload = '# 测试😀\n\n## 引用核验\n\n这是一段😀内容。<img src=x onerror="window.demoXss=1">\n';
    await waitForParse(() => page.locator('#file-input').setInputFiles({name:'自定义😀.md',mimeType:'text/markdown',buffer:Buffer.from(upload)}));
    await ready();
    assert.equal(await page.locator('#filename').innerText(),'自定义😀.md');
    assert.equal(await page.evaluate(() => window.demoXss),undefined);
    assert.match(await page.locator('#source-content mark').innerText(),/😀内容/);
    assert.equal(await page.evaluate(() => {
      const c=result.sections[0].children[0];
      return Array.from(result.source_text).slice(c.char_start,c.char_end).join('') === c.content;
    }),true);
    await page.locator('#file-input').setInputFiles({name:'unsupported.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid')});
    assert.match(await page.locator('#toast').innerText(),/Markdown/);
    const failedParse = page.waitForResponse((r) => r.url().includes('/demo/api/parse') && r.status() === 400);
    await page.locator('#file-input').setInputFiles({name:'invalid.txt',mimeType:'text/plain',buffer:Buffer.from([0xff,0xfe,0xfd])});
    await failedParse;
    await page.waitForFunction(() => document.querySelector('#drop-zone').getAttribute('aria-busy') === 'false');
    assert.match(await page.locator('#parse-notice').innerText(),/UTF-8/);
    assert.equal(await page.locator('#download-json').isDisabled(),true);
    await waitForParse(() => page.locator('[data-sample="travel"]').click());
    await ready();

    await page.locator('#open-guide').click();
    assert.equal(await page.locator('#guide-dialog').isVisible(),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#guide-dialog').isVisible(),false);
    await page.setViewportSize({width:390,height:844});
    await noOverflow();
    await screenshot('demo-mobile.png');
    await page.locator('#tab-migrate').click();
    await page.locator('[data-scenario="tech"]').click();
    await noOverflow();
    assert.match(await page.locator('#integration-code').innerText(),/internal-notes/);
    await screenshot('demo-migration-mobile.png');
    // Keyboard navigation between the primary tabs.
    await page.locator('#tab-migrate').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('#tab-parse').getAttribute('aria-selected'),'true');
    assert.deepEqual(errors,[],'No browser JavaScript errors');
    console.log('PASS: parsing, stable IDs, source highlights, policy changes, JSON export, scenarios, providers, code copy, kit download, uploads, Unicode, XSS, errors, guide, mobile layouts, keyboard tabs.');
    console.log(`Screenshots: ${artifacts}`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error);process.exitCode=1; });
