'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const icon = (name, className = '') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

// These documents are authored demo fixtures, not factual travel or company advice.
const samples = {
  travel: {
    filename: '西安旅行指南.md', collection: 'travel-guide', title: '西安旅行指南',
    content: `# 西安旅行指南

这是一份演示文档，用于观察标题、表格与代码在解析后的结构。以下行程与价格均为示例，不代表实际出行信息。

## 城市概览

西安，一座在历史与日常之间自由切换的城市。旅行者可以从城墙出发，走进博物馆与街巷，再在一天的傍晚回到钟楼。

这份指南按游览区域组织内容。每个标题对应独立小节，检索时命中子块后，仍可以回到完整小节理解上下文。

## 重点景点

### 秦始皇帝陵博物院

博物院位于西安市临潼区。建议提前预约，预留足够的参观时间，并以官方当日公布的信息为准。

以下为票务结构演示数据，不能用作购票依据。

| 票种 | 示例价格 | 备注 |
| --- | --- | --- |
| 成人票 | 120 元 | 以官方公布为准 |
| 优惠票 | 60 元 | 需核验相关证件 |

### 西安城墙

可以从永宁门进入城墙步道，在城楼之间感受古城格局。步行和骑行适合不同节奏的旅行者，具体开放情况请向景区确认。

城墙与周边街区可以串联成半日游览路线。安排时间时，建议同时考虑天气、交通以及个人体力。

## 行程建议

第一天：城市历史与街区漫步。上午参观博物馆，下午在城墙步行，傍晚寻找一处能够看见钟楼的街角。

第二天：临潼文化主题游览。为往返交通与场馆参观预留充足时间，将信息核验放在出发之前。

## 接入示例

以下代码块作为一个完整的检索子块保留，避免语法被截断。

\`\`\`python
result = await client.search(
    collection="travel-guide",
    query="如何安排西安两日游？",
    top_k=5,
)
\`\`\`

上游应用接收证据后，自行选择模型与提示词生成行程；Quarry 负责交付可追溯的文档内容。
`
  },
  policy: {
    filename: '员工差旅管理制度.md', collection: 'corp-policy', title: '员工差旅管理制度',
    content: `# 员工差旅管理制度

本文为虚构的企业制度示例，仅供演示知识库的文档解析与业务迁移。

## 适用范围

本制度适用于经审批的员工公务出差，覆盖出差申请、费用标准与报销流程。不同业务应用通过各自的 API Key 访问被授权的集合。

## 出差申请

员工应在出发前提交目的地、出差日期与任务说明。直属负责人确认出差必要性，财务人员核对预算后完成审批。

### 费用标准

费用按照实际发生情况及审批结果核定。下表数值均为演示数据。

| 费用类别 | 示例标准 | 所需凭证 |
| --- | --- | --- |
| 住宿 | 500 元 / 晚 | 合规发票 |
| 市内交通 | 实报实销 | 交通凭证 |
| 餐补 | 80 元 / 天 | 出差记录 |

### 报销流程

员工应在出差结束后十个工作日内发起报销。申请需关联审批单，并上传与费用对应的合法有效凭证。

财务人员核对费用类别、金额与凭证，审核通过后按照公司付款周期安排支付。特殊情况应补充书面说明。

## 信息权限

仅对具备相应权限标签的调用方开放制度内容。上游请求不能自行添加权限标签，集合白名单和权限标签均由服务端 API Key 决定。

## 上游接入

\`\`\`python
result = await client.search(
    collection="corp-policy",
    query="出差结束后多久需要报销？",
    top_k=5,
)
\`\`\`
`
  },
  tech: {
    filename: '检索服务接入规范.md', collection: 'internal-notes', title: '检索服务接入规范',
    content: `# 检索服务接入规范

这份技术文档用于演示同一检索底座在研发知识场景中的复用。

## 服务边界

Quarry 只返回证据。上游负责问题编排、提示词、模型调用和最终答案。检索服务不提供生成端点，证据通过标准 REST 接口返回。

## 接口契约

调用方使用 Bearer API Key 访问检索接口。请求包含集合名、问题和结果数量，服务端依据调用方身份执行集合与权限过滤。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| collection | string | 已授权的集合短名 |
| query | string | 用户检索问题 |
| top_k | integer | 需要的证据数量 |

### 请求示例

\`\`\`python
async with QuarryClient(base_url, api_key) as client:
    result = await client.search(
        "internal-notes",
        "如何处理检索接口限流？",
        top_k=5,
    )
\`\`\`

### 重试策略

遇到 401 或 403 时应检查 API Key 与权限，不进行重试。遇到 429 时按 Retry-After 等待；网络错误和 5xx 使用指数退避与抖动。

## 部署迁移

数据库采用 PostgreSQL 与 pgvector，Redis 负责接入队列和限流。模型地址、模型名称和密钥通过环境变量配置，业务代码通过统一 Settings 读取。

切换向量模型时，即使输出维度保持 1024，也应对已有语料重新向量化并校准拒答阈值。切分策略和来源路径保持一致时，内容块标识可复现。

## 可追溯证据

每条证据包含原文 text、供模型读取的 context、citation 与检索分数。citation 中的标题路径和字符区间帮助上游定位来源。
`
  }
};

const scenarios = {
  travel: {name:'旅行助手', collection:'travel-guide', query:'如何安排西安两日游？', source:'travel-guide/西安旅行指南.md', heading:'行程建议', evidence:'第一天可以围绕城市历史与街区漫步，第二天安排临潼文化主题游览。出发前核验场馆信息，并为交通与参观预留时间。'},
  policy: {name:'企业知识助手', collection:'corp-policy', query:'出差结束后多久需要报销？', source:'corp-policy/员工差旅管理制度.md', heading:'出差申请 / 报销流程', evidence:'员工应在出差结束后十个工作日内发起报销。申请需关联审批单，并上传与费用对应的合法有效凭证。（虚构制度示例）'},
  tech: {name:'研发知识助手', collection:'internal-notes', query:'如何处理检索接口限流？', source:'internal-notes/检索服务接入规范.md', heading:'接口契约 / 重试策略', evidence:'遇到 429 时按 Retry-After 等待；网络错误和 5xx 使用指数退避与抖动。遇到 401 或 403 时应检查 API Key 与权限，不进行重试。'}
};

let currentFile;
let currentCollection = 'travel-guide';
let result = null;
let currentScenario = 'travel';
let controller;
let requestSerial = 0;
let searchController;
let searchSerial = 0;
let toastTimer;
let integrationCode = '';
let envCode = '';

function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3000);
}

function switchView(view, updateHash = true) {
  const views = ['parse', 'migrate', 'search'];
  if (!views.includes(view)) view = 'parse';
  $$('.nav-item[data-view], .view-tab').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (button.getAttribute('role') === 'tab') {
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    } else if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  views.forEach((name) => { $(`#view-${name}`).hidden = name !== view; });
  const labels = {parse:'解析工作台', migrate:'迁移实验室', search:'真实检索'};
  const hints = {parse:'调用项目真实解析器', migrate:'同一底座 · 不同业务应用', search:'真实 embedding + PostgreSQL 检索'};
  $('#breadcrumb-current').textContent = labels[view];
  $('#tabs-hint').innerHTML = `<span class="status-dot"></span>${hints[view]}`;
  if (updateHash) history.replaceState(null, '', `#${view}`);
}

function setNotice(message, kind = '') {
  $('#parse-notice').className = `parse-notice ${kind}`;
  $('#parse-notice').replaceChildren();
  const dot = document.createElement('span');
  dot.className = 'status-dot';
  $('#parse-notice').append(dot, document.createTextNode(message));
}

function setSearchStatus(message, kind = '') {
  const status = $('#search-status');
  status.className = `search-status ${kind}`;
  status.replaceChildren();
  const dot = document.createElement('span');
  dot.className = 'status-dot';
  status.append(dot, document.createTextNode(message));
}

function formatSearchScore(value) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(4) : '—';
}

function renderSearchResults(data) {
  const evidences = Array.isArray(data.evidences) ? data.evidences : [];
  const abstain = data.abstain?.should_abstain;
  const totalMs = data.timings?.total_ms;
  $('#search-summary').hidden = false;
  $('#search-summary').innerHTML = `<div class="search-summary-main"><strong>${evidences.length} 条真实证据</strong><span class="${abstain ? 'abstain' : 'accepted'}">${abstain ? '系统建议拒答' : '系统未触发拒答'}</span><span>${Number.isFinite(totalMs) ? `${Number(totalMs).toFixed(1)} ms` : '耗时不可用'}</span></div><code>request ${escapeHTML(data.request_id || '—')}</code>`;
  if (!evidences.length) {
    $('#search-results').innerHTML = '<div class="search-empty"><svg><use href="#i-search"/></svg><strong>本次没有返回证据</strong><span>可尝试使用文档中的专有名词，或检查公开集合是否已完成入库。</span></div>';
    return;
  }
  $('#search-results').innerHTML = evidences.map((evidence, index) => {
    const citation = evidence.citation || {};
    const path = [citation.source_uri, (citation.heading_path || []).join(' / ')].filter(Boolean).join(' · ');
    const offsets = Number.isInteger(citation.char_start) && Number.isInteger(citation.char_end)
      ? `[${citation.char_start}, ${citation.char_end})` : '字符区间不可用';
    const facts = (evidence.facts || []).map((fact) => `<span>${escapeHTML(fact.ref || '')} ${escapeHTML(fact.label || fact.attribute || '事实')}：${escapeHTML(fact.value || '—')} · ${escapeHTML(fact.status || '未标注')}</span>`).join('');
    const rerank = evidence.rerank_score == null ? '' : `<span>重排 ${formatSearchScore(evidence.rerank_score)}</span>`;
    const dense = evidence.dense_score == null ? '' : `<span>向量 ${formatSearchScore(evidence.dense_score)}</span>`;
    const sparse = evidence.sparse_score == null ? '' : `<span>全文 ${formatSearchScore(evidence.sparse_score)}</span>`;
    const context = evidence.context ? `<div class="search-context">${escapeHTML(evidence.context)}</div>` : '';
    return `<article class="search-result-card"><div class="search-result-head"><div class="search-result-title"><span class="search-rank">${String(index + 1).padStart(2,'0')}</span><strong>${escapeHTML((citation.heading_path || []).at(-1) || citation.source_uri || '证据块')}</strong></div><div class="search-score">RRF ${formatSearchScore(evidence.score)}<span>${escapeHTML(evidence.context_level || 'context')}</span></div></div><p class="search-result-text">${escapeHTML(evidence.text || '')}</p>${context}<div class="search-citation"><svg><use href="#i-pin"/></svg><span>${escapeHTML(path || '来源路径不可用')} · ${escapeHTML(offsets)}${citation.verified_at ? ` · 核验 ${escapeHTML(citation.verified_at)}` : ''}</span></div>${facts ? `<div class="search-facts">${facts}</div>` : ''}<div class="search-diagnostics">${dense}${sparse}${rerank}${Number.isFinite(evidence.sibling_hits) ? `<span>邻近命中 ${evidence.sibling_hits}</span>` : ''}</div></article>`;
  }).join('');
}

async function runLiveSearch(event) {
  event.preventDefault();
  const query = $('#search-query').value.trim();
  if (!query) {
    setSearchStatus('请输入检索问题。', 'error');
    $('#search-query').focus();
    return;
  }
  searchController?.abort();
  searchController = new AbortController();
  const activeController = searchController;
  const serial = ++searchSerial;
  const submit = $('#search-submit');
  submit.disabled = true;
  submit.querySelector('span').textContent = '检索中…';
  $('#search-summary').hidden = true;
  $('#search-results').replaceChildren();
  $('#search-results').innerHTML = '<div class="search-empty"><svg><use href="#i-search"/></svg><strong>正在查询 PostgreSQL 检索管线</strong><span>首次请求可能需要等待向量模型响应。</span></div>';
  setSearchStatus('正在调用真实 embedding 与 PostgreSQL 混合检索。', 'loading');
  try {
    const response = await fetch('/demo/api/search', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({query, top_k:Number($('#search-top-k').value)}),
      signal: activeController.signal,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || payload.error?.message || `检索失败 (${response.status})`);
    if (serial !== searchSerial) return;
    renderSearchResults(payload);
    setSearchStatus(`已完成真实检索：${(payload.evidences || []).length} 条证据 · 固定集合 travel-guide。`);
  } catch (error) {
    if (error.name === 'AbortError' || serial !== searchSerial) return;
    $('#search-summary').hidden = true;
    $('#search-results').innerHTML = '<div class="search-empty"><svg><use href="#i-search"/></svg><strong>后端未返回检索结果</strong><span>请检查 PostgreSQL、模型服务、travel-guide 索引和服务端 .env。</span></div>';
    setSearchStatus(error.message || '检索失败，请稍后重试。', 'error');
  } finally {
    if (serial === searchSerial) {
      submit.disabled = false;
      submit.querySelector('span').textContent = '检索证据';
    }
  }
}

function clearResult() {
  result = null;
  showSource();
  $('#download-json').disabled = true;
  $('#section-tree').replaceChildren();
  $('#chunks-list').innerHTML = '<div class="empty-state">解析后显示结构化子块</div>';
  $('#source-content').innerHTML = '<div class="empty-state">正在准备文档…</div>';
  $('#json-content').textContent = '';
  ['#stat-sections','#stat-chunks','#stat-verified','#stat-time','#section-count','#chunk-count'].forEach((id) => { $(id).textContent = '—'; });
  $('#selection-position').textContent = '选择右侧子块，查看原文位置';
  $('#source-encoding').textContent = 'UTF-8';
}

async function useSample(key) {
  const sample = samples[key];
  currentFile = new File([sample.content], sample.filename, {type:'text/markdown'});
  currentCollection = sample.collection;
  $$('.sample-chip').forEach((button) => button.classList.toggle('active', button.dataset.sample === key));
  updateFileHeader();
  await parseFile();
}

function updateFileHeader() {
  $('#filename').textContent = currentFile.name;
  $('#tree-title').textContent = currentFile.name.replace(/\.[^.]+$/, '');
  $('#file-format').textContent = currentFile.name.split('.').pop().toUpperCase().replace('MARKDOWN','MD');
  $('#file-size').textContent = currentFile.size < 1024 ? `${currentFile.size} B` : `${(currentFile.size / 1024).toFixed(1)} KB`;
}

async function uploadFile(file) {
  if (!file) return;
  if (!/\.(md|markdown|txt|docx)$/i.test(file.name)) { toast('请选择 Markdown、TXT 或 DOCX 文件'); return; }
  if (file.size > 2 * 1024 * 1024) { toast('文件过大，请选择 2 MB 以内的文档'); return; }
  if (!file.size) { toast('文件为空，请选择包含正文的文档'); return; }
  currentFile = file;
  currentCollection = 'demo-upload';
  $$('.sample-chip').forEach((button) => button.classList.remove('active'));
  updateFileHeader();
  await parseFile();
}

async function parseFile() {
  if (!currentFile) return;
  controller?.abort();
  controller = new AbortController();
  const activeController = controller;
  const serial = ++requestSerial;
  clearResult();
  setNotice('正在解析标题层级、结构片段与原文区间…', 'busy');
  $('#drop-zone').classList.add('loading');
  $('#drop-zone').setAttribute('aria-busy','true');
  $('#parse-button').disabled = true;
  $('#parse-button span').textContent = '解析中…';
  const form = new FormData();
  form.append('file', currentFile);
  form.append('collection', currentCollection);
  form.append('max_child_size', $('#chunk-size').value);
  const timeout = setTimeout(() => activeController.abort('timeout'), 30000);
  try {
    const response = await fetch('/demo/api/parse', {method:'POST', body:form, signal:activeController.signal});
    let data;
    try { data = await response.json(); }
    catch { throw new Error('解析接口未返回 JSON。请通过项目演示服务访问本页。'); }
    if (!response.ok) {
      const detail = data.error?.message || data.detail;
      throw new Error(typeof detail === 'string' ? detail : `解析失败（HTTP ${response.status}），请检查文档格式与参数。`);
    }
    if (serial !== requestSerial) return;
    result = data;
    renderResult();
  } catch (error) {
    if (serial !== requestSerial) return;
    const message = activeController.signal.aborted ? '解析超时，请缩小文档后重试。' : (error instanceof TypeError ? '无法连接解析服务。请运行 uv run uvicorn quarry.api.demo:app --port 8100，再通过 http://localhost:8100 访问。' : error.message);
    setNotice(message, 'error');
    $('#source-content').innerHTML = '<div class="empty-state">暂时无法解析文档<br>请检查上方提示后点击“重新解析”</div>';
  } finally {
    clearTimeout(timeout);
    if (serial === requestSerial) {
      $('#drop-zone').classList.remove('loading');
      $('#drop-zone').setAttribute('aria-busy','false');
      $('#parse-button').disabled = false;
      $('#parse-button span').textContent = '重新解析';
    }
  }
}

function renderResult() {
  const stats = result.stats;
  $('#section-count').textContent = stats.sections;
  $('#chunk-count').textContent = stats.chunks;
  $('#stat-sections').textContent = stats.sections;
  $('#stat-chunks').textContent = stats.chunks;
  $('#stat-verified').textContent = `${stats.verified_chunks} / ${stats.chunks}`;
  $('#stat-time').textContent = `${result.elapsed_ms.toFixed(1)} ms`;
  $('#source-encoding').textContent = result.source_kind === 'canonical' ? '规范化文本' : 'UTF-8';
  $('#download-json').disabled = false;
  $('#json-content').textContent = JSON.stringify(result, null, 2);
  const verified = stats.verified_chunks === stats.chunks;
  const notices = [`${result.parser_tier} 档解析完成`, `${stats.sections} 个小节 / ${stats.chunks} 个子块`, verified ? '全部原文区间校验通过' : '部分区间未通过校验'];
  if (stats.tables) notices.push(`${stats.tables} 个表格块完整保留`);
  if (stats.code_blocks) notices.push(`${stats.code_blocks} 个代码块完整保留`);
  if (result.warnings?.length) notices.push(...result.warnings);
  setNotice(notices.join(' · '), verified ? '' : 'error');

  $('#section-tree').innerHTML = result.sections.map((section, index) => `<button class="tree-item" data-section="${index}" style="padding-left:${Math.min(Math.max(section.heading_path.length - 1,0),3)*10+6}px" title="${escapeHTML(section.heading_path.join(' / ') || '正文')}"><span class="tree-hash">#</span><span>${escapeHTML(section.heading_path.at(-1) || '正文')}</span></button>`).join('');
  let number = 0;
  $('#chunks-list').innerHTML = result.sections.map((section, index) => section.children.map((chunk, childIndex) => {
    number++;
    const kind = {text:'文本',table:'表格',code:'代码'}[chunk.kind] || '文本';
    return `<button class="chunk-card" data-section="${index}" data-child="${childIndex}" title="${escapeHTML(section.heading_path.join(' / ') || '正文')}"><div class="chunk-card-head"><strong>${String(number).padStart(2,'0')}</strong><span class="kind-label">${kind}</span><span>${Array.from(chunk.content).length} 字符</span>${icon('pin','chunk-locate')}</div><p>${escapeHTML(chunk.content)}</p><div class="chunk-meta"><code>${escapeHTML(chunk.chunk_id.slice(0,12))}…</code><span>[${chunk.char_start}, ${chunk.char_end}) ${chunk.verified ? '✓' : '!'}</span></div></button>`;
  }).join('')).join('');
  if (result.sections[0]?.children[0]) selectChunk(0, 0, false);
  else renderSource();
}

// API offsets count Unicode code points. Array.from also handles emoji correctly.
function renderSource(start = -1, end = -1) {
  const lines = result.source_text.split('\n');
  let cursor = 0;
  let inCode = false;
  $('#source-content').innerHTML = lines.map((line, index) => {
    const characters = Array.from(line);
    const length = characters.length;
    const selected = start < cursor + length && end > cursor;
    const classes = ['source-line'];
    if (/^\s*```/.test(line)) inCode = !inCode;
    if (/^#{1,6}\s/.test(line) && !inCode) classes.push('heading');
    if (/^\s*\|.*\|\s*$/.test(line) && !inCode) classes.push('table-line');
    if (inCode || /^\s*```/.test(line)) classes.push('code-line');
    let text = escapeHTML(line) || ' ';
    if (selected) {
      classes.push('selected');
      const left = Math.max(0, start - cursor);
      const right = Math.min(length, end - cursor);
      text = escapeHTML(characters.slice(0,left).join('')) + '<mark>' + escapeHTML(characters.slice(left,right).join('')) + '</mark>' + escapeHTML(characters.slice(right).join(''));
    }
    cursor += length + 1;
    return `<div class="${classes.join(' ')}"><span class="line-number" aria-hidden="true">${index+1}</span><span class="line-text">${text}</span></div>`;
  }).join('');
}

function showSource() {
  $('#source-content').hidden = false;
  $('#json-content').hidden = true;
  $('#source-tab').classList.add('active');
  $('#json-tab').classList.remove('active');
  $('#source-tab').setAttribute('aria-selected','true');
  $('#json-tab').setAttribute('aria-selected','false');
}

function selectChunk(sectionIndex, childIndex, scroll = true) {
  if (!result) return;
  const section = result.sections[sectionIndex];
  const chunk = section.children[childIndex];
  if (!chunk) return;
  showSource();
  $$('.tree-item').forEach((button) => button.classList.toggle('active', Number(button.dataset.section) === sectionIndex));
  $$('.chunk-card').forEach((button) => {
    const active = Number(button.dataset.section) === sectionIndex && Number(button.dataset.child) === childIndex;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  renderSource(chunk.char_start, chunk.char_end);
  $('#selection-position').textContent = `[${chunk.char_start}, ${chunk.char_end}) · ${chunk.verified ? '与原文逐字一致' : '区间待检查'} · ${section.heading_path.join(' / ') || '正文'}`;
  if (scroll) {
    const firstSelected = $('#source-content .selected');
    if (firstSelected) $('#source-content').scrollTop = Math.max(0, firstSelected.offsetTop - $('#source-content').offsetTop - 65);
    const activeCard = $('.chunk-card.active');
    if (activeCard) $('#chunks-list').scrollTop = Math.max(0, activeCard.offsetTop - $('#chunks-list').offsetTop - 8);
  }
}

function highlightCode(code) {
  return code.split('\n').map((line) => {
    if (line.trimStart().startsWith('#')) return `<span class="syntax-comment">${escapeHTML(line)}</span>`;
    return escapeHTML(line).replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, '<span class="syntax-string">$1</span>');
  }).join('\n');
}

function renderMigration() {
  const scenario = scenarios[currentScenario];
  const python = $('#code-language').value === 'python';
  const privateGateway = $('#provider-select').value === 'private';
  $$('.scenario-card').forEach((button) => {
    const active = button.dataset.scenario === currentScenario;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('#flow-app').textContent = scenario.name;
  $('#scenario-query').textContent = scenario.query;
  $('#evidence-text').textContent = scenario.evidence;
  $('#evidence-source').textContent = `${scenario.source} · ${scenario.heading}`;
  integrationCode = python ? `# 将 sdk/quarry_client.py 复制到上游项目
import os
from quarry_client import QuarryClient, render_for_prompt

async with QuarryClient(
    "http://localhost:8100",
    api_key=os.environ["QUARRY_API_KEY"],
) as client:
    result = await client.search(
        "${scenario.collection}",
        "${scenario.query}",
        top_k=5,
    )

context = render_for_prompt(result)
# 将证据交给上游自己的模型与提示词` : `POST /v1/search HTTP/1.1
Host: localhost:8100
Authorization: Bearer <YOUR_QUARRY_API_KEY>
Content-Type: application/json

${JSON.stringify({collection:scenario.collection,query:scenario.query,top_k:5},null,2)}`;
  envCode = privateGateway ? `# Quarry 服务端配置 · 替换为实际网关
LLM_BASE_URL=https://models.example.com/v1
LLM_API_KEY=<YOUR_GATEWAY_KEY>
MODEL_EMBED=<YOUR_EMBED_MODEL>
EMBED_DIM=1024
EMBED_BACKEND=api` : `# Quarry 服务端配置 · 阿里云兼容接口
LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
LLM_API_KEY=<YOUR_MODEL_KEY>
MODEL_EMBED=text-embedding-v4
EMBED_DIM=1024
EMBED_BACKEND=api`;
  $('#code-filename').textContent = python ? 'app.py' : 'search.http';
  $('#integration-code').innerHTML = highlightCode(integrationCode);
  $('#env-code').textContent = envCode;
  $('#provider-note').textContent = '接入代码面向完整检索服务，需有效的集合与 API Key。当前索引固定为 1024 维；更换向量模型后需重新向量化并校准拒答阈值。重排需单独配置兼容的重排接口。';
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const input = document.createElement('textarea');
      input.value = text;
      input.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.append(input);
      input.select();
      const success = document.execCommand('copy');
      input.remove();
      if (!success) throw new Error('clipboard');
    }
    toast('已复制到剪贴板');
  } catch { toast('浏览器未允许复制，请选中文本手动复制'); }
}

function download(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$$('[data-view]').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view)));
$('.view-tabs').addEventListener('keydown', (event) => {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const views = ['parse', 'migrate', 'search'];
  const current = views.find((view) => !$(`#view-${view}`).hidden) || 'parse';
  const index = views.indexOf(current);
  const view = event.key === 'Home' ? views[0] : event.key === 'End' ? views.at(-1)
    : views[(index + (event.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length];
  switchView(view);
  $(`#tab-${view}`).focus();
});
window.addEventListener('hashchange', () => switchView(location.hash.slice(1), false));
$$('.sample-chip').forEach((button) => button.addEventListener('click', () => useSample(button.dataset.sample)));
$('#search-form').addEventListener('submit', runLiveSearch);
$$('.search-examples [data-query]').forEach((button) => button.addEventListener('click', () => {
  $('#search-query').value = button.dataset.query;
  $('#search-form').requestSubmit();
}));
$('#parse-button').addEventListener('click', parseFile);
$('#chunk-size').addEventListener('change', parseFile);
$('#upload-button').addEventListener('click', () => $('#file-input').click());
$('#file-input').addEventListener('change', (event) => { uploadFile(event.target.files[0]); event.target.value = ''; });
$('#section-tree').addEventListener('click', (event) => { const button = event.target.closest('[data-section]'); if (button) selectChunk(Number(button.dataset.section),0); });
$('#chunks-list').addEventListener('click', (event) => { const button = event.target.closest('.chunk-card'); if (button) selectChunk(Number(button.dataset.section),Number(button.dataset.child)); });
$('#source-tab').addEventListener('click', showSource);
$('#json-tab').addEventListener('click', () => {
  $('#source-content').hidden = true;
  $('#json-content').hidden = false;
  $('#source-tab').classList.remove('active');
  $('#json-tab').classList.add('active');
  $('#source-tab').setAttribute('aria-selected','false');
  $('#json-tab').setAttribute('aria-selected','true');
});
$('#download-json').addEventListener('click', () => { if (result) download(JSON.stringify(result,null,2), `${result.filename}.parsed.json`,'application/json;charset=utf-8'); });
let dragDepth = 0;
$('#drop-zone').addEventListener('dragenter', (event) => { event.preventDefault(); dragDepth++; $('#drop-zone').classList.add('drag-over'); });
$('#drop-zone').addEventListener('dragover', (event) => event.preventDefault());
$('#drop-zone').addEventListener('dragleave', () => { dragDepth--; if (dragDepth <= 0) { dragDepth = 0; $('#drop-zone').classList.remove('drag-over'); } });
$('#drop-zone').addEventListener('drop', (event) => { event.preventDefault(); dragDepth=0; $('#drop-zone').classList.remove('drag-over'); uploadFile(event.dataTransfer.files[0]); });
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => event.preventDefault());
$$('.scenario-card').forEach((button) => button.addEventListener('click', () => { currentScenario = button.dataset.scenario; renderMigration(); }));
$('#provider-select').addEventListener('change', renderMigration);
$('#code-language').addEventListener('change', renderMigration);
$('#copy-code').addEventListener('click', () => copyText(integrationCode));
$('#copy-env').addEventListener('click', () => copyText(envCode));
$('#download-kit').addEventListener('click', () => {
  download(JSON.stringify({
    project:'quarry-rag',scenario:scenarios[currentScenario].name,collection:scenarios[currentScenario].collection,
    files:{[$('#code-filename').textContent]:integrationCode,'quarry.env.example':envCode},
    instructions:[
      '示例面向完整服务 quarry.api.app:app，独立演示服务仅支持文档解析。',
      'Python SDK：将 sdk/quarry_client.py 复制到上游项目，安装 httpx，并在 async 函数内执行示例。',
      '为调用方创建独立 API Key，并设置 QUARRY_API_KEY。对应集合需要已建库、入库且获授权。',
      '环境变量配置用于 Quarry 服务端；替换示例网关、密钥、模型名后重启完整服务。',
      '切换嵌入模型需保持 1024 维并重新向量化，重新校准拒答阈值。重排走独立配置的兼容接口。',
      '本文件未包含或读取任何本机密钥。'
    ]
  }, null, 2), `quarry-${scenarios[currentScenario].collection}-starter.json`, 'application/json;charset=utf-8');
  toast('接入代码与环境配置已下载');
});
$('#parse-scenario').addEventListener('click', () => { switchView('parse'); useSample(currentScenario); });
$('#open-guide').addEventListener('click', () => $('#guide-dialog').showModal());
$('#close-guide').addEventListener('click', () => $('#guide-dialog').close());
$('#guide-start').addEventListener('click', () => $('#guide-dialog').close());
$('#guide-dialog').addEventListener('click', (event) => { if (event.target === $('#guide-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } });

switchView(location.hash.slice(1), false);
renderMigration();
useSample('travel');
