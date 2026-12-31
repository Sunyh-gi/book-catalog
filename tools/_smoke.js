/* ============================================================
 * 藏书阁 · 冒烟测试
 * ------------------------------------------------------------
 * 用法（PowerShell）：
 *   $env:NODE_PATH = "$env:USERPROFILE\.workbuddy\binaries\node\workspace\node_modules"
 *   & <node.exe> _smoke.js
 * 可用环境变量：EDGE_PATH（默认系统 Edge 路径）
 * 被测对象：file://.../index.html（与用户双击打开的方式一致）
 * ============================================================ */
const puppeteer = require('puppeteer-core');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');   /* 工具在 tools/，项目根在上一层 */
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
/* 冒烟主流程强制豆瓣离线（svc 指向不存在的端口），避免依赖真实云端；
   在线路径由场景 H 用 mock 服务单独验证 */
const PAGE_URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?svc=http://127.0.0.1:59999';
const MOCK_PORT = 9999;

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; const msg = name + (extra ? ' :: ' + extra : ''); fails.push(msg); console.log('  FAIL ' + msg); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 测试数据集：books.js 已清空（真实书库从零开始），冒烟用 localStorage 注入代替种子 */
const FIXTURE = {
  status: {},
  added: [
    { id: "b-1001", title: "百年孤独", author: "[哥伦比亚] 加西亚·马尔克斯", translator: "范晔",
      publisher: "南海出版公司", year: 2011, pubDate: "2011-06", pages: 360, binding: "精装",
      price: "59.00", purchasePrice: "25.00",
      isbn: "978-7-5442-5399-4", cat1: "社会科学", cat2: "文学", series: "理想国译丛", status: "owned",
      addedAt: "2026-09-21", doubanUrl: "https://book.douban.com/subject/6082808/", cover: "", outOfPrint: true },
    { id: "b-1002", title: "人类简史", subtitle: "从动物到上帝", author: "[以] 尤瓦尔·赫拉利", translator: "林俊宏",
      publisher: "中信出版社", year: 2014, pubDate: "2014-10", pages: 440, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "历史学", series: "新知文库", status: "owned",
      addedAt: "2026-09-20", doubanUrl: "", cover: "", rating: "9.4" },
    { id: "b-1003", title: "活着", author: "余华", translator: "",
      publisher: "作家出版社", year: 1993, pubDate: "1993-11", pages: 191, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "文学", series: "", status: "owned",
      addedAt: "2026-09-19", doubanUrl: "", cover: "" },
    { id: "b-1004", title: "万历十五年", author: "[美] 黄仁宇", translator: "",
      publisher: "生活·读书·新知三联书店", year: 1997, pubDate: "1997-05", pages: 320, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "历史学", series: "甲骨文丛书", status: "owned",
      addedAt: "2026-09-18", doubanUrl: "", cover: "" },
    { id: "b-1005", title: "挪威的森林", author: "[日] 村上春树", translator: "林少华",
      publisher: "上海译文出版社", year: 2007, pubDate: "2007-09", pages: 380, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "文学", series: "", status: "pending",
      addedAt: "2026-09-17", doubanUrl: "", cover: "" },
    { id: "b-1006", title: "三体", author: "刘慈欣", translator: "",
      publisher: "重庆出版社", year: 2008, pubDate: "2008-01", pages: 302, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "文学", series: "", status: "owned",
      addedAt: "2026-09-16", doubanUrl: "", cover: "" },
    { id: "b-1007", title: "乡土中国", author: "费孝通", translator: "",
      publisher: "北京大学出版社", year: 2012, pubDate: "2012-10", pages: 130, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "社会学", series: "汉译世界学术名著", status: "owned",
      addedAt: "2026-09-15", doubanUrl: "", cover: "" },
    { id: "b-1008", title: "美的历程", author: "李泽厚", translator: "",
      publisher: "生活·读书·新知三联书店", year: 2009, pubDate: "2009-01", pages: 320, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "艺术学", series: "", status: "pending",
      addedAt: "2026-09-14", doubanUrl: "", cover: "" },
    { id: "b-1009", title: "枪炮、病菌与钢铁", subtitle: "人类社会的命运", author: "[美] 贾雷德·戴蒙德", translator: "",
      publisher: "上海译文出版社", year: 2016, pubDate: "2016-07", pages: 520, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "历史学", series: "译文纪实", status: "pending",
      addedAt: "2026-09-13", doubanUrl: "", cover: "" },
    { id: "b-1010", title: "置身事内", subtitle: "中国政府与经济发展", author: "兰小欢", translator: "",
      publisher: "上海人民出版社", year: 2021, pubDate: "2021-08", pages: 320, binding: "平装",
      isbn: "", cat1: "社会科学", cat2: "经济学", series: "", status: "owned",
      addedAt: "2026-09-12", doubanUrl: "", cover: "" }
  ],
  g: { list: null, map: {} },
  cover: {},
  deleted: []
};
const nav = page => (kind, value) => page.evaluate((k, v) => {
  const btn = [...document.querySelectorAll('#nav .nav-item')]
    .find(b => b.dataset.kind === k && (b.dataset.value || '') === (v || ''));
  if (btn) btn.click();
}, kind, value);
/* 两级分类：先点一级展开（不切视图），再点二级筛选 */
async function pickCat(page, c1, c2) {
  await page.evaluate(n => {
    const item = [...document.querySelectorAll('#nav .nav-cat2')].find(x => x.dataset.cat1 === n);
    if (!item) {
      const t = document.querySelector('#nav [data-cat-toggle="' + n + '"]');
      if (t) t.click();
    }
  }, c1);
  await sleep(150);
  await nav(page)('category', c1 + '|' + c2);
  await sleep(150);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(PAGE_URL, { waitUntil: 'load' });
  await sleep(400);
  await page.evaluate(() => localStorage.removeItem('booklib.v1'));
  await page.evaluate(d => localStorage.setItem('booklib.v1', JSON.stringify(d)), FIXTURE);
  await page.reload({ waitUntil: 'load' });
  await sleep(400);
  const goto_ = nav(page);

  /* ---------- 场景 A：加载与初始状态 ---------- */
  ok('A1 页面标题含「藏书阁」', (await page.title()).includes('藏书阁'));
  const cards1 = await page.$$eval('.grid .card', els => els.length);
  ok('A2 初始卡片 = 10', cards1 === 10, 'got ' + cards1);
  const meta1 = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('A3 页头统计自洽', meta1 === '共 10 册 · 已购 7 册 · 未购 3 册', meta1);

  const navTexts = await page.$$eval('#nav .nav-item', els => els.map(e => e.textContent.trim()));
  ok('A4 侧栏含 全部/已购/未购', navTexts.some(t => t.indexOf('全部') === 0) &&
    navTexts.some(t => t.indexOf('已购') === 0) && navTexts.some(t => t.indexOf('未购') === 0));
  /* A5 侧栏分组：顺序固定为 总览 → 分类 → 丛书 → 作者，且丛书/作者按名称递增 */
  const navGroups = await page.$$eval('#nav .nav-group', els => els.map(g => ({
    label: (g.querySelector('.nav-label') || { textContent: '' }).textContent.trim(),
    items: Array.from(g.querySelectorAll('.nav-item .nav-text')).map(e => e.textContent.trim())
  })));
  ok('A5 侧栏分组顺序 = 总览/分类/丛书/作者',
    navGroups.map(g => g.label).join(',') === '总览,分类,丛书,作者',
    'got ' + navGroups.map(g => g.label).join(','));
  const asc = a => a.every((v, i) => i === 0 || a[i - 1].localeCompare(v, 'zh-Hans-CN') <= 0);
  const seriesItems = (navGroups.find(g => g.label === '丛书') || { items: [] }).items;
  const authorItems = (navGroups.find(g => g.label === '作者') || { items: [] }).items;
  ok('A5b 丛书 / 作者按名称递增', asc(seriesItems) && asc(authorItems),
    '丛书=' + seriesItems.join('/') + ' 作者=' + authorItems.join('/'));

  const dots = await page.$$eval('.grid .dot-owned', els => els.length);
  ok('A6 已购圆点 = 7', dots === 7, 'got ' + dots);
  const badgeLeft = await page.$$eval('.grid .badge', els => els.length);
  ok('A7 文字角标已移除（未购无标记）', badgeLeft === 0, 'got ' + badgeLeft);

  /* A8 书卡副标题与底部信息行（2026-12-18 晚定稿）：
     副标题独立一行、无竖线；底部左对齐 = 作者 → 豆瓣 logo+评分 → 状态圆点；无评分显示「␣␣-␣」 */
  const subInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.grid .card')].filter(c => c.querySelector('.c-sub'));
    const c = cards.find(x => x.dataset.id === 'b-1002');
    const u = [...document.querySelectorAll('.grid .card')].find(x => x.dataset.id === 'b-1001');
    if (!c || !u) return { n: cards.length, found: false };
    const sub = c.querySelector('.c-sub'), meta = c.querySelector('.c-meta'),
      auth = meta.querySelector('.c-author'), db = meta.querySelector('.c-douban'),
      logo = db.querySelector('.db-logo'), ratingEl = db.querySelector('.c-rating'),
      dot = meta.querySelector('.dot-owned');
    const cs = getComputedStyle(sub), cm = getComputedStyle(meta), ca = getComputedStyle(auth),
      cl = getComputedStyle(logo), csr = getComputedStyle(ratingEl), cdb = getComputedStyle(db);
    const uc = getComputedStyle(u.querySelector('.c-douban .c-rating'));
    const ur = u.querySelector('.c-douban .c-rating');
    /* 取 transform: translateY 的像素值（浏览器返回 matrix(a,b,c,d,tx,ty)） */
    const ty = el => {
      const t = getComputedStyle(el).transform;
      if (!t || t === 'none') return 0;
      const m = t.match(/matrix\(([^)]+)\)/);
      return m ? parseFloat(m[1].split(',')[5]) : null;
    };
    return {
      n: cards.length, found: true, text: sub.textContent.trim(), titleAttr: sub.getAttribute('title'),
      order: [...c.querySelector('.info').children].map(x => x.className).join(','),
      metaOrder: [...meta.children].map(x => x.className.split(' ')[0]).join(','),
      titleHasDot: !!c.querySelector('.c-title .dot-owned'),
      subSize: cs.fontSize, subColor: cs.color, subBorder: cs.borderLeftWidth,
      subPad: cs.paddingLeft, subGap: cs.marginTop,
      authSize: ca.fontSize, authColor: ca.color, metaGap: cm.marginTop, metaPad: cm.paddingTop,
      metaJustify: cm.justifyContent, metaAlign: cm.alignItems,
      logoFile: logo.getAttribute('src'), logoW: cl.width, logoH: cl.height,
      rating: ratingEl.textContent.trim(),
      authMr: ca.marginRight, doubanGap: cdb.columnGap, doubanMr: cdb.marginRight,
      authTy: ty(auth), ratingTy: ty(ratingEl), logoTy: ty(logo), dotTy: ty(dot),
      unratedCls: u.querySelector('.c-douban').classList.contains('unrated'),
      unratedText: ur.textContent, unratedTy: ty(ur),
      dotInMeta: !!(dot && meta.contains(dot)),
    };
  });
  ok('A8 卡片副标题=独立一行（仅 3 本有副标题，书名→副标题→底部信息行）',
    subInfo.found && subInfo.n === 3 && subInfo.text === '从动物到上帝' &&
    subInfo.titleAttr === '从动物到上帝' &&
    subInfo.order === 'c-title,c-sub,c-meta', JSON.stringify(subInfo));
  ok('A8b 副标题与底部信息行样式区分（12px 深灰无竖线；底部 10px 左对齐，作者→豆瓣→圆点；文字不位移，logo/圆点下移 0.5px 对文字墨迹中心）',
    subInfo.subSize === '12px' && subInfo.subColor === 'rgb(90, 90, 90)' &&
    subInfo.subBorder === '0px' && subInfo.subPad === '0px' &&
    subInfo.authSize === '10px' && subInfo.authColor === 'rgb(147, 147, 147)' &&
    (subInfo.metaJustify === 'flex-start' || subInfo.metaJustify === 'flow-start') &&
    subInfo.metaAlign === 'center' &&
    subInfo.metaGap === '6px' && subInfo.metaPad === '0px' &&
    subInfo.metaOrder === 'c-author,c-douban,dot-owned' &&
    subInfo.titleHasDot === false && subInfo.dotInMeta === true &&
    subInfo.logoFile === 'assets/douban-logo.png' && subInfo.logoW === '10px' && subInfo.logoH === '10px' &&
    subInfo.rating === '9.4' &&
    subInfo.authMr === '6px' && subInfo.doubanGap === '4px' && subInfo.doubanMr === '6px' &&
    Math.abs(subInfo.authTy) < 0.01 && Math.abs(subInfo.ratingTy) < 0.01 &&
    Math.abs(subInfo.logoTy - 0.5) < 0.01 && Math.abs(subInfo.dotTy - 0.5) < 0.01,
    JSON.stringify(subInfo));
  ok('A8c 无评分显示「  -  」（前两空格+短横线+后一空格）且横线视觉校准 -1px',
    subInfo.unratedCls && subInfo.unratedText === '\u00A0\u00A0-\u00A0' &&
    Math.abs(subInfo.unratedTy - (-1)) < 0.01,
    JSON.stringify({ cls: subInfo.unratedCls, txt: subInfo.unratedText, ty: subInfo.unratedTy }));
  /* A8d 底部信息行跟随各自标题/副标题（间距 6px），不贴卡片底、不被拉齐到同一高度（2026-12-18 深夜用户定） */
  const flowAlign = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.grid .card')];
    const details = cards.map(c => {
      const info = c.querySelector('.info');
      const last = c.querySelector('.c-sub') || c.querySelector('.c-title');
      const meta = c.querySelector('.c-meta');
      const gap = meta.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
      return { title: c.querySelector('.c-title').textContent, hasSub: !!c.querySelector('.c-sub'),
        gap: +gap.toFixed(2), infoDisplay: getComputedStyle(info).display };
    });
    return { bad: details.filter(d => Math.abs(d.gap - 6) > 0.6 || d.infoDisplay === 'flex').length, details };
  });
  ok('A8d 底部信息行紧跟各自标题/副标题 6px（.info 不撑满、不贴底对齐）',
    flowAlign.bad === 0, JSON.stringify(flowAlign.details.filter(d => Math.abs(d.gap - 6) > 0.6 || d.infoDisplay === 'flex')));

  /* A8e 绝版标签（2026-12-22 方案 B 定稿）：仅带 outOfPrint 的书显示；
     浅橙底橙字、8px/350 细体、高 14px、圆角 12px、左距 6px，紧跟书名且垂直中心对齐 */
  const oopInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.grid .card')];
    const tagged = cards.filter(c => c.querySelector('.c-title .oop'));
    const c = cards.find(x => x.dataset.id === 'b-1001');
    const other = cards.find(x => x.dataset.id === 'b-1002');
    if (!c) return { found: false };
    const badge = c.querySelector('.c-title .oop');
    if (!badge) return { found: false, n: tagged.length };
    const titleEl = c.querySelector('.c-title');
    const textNode = Array.from(titleEl.childNodes).find(n => n.nodeType === Node.TEXT_NODE);
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const rr = range.getBoundingClientRect(), br = badge.getBoundingClientRect(),
      tr = titleEl.getBoundingClientRect(), cs = getComputedStyle(badge);
    return {
      found: true, n: tagged.length, text: badge.textContent, title: textNode.textContent,
      inTitle: badge.parentElement === titleEl,
      size: cs.fontSize, weight: cs.fontWeight, color: cs.color, bg: cs.backgroundColor,
      border: cs.borderTopWidth + ' ' + cs.borderTopColor, radius: cs.borderTopLeftRadius,
      height: cs.height, marginLeft: cs.marginLeft, valign: cs.verticalAlign,
      gap: +(br.left - rr.right).toFixed(2),
      centerDy: +((br.top + br.height / 2) - (rr.top + rr.height / 2)).toFixed(2),
      insideLine: br.top >= tr.top - 0.5 && br.bottom <= tr.bottom + 0.5,
      otherHas: !!(other && other.querySelector('.oop'))
    };
  });
  ok('A8e 绝版标签仅带标记的书显示；方案 B 样式正确、紧跟书名 6px 且与书名中心对齐',
    oopInfo.found && oopInfo.n === 1 && oopInfo.text === '绝版' && oopInfo.title === '百年孤独' &&
    oopInfo.inTitle && !oopInfo.otherHas &&
    oopInfo.size === '8px' && (oopInfo.weight === '350' || oopInfo.weight === '300') &&
    oopInfo.color === 'rgb(217, 115, 31)' && oopInfo.bg === 'rgb(255, 243, 232)' &&
    oopInfo.border === '1px rgb(245, 199, 155)' && oopInfo.radius === '12px' &&
    oopInfo.height === '14px' && oopInfo.marginLeft === '6px' && oopInfo.valign === '2.25px' &&
    Math.abs(oopInfo.gap - 6) <= 0.75 && Math.abs(oopInfo.centerDy) <= 1.5 && oopInfo.insideLine,
    JSON.stringify(oopInfo));

  const firstTitle = await page.$eval('.grid .card .c-title', n => n.textContent.trim());
  const expectFirst = await page.evaluate(() => {
    const pk = b => b.pubDate ? String(b.pubDate) : (b.year ? b.year + '-00' : '0000-00');
    const d = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const bs = (d.added || []).slice().sort((x, y) => pk(y).localeCompare(pk(x)));
    return bs.length ? bs[0].title : '';
  });
  ok('N1 默认排序按出版日期从新到旧', firstTitle === expectFirst, firstTitle + ' vs ' + expectFirst);

  /* ---------- 场景 B：过滤 / 搜索 / 排序 ---------- */
  await goto_('status', 'pending'); await sleep(150);
  ok('B1 未购视图标题', (await page.$eval('#pageTitle', n => n.textContent.trim())) === '未购');
  ok('B2 未购卡片 = 3', (await page.$$eval('.grid .card', els => els.length)) === 3);

  await pickCat(page, '社会科学', '文学');
  ok('B3 分类「社会科学 / 文学」= 4', (await page.$$eval('.grid .card', els => els.length)) === 4);
  await pickCat(page, '社会科学', '历史学');
  ok('B3b 切二级「历史学」= 3（不需再点一级）', (await page.$$eval('.grid .card', els => els.length)) === 3);

  await goto_('series', '理想国译丛'); await sleep(150);
  ok('B4 丛书「理想国译丛」= 1', (await page.$$eval('.grid .card', els => els.length)) === 1);

  await goto_('all', ''); await sleep(150);
  await page.type('#searchInput', '百年孤独', { delay: 10 }); await sleep(250);
  ok('B5 搜索「百年孤独」命中 1', (await page.$$eval('.grid .card', els => els.length)) === 1);
  const metaSearch = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('B6 搜索态页头只显数量', metaSearch === '共 1 册', metaSearch);
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(150);

  /* ---------- 场景 C：标记状态弹层 ---------- */
  await page.click('.grid .card .info'); await sleep(250);
  ok('C1 点卡片信息区打开弹层', await page.$eval('#statusOverlay', n => !n.hidden));
  const sel1 = await page.$$eval('#statusOverlay .status-opt.selected', els => els.map(e => e.dataset.status));
  ok('C2 默认选中当前状态（已购）', sel1.length === 1 && sel1[0] === 'owned', JSON.stringify(sel1));
  await page.click('#statusOverlay .status-opt[data-status="pending"]'); await sleep(250);
  ok('C3 选后自动关闭', await page.$eval('#statusOverlay', n => n.hidden));
  const ownedNow = await page.$$eval('.grid .dot-owned', els => els.length);
  ok('C4 切换后已购圆点 = 6', ownedNow === 6, 'got ' + ownedNow);
  await page.click('.grid .card .info'); await sleep(200);
  const sel2 = await page.$$eval('#statusOverlay .status-opt.selected', els => els.map(e => e.dataset.status));
  ok('C5 重开弹层选中态已更新（未购）', sel2.length === 1 && sel2[0] === 'pending', JSON.stringify(sel2));
  await page.click('#statusOverlay .status-opt[data-status="owned"]'); await sleep(250);

  await page.click('.grid .card .info'); await sleep(200);
  await page.keyboard.press('Escape'); await sleep(200);
  ok('C6 Esc 关闭弹层', await page.$eval('#statusOverlay', n => n.hidden));

  /* ---------- 场景 C7-C11：第三状态「借阅」（卡片橙点 / 侧栏空心方块） ---------- */
  await page.click('.grid .card .info'); await sleep(220);
  const stOpts = await page.$$eval('#statusOverlay .status-opt', els => els.map(e => e.dataset.status));
  ok('C7 状态弹层含四项（owned/pending/borrowed/digital）', stOpts.join(',') === 'owned,pending,borrowed,digital', stOpts.join(','));
  const dotBg = await page.$$eval('#statusOverlay .status-opt',
    els => els.map(e => getComputedStyle(e.querySelector('.dot')).backgroundColor));
  ok('C8 借阅选项圆点为橙色', dotBg[2] === 'rgb(242, 153, 74)', dotBg.join(' | '));
  ok('C7b 电子选项圆点为蓝色', dotBg[3] === 'rgb(74, 144, 226)', dotBg.join(' | '));
  await page.click('#statusOverlay .status-opt[data-status="borrowed"]'); await sleep(300);
  const borDots = await page.$$eval('.grid .dot-borrowed', els => els.length);
  ok('C9 卡片出现橙色借阅点', borDots === 1, 'got ' + borDots);
  const metaB = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('C10 页头统计含「借阅 1 册」', metaB.indexOf('· 借阅 1 册') > -1, metaB);
  const navB = await page.evaluate(() => {
    const it = [...document.querySelectorAll('#nav .nav-item')].find(b => b.dataset.value === 'borrowed');
    if (!it) return null;
    const rect = it.querySelector('.nav-icon rect');
    return {
      count: it.querySelector('.nav-count').textContent,
      hollow: !!rect && getComputedStyle(rect).fill === 'none' && !rect.getAttribute('rx'),
    };
  });
  ok('C11 侧栏「借阅」= 空心方块 + 计数 1',
    !!navB && navB.count === '1' && navB.hollow, JSON.stringify(navB));
  await goto_('status', 'borrowed'); await sleep(250);
  ok('C11b 借阅筛选结果 = 1 册',
    (await page.$$eval('.grid .card', els => els.length)) === 1);
  ok('C11c 视图标题 = 借阅',
    (await page.$eval('#pageTitle', n => n.textContent.trim())) === '借阅');
  /* 还原：改回已购并回到全部视图，供后续场景沿用 10 册/已购 7 的前提 */
  await page.click('.grid .card .info'); await sleep(220);
  await page.click('#statusOverlay .status-opt[data-status="owned"]'); await sleep(300);
  await goto_('all', ''); await sleep(200);
  ok('C11d 还原后统计不含借阅（未购仍 3 册）',
    (await page.$eval('#pageMeta', n => n.textContent.trim())) === '共 10 册 · 已购 7 册 · 未购 3 册',
    await page.$eval('#pageMeta', n => n.textContent.trim()));

  /* ---------- 场景 C12-C15：第四状态「电子」（卡片蓝点 / 侧栏灰色虚线方框） ---------- */
  await page.click('.grid .card .info'); await sleep(220);
  await page.click('#statusOverlay .status-opt[data-status="digital"]'); await sleep(300);
  const digDots = await page.$$eval('.grid .dot-digital', els => els.length);
  ok('C12 卡片出现蓝色电子点', digDots === 1, 'got ' + digDots);
  const digColor = await page.$eval('.grid .dot-digital', n => getComputedStyle(n).backgroundColor);
  ok('C12b 电子点色值 #4A90E2', digColor === 'rgb(74, 144, 226)', digColor);
  const metaD = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('C13 页头统计含「电子 1 册」（已购 6 / 未购 3）',
    metaD === '共 10 册 · 已购 6 册 · 未购 3 册 · 电子 1 册', metaD);
  const navD = await page.evaluate(() => {
    const it = [...document.querySelectorAll('#nav .nav-item')].find(b => b.dataset.value === 'digital');
    if (!it) return null;
    const rect = it.querySelector('.nav-icon rect');
    return {
      count: it.querySelector('.nav-count').textContent,
      dashed: !!rect && getComputedStyle(rect).fill === 'none' && !!rect.getAttribute('stroke-dasharray'),
    };
  });
  ok('C14 侧栏「电子」= 灰色虚线方框 + 计数 1',
    !!navD && navD.count === '1' && navD.dashed, JSON.stringify(navD));
  await goto_('status', 'digital'); await sleep(250);
  ok('C14b 电子筛选结果 = 1 册',
    (await page.$$eval('.grid .card', els => els.length)) === 1);
  ok('C14c 视图标题 = 电子',
    (await page.$eval('#pageTitle', n => n.textContent.trim())) === '电子');
  /* 还原：改回已购，供后续场景沿用 10 册/已购 7 的前提 */
  await page.click('.grid .card .info'); await sleep(220);
  await page.click('#statusOverlay .status-opt[data-status="owned"]'); await sleep(300);
  await goto_('all', ''); await sleep(200);
  ok('C15 还原后统计回到 10/7/3',
    (await page.$eval('#pageMeta', n => n.textContent.trim())) === '共 10 册 · 已购 7 册 · 未购 3 册',
    await page.$eval('#pageMeta', n => n.textContent.trim()));

  /* ---------- 场景 D：添加图书 ---------- */
  await page.click('#btnAdd'); await sleep(250);
  ok('D1 添加弹层打开', await page.$eval('#addOverlay', n => !n.hidden));
  const addCat0 = await page.evaluate(() => ({
    v1: document.getElementById('mCat1').value,
    v2: document.getElementById('mCat2').value,
    text: document.querySelector('#mCatBtn .d-combo-text').textContent.trim(),
    ph: document.querySelector('#mCatBtn .d-combo-text').classList.contains('is-placeholder'),
    mTitlePh: document.getElementById('mTitle').getAttribute('placeholder'),
    mSubPh: document.getElementById('mSubtitle').getAttribute('placeholder'),
    mPubPh: document.getElementById('mPublisher').getAttribute('placeholder'),
    mYearPh: document.getElementById('mYear').getAttribute('placeholder'),
    mPricePh: document.getElementById('mPrice').getAttribute('placeholder'),
    mPurchasePh: document.getElementById('mPurchasePrice').getAttribute('placeholder'),
    mBinding: document.getElementById('mBinding').value,
    mBindingText: document.querySelector('#mBindingBtn .d-combo-text').textContent.trim(),
    mBindingPh: document.querySelector('#mBindingBtn .d-combo-text').classList.contains('is-placeholder'),
    mBindingOpts: [...document.querySelectorAll('#mBindingPop .opt-item')].map(o => o.textContent.trim()).join(','),
    mOop: document.getElementById('mOop').value,
    mOopText: document.querySelector('#mOopBtn .d-combo-text').textContent.trim(),
    mOopPh: document.querySelector('#mOopBtn .d-combo-text').classList.contains('is-placeholder'),
    mOopColor: getComputedStyle(document.querySelector('#mOopBtn .d-combo-text')).color,
    mTitleColor: getComputedStyle(document.getElementById('mTitle')).color,
    mOopOpts: [...document.querySelectorAll('#mOopPop .opt-item')].map(o => o.textContent.trim()).join(','),
    mOopTag: document.getElementById('mOop').tagName,
    mOopBtnTag: document.getElementById('mOopBtn').tagName,
    labels: [...document.querySelectorAll('#addOverlay .form-grid > .m-row > .m-label')].map(x => x.textContent.trim()).join(','),
    priceBoxes: document.querySelectorAll('#addOverlay .form-grid .price-box').length,
    priceYen: [...document.querySelectorAll('#addOverlay .form-grid .price-yen')].map(x => x.textContent.trim()).join(','),
    gridCols: getComputedStyle(document.querySelector('#addOverlay .form-grid')).gridTemplateColumns,
    c1w: document.getElementById('mTitle').getBoundingClientRect().width,
    c2w: document.getElementById('mSubtitle').getBoundingClientRect().width,
    gridL: document.querySelector('#addOverlay .form-grid').getBoundingClientRect().left,
    gridW: document.querySelector('#addOverlay .form-grid').getBoundingClientRect().width,
    pairs: [['mTitle','mSubtitle'], ['mAuthor','mTranslator'], ['mPublisher','mYear'],
      ['mIsbn','mPages'], ['mSeries','mBindingWrap'], ['mCatWrap','mOopWrap'],
      ['mPrice','mPurchasePrice']].map(([a, b]) => {
        const ra = document.getElementById(a).closest('.m-row').getBoundingClientRect();
        const rb = document.getElementById(b).closest('.m-row').getBoundingClientRect();
        return { a: a, b: b, topDiff: Math.abs(ra.top - rb.top), gap: rb.left - ra.right,
          aR: ra.right, bL: rb.left, bR: rb.right };
      }),
  }));
  ok('D1b 导入图书分类默认为空，占位显示「选择分类」（与其他输入框 placeholder 同款浅灰）',
    addCat0.v1 === '' && addCat0.v2 === '' && addCat0.text === '选择分类' && addCat0.ph,
    JSON.stringify(addCat0));
  ok('D1b2 标题/副标题/出版社/出版年月输入框占位正确',
    addCat0.mTitlePh === '必填' && addCat0.mSubPh === '可留空' &&
    addCat0.mPubPh === '可留空' && addCat0.mYearPh === '如 2021-01',
    JSON.stringify(addCat0));
  ok('D1b2b 手动录入含定价/购买价两个 ￥ 输入框',
    addCat0.priceBoxes === 2 && addCat0.priceYen === '￥,￥' &&
    addCat0.mPricePh === '可留空' && addCat0.mPurchasePh === '可留空',
    JSON.stringify(addCat0));
  ok('D1b2c 手动录入含「绝版」圆角选择器（隐藏值 0、显示否、选项 否/是，非占位正常文字色）',
    addCat0.mOop === '0' && addCat0.mOopText === '否' && addCat0.mOopOpts === '否,是' &&
    addCat0.mOopTag === 'INPUT' && addCat0.mOopBtnTag === 'BUTTON' && !addCat0.mOopPh &&
    addCat0.mOopColor === addCat0.mTitleColor &&
    addCat0.labels.indexOf('绝版') > -1, JSON.stringify(addCat0));
  ok('D1b2d 手动录入含「装帧」选择器（默认占位、选项 平装/精装）',
    addCat0.mBinding === '' && addCat0.mBindingText === '选择装帧' && addCat0.mBindingPh &&
    addCat0.mBindingOpts === '平装,精装', JSON.stringify(addCat0));
  ok('D1b2e 手动录入字段标签与顺序（书名/副标题、作者/译者、出版社/出版年月、ISBN/页数、丛书/装帧、分类/绝版、定价/购买价）',
    addCat0.labels === '书名,副标题,作者,译者,出版社,出版年月,ISBN,页数,丛书,装帧,分类,绝版,定价,购买价',
    addCat0.labels);
  await page.click('#mOopBtn'); await sleep(150);
  const optPop0 = await page.evaluate(() => {
    const pop = document.getElementById('mOopPop'), btn = document.getElementById('mOopBtn');
    const item = pop.querySelector('.opt-item');
    return { open: !pop.hidden, popR: getComputedStyle(pop).borderRadius,
      btnR: getComputedStyle(btn).borderRadius, itemR: getComputedStyle(item).borderRadius,
      items: [...pop.querySelectorAll('.opt-item')].map(x => x.textContent.trim()).join(',') };
  });
  ok('D1b2f 绝版选择器弹出层为圆角卡片（触发块/浮层/选项均 12px 圆角，不再是直角系统下拉）',
    optPop0.open && optPop0.popR === '12px' && optPop0.btnR === '12px' && optPop0.itemR === '12px' &&
    optPop0.items === '否,是', JSON.stringify(optPop0));
  await page.click('#mOopPop .opt-item[data-opt-value="0"]'); await sleep(120);
  await page.click('#mBindingBtn'); await sleep(150);
  const bindPop0 = await page.evaluate(() => {
    const pop = document.getElementById('mBindingPop'), btn = document.getElementById('mBindingBtn');
    const item = pop.querySelector('.opt-item');
    return { open: !pop.hidden, popR: getComputedStyle(pop).borderRadius,
      btnR: getComputedStyle(btn).borderRadius, itemR: getComputedStyle(item).borderRadius,
      items: [...pop.querySelectorAll('.opt-item')].map(x => x.textContent.trim()).join(',') };
  });
  ok('D1b2g 装帧选择器弹出层同样为圆角卡片（选项 平装/精装）',
    bindPop0.open && bindPop0.popR === '12px' && bindPop0.btnR === '12px' && bindPop0.itemR === '12px' &&
    bindPop0.items === '平装,精装', JSON.stringify(bindPop0));
  await page.keyboard.press('Escape'); await sleep(150);
  const cols0 = (addCat0.gridCols || '').split(' ').map(parseFloat);
  ok('D1b3 手动录入表单两列等宽（1fr 1fr）',
    cols0.length === 2 && Math.abs(cols0[0] - cols0[1]) < 0.5 && Math.abs(addCat0.c1w - addCat0.c2w) < 0.5,
    JSON.stringify({ cols: addCat0.gridCols, c1: addCat0.c1w, c2: addCat0.c2w }));
  const addColW = (addCat0.gridW - 10) / 2;
  ok('D1b4 手动录入两列逐行成对：左列书名/作者/出版社/ISBN/丛书/分类/定价，右列副标题/译者/出版年月/页数/装帧/绝版/购买价且同行对齐',
    addCat0.pairs.length === 7 &&
    addCat0.pairs.every(p => p.topDiff < 0.6 && p.gap > 5 && p.gap < 15) &&
    Math.abs(addCat0.pairs[0].aR - (addCat0.gridL + addColW)) < 0.6 &&
    Math.abs(addCat0.pairs[0].bL - (addCat0.gridL + addColW + 10)) < 0.6 &&
    Math.abs(addCat0.pairs[6].bR - (addCat0.gridL + addCat0.gridW)) < 0.6 &&
    addColW > 200,
    JSON.stringify({ gridL: addCat0.gridL, gridW: addCat0.gridW, colW: addColW, pairs: addCat0.pairs }));
  await page.click('#mCatBtn'); await sleep(250);
  const addPop0 = await page.evaluate(() => {
    const pop = document.getElementById('mCatPop');
    const c2 = pop.querySelector('.cat-col2');
    const l1 = [...pop.querySelectorAll('.cat1-opt')].map(x => x.dataset.cat1);
    return { open: !pop.hidden, l1, l2Count: c2.querySelectorAll('.cat2-opt').length, l2Hidden: c2.hidden };
  });
  ok('D1c 点开选择器默认只列一级分类（3 类），二级列隐藏',
    addPop0.open && addPop0.l1.join(',') === '自然科学,社会科学,形式科学' &&
    addPop0.l2Hidden && addPop0.l2Count === 0, JSON.stringify(addPop0));
  await page.hover('#mCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(250);
  const addPop1 = await page.evaluate(() => {
    const c2 = document.querySelector('#mCatPop .cat-col2');
    return { hidden: c2.hidden, opts: [...c2.querySelectorAll('.cat2-opt')].map(x => x.dataset.cat2) };
  });
  ok('D1d 悬停一级分类后显示对应二级门类（社会科学 15 个，含 文学 与 文学（非虚构））',
    !addPop1.hidden && addPop1.opts.length === 15 && addPop1.opts.indexOf('文学') > -1 &&
    addPop1.opts.indexOf('文学（非虚构）') > -1 &&
    addPop1.opts.indexOf('文学（非虚构）') === addPop1.opts.indexOf('文学') + 1, JSON.stringify(addPop1));
  await page.keyboard.press('Escape'); await sleep(200);
  ok('D1e Esc 只收起分类浮层，添加弹层仍在',
    (await page.$eval('#mCatPop', n => n.hidden)) && (await page.$eval('#addOverlay', n => !n.hidden)));
  await page.type('#addTitle', '测试新书', { delay: 5 });
  await page.click('#btnSearchDouban'); await sleep(250);
  const headTxt = await page.$eval('#addResultHead', n => n.textContent.trim());
  ok('D2 本地查重 0 命中', /本地书库 · (匹配到 )?0 个版本/.test(headTxt), headTxt);
  await page.type('#mTitle', '测试新书', { delay: 5 });
  await page.type('#mSubtitle', '副标题测试', { delay: 5 });
  await page.type('#mAuthor', '测试作者', { delay: 5 });
  await page.type('#mTranslator', '测试译者', { delay: 5 });
  await page.type('#mPublisher', '测试出版社', { delay: 5 });
  await page.type('#mYear', '2020-05', { delay: 5 });
  await page.type('#mIsbn', '978-7-5442-5399-4', { delay: 5 });
  await page.type('#mPages', '321', { delay: 5 });
  await page.click('#mBindingBtn'); await sleep(120);
  await page.click('#mBindingPop .opt-item[data-opt-value="精装"]'); await sleep(120);
  await page.type('#mPrice', '68.5', { delay: 5 });
  await page.type('#mPurchasePrice', '32', { delay: 5 });
  await page.click('#mOopBtn'); await sleep(120);
  await page.click('#mOopPop .opt-item[data-opt-value="1"]'); await sleep(120);
  await page.click('#btnManualAdd'); await sleep(300);
  const newBookYM = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.title === '测试新书');
    const card = b ? [...document.querySelectorAll('.grid .card')].find(c => c.dataset.id === b.id) : null;
    return b ? { year: b.year, pubDate: b.pubDate, subtitle: b.subtitle, publisher: b.publisher,
      translator: b.translator, pages: b.pages, binding: b.binding,
      isbn: b.isbn, price: b.price, purchasePrice: b.purchasePrice, oop: b.outOfPrint,
      hasTag: !!(card && card.querySelector('.oop')), tagText: card && card.querySelector('.oop') ? card.querySelector('.oop').textContent : '' } : null;
  });
  ok('D2b 手动录入出版年月 2020-05 → 拆分写入 year=2020 / pubDate=2020-05',
    !!newBookYM && newBookYM.year === 2020 && newBookYM.pubDate === '2020-05', JSON.stringify(newBookYM));
  ok('D2c 手动录入副标题与出版社写入书籍字段',
    !!newBookYM && newBookYM.subtitle === '副标题测试' && newBookYM.publisher === '测试出版社',
    JSON.stringify(newBookYM));
  ok('D2c2 手动录入译者/页数/装帧写入书籍字段',
    !!newBookYM && newBookYM.translator === '测试译者' && newBookYM.pages === 321 && newBookYM.binding === '精装',
    JSON.stringify(newBookYM));
  ok('D2d 手动录入 ISBN 带连字符自动清洗为纯数字',
    !!newBookYM && newBookYM.isbn === '9787544253994', JSON.stringify(newBookYM));
  ok('D2e 手动录入定价/购买价保存并归一为两位小数',
    !!newBookYM && newBookYM.price === '68.50' && newBookYM.purchasePrice === '32.00', JSON.stringify(newBookYM));
  ok('D2f 手动录入选「是」→ outOfPrint:true 并显示绝版标签',
    !!newBookYM && newBookYM.oop === true && newBookYM.hasTag && newBookYM.tagText === '绝版',
    JSON.stringify(newBookYM));
  ok('D3 录入后跳到全部视图', (await page.$eval('#pageTitle', n => n.textContent.trim())) === '全部藏书');
  ok('D4 新书出现在网格（全部 11 册）', (await page.$$eval('.grid .card', els => els.length)) === 11);
  await goto_('all', ''); await sleep(200);
  const metaAll = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('D5 总数 = 11', metaAll.indexOf('共 11 册') === 0, metaAll);

  /* ---------- 场景 G：图书详情（点封面） ---------- */
  await page.type('#searchInput', '百年孤独', { delay: 5 }); await sleep(250);
  await page.click('.grid .card .cover'); await sleep(300);
  ok('G1 点封面打开详情', await page.$eval('#detailOverlay', n => !n.hidden));
  const dtext = await page.$eval('#detailPanel', n => n.textContent);
  ok('G2 详情含 出版年月/出版社/页数/装帧', dtext.indexOf('南海出版公司') > -1 &&
    dtext.indexOf('出版年月') > -1 && dtext.indexOf('2011-06') > -1 &&
    dtext.indexOf('360') > -1 && dtext.indexOf('精装') > -1);
  ok('G2b 详情显示定价与购买价（带 ￥ 前缀）',
    dtext.indexOf('定价') > -1 && dtext.indexOf('￥59.00') > -1 &&
    dtext.indexOf('购买价') > -1 && dtext.indexOf('￥25.00') > -1);
  ok('K1 详情含丛书字段', dtext.indexOf('丛书') > -1 && dtext.indexOf('理想国译丛') > -1);
  ok('G3 评分块与按钮已移除', dtext.indexOf('豆瓣评分') === -1 && dtext.indexOf('访问豆瓣') === -1);
  const dLinks = await page.evaluate(() => {
    const btn = id => {
      const el = document.getElementById(id);
      return el ? { tag: el.tagName, href: el.getAttribute('href'), target: el.getAttribute('target'),
        cls: el.className, logo: (el.querySelector('img') || {}).getAttribute ? el.querySelector('img').getAttribute('src') : '' } : null;
    };
    const cover = document.querySelector('#detailPanel .d-cover');
    const logos = [...document.querySelectorAll('#detailPanel .d-buy-logo')].map(el => {
      const r = el.getBoundingClientRect();
      return Math.round(r.width) + 'x' + Math.round(r.height);
    });
    return { coverTag: cover ? cover.tagName : '', coverHref: cover ? cover.getAttribute('href') : null,
      logos: logos.join(','), d: btn('dDoubanLink'), z: btn('dDzyBuy'), k: btn('dKongfzBuy') };
  });
  ok('G4 详情封面不再跳豆瓣，改为“去豆瓣查看”按钮；多抓鱼/孔网按 ISBN 生成购买链接，三个 logo 均 14×14',
    dLinks.coverTag === 'DIV' && !dLinks.coverHref && dLinks.logos === '14x14,14x14,14x14' &&
    dLinks.d && dLinks.d.tag === 'A' && dLinks.d.href === 'https://book.douban.com/subject/6082808/' &&
    dLinks.d.target === '_blank' && dLinks.d.logo === 'assets/douban-round-logo.png' &&
    dLinks.z && dLinks.z.href === 'https://www.duozhuayu.com/search/book/9787544253994' &&
    dLinks.z.logo === 'assets/duozhuayu-logo.png' &&
    dLinks.k && dLinks.k.href === 'https://search.kongfz.com/booklib/?keyword=9787544253994' &&
    dLinks.k.logo === 'assets/kongfz-logo.png', JSON.stringify(dLinks));
  await page.keyboard.press('Escape'); await sleep(200);
  ok('G5 Esc 关闭详情', await page.$eval('#detailOverlay', n => n.hidden));
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = '置身事内'; i.dispatchEvent(new Event('input'));
  }); await sleep(250);
  await page.click('.grid .card .cover'); await sleep(300);
  const dtext2 = await page.$eval('#detailPanel', n => n.textContent);
  ok('G6 副标题豆瓣式小字浅色', dtext2.indexOf('置身事内') > -1 && dtext2.indexOf('中国政府与经济发展') > -1);
  ok('G7 无豆瓣数据/无 ISBN 时对应按钮置灰不可点',
    (await page.$eval('#detailPanel .d-cover', n => n.tagName)) === 'DIV' &&
    dtext2.indexOf('访问豆瓣') === -1 &&
    await page.evaluate(() => {
      const d = document.getElementById('dDoubanLink'), z = document.getElementById('dDzyBuy');
      return d && d.tagName === 'SPAN' && d.classList.contains('disabled') &&
        z && z.tagName === 'SPAN' && z.classList.contains('disabled');
    }));
  await page.keyboard.press('Escape'); await sleep(200);
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(150);

  /* ---------- 场景 N：查看态分类显示（标签「分类」、两级文本） ---------- */
  const catVal = id => page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.id === k);
    return b ? { cat1: b.cat1 || '', cat2: b.cat2 || '' } : null;
  }, id);

  await page.type('#searchInput', '百年孤独', { delay: 5 }); await sleep(250);
  await page.click('.grid .card .cover'); await sleep(300);
  const dCat = await page.$eval('#detailPanel', n => ({ text: n.textContent, k: [...n.querySelectorAll('.m-label')].map(x => x.textContent.trim()) }));
  ok('N1 详情显示「分类」= 社会科学 / 文学（不再出现题材）',
    dCat.k.indexOf('分类') > -1 && dCat.k.indexOf('题材') === -1 &&
    dCat.text.indexOf('社会科学 / 文学') > -1 && (await page.$('#dGenre')) === null, dCat.k.join(','));
  ok('N2 分类为纯文本，修改统一走「编辑」按钮',
    (await page.$eval('#detailPanel .d-acts', n => n.textContent)).indexOf('编辑') > -1);
  await page.keyboard.press('Escape'); await sleep(150);
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(150);

  /* ---------- 场景 W：详情「编辑」（上传封面与删除之间，改全部列出字段） ---------- */
  await page.type('#searchInput', '百年孤独', { delay: 5 }); await sleep(250);
  await page.click('.grid .card .cover'); await sleep(300);
  const actTexts = await page.$$eval('#detailPanel .d-acts > button, #detailPanel .d-acts > input',
    els => els.filter(e => e.tagName === 'BUTTON').map(e => e.textContent.trim()));
  ok('W1 动作按钮顺序 = 上传封面 / 编辑 / 删除',
    actTexts.join(',') === '上传封面,编辑,删除', actTexts.join(','));
  await page.click('#dEdit'); await sleep(300);
  const pre = await page.evaluate(() => {
    const form = document.querySelector('#detailPanel .d-form');
    const fs = form ? getComputedStyle(form) : null;
    const yen = [...document.querySelectorAll('#detailPanel .price-yen')].map(x => x.textContent.trim());
    const titleEl = document.getElementById('edTitle'), subEl = document.getElementById('edSubtitle');
    const titleRow = titleEl ? titleEl.closest('.m-row') : null;
    return {
      hasForm: !!form,
      title: (document.getElementById('edTitle') || {}).value || '',
      pub: (document.getElementById('edPublisher') || {}).value || '',
      pages: (document.getElementById('edPages') || {}).value || '',
      price: (document.getElementById('edPrice') || {}).value || '',
      purchase: (document.getElementById('edPurchasePrice') || {}).value || '',
      binding: (document.getElementById('edBinding') || {}).value || '',
      bindingText: document.querySelector('#edBindingBtn .d-combo-text').textContent.trim(),
      oop: (document.getElementById('edOutOfPrint') || {}).value || '',
      oopText: document.querySelector('#edOutOfPrintBtn .d-combo-text').textContent.trim(),
      labels: [...document.querySelectorAll('#detailPanel .d-form .m-row > .m-label')].map(x => x.textContent.trim()).join(','),
      yen: yen.join(','),
      coverTag: (document.querySelector('#detailPanel .d-cover') || {}).tagName || '',
      fields: document.querySelectorAll('#detailPanel .d-form input.f-input').length,   // 装帧/绝版为圆角选择器，只有隐藏域；文本输入框 9 个
      grid: fs ? fs.display : '',
      cols: fs ? fs.gridTemplateColumns.trim().split(/\s+/).length : 0,
      titleSpan2: !!(titleRow && titleRow.classList.contains('span2')),
      titleW: titleEl ? titleEl.getBoundingClientRect().width : 0,
      subW: subEl ? subEl.getBoundingClientRect().width : 0,
    };
  });
  ok('W2 进入编辑态：表单预填原有字段（含装帧/定价/购买价/绝版）',
    pre.hasForm && pre.title === '百年孤独' && pre.pub === '南海出版公司' &&
    pre.pages === '360' && pre.fields === 9 && pre.price === '59.00' && pre.purchase === '25.00' &&
    pre.binding === '精装' && pre.bindingText === '精装' && pre.oop === '1' && pre.oopText === '是',
    JSON.stringify(pre));
  ok('W2a 编辑页字段标签与顺序与手动录入一致（逐行成对）',
    pre.labels === '书名,副标题,作者,译者,出版社,出版年月,ISBN,页数,丛书,装帧,分类,绝版,定价,购买价',
    pre.labels);
  ok('W2b 编辑页无封面、全宽两列表单，书名输入框与副标题等宽，价格框默认显示 ￥',
    pre.coverTag === '' && pre.grid === 'grid' && pre.cols === 2 && !pre.titleSpan2 &&
    Math.abs(pre.titleW - pre.subW) < 0.5 && pre.yen === '￥,￥',
    JSON.stringify(pre));
  ok('W3 编辑态图标/封面区已移除，避免误触跳转或占位', pre.coverTag === '', pre.coverTag);

  /* 取消不落盘 */
  await page.evaluate(() => { document.getElementById('edTitle').value = '被取消的标题'; });
  await page.click('#dEditCancel'); await sleep(300);
  const afterCancel = await page.$eval('#detailPanel', n => n.textContent);
  ok('W4 取消后回到查看态且未改动', afterCancel.indexOf('被取消的标题') === -1 &&
    afterCancel.indexOf('南海出版公司') > -1 &&
    (await page.$eval('#detailPanel .d-acts > button', n => n.textContent.trim())) === '上传封面');

  /* 保存：改出版社 / 页数 / 出版年 */
  await page.click('#dEdit'); await sleep(250);
  await page.evaluate(() => {
    document.getElementById('edPublisher').value = '南海出版公司（改）';
    document.getElementById('edPages').value = '368';
    document.getElementById('edPubDate').value = '2011-07';
    document.getElementById('edPrice').value = '68.5';
    document.getElementById('edPurchasePrice').value = '￥32';
  });
  await page.click('#edBindingBtn'); await sleep(120);
  await page.click('#edBindingPop .opt-item[data-opt-value="平装"]'); await sleep(120);
  await page.click('#edOutOfPrintBtn'); await sleep(120);
  await page.click('#edOutOfPrintPop .opt-item[data-opt-value="0"]'); await sleep(120);
  await page.click('#dEditSave'); await sleep(350);
  const afterSave = await page.$eval('#detailPanel', n => n.textContent);
  ok('W5 保存后详情显示新值（装帧选项、价格归一为两位小数）',
    afterSave.indexOf('南海出版公司（改）') > -1 &&
    afterSave.indexOf('368') > -1 && afterSave.indexOf('2011-07') > -1 &&
    afterSave.indexOf('平装') > -1 &&
    afterSave.indexOf('￥68.50') > -1 && afterSave.indexOf('￥32.00') > -1,
    afterSave.slice(0, 180));
  const stored = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.id === 'b-1001');
    return b ? { pub: b.publisher, pages: b.pages, pubDate: b.pubDate, year: b.year,
      binding: b.binding, price: b.price, purchasePrice: b.purchasePrice, oop: b.outOfPrint,
      hasTag: !!document.querySelector('.grid .card[data-id="b-1001"] .oop') } : null;
  });
  ok('W6 落盘到 localStorage（含 year 由出版年解出、价格两位小数、装帧改平装、选「否」撤下绝版）',
    !!stored && stored.pub === '南海出版公司（改）' && stored.pages === 368 &&
    stored.pubDate === '2011-07' && stored.year === 2011 && stored.binding === '平装' &&
    stored.price === '68.50' && stored.purchasePrice === '32.00' &&
    stored.oop === false && !stored.hasTag, JSON.stringify(stored));
  await page.keyboard.press('Escape'); await sleep(150);

  /* 刷新后仍在（持久化），随后还原，避免影响后续场景 */
  await page.reload({ waitUntil: 'load' }); await sleep(600);
  await page.type('#searchInput', '百年孤独', { delay: 5 }); await sleep(250);
  await page.click('.grid .card .cover'); await sleep(300);
  const afterReload = await page.$eval('#detailPanel', n => n.textContent);
  const afterReloadOop = await page.evaluate(() => ({
    stored: ((JSON.parse(localStorage.getItem('booklib.v1') || '{}').added || []).find(x => x.id === 'b-1001') || {}).outOfPrint,
    hasTag: !!document.querySelector('.grid .card[data-id="b-1001"] .oop'),
  }));
  ok('W7 刷新后编辑结果仍在（含装帧平装与购买价，绝版标签保持撤下）', afterReload.indexOf('南海出版公司（改）') > -1 &&
    afterReload.indexOf('2011-07') > -1 && afterReload.indexOf('平装') > -1 && afterReload.indexOf('￥32.00') > -1 &&
    afterReloadOop.stored === false && !afterReloadOop.hasTag, JSON.stringify(afterReloadOop));
  await page.click('#dEdit'); await sleep(250);
  await page.evaluate(() => {
    document.getElementById('edPublisher').value = '南海出版公司';
    document.getElementById('edPages').value = '360';
    document.getElementById('edPubDate').value = '2011-06';
    document.getElementById('edPrice').value = '59.00';
    document.getElementById('edPurchasePrice').value = '25.00';
  });
  await page.click('#edBindingBtn'); await sleep(120);
  await page.click('#edBindingPop .opt-item[data-opt-value="精装"]'); await sleep(120);
  await page.click('#edOutOfPrintBtn'); await sleep(120);
  await page.click('#edOutOfPrintPop .opt-item[data-opt-value="1"]'); await sleep(120);
  await page.click('#dEditSave'); await sleep(350);
  const afterRestore = await page.$eval('#detailPanel', n => n.textContent);
  const restoredOop = await page.evaluate(() => ({
    stored: ((JSON.parse(localStorage.getItem('booklib.v1') || '{}').added || []).find(x => x.id === 'b-1001') || {}).outOfPrint,
    binding: ((JSON.parse(localStorage.getItem('booklib.v1') || '{}').added || []).find(x => x.id === 'b-1001') || {}).binding,
    hasTag: !!document.querySelector('.grid .card[data-id="b-1001"] .oop'),
  }));
  ok('W8 还原出厂值成功，装帧改回精装且选「是」重新加上绝版标签',
    afterRestore.indexOf('南海出版公司') > -1 && afterRestore.indexOf('精装') > -1 &&
    afterRestore.indexOf('￥59.00') > -1 && afterRestore.indexOf('￥25.00') > -1 &&
    restoredOop.stored === true && restoredOop.binding === '精装' && restoredOop.hasTag,
    JSON.stringify(restoredOop));
  await page.keyboard.press('Escape'); await sleep(150);
  /* 分类也并入编辑：两级选择器（默认只列一级，悬停/点击一级显二级），随「保存」提交 */
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('.grid .card')].find(x => x.dataset.id === 'b-1001');
    if (c) c.querySelector('.cover').click();
  }); await sleep(300);
  await page.click('#dEdit'); await sleep(250);
  const comboLook = await page.evaluate(() => {
    const b = document.getElementById('edCatBtn'), ref = document.getElementById('edPublisher');
    const cs = getComputedStyle(b), cr = getComputedStyle(ref);
    return { val1: document.getElementById('edCat1').value, val2: document.getElementById('edCat2').value,
             text: b.querySelector('.d-combo-text').textContent.trim(),
             isF: b.classList.contains('f-input'),
             bg: cs.backgroundColor, bgRef: cr.backgroundColor,
             radius: cs.borderTopLeftRadius, radiusRef: cr.borderTopLeftRadius,
             h: cs.height, hRef: cr.height };
  });
  ok('W9 编辑态「分类」为编辑块控件（与上方输入框同款），预填当前两级分类',
    comboLook.val1 === '社会科学' && comboLook.val2 === '文学' &&
    comboLook.text === '社会科学 / 文学' && comboLook.isF &&
    comboLook.bg === comboLook.bgRef && comboLook.radius === comboLook.radiusRef &&
    comboLook.h === comboLook.hRef, JSON.stringify(comboLook));
  await page.click('#edCatBtn'); await sleep(250);
  const pop0 = await page.evaluate(() => {
    const pop = document.getElementById('edCatPop');
    const c1 = pop.querySelector('.cat-col1');
    const c2 = pop.querySelector('.cat-col2');
    return { open: !pop.hidden,
             l1: [...pop.querySelectorAll('.cat1-opt')].map(x => x.dataset.cat1),
             l2Hidden: c2.hidden, l2Count: c2.querySelectorAll('.cat2-opt').length,
             active: (pop.querySelector('.cat1-opt.active') || {}).dataset ? pop.querySelector('.cat1-opt.active').dataset.cat1 : '',
             rowGap: getComputedStyle(c1).rowGap,
             bgs: [...c1.querySelectorAll('.cat1-opt')].map(x => getComputedStyle(x).backgroundColor) };
  });
  ok('W9b 点开默认只弹一级分类（3 项 + 当前一级高亮），二级尚未展开',
    pop0.open && pop0.l1.join(',') === '自然科学,社会科学,形式科学' &&
    pop0.l2Hidden && pop0.l2Count === 0 && pop0.active === '社会科学', JSON.stringify(pop0));
  ok('W9b2 分类标签默认纯白底（无灰底/阴影灰块），一级列选项上下间距 0px',
    pop0.rowGap === '0px' && pop0.bgs.length === 3 && pop0.bgs.every(v => v === 'rgb(255, 255, 255)'),
    JSON.stringify({ gap: pop0.rowGap, bgs: pop0.bgs }));
  await page.hover('#edCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(250);
  const pop1 = await page.evaluate(() => {
    const pop = document.getElementById('edCatPop');
    const c2 = pop.querySelector('.cat-col2');
    return { hidden: c2.hidden,
             opts: [...c2.querySelectorAll('.cat2-opt')].map(x => x.dataset.cat2),
             selected: (c2.querySelector('.cat2-opt.selected') || {}).dataset ?
               c2.querySelector('.cat2-opt.selected').dataset.cat2 : '',
             rowGap: getComputedStyle(c2).rowGap,
             c1Bgs: [...pop.querySelectorAll('.cat-col1 .cat1-opt')].map(x => getComputedStyle(x).backgroundColor),
             c2Bgs: [...c2.querySelectorAll('.cat2-opt')].map(x => getComputedStyle(x).backgroundColor) };
  });
  ok('W9c 鼠标悬停一级分类 → 展开对应二级（15 个，当前二级高亮）',
    !pop1.hidden && pop1.opts.length === 15 && pop1.opts.indexOf('文学') > -1 &&
    pop1.opts.indexOf('文学（非虚构）') > -1 &&
    pop1.selected === '文学', JSON.stringify(pop1));
  ok('W9c2 仅悬停的那个分类显浅灰底（其余纯白），二级列上下间距 0px 且选中项不常驻灰底',
    pop1.c1Bgs.filter(v => v === 'rgb(240, 240, 241)').length === 1 &&
    pop1.c1Bgs.filter(v => v === 'rgb(255, 255, 255)').length === 2 &&
    pop1.rowGap === '0px' &&
    pop1.c2Bgs.every(v => v === 'rgb(255, 255, 255)'),
    JSON.stringify({ rowGap: pop1.rowGap, c1: pop1.c1Bgs, c2w: pop1.c2Bgs.filter(v => v === 'rgb(255, 255, 255)').length }));
  await page.keyboard.press('Escape'); await sleep(200);
  ok('W9d Esc 只收起分类浮层，详情仍在',
    (await page.$eval('#edCatPop', n => n.hidden)) &&
    (await page.$eval('#detailOverlay', n => !n.hidden)));
  await page.click('#edCatBtn'); await sleep(200);
  await page.hover('#edCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(200);
  await page.click('#edCatPop .cat2-opt[data-cat2="历史学"]'); await sleep(200);
  const pop2 = await page.evaluate(() => ({
    hidden: document.getElementById('edCatPop').hidden,
    text: document.querySelector('#edCatBtn .d-combo-text').textContent.trim(),
    v1: document.getElementById('edCat1').value, v2: document.getElementById('edCat2').value,
  }));
  ok('W9e 点选二级分类后浮层收起、控件显示新分类',
    pop2.hidden && pop2.text === '社会科学 / 历史学' &&
    pop2.v1 === '社会科学' && pop2.v2 === '历史学', JSON.stringify(pop2));
  await page.click('#dEditSave'); await sleep(350);
  ok('W10 分类随保存提交（改成 社会科学 / 历史学 → 写入书籍字段）',
    (await catVal('b-1001')).cat1 === '社会科学' && (await catVal('b-1001')).cat2 === '历史学',
    JSON.stringify(await catVal('b-1001')));
  await page.click('#dEdit'); await sleep(250);
  await page.click('#edCatBtn'); await sleep(200);
  await page.hover('#edCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(200);
  await page.click('#edCatPop .cat2-opt[data-cat2="文学"]'); await sleep(200);
  await page.click('#dEditSave'); await sleep(350);
  ok('W11 改回原分类 社会科学 / 文学',
    (await catVal('b-1001')).cat1 === '社会科学' && (await catVal('b-1001')).cat2 === '文学',
    JSON.stringify(await catVal('b-1001')));
  /* 新二级「文学（非虚构）」全链路：编辑可选 → 保存落盘 → 详情展示 → 侧栏筛选 → 改回 */
  await page.click('#dEdit'); await sleep(250);
  await page.click('#edCatBtn'); await sleep(200);
  await page.hover('#edCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(200);
  await page.click('#edCatPop .cat2-opt[data-cat2="文学（非虚构）"]'); await sleep(200);
  const popNF = await page.evaluate(() => ({
    hidden: document.getElementById('edCatPop').hidden,
    text: document.querySelector('#edCatBtn .d-combo-text').textContent.trim(),
    v1: document.getElementById('edCat1').value, v2: document.getElementById('edCat2').value,
  }));
  ok('W12 编辑态可选新二级「文学（非虚构）」，控件显示 社会科学 / 文学（非虚构）',
    popNF.hidden && popNF.v1 === '社会科学' && popNF.v2 === '文学（非虚构）' &&
    popNF.text === '社会科学 / 文学（非虚构）', JSON.stringify(popNF));
  await page.click('#dEditSave'); await sleep(350);
  const viewNF = await page.$eval('#detailPanel', n => n.textContent);
  ok('W13 保存后落盘 cat2=文学（非虚构），详情展示「社会科学 / 文学（非虚构）」',
    (await catVal('b-1001')).cat2 === '文学（非虚构）' &&
    viewNF.indexOf('社会科学 / 文学（非虚构）') > -1,
    JSON.stringify(await catVal('b-1001')) + ' | ' + (viewNF.indexOf('社会科学 / 文学（非虚构）') > -1));
  await page.keyboard.press('Escape'); await sleep(150);
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(150);
  await pickCat(page, '社会科学', '文学（非虚构）');
  const nfList = await page.evaluate(() => ({
    title: document.getElementById('pageTitle').textContent.trim(),
    cards: document.querySelectorAll('.grid .card').length,
    navTexts: [...document.querySelectorAll('#nav .nav-cat2')].map(x => x.dataset.cat2),
  }));
  ok('W14 侧栏含二级「文学（非虚构）」，点击筛选显示对应 1 册且标题为 社会科学 / 文学（非虚构）',
    nfList.navTexts.indexOf('文学（非虚构）') > -1 &&
    nfList.title === '社会科学 / 文学（非虚构）' && nfList.cards === 1, JSON.stringify(nfList));
  await page.click('.grid .card .cover'); await sleep(300);
  await page.click('#dEdit'); await sleep(250);
  await page.click('#edCatBtn'); await sleep(200);
  await page.hover('#edCatPop .cat1-opt[data-cat1="社会科学"]'); await sleep(200);
  await page.click('#edCatPop .cat2-opt[data-cat2="文学"]'); await sleep(200);
  await page.click('#dEditSave'); await sleep(350);
  ok('W15 从「文学（非虚构）」改回「文学」并落盘',
    (await catVal('b-1001')).cat1 === '社会科学' && (await catVal('b-1001')).cat2 === '文学',
    JSON.stringify(await catVal('b-1001')));
  await page.keyboard.press('Escape'); await sleep(150);
  await goto_('all', ''); await sleep(200);

  /* ---------- 场景 I/J：布局调整 + 按钮文案 ---------- */
  const addInFilter = await page.$eval('#btnAdd', n => !!n.closest('.filterrow'));
  ok('I1 添加图书按钮在筛选行', addInFilter);
  const topbarBtns = await page.$$eval('.topbar-actions button', els => els.length);
  ok('I2 页头右侧无按钮（搜索右移）', topbarBtns === 0, 'got ' + topbarBtns);
  ok('I3 年份胶囊已移除', (await page.$('#yearPills')) === null);
  await page.click('#btnAdd'); await sleep(250);
  const addTxt = await page.$eval('#btnManualAdd', n => n.textContent.trim());
  ok('J1 加入书库按钮文案', addTxt === '加入书库', addTxt);
  await page.keyboard.press('Escape'); await sleep(150);

  /* ---------- 场景 E：持久化 ---------- */
  await page.reload({ waitUntil: 'load' }); await sleep(500);
  ok('E1 刷新后仍 11 册（localStorage）', (await page.$$eval('.grid .card', els => els.length)) === 11);

  /* ---------- 场景 L：删除功能（详情弹层两段确认） ---------- */
  await page.click('#btnAdd'); await sleep(250);
  await page.type('#mTitle', '待删除的书');
  await page.click('#mCatBtn'); await sleep(200);
  await page.evaluate(() => {
    const o = document.querySelector('#mCatPop .cat1-opt[data-cat1="形式科学"]');
    if (o) o.click();
  }); await sleep(200);
  const lPick = await page.evaluate(() => {
    const c2 = document.querySelector('#mCatPop .cat-col2');
    return { hidden: c2.hidden, opts: [...c2.querySelectorAll('.cat2-opt')].map(x => x.dataset.cat2) };
  });
  ok('L0 添加表单：点击一级分类同样展开对应二级（形式科学 5 个）',
    !lPick.hidden && lPick.opts.length === 5 && lPick.opts.indexOf('数学') > -1, JSON.stringify(lPick));
  await page.click('#mCatPop .cat2-opt[data-cat2="数学"]'); await sleep(200);
  const lPick2 = await page.evaluate(() => ({
    text: document.querySelector('#mCatBtn .d-combo-text').textContent.trim(),
    v1: document.getElementById('mCat1').value, v2: document.getElementById('mCat2').value,
    popHidden: document.getElementById('mCatPop').hidden,
  }));
  ok('L0b 手动选定二级后控件显示 形式科学 / 数学',
    lPick2.text === '形式科学 / 数学' && lPick2.v1 === '形式科学' &&
    lPick2.v2 === '数学' && lPick2.popHidden, JSON.stringify(lPick2));
  await page.click('#btnManualAdd'); await sleep(400);
  const lStored = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.title === '待删除的书');
    return b ? { cat1: b.cat1 || '', cat2: b.cat2 || '', hasGenre: Object.prototype.hasOwnProperty.call(b, 'genre') } : null;
  });
  ok('L0c 导入落盘两级分类（cat1/cat2，不写旧 genre）',
    !!lStored && lStored.cat1 === '形式科学' && lStored.cat2 === '数学' && !lStored.hasGenre,
    JSON.stringify(lStored));
  await page.type('#searchInput', '待删除'); await sleep(250);
  ok('L1 待删书已入库', (await page.$$eval('.grid .card', els => els.length)) === 1);
  await page.click('.grid .card .cover'); await sleep(300);
  ok('L2 详情有删除按钮', (await page.$('#dDel')) !== null);
  await page.click('#dDel'); await sleep(150);
  const delTxt = await page.$eval('#dDel', n => n.textContent.trim());
  ok('L3 第一次点变确认删除', delTxt === '确认删除', delTxt);
  await page.click('#dDel'); await sleep(300);
  ok('L4 确认后弹层关闭', await page.$eval('#detailOverlay', n => n.hidden));
  await page.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(250);
  await goto_('all', ''); await sleep(200);
  const cntL5 = await page.$$eval('.grid .card', els => els.length);
  const metaL5 = await page.$eval('#pageMeta', n => n.textContent.trim());
  ok('L5 删除后总数 = 11', cntL5 === 11, 'cards=' + cntL5 + ' meta=' + metaL5);

  /* ---------- 场景 M：侧栏两级分类（一级可展开 → 二级筛选；「未分类」标签已移除） ---------- */
  const mInit = await page.evaluate(() => {
    const toggles = [...document.querySelectorAll('#nav [data-cat-toggle]')].map(x => x.dataset.catToggle);
    const uncat = [...document.querySelectorAll('#nav .nav-item')].filter(x => x.dataset.kind === 'uncat');
    return { toggles, subCount: document.querySelectorAll('#nav .nav-cat2').length,
             uncatCount: uncat.length,
             hasUncatText: document.getElementById('nav').textContent.indexOf('未分类') > -1 };
  });
  ok('M1 分类下只列 3 个一级分类，默认收起；侧栏无「未分类」标签',
    mInit.toggles.join(',') === '自然科学,社会科学,形式科学' &&
    mInit.subCount === 0 && mInit.uncatCount === 0 && !mInit.hasUncatText, JSON.stringify(mInit));
  await page.evaluate(() => document.querySelector('#nav [data-cat-toggle="社会科学"]').click()); await sleep(200);
  const mOpen = await page.evaluate(() => {
    const t = document.querySelector('#nav [data-cat-toggle="社会科学"]');
    return { expanded: t.getAttribute('aria-expanded'),
             subs: [...document.querySelectorAll('#nav .nav-cat2')].map(x => x.dataset.cat2),
             title: document.getElementById('pageTitle').textContent.trim(),
             cards: document.querySelectorAll('.grid .card').length };
  });
  ok('M2 点一级分类只展开二级（15 个，含 文学 与 文学（非虚构）），不切换视图',
    mOpen.expanded === 'true' && mOpen.subs.length === 15 &&
    mOpen.subs.indexOf('文学') > -1 && mOpen.subs.indexOf('文学（非虚构）') > -1 &&
    mOpen.title === '全部藏书' && mOpen.cards === 11,
    JSON.stringify({ e: mOpen.expanded, n: mOpen.subs.length, t: mOpen.title, c: mOpen.cards }));
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#nav .nav-cat2')].find(x => x.dataset.cat2 === '文学');
    if (b) b.click();
  }); await sleep(200);
  ok('M3 点二级分类「文学」显示对应图书 4 册，标题为 社会科学 / 文学',
    (await page.$eval('#pageTitle', n => n.textContent.trim())) === '社会科学 / 文学' &&
    (await page.$$eval('.grid .card', els => els.length)) === 4);
  await page.evaluate(() => document.querySelector('#nav [data-cat-toggle="自然科学"]').click()); await sleep(200);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#nav .nav-cat2')].find(x => x.dataset.cat2 === '物理学');
    if (b) b.click();
  }); await sleep(200);
  ok('M4 切到 自然科学 / 物理学 显示 0 册，标题正确',
    (await page.$eval('#pageTitle', n => n.textContent.trim())) === '自然科学 / 物理学' &&
    (await page.$$eval('.grid .card', els => els.length)) === 0);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#nav .nav-item')].find(x => x.dataset.kind === 'all');
    if (b) b.click();
  }); await sleep(200);
  ok('M5 未选分类的导入书仍可在「全部」中看到（侧栏不再提供未分类筛选）',
    (await page.$eval('#pageTitle', n => n.textContent.trim())) === '全部藏书' &&
    (await page.$$eval('.grid .card', els => els.length)) === 11 &&
    !(await page.$eval('#nav', n => n.textContent.indexOf('未分类') > -1)));
  await page.evaluate(() => document.querySelector('#nav [data-cat-toggle="社会科学"]').click()); await sleep(200);
  ok('M6 再点一级分类收起其二级',
    (await page.$eval('#nav [data-cat-toggle="社会科学"]', n => n.getAttribute('aria-expanded'))) === 'false' &&
    (await page.$$eval('#nav .nav-cat2', els => els.length)) === 5);

  /* ---------- 场景 P：删书后的覆盖层收敛（防云封面残留 / 防其他设备复活） ---------- */
  /* 注入两条覆盖层残留：b-1002 的书内映射，以及一本根本不存在的书的映射 */
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    s.cover = s.cover || {}; s.status = s.status || {};
    s.cover['b-1002'] = 'covers/b-1002.jpg';
    s.cover['b-ghost'] = 'covers/ghost.jpg';
    s.status['b-1002'] = 'owned';
    s.status['b-ghost'] = 'owned';
    localStorage.setItem('booklib.v1', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'load' }); await sleep(400);
  const stP0 = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    return { cover: Object.keys(s.cover || {}), status: Object.keys(s.status || {}) };
  });
  ok('P0 启动即收敛覆盖层（幽灵书残留不必等云同步），且不误删活书条目',
    stP0.cover.indexOf('b-ghost') === -1 && stP0.status.indexOf('b-ghost') === -1
    && stP0.cover.indexOf('b-1002') > -1 && stP0.status.indexOf('b-1002') > -1,
    stP0.cover.join(',') + ' | ' + stP0.status.join(','));
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.grid .card')].find(c => c.dataset.id === 'b-1002');
    card.querySelector('.cover').click();
  }); await sleep(300);
  await page.click('#dDel'); await sleep(150);
  await page.click('#dDel'); await sleep(300);
  const stP = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    return {
      deleted: s.deleted || [],
      cover: Object.keys(s.cover || {}),
      status: Object.keys(s.status || {}),
      stillAdded: (s.added || []).some(x => x.id === 'b-1002'),
    };
  });
  ok('P1 自建书删除留下墓碑（防其他设备并集复活）', stP.deleted.indexOf('b-1002') > -1 && !stP.stillAdded, JSON.stringify(stP.deleted));
  ok('P2 删除后 cover 残留被收敛清掉（云封面才能回收）',
    stP.cover.indexOf('b-1002') === -1 && stP.cover.indexOf('b-ghost') === -1, stP.cover.join(','));
  ok('P3 删除后 status 残留被收敛清掉',
    stP.status.indexOf('b-1002') === -1 && stP.status.indexOf('b-ghost') === -1, stP.status.join(','));

  await page.evaluate(() => localStorage.removeItem('booklib.v1'));

  /* ---------- 场景 S：云同步弹层能真正打开 ----------
     光做语法检查抓不到这类 bug：openCloud() 里引用了已删除的常量，函数在
     `cloudOverlay.hidden = false` 之前就抛 ReferenceError —— 弹层根本打不开，
     于是「云端代理地址」永远没处可填，页面只能一直判豆瓣离线。
     断言必须落在「弹层可见 + 初始化跑到底」，不能只看有没有报错。 */
  await page.click('#btnCloud'); await sleep(300);
  const stS = await page.evaluate(() => ({
    open: !document.getElementById('cloudOverlay').hidden,
    ph: document.getElementById('cloudDoubanUrl').placeholder,
    badge: document.getElementById('badgeDouban').textContent,
    stepsHidden: document.getElementById('cloudSteps').hidden,
    doubanStepsHidden: document.getElementById('doubanSteps').hidden,
    hasDzySec: !!document.getElementById('dzySec'),
    secCount: document.querySelectorAll('#cloudOverlay .cloud-sec').length,
    cloudTitle: document.querySelectorAll('#cloudOverlay .cloud-sec-title')[0].textContent,
    doubanTitle: document.querySelectorAll('#cloudOverlay .cloud-sec-title')[1].textContent,
    subtitle: document.querySelector('#cloudOverlay .add-head p') ? document.querySelector('#cloudOverlay .add-head p').textContent : '',
    hint: document.querySelector('#cloudOverlay .cloud-hint') ? document.querySelector('#cloudOverlay .cloud-hint').textContent : '',
    noteHidden: document.getElementById('cloudNote').hidden,
    noteText: document.getElementById('cloudNote').textContent,
  }));
  ok('S1 云同步弹层可打开（openCloud 未中途抛错）', stS.open, JSON.stringify(stS));
  ok('S2 弹层初始化跑到底（标题/文案精简 + 说明已折叠，仅保留云端书库口令与豆瓣云端服务）',
    !!stS.ph && !!stS.badge && stS.stepsHidden === true && stS.doubanStepsHidden === true &&
    !stS.hasDzySec && stS.secCount === 2 &&
    stS.cloudTitle === '云端书库口令' && stS.doubanTitle === '豆瓣云端服务' &&
    stS.subtitle === '' && stS.hint === '' && stS.noteHidden === true && stS.noteText === '', JSON.stringify(stS));
  await page.click('#doubanFold'); await sleep(100);
  ok('S2b 点豆瓣云端服务说明展开（仅云端匿名接口）、再点收起',
    await page.evaluate(() => {
      const s = document.getElementById('doubanSteps');
      const text = s.textContent;
      const open1 = !s.hidden;
      document.getElementById('doubanFold').click();
      return open1 && text.indexOf('搜索、封面、入库统一走云端匿名接口') > -1 &&
        text.indexOf('本机') === -1 && s.hidden && document.getElementById('doubanFold').textContent.indexOf('▸') === 0;
    }));
  ok('S2c 云同步弹层不再包含多抓鱼云端服务', await page.evaluate(() =>
    !document.getElementById('dzySec') && !document.getElementById('dzyFold') && !document.getElementById('btnDzyCheck')));
  await page.keyboard.press('Escape'); await sleep(200);
  ok('S3 Esc 可关闭云同步弹层', await page.evaluate(() => document.getElementById('cloudOverlay').hidden));

  /* ---------- 场景 F：健壮性 ---------- */
  /* 过滤豆瓣离线探测（svc=59999）产生的浏览器网络日志噪音（ERR_CONNECTION_REFUSED），
     其余 pageerror / console error 仍视为真实错误 */
  ok('F1 全程无 JS 报错', errors.filter(function (e) {
    return e.indexOf('ERR_CONNECTION_REFUSED') === -1 &&
      e.indexOf('Failed to load resource') === -1;
  }).length === 0, errors.join(' | ').slice(0, 300));

  /* ---------- 场景 H：豆瓣在线路径（mock 本地代理） ---------- */
  /* 场景 T 用到的「假 Worker」记录：口令鉴权 + 书库读写都打在它身上 */
  const ghLog = [];
  /* 假 Worker 里的 blob sha：用真实 git 算法 —— 页面按「本地指纹 == 云端 sha」跳过重传，
     mock 必须回真 sha，否则增量路径永远不命中（场景 U） */
  const cloudSha = {};
  const gitBlobSha = buf => crypto.createHash('sha1')
    .update('blob ' + buf.length + '\0').update(buf).digest('hex');
  /* 预置一份空快照：否则 GET 回 sha/text 皆 null，页面会退回去读真实 Pages（github.io），
     把线上真书库合并进来 —— 冒烟就不 hermetic 了 */
  const cloudFiles = {
    'data/library.json': JSON.stringify({ status: {}, added: [], g: { list: null, map: {} },
      deleted: [], cover: {}, savedAt: '2026-01-01T00:00:00.000Z' }),
  };
  function startMock() {
    return new Promise(function (resolve) {
      var srv = http.createServer(function (req, res) {
        var u = new URL(req.url, 'http://127.0.0.1:' + MOCK_PORT);
        if (req.method === 'OPTIONS') {
          res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': '*',
          });
          return res.end();
        }
        var send = function (o, code) {
          var body = JSON.stringify(o);
          res.writeHead(code || 200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Content-Length': Buffer.byteLength(body),
          });
          res.end(body);
        };
        if (u.pathname === '/health') return send({ ok: true });
        if (u.pathname === '/search') {
          var q = u.searchParams.get('q') || '';
          /* 场景 Q（限流）：豆瓣软拦截时聚合页回 {"total":0,"error_info":"搜索访问太频繁。"}，
             代理退化成 subject_suggest —— 候选只剩最匹配一条、没有 abstract、标题没冒号。
             代理识别出限流后在响应里带 limited:true，页面据此提示候选不全 */
          if (q.indexOf('限流测试书') > -1) return send({ candidates: [
            { id: '99993', title: '限流测试书', year: '2020', author_name: '测试作者' },
          ], limited: true, reason: '豆瓣搜索限流：搜索访问太频繁。' });
          return send({ candidates: [
            { id: '6082808', title: '百年孤独', year: '2011', author_name: '[哥伦比亚] 加西亚·马尔克斯',
              pic: 'https://img9.doubanio.com/view/subject/s/public/s9062104.jpg' },
            { id: '70001', title: '百年孤独（另一版本） : 纪念版', year: '2020', author_name: '测试作者',
              abstract: '测试作者 / 测试出版社 / 2020-5 / 45.00元',
              pic: 'https://img9.doubanio.com/view/subject/s/public/s9062104.jpg' },
          ] });
        }
        if (u.pathname === '/cover') {
          // 1x1 透明 PNG：让候选行封面真的加载成功，好断言 img 的 loading 属性
          // （返回 404 会触发页面 onerror 把 img 移除，就查不到 loading 了）
          var png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Access-Control-Allow-Origin': '*',
            'Content-Length': png.length,
          });
          return res.end(png);
        }
        if (u.pathname === '/save_cover') {
          // 封面只回 dataUrl，不再落本地 covers/ 文件
          var pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
          return send({ ok: true, dataUrl: 'data:image/png;base64,' + pngB64 });
        }
        if (u.pathname === '/fetch' && u.searchParams.get('id') === '6082808') {
          return send({ id: '6082808', title: '百年孤独', subtitle: null,
            author: '[哥伦比亚] 加西亚·马尔克斯', translator: '范晔', publisher: '南海出版公司',
            pubDate: '2011-06', year: 2011, pages: 360, binding: '精装', price: '68.00元',
            isbn: '978-7-5442-5399-4', series: '理想国译丛', rating: '9.3',
            url: 'https://book.douban.com/subject/6082808/' });
        }
        if (u.pathname === '/fetch' && u.searchParams.get('id') === '70001') {
          // 详情页没有 v:subtitle（真实豆瓣也有这种书）→ 详情卡只能退回候选标题拆出的副标题，
          // 所以 H10 断言「详情接口回 subtitle:null 时仍显示候选拆出的副标题」
          // 标题仍带「 : 副标题」且接口 subtitle 为 null → 选中后 fillForm 应从标题拆出副标题
          return send({ id: '70001', title: '百年孤独（另一版本） : 纪念版', subtitle: null,
            author: '测试作者', translator: '', publisher: '测试出版社',
            pubDate: '2020-05', year: 2020, pages: 300, binding: '平装', price: '45.00元',
            isbn: '9780000000001', series: '', rating: null,
            url: 'https://book.douban.com/subject/70001/' });
        }
        /* 假 Worker：/gh/*（场景 T）。真 Worker 里 PAT 存在密钥中、页面只带口令，
           这里只需要能验「请求带没带口令」和「推上去的内容对不对」 */
        if (u.pathname.indexOf('/gh/') === 0) {
          if (req.method === 'OPTIONS') {
            res.writeHead(204, {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
              'Access-Control-Allow-Headers': '*',
            });
            return res.end();
          }
          const key = req.headers['x-book-key'] || '';
          const p = u.searchParams.get('path');
          const readBody = cb => {
            let d = '';
            req.on('data', c => { d += c; });
            req.on('end', () => cb(d));
          };
          if (u.pathname === '/gh/file' && req.method === 'GET') {
            ghLog.push({ method: 'GET', path: p, key: key });
            const t = cloudFiles[p];
            return send(t === undefined ? { sha: null, text: null }
              : { sha: cloudSha[p] || ('sha-' + p), text: t });
          }
          if (u.pathname === '/gh/file' && req.method === 'PUT') {
            return readBody(d => {
              let b = {}; try { b = JSON.parse(d); } catch (e) {}
              ghLog.push({ method: 'PUT', path: b.path, key: key, body: b.content });
              const raw = Buffer.from(String(b.content || ''), 'base64');
              cloudFiles[b.path] = raw.toString('utf8');
              cloudSha[b.path] = gitBlobSha(raw);
              send({ ok: true, sha: 'sha-' + b.path });
            });
          }
          if (u.pathname === '/gh/file' && req.method === 'DELETE') {
            return readBody(d => {
              let b = {}; try { b = JSON.parse(d); } catch (e) {}
              ghLog.push({ method: 'DELETE', path: b.path, key: key });
              delete cloudFiles[b.path];
              delete cloudSha[b.path];
              send({ ok: true });
            });
          }
          if (u.pathname === '/gh/list' && req.method === 'GET') {
            const dir = String(p || '').replace(/\/+$/, '') + '/';
            const files = Object.keys(cloudFiles).filter(f => f.indexOf(dir) === 0)
              .map(f => ({ path: f, sha: cloudSha[f] || ('sha-' + f), name: f.slice(dir.length) }));
            return send({ files: files });
          }
          return send({ error: 'not found' }, 404);
        }
        send({ error: 'not found' }, 404);
      });
      srv.listen(MOCK_PORT, '127.0.0.1', function () { resolve(srv); });
    });
  }
  const mock = await startMock();
  const page2 = await browser.newPage();
  const err2 = [];
  page2.on('pageerror', e => err2.push('pageerror: ' + e.message));
  page2.on('console', m => { if (m.type() === 'error') err2.push('console: ' + m.text()); });
  await page2.setViewport({ width: 1440, height: 800 });
  const URL_ONLINE = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') +
    '?svc=http://127.0.0.1:' + MOCK_PORT;
  await page2.goto(URL_ONLINE, { waitUntil: 'load' });
  await sleep(400);
  await page2.evaluate(() => localStorage.removeItem('booklib.v1'));
  await page2.evaluate(d => localStorage.setItem('booklib.v1', JSON.stringify(d)), FIXTURE);
  await page2.reload({ waitUntil: 'load' });
  await sleep(1200);
  const hintH = await page2.$eval('#addHint', n => n.textContent.trim());
  ok('H1 探测到豆瓣在线', hintH.indexOf('豆瓣在线') > -1, hintH);
  await page2.click('#btnAdd'); await sleep(250);
  await page2.type('#addTitle', '百年孤独');
  await page2.click('#btnSearchDouban'); await sleep(400);
  const dbRows = await page2.$$eval('#addResults .db-row', els => els.length);
  ok('H2 豆瓣候选 = 2', dbRows === 2, 'got ' + dbRows);
  const headH = await page2.$eval('#addResultHead', n => n.textContent.trim());
  ok('H3 结果头含候选计数', headH.indexOf('豆瓣候选 2 个') > -1, headH);
  await sleep(600); // 等 prefetch 详情补全
  const more1 = await page2.$eval('#addResults .db-row .db-more', n => n.textContent.trim());
  ok('H3b 候选行预取出版社', more1.indexOf('南海出版公司') > -1, more1);
  const subs = await page2.$$eval('#addResults .db-row .db-sub', els => els.map(e => e.textContent.trim()));
  ok('H3c 副标题拆分显示', subs.length === 1 && subs[0] === '纪念版', JSON.stringify(subs));
  const dbCovers = await page2.$$eval('#addResults .db-row .add-cover', els => els.length);
  ok('H3d 候选行封面容器 = 2', dbCovers === 2, 'got ' + dbCovers);
  const mores = await page2.$$eval('#addResults .db-row .db-more', els => els.map(e => e.textContent.trim()));
  ok('H3e 候选自带摘要直接显示（无需预取详情）', mores[1] && mores[1].indexOf('测试出版社') > -1, JSON.stringify(mores));
  const lazy = await page2.$$eval('#addResults .db-row .add-cover img', els => els.map(e => e.getAttribute('loading')));
  ok('H3f 候选封面懒加载（15 条不全量取图）', lazy.length === 2 && lazy.every(v => v === 'lazy'), JSON.stringify(lazy));
  await page2.click('#addResults .db-pick'); await sleep(400);
  const f = await page2.evaluate(() => ({
    t: document.getElementById('mTitle').value,
    sub: document.getElementById('mSubtitle').value,
    a: document.getElementById('mAuthor').value,
    pub: document.getElementById('mPublisher').value,
    y: document.getElementById('mYear').value,
    i: document.getElementById('mIsbn').value,
    s: document.getElementById('mSeries').value,
    tr: document.getElementById('mTranslator').value,
    pg: document.getElementById('mPages').value,
    bd: document.getElementById('mBinding').value,
    p: document.getElementById('mPrice').value,
    pp: document.getElementById('mPurchasePrice').value,
  }));
  ok('H4 表单自动填充（含标题/副标题/作者/译者/出版社/出版年月/丛书/页数/装帧/定价），ISBN 去连字符为纯数字',
    f.t === '百年孤独' && f.sub === '' &&
    f.a.indexOf('加西亚') > -1 && f.tr === '范晔' && f.pub === '南海出版公司' &&
    f.y === '2011-06' && f.i === '9787544253994' && f.s === '理想国译丛' &&
    f.pg === '360' && f.bd === '精装' &&
    f.p === '68.00' && f.pp === '', JSON.stringify(f));
  await page2.click('#btnManualAdd'); await sleep(800);
  ok('H5 录入后跳全部视图', (await page2.$eval('#pageTitle', n => n.textContent.trim())) === '全部藏书');
  const gridH = await page2.$$eval('.grid .card', els => els.length);
  ok('H6 全部卡片 = 11', gridH === 11, 'got ' + gridH);
  const newCover = await page2.evaluate(() => {
    const cards = [...document.querySelectorAll('.grid .card')];
    for (const c of cards) {
      const img = c.querySelector('.cover img');
      const src = img ? (img.getAttribute('src') || '') : '';
      if (src.indexOf('data:image/') === 0 || src.indexOf('covers/cloud/') === 0) return src;
    }
    return '';
  });
  ok('H6b 入库自动补封面（同步前暂存内存，不落本机盘）', newCover.indexOf('data:image/') === 0, newCover.slice(0, 40));
  const newMeta = await page2.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (d.added || [])[(d.added || []).length - 1] || {};
    const card = document.querySelector('.grid .card[data-id="' + b.id + '"]');
    if (!card) return { ok: false, id: b.id };
    const logo = card.querySelector('.c-douban .db-logo');
    const r = card.querySelector('.c-rating');
    return {
      ok: true, rating: b.rating, shown: r ? r.textContent.trim() : '',
      logo: logo ? logo.getAttribute('src') : '',
      order: card.querySelector('.c-meta') ? [...card.querySelector('.c-meta').children].map(x => x.className.split(' ')[0]).join(',') : '',
    };
  });
  ok('H6c 新录入豆瓣版自动保存评分并引用 assets logo',
    newMeta.ok && newMeta.rating === '9.3' && newMeta.shown === '9.3' &&
    newMeta.logo === 'assets/douban-logo.png' &&
    newMeta.order.indexOf('c-author,c-douban') === 0,
    JSON.stringify(newMeta));
  await page2.type('#searchInput', '百年孤独'); await sleep(400);
  /* 夹具里已有一本同名的《百年孤独》，这里按新导入书的 id 精确点开它，避免误点夹具书 */
  const openedH = await page2.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).filter(x => x.title === '百年孤独').pop();
    if (!b) return '';
    const card = document.querySelector('.grid .card[data-id="' + b.id + '"] .cover');
    if (card) card.click();
    return b.id;
  });
  await sleep(400);
  const dH = await page2.$eval('#detailPanel', n => n.textContent);
  const hrefH = await page2.$eval('#detailPanel #dDoubanLink', n => n.getAttribute('href'));
  const savedH = await page2.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).filter(x => x.title === '百年孤独').pop();
    return b ? { price: b.price, purchasePrice: b.purchasePrice } : null;
  });
  ok('H7 详情字段来自豆瓣（含定价）', !!openedH && dH.indexOf('南海出版公司') > -1 && dH.indexOf('360') > -1 &&
    dH.indexOf('精装') > -1 && dH.indexOf('定价') > -1 && dH.indexOf('￥68.00') > -1, openedH + '|' + dH.slice(0, 200));
  ok('H8 「去豆瓣查看」按钮链接到豆瓣页面', hrefH === 'https://book.douban.com/subject/6082808/', hrefH);
  ok('H8b 导入时豆瓣定价归一保存（68.00元 → 68.00），购买价默认为空',
    savedH && savedH.price === '68.00' && savedH.purchasePrice === null, JSON.stringify(savedH));
  /* H10：副标题链路。第二个候选标题是「百年孤独（另一版本） : 纪念版」，而 mock 的 /fetch
     故意返回 subtitle: null —— 真实豆瓣详情页的 #info 常没有「副标题」字段（如《阿拉伯的
     劳伦斯》只有「原作名」）。这条断言锁死「候选行拆出的副标题要跟着入库并显示在详情卡」。
     ⚠ 标题里的分隔符按豆瓣真实格式写成「 : 」（冒号两侧带空格），别改成紧凑的「:」——
     那样测的就不是线上真实数据了（实测《可能性的艺术》=「可能性的艺术 : 比较政治学30讲」） */
  await page2.keyboard.press('Escape'); await sleep(200);
  await page2.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = ''; i.dispatchEvent(new Event('input'));
  }); await sleep(250);
  await page2.click('#btnAdd'); await sleep(250);
  await page2.type('#addTitle', '百年孤独'); await sleep(100);
  await page2.click('#btnSearchDouban'); await sleep(400);
  // 不能用 :nth-child —— 本地查重命中会在候选前面插一行，序号会错位
  const picksH = await page2.$$('#addResults .db-row .db-pick');
  await picksH[1].click(); await sleep(400);
  const f2 = await page2.evaluate(() => ({
    t: document.getElementById('mTitle').value,
    sub: document.getElementById('mSubtitle').value,
    pub: document.getElementById('mPublisher').value,
  }));
  ok('H4b 豆瓣标题拆分为标题/副标题并与出版社自动填入手动表单',
    f2.t === '百年孤独（另一版本）' && f2.sub === '纪念版' && f2.pub === '测试出版社', JSON.stringify(f2));
  await page2.click('#btnManualAdd'); await sleep(800);
  const savedSplit = await page2.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (d.added || [])[(d.added || []).length - 1] || {};
    return { title: b.title, subtitle: b.subtitle };
  });
  ok('H4c 入库书籍标题/副标题已拆分保存', savedSplit.title === '百年孤独（另一版本）' && savedSplit.subtitle === '纪念版', JSON.stringify(savedSplit));
  await page2.evaluate(() => {
    const i = document.getElementById('searchInput');
    i.value = '另一版本'; i.dispatchEvent(new Event('input'));
  }); await sleep(300);
  await page2.click('.grid .card .cover'); await sleep(400);
  const subH = await page2.$eval('#detailPanel .d-sub', n => n.textContent.trim());
  ok('H10 详情卡显示候选行拆出的副标题', subH === '纪念版', subH);
  const dStyle = await page2.evaluate(() => {
    const m = document.querySelector('#detailPanel .d-meta');
    const h = document.querySelector('#detailPanel .d-hairline');
    const v = document.querySelector('#detailPanel .d-meta .m-value');
    /* 分类行现在是纯文本（与 m-value 同类），量最后一行 .m-value 的高度对齐 */
    const vals = [...document.querySelectorAll('#detailPanel .d-meta .m-value')];
    const last = vals[vals.length - 1];
    return { gap: getComputedStyle(m).rowGap,
             hair: getComputedStyle(h).marginTop,
             valH: Math.round(v.getBoundingClientRect().height),
             lastH: Math.round(last.getBoundingClientRect().height),
             n: vals.length };
  });
  ok('H11 元数据紧凑 + 分类/定价/购买价与文本行等高（同为纯文本 20px）', dStyle.gap === '6px' &&
    dStyle.hair === '12px' && dStyle.lastH === dStyle.valH && dStyle.n === 10, JSON.stringify(dStyle));
  await page2.keyboard.press('Escape'); await sleep(200);
  ok('H9 在线路径无 JS 报错', err2.filter(function (e) {
    return e.indexOf('Failed to load resource') === -1;
  }).length === 0, err2.join(' | ').slice(0, 300));

  /* ---------- 场景 Q：搜索限流 ----------
     豆瓣软拦截时聚合页回 {"total":0,"error_info":"搜索访问太频繁。"}，代理退化成 suggest：
     候选只剩最匹配一条、没有 abstract、标题没冒号。页面必须显式提示「限流」，否则用户会
     以为「豆瓣上只有这一版」。 */
  await page2.evaluate(() => {
    localStorage.setItem('booklib.v1', JSON.stringify({
      status: {}, g: { list: null, map: {} }, cover: {}, deleted: [], added: [],
    }));
  });
  await page2.reload({ waitUntil: 'load' });
  await sleep(600);
  await page2.click('#btnAdd'); await sleep(250);
  await page2.type('#addTitle', '限流测试书'); await sleep(100);
  await page2.click('#btnSearchDouban'); await sleep(900);
  const limUI = await page2.evaluate(() => ({
    head: document.getElementById('addResultHead').textContent,
    sub: (document.querySelector('#addResults .db-row .db-sub') || {}).textContent || '',
  }));
  ok('Q1 限流时结果头显式提示「限流」', limUI.head.indexOf('限流') > -1, JSON.stringify(limUI));
  ok('Q2 限流时降级候选行不显示副标题（不把「没冒号」当成「没有副标题」）',
    limUI.sub === '', JSON.stringify(limUI));

  /* ---------- 场景 R：封面只存云端（本地不落盘、不写 IndexedDB） ----------
     封面只暂存在内存 coverCache（dataURL），云同步上传成 covers/cloud/<书id>.jpg 后丢弃原图；
     本地不写 covers/ 目录，也不再把封面写进 IndexedDB。旧版 IndexedDB / localStorage 里遗留的
     dataURL 启动时读进内存并清空旧库，随后随云同步迁移到云端。
     这一场景锁死五件事：遗留 dataURL 被清出 localStorage（R1）、云同步前仍能临时显示（R2）、
     路径封面不被误迁（R3）、旧 IDB 封面读入内存且旧库被清空（R4）、localStorage 体积回落（R5）、
     删书后不会在本地留下残留封面（R6）。 */
  const TINY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  /* 约 159KB 的合成 dataURL：只为撑出「localStorage 曾经装不下」的量级，不要求能解码 */
  const BIG = 'data:image/png;base64,' +
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='.repeat(1500);

  /* 从页面上下文直接操作同一个 IDB（file:// 下与页面同源，实测可用） */
  const idbClear = () => page2.evaluate(() => new Promise(res => {
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('covers'); };
    rq.onerror = () => res(false);
    rq.onsuccess = () => {
      const db = rq.result, tx = db.transaction('covers', 'readwrite');
      tx.objectStore('covers').clear();
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    };
  }));
  const idbKeys = () => page2.evaluate(() => new Promise(res => {
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('covers'); };
    rq.onerror = () => res(null);
    rq.onsuccess = () => {
      const db = rq.result, out = [];
      const c = db.transaction('covers', 'readonly').objectStore('covers').openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (cur) { out.push(cur.key); cur.continue(); } else { db.close(); res(out.sort()); }
      };
      c.onerror = () => { db.close(); res(null); };
    };
  }));
  const idbPut = ents => page2.evaluate(e => new Promise(res => {
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('covers'); };
    rq.onerror = () => res(false);
    rq.onsuccess = () => {
      const db = rq.result, tx = db.transaction('covers', 'readwrite'), os = tx.objectStore('covers');
      e.forEach(p => os.put(p[1], p[0]));
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    };
  }), ents);

  await idbClear();
  await idbPut([['b-idb-3', TINY], ['b-idb-4', TINY]]);
  await page2.evaluate(d => localStorage.setItem('booklib.v1', JSON.stringify(d)), {
    status: {}, g: { list: null, map: {} }, deleted: [],
    cover: { 'b-idb-1': BIG, 'b-idb-2': 'covers/b-idb-2.jpg' },
    added: [
      { id: 'b-idb-1', title: '遗留 dataURL 封面', author: '', cover: '' },
      { id: 'b-idb-2', title: '路径封面', author: '', cover: '' },
      { id: 'b-idb-3', title: 'IDB 里已有封面', author: '', cover: '' },
      { id: 'b-idb-4', title: '待删除的书', author: '', cover: '' },
    ],
  });
  await page2.reload({ waitUntil: 'load' });
  await sleep(700);

  const afterR = await page2.evaluate(() => {
    const raw = localStorage.getItem('booklib.v1') || '{}';
    const s = JSON.parse(raw);
    const src = id => {
      const img = document.querySelector('article.card[data-id="' + id + '"] .cover img');
      return img ? img.getAttribute('src') : null;
    };
    return {
      raw: raw.length,
      coverKeys: Object.keys(s.cover || {}),
      lsHasDataUrl: Object.keys(s.cover || {}).some(k => String(s.cover[k]).indexOf('data:') === 0),
      src1: src('b-idb-1'),
      path2: (s.cover || {})['b-idb-2'] || null,
      src3: src('b-idb-3'),
    };
  });
  const idbAfterR = await idbKeys();
  ok('R1 遗留 dataURL 已清出 localStorage（封面只存内存 / 云端）',
    !afterR.lsHasDataUrl && afterR.coverKeys.indexOf('b-idb-1') === -1,
    JSON.stringify(afterR.coverKeys));
  ok('R2 云同步前封面仍能从内存临时显示',
    afterR.src1 === BIG, String(afterR.src1).slice(0, 40));
  ok('R3 路径封面不被误迁（小字符串仍留在 localStorage）',
    afterR.path2 === 'covers/b-idb-2.jpg', String(afterR.path2));
  ok('R4 旧 IndexedDB 封面读入内存并立即清空旧库（本地不再存封面）',
    afterR.src3 === TINY && Array.isArray(idbAfterR) && idbAfterR.length === 0,
    JSON.stringify({ src3: String(afterR.src3).slice(0, 24), keys: idbAfterR }));
  ok('R5 localStorage 体积已回落（大 dataURL 不再计入）',
    afterR.raw < 5000, afterR.raw + ' 字节（迁走前约 ' + BIG.length + '）');

  /* 删书 → 旧封面缓存与列表都跟着清；IndexedDB 保持为空（本地不再存封面） */
  await page2.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1'));
    s.added = s.added.filter(b => b.id !== 'b-idb-4');
    localStorage.setItem('booklib.v1', JSON.stringify(s));
  });
  await page2.reload({ waitUntil: 'load' });
  await sleep(700);
  const keysAfterDel = await idbKeys();
  ok('R6 删书后本地不留封面（IndexedDB 保持为空）',
    Array.isArray(keysAfterDel) && keysAfterDel.length === 0,
    JSON.stringify(keysAfterDel));

  await page2.evaluate(() => { localStorage.removeItem('booklib.v1'); });
  await page2.close();

  /* ---------- 场景 T：口令 + 自动同步（「完全在线」的写入链路） ----------
     云端写入不再直连 GitHub，而是带口令走 Worker 的 /gh/*。用假 Worker 锁死五件事：
     改动后自动推送（防抖，不用点按钮）、请求带 X-Book-Key、推上去的内容含本次改动、
     成功后清掉「待同步」标记、以及不会无限重复提交（合并云端不算改动）。 */
  const page3 = await browser.newPage();
  const err3 = [];
  page3.on('pageerror', e => err3.push('pageerror: ' + e.message));
  page3.on('console', m => { if (m.type() === 'error') err3.push('console: ' + m.text()); });
  await page3.setViewport({ width: 1440, height: 800 });
  await page3.goto(URL_ONLINE, { waitUntil: 'load' });
  await sleep(300);
  await page3.evaluate(d => {
    localStorage.setItem('booklib.v1', JSON.stringify(d));
    localStorage.setItem('booklib.cloud', JSON.stringify({ key: 'test-key' }));
    localStorage.setItem('booklib.doubancloud', JSON.stringify({ url: 'http://127.0.0.1:9999' }));
  }, FIXTURE);
  await page3.reload({ waitUntil: 'load' });
  await sleep(700);
  const t0 = await page3.evaluate(() => document.getElementById('cloudState').textContent);
  ok('T0 存了口令后页头显示「已连接云端」', t0 === '已连接云端', t0);

  /* 改一本的状态 → saveStore 标脏 → 4s 防抖后自动推送。按 data-id 点名，
     不用「第一张卡」——默认按出版日期倒序，第一张是 b-1010 不是 b-1001 */
  await page3.evaluate(() => {
    const c = [...document.querySelectorAll('.grid .card')].find(x => x.dataset.id === 'b-1001');
    c.querySelector('.info').click();
  });
  await sleep(250);
  await page3.click('#statusOverlay .status-opt[data-status="pending"]'); await sleep(250);
  ok('T1 改动后本机进入「待同步」（DIRTY 落盘）',
    (await page3.evaluate(() => localStorage.getItem('booklib.dirty'))) === '1');
  await sleep(7000);
  const tPuts = ghLog.filter(x => x.method === 'PUT' && x.path === 'data/library.json');
  ok('T2 防抖后自动推送书库（无需点「立即同步」）', tPuts.length === 1,
    JSON.stringify(ghLog.map(x => x.method + ' ' + x.path)));
  ok('T3 推送请求带口令 X-Book-Key', tPuts.length > 0 && tPuts[0].key === 'test-key',
    tPuts.length ? tPuts[0].key : '（没有 PUT）');
  let tPayload = null;
  try { tPayload = JSON.parse(Buffer.from(tPuts[0].body, 'base64').toString('utf8')); } catch (e) {}
  ok('T4 推送内容含本次改动（10 本书 + 状态已改）',
    !!tPayload && tPayload.added.length === 10 && tPayload.status['b-1001'] === 'pending',
    tPayload ? JSON.stringify({ n: tPayload.added.length, st: tPayload.status['b-1001'] }) : '（解析失败）');
  ok('T5 推送成功后清掉「待同步」标记',
    (await page3.evaluate(() => localStorage.getItem('booklib.dirty'))) === null);
  ok('T6 同步状态回到「已同步」',
    (await page3.evaluate(() => document.getElementById('cloudState').textContent)) === '已同步');
  ok('T9 页脚「数据更新」随同步时间刷新（不再读底册静态时间）',
    /^数据更新 \d{4}-\d{2}-\d{2} \d{2}:\d\d$/.test(
      await page3.evaluate(() => document.getElementById('footUpdated').textContent)),
    await page3.evaluate(() => document.getElementById('footUpdated').textContent));
  const tPutsBefore = ghLog.filter(x => x.method === 'PUT').length;
  await sleep(6000);
  const tPutsAfter = ghLog.filter(x => x.method === 'PUT').length;
  ok('T7 不会无限重复提交（合并云端不算改动）', tPutsAfter === tPutsBefore,
    tPutsBefore + ' -> ' + tPutsAfter);
  ok('T8 自动同步链路无 JS 报错', err3.filter(function (e) {
    return e.indexOf('ERR_CONNECTION_REFUSED') === -1 && e.indexOf('Failed to load resource') === -1;
  }).length === 0, err3.join(' | ').slice(0, 300));
  await page3.evaluate(() => {
    ['booklib.v1', 'booklib.cloud', 'booklib.doubancloud', 'booklib.dirty'].forEach(function (k) {
      localStorage.removeItem(k);
    });
  });
  await page3.close();

  /* ---------- 场景 U：增量同步（封面指纹跳过 + 无变化不重写 library.json）----------
     过去每轮同步把所有 dataURL 封面逐张串行重传（95 张 × 2~3s ≈ 3~5 分钟），哪怕只改了
     一本书的状态；library.json 也因 savedAt 每次不同而必定重写。现在：
     ① 封面本地算 git blob sha（与 /gh/list 回的云端 sha 同算法）→ 一致即跳过；
     ② 除 savedAt 外内容没变 → library.json 不重写（不产生空提交）；
     ③ 真要传的封面 4 路并行。 */
  const page4 = await browser.newPage();
  const err4 = [];
  page4.on('pageerror', e => err4.push('pageerror: ' + e.message));
  page4.on('console', m => { if (m.type() === 'error') err4.push('console: ' + m.text()); });
  await page4.setViewport({ width: 1440, height: 800 });
  await page4.goto(URL_ONLINE, { waitUntil: 'load' });
  await sleep(300);
  /* 重置假 Worker：T 场景推上去的快照会污染合并结果（added 并集会把 T 的 10 本书
     带进 U 的 payload，「内容没变」就永远不成立） */
  cloudFiles['data/library.json'] = JSON.stringify({ status: {}, added: [],
    g: { list: null, map: {} }, deleted: [], cover: {}, savedAt: '2026-01-01T00:00:00.000Z' });
  Object.keys(cloudFiles).forEach(k => { if (k.indexOf('covers/') === 0) delete cloudFiles[k]; });
  Object.keys(cloudSha).forEach(k => { delete cloudSha[k]; });
  ghLog.length = 0;
  /* 两张内容不同的 1x1 gif（末字节差 1 → sha 必不同） */
  const CV1 = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const CV2 = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA8';
  const CV1b = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA9';
  const putCount = p => ghLog.filter(x => x.method === 'PUT' && x.path === p).length;
  /* 预置 IDB（先清掉 R 场景残留的 b-idb-3 —— 否则启动 pruneOverlay 清它时把本库标脏，
     4s 后自发一轮 autoPush，与下面的手动同步计数撞车）与 localStorage */
  await page4.evaluate(v => new Promise(res => {
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('covers'); };
    rq.onsuccess = () => {
      const db = rq.result, tx = db.transaction('covers', 'readwrite'), os = tx.objectStore('covers');
      os.clear(); os.put(v.a, 'b-2001'); os.put(v.b, 'b-2002');
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    };
  }), { a: CV1, b: CV2 });
  await page4.evaluate(d => {
    localStorage.setItem('booklib.v1', JSON.stringify(d));
    localStorage.setItem('booklib.cloud', JSON.stringify({ key: 'test-key' }));
    localStorage.setItem('booklib.doubancloud', JSON.stringify({ url: 'http://127.0.0.1:9999' }));
  }, { status: {}, g: { list: null, map: {} }, deleted: [],
    /* b-2003 只有云端路径引用（无原图）→ 锁「未存原图」计数，防止 pathDirect 再被漏算 */
    cover: { 'b-2003': 'covers/cloud/b-2003.jpg' },
    added: [
      { id: 'b-2001', title: '增量同步测试甲', author: '', cover: '' },
      { id: 'b-2002', title: '增量同步测试乙', author: '', cover: '' },
      { id: 'b-2003', title: '仅路径封面书', author: '', cover: '' },
    ] });
  await page4.reload({ waitUntil: 'load' });
  await sleep(900);
  /* U1 首次同步：云端没有这两张封面 → 全部上传，library.json 也写 */
  await page4.evaluate(() => document.getElementById('btnCloudUp').click());
  await sleep(1500);
  ok('U1 首次同步：两张封面与 library.json 都上传',
    putCount('covers/cloud/b-2001.jpg') === 1 && putCount('covers/cloud/b-2002.jpg') === 1 &&
    putCount('data/library.json') === 1,
    JSON.stringify({ a: putCount('covers/cloud/b-2001.jpg'), b: putCount('covers/cloud/b-2002.jpg'),
      d: putCount('data/library.json') }));
  const noteU1 = await page4.evaluate(() => document.getElementById('cloudNote').textContent);
  ok('U1b 同步文案含「封面：新传 2 张」（三类计数口径）',
    noteU1.indexOf('封面：新传 2 张') > -1 && noteU1.indexOf('跳过') === -1, noteU1);
  ok('U1c 三类计数含「未存原图 1 张」（仅云端路径引用也计入总数）',
    noteU1.indexOf('未存原图 1 张') > -1, noteU1);
  const u1Local = await page4.evaluate(() => new Promise(res => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const out = { cover: s.cover || {}, keys: [] };
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onupgradeneeded = () => { rq.result.createObjectStore('covers'); };
    rq.onerror = () => res(out);
    rq.onsuccess = () => {
      const db = rq.result;
      const c = db.transaction('covers', 'readonly').objectStore('covers').openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (cur) { out.keys.push(cur.key); cur.continue(); } else { db.close(); res(out); }
      };
      c.onerror = () => { db.close(); res(out); };
    };
  }));
  ok('U1d 封面同步成功后本地改指云端路径，且 IndexedDB 不再保留原图',
    u1Local.cover['b-2001'] === 'covers/cloud/b-2001.jpg' &&
    u1Local.cover['b-2002'] === 'covers/cloud/b-2002.jpg' &&
    u1Local.keys.length === 0,
    JSON.stringify(u1Local));
  const u1Src = await page4.evaluate(() => {
    const img = document.querySelector('.grid .card[data-id="b-2001"] .cover img');
    return img ? (img.getAttribute('src') || '') : '';
  });
  ok('U1e 同步后当前会话仍用内存预览显示封面（不立即切到尚未部署的云端地址）',
    u1Src.indexOf('data:image/') === 0, u1Src.slice(0, 40));
  const u1Retry = await page4.evaluate(() => {
    const pv = document.querySelector('.grid .card[data-id="b-2001"] .cover img');
    const cloud = document.querySelector('.grid .card[data-id="b-2003"] .cover img');
    const base = cloud ? cloud.getAttribute('data-cover-base') : null;
    const previewBase = pv ? pv.getAttribute('data-cover-base') : null;
    if (cloud) cloud.dispatchEvent(new Event('error', { bubbles: false }));
    return {
      base: base,
      previewBase: previewBase,
      retry: cloud ? cloud.getAttribute('data-cover-retry') : null,
      wait: cloud ? cloud.classList.contains('cover-wait') : false
    };
  });
  ok('U1f 云端路径封面带重试基址并在破图时进入等待重试（内存预览不重复存 dataURL）',
    u1Retry.base === 'covers/cloud/b-2003.jpg' && u1Retry.previewBase === null &&
    parseInt(u1Retry.retry || '0', 10) >= 1 && u1Retry.wait, JSON.stringify(u1Retry));
  /* U2 内容没变：封面按指纹跳过、library.json 只差 savedAt → 全程零上传 */
  const b2 = { a: putCount('covers/cloud/b-2001.jpg'), b: putCount('covers/cloud/b-2002.jpg'),
    d: putCount('data/library.json') };
  await page4.evaluate(() => document.getElementById('btnCloudUp').click());
  await sleep(1500);
  ok('U2 内容没变：封面跳过 + library.json 不重写（零新增 PUT）',
    putCount('covers/cloud/b-2001.jpg') === b2.a && putCount('covers/cloud/b-2002.jpg') === b2.b &&
    putCount('data/library.json') === b2.d,
    JSON.stringify({ before: b2, after: { a: putCount('covers/cloud/b-2001.jpg'),
      b: putCount('covers/cloud/b-2002.jpg'), d: putCount('data/library.json') } }));
  ok('U2b 同步完成后无待同步标记',
    (await page4.evaluate(() => localStorage.getItem('booklib.dirty'))) === null);
  const noteU2 = await page4.evaluate(() => document.getElementById('cloudNote').textContent);
  ok('U2c 文案 =「云端已是最新 + 未存原图 3 张」，不再出现「跳过」',
    noteU2.indexOf('云端已是最新') > -1 && noteU2.indexOf('未存原图 3 张') > -1 &&
    noteU2.indexOf('跳过') === -1, noteU2);
  ok('U2d 同步文案不含 emoji（全项目 UI 无 emoji 口径）',
    !/[\u{1F300}-\u{1FAFF}\u{2705}\u{26A0}\u{2601}]/u.test(noteU2) &&
    !/[\u{1F300}-\u{1FAFF}\u{2705}\u{26A0}\u{2601}]/u.test(noteU1), noteU2);
  /* U3 换掉 b-2001 的封面（重载让 coverCache 读到新 IDB 值）：只有它重传，
     另一张仍跳过；封面路径没变 → library.json 也不重写 */
  await page4.evaluate(v => new Promise(res => {
    const rq = indexedDB.open('booklib.covers', 1);
    rq.onsuccess = () => {
      const db = rq.result, tx = db.transaction('covers', 'readwrite');
      tx.objectStore('covers').put(v, 'b-2001');
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    };
  }), CV1b);
  await page4.reload({ waitUntil: 'load' });
  await sleep(900);
  const b3 = { a: putCount('covers/cloud/b-2001.jpg'), b: putCount('covers/cloud/b-2002.jpg'),
    d: putCount('data/library.json') };
  await page4.evaluate(() => document.getElementById('btnCloudUp').click());
  await sleep(1500);
  ok('U3 只重传内容变过的那一张（另一张照旧跳过）',
    putCount('covers/cloud/b-2001.jpg') === b3.a + 1 &&
    putCount('covers/cloud/b-2002.jpg') === b3.b,
    JSON.stringify({ before: b3, a: putCount('covers/cloud/b-2001.jpg'),
      b: putCount('covers/cloud/b-2002.jpg') }));
  ok('U3b 封面内容变了但路径没变：library.json 不重写',
    putCount('data/library.json') === b3.d,
    b3.d + ' -> ' + putCount('data/library.json'));
  /* U4 再来一轮：又回到全跳过（收敛态） */
  const b4 = { a: putCount('covers/cloud/b-2001.jpg'), d: putCount('data/library.json') };
  await page4.evaluate(() => document.getElementById('btnCloudUp').click());
  await sleep(1500);
  ok('U4 收敛：后续同步零新增 PUT',
    putCount('covers/cloud/b-2001.jpg') === b4.a && putCount('data/library.json') === b4.d,
    JSON.stringify({ before: b4, after: { a: putCount('covers/cloud/b-2001.jpg'),
      d: putCount('data/library.json') } }));
  /* U6：云端显式 outOfPrint:false 要覆盖本机旧的 true（撤下绝版必须能同步清掉本机标签） */
  await page4.evaluate(d => {
    localStorage.setItem('booklib.v1', JSON.stringify(d));
    localStorage.setItem('booklib.cloud', JSON.stringify({ key: 'test-key' }));
    localStorage.setItem('booklib.doubancloud', JSON.stringify({ url: 'http://127.0.0.1:9999' }));
  }, { status: {}, g: { list: null, map: {} }, deleted: [], cover: {},
    added: [{ id: 'b-2001', title: '增量同步测试甲', author: '', cover: '', outOfPrint: true }] });
  cloudFiles['data/library.json'] = JSON.stringify({
    status: {}, g: { list: null, map: {} }, deleted: [], cover: {}, savedAt: '2026-01-01T00:00:00.000Z',
    added: [{ id: 'b-2001', title: '增量同步测试甲', author: '', cover: '', outOfPrint: false }]
  });
  await page4.reload({ waitUntil: 'load' });
  await sleep(900);
  const u6 = await page4.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.id === 'b-2001') || {};
    return { oop: b.outOfPrint, hasLabel: !!document.querySelector('.grid .card[data-id="b-2001"] .oop') };
  });
  ok('U6 云端 outOfPrint:false 清除本机旧 true（绝版撤下生效）',
    u6.oop === undefined && !u6.hasLabel, JSON.stringify(u6));
  /* ---------- 场景 V：出版社误并出版日期的启动自愈 ----------
     豆瓣部分条目日期标签是「出版时间」，旧 Worker 解析不认识 → 被当续行拼进 publisher。
     锁死：启动时 publisher 去掉日期尾巴、pubDate 补上、社名与年份原样保留。 */
  await page4.evaluate(d => {
    localStorage.setItem('booklib.v1', JSON.stringify(d));
  }, { status: {}, g: { list: null, map: {} }, deleted: [], cover: {},
    added: [
      { id: 'b-3001', title: '西藏', publisher: '中国地图出版社 / 出版时间: 2016-8',
        pubDate: null, year: 2016, pages: 424 },
      { id: 'b-3002', title: '没污染的书', publisher: '中信出版社', pubDate: '2014-10', year: 2014 },
      { id: 'b-3003', title: '日期标签变体', publisher: '某某出版社 / 出版时间：2019年3月', pubDate: null, year: 2019 },
      { id: 'b-3004', title: 'pubDate 已有值不覆盖', publisher: '某某出版社 / 出版时间: 2020-5', pubDate: '2020-05', year: 2020 },
    ] });
  await page4.reload({ waitUntil: 'load' });
  await sleep(900);
  const healed = await page4.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('booklib.v1'));
    const get = id => s.added.find(b => b.id === id);
    return {
      tibet: get('b-3001'), clean: get('b-3002'),
      variant: get('b-3003'), kept: get('b-3004'),
    };
  });
  ok('V1 《西藏》社名去尾、日期拆进 pubDate',
    healed.tibet.publisher === '中国地图出版社' && healed.tibet.pubDate === '2016-08' &&
    healed.tibet.year === 2016 && healed.tibet.pages === 424,
    JSON.stringify({ p: healed.tibet.publisher, d: healed.tibet.pubDate }));
  ok('V2 无污染书原样保留', healed.clean.publisher === '中信出版社' && healed.clean.pubDate === '2014-10',
    JSON.stringify({ p: healed.clean.publisher, d: healed.clean.pubDate }));
  ok('V3 中文日期变体「2019年3月」也拆',
    healed.variant.publisher === '某某出版社' && healed.variant.pubDate === '2019-03',
    JSON.stringify({ p: healed.variant.publisher, d: healed.variant.pubDate }));
  ok('V4 pubDate 已有值不被自愈覆盖（社名照拆）',
    healed.kept.publisher === '某某出版社' && healed.kept.pubDate === '2020-05',
    JSON.stringify({ p: healed.kept.publisher, d: healed.kept.pubDate }));
  ok('U5 增量同步链路无 JS 报错', err4.filter(function (e) {
    return e.indexOf('ERR_CONNECTION_REFUSED') === -1 && e.indexOf('Failed to load resource') === -1;
  }).length === 0, err4.join(' | ').slice(0, 300));
  await page4.evaluate(() => {
    ['booklib.v1', 'booklib.cloud', 'booklib.doubancloud', 'booklib.dirty'].forEach(function (k) {
      localStorage.removeItem(k);
    });
  });
  await page4.close();
  /* ---------- 场景 X：绝版标签改为手动选择（不再有自动查询/扩展桥接） ---------- */
  const page5 = await browser.newPage();
  const err5 = [];
  page5.on('pageerror', e => err5.push('pageerror: ' + e.message));
  page5.on('console', m => { if (m.type() === 'error') err5.push('console: ' + m.text()); });
  await page5.setViewport({ width: 1440, height: 800 });
  await page5.goto(URL_ONLINE, { waitUntil: 'load' });
  await sleep(300);
  cloudFiles['data/library.json'] = JSON.stringify({ status: {}, added: [],
    g: { list: null, map: {} }, deleted: [], cover: {}, savedAt: '2026-01-01T00:00:00.000Z' });
  await page5.evaluate(() => {
    ['booklib.v1', 'booklib.cloud', 'booklib.doubancloud', 'booklib.dirty'].forEach(function (k) {
      localStorage.removeItem(k);
    });
  });
  await page5.reload({ waitUntil: 'load' });
  await sleep(900);
  await page5.click('#btnCloud'); await sleep(400);
  const x1 = await page5.evaluate(() => ({
    open: !document.getElementById('cloudOverlay').hidden,
    hasDzySec: !!document.getElementById('dzySec'),
    hasDzyFold: !!document.getElementById('dzyFold'),
    hasDzyCheck: !!document.getElementById('btnDzyCheck'),
    secTitles: [...document.querySelectorAll('#cloudOverlay .cloud-sec-title')].map(x => x.textContent.trim()).join(','),
    hasToast: !!document.getElementById('oopToast'),
  }));
  ok('X1 云同步弹层仅剩「云端书库口令 / 豆瓣云端服务」，无多抓鱼服务区与提示条',
    x1.open && !x1.hasDzySec && !x1.hasDzyFold && !x1.hasDzyCheck &&
    x1.secTitles === '云端书库口令,豆瓣云端服务' && !x1.hasToast, JSON.stringify(x1));
  await page5.keyboard.press('Escape'); await sleep(200);

  const addBook = async (title, oopVal) => {
    await page5.click('#btnAdd');
    await page5.waitForFunction(() => !document.getElementById('addOverlay').hidden);
    await sleep(200);
    await page5.type('#mTitle', title);
    if (oopVal) {
      await page5.click('#mOopBtn'); await sleep(120);
      await page5.click('#mOopPop .opt-item[data-opt-value="' + oopVal + '"]'); await sleep(120);
    }
    await page5.click('#btnManualAdd');
    await page5.waitForFunction(() => document.getElementById('addOverlay').hidden);
    await sleep(200);
  };
  const bookState = title => page5.evaluate(t => {
    const s = JSON.parse(localStorage.getItem('booklib.v1') || '{}');
    const b = (s.added || []).find(x => x.title === t) || {};
    const card = [...document.querySelectorAll('.grid .card')].find(c => c.dataset.id === b.id);
    const tag = card && card.querySelector('.oop');
    return { id: b.id, oop: b.outOfPrint, hasTag: !!tag, tagText: tag ? tag.textContent : '' };
  }, title);

  await addBook('手动绝版测试书', '1');
  const x2 = await bookState('手动绝版测试书');
  ok('X2 手动录入选「是」→ outOfPrint:true，书卡显示绝版标签',
    x2.oop === true && x2.hasTag && x2.tagText === '绝版', JSON.stringify(x2));

  await addBook('手动非绝版测试书', '');
  const x3 = await bookState('手动非绝版测试书');
  ok('X3 手动录入默认「否」→ outOfPrint:false，不显示绝版标签',
    x3.oop === false && !x3.hasTag, JSON.stringify(x3));

  await page5.evaluate(() => {
    const card = [...document.querySelectorAll('.grid .card')].find(c => c.querySelector('.c-title').childNodes[0].textContent.trim() === '手动绝版测试书');
    if (card) card.querySelector('.cover').click();
  }); await sleep(300);
  await page5.click('#dEdit'); await sleep(250);
  const x4pre = await page5.evaluate(() => ({
    val: document.getElementById('edOutOfPrint').value,
    text: document.querySelector('#edOutOfPrintBtn .d-combo-text').textContent.trim(),
    label: [...document.querySelectorAll('#detailPanel .d-form .m-row > .m-label')].map(x => x.textContent.trim()).filter(x => x === '绝版').length,
  }));
  ok('X4 详情编辑卡片含「绝版」圆角选择器且预填当前值「是」',
    x4pre.val === '1' && x4pre.text === '是' && x4pre.label === 1, JSON.stringify(x4pre));
  await page5.click('#edOutOfPrintBtn'); await sleep(120);
  await page5.click('#edOutOfPrintPop .opt-item[data-opt-value="0"]'); await sleep(120);
  await page5.click('#dEditSave'); await sleep(350);
  const x4no = await bookState('手动绝版测试书');
  ok('X4b 编辑选「否」保存 → outOfPrint:false 且绝版标签撤下',
    x4no.oop === false && !x4no.hasTag, JSON.stringify(x4no));
  await page5.click('#dEdit'); await sleep(250);
  await page5.click('#edOutOfPrintBtn'); await sleep(120);
  await page5.click('#edOutOfPrintPop .opt-item[data-opt-value="1"]'); await sleep(120);
  await page5.click('#dEditSave'); await sleep(350);
  const x4yes = await bookState('手动绝版测试书');
  ok('X4c 编辑再选「是」保存 → outOfPrint:true 且绝版标签恢复',
    x4yes.oop === true && x4yes.hasTag && x4yes.tagText === '绝版', JSON.stringify(x4yes));
  await page5.keyboard.press('Escape'); await sleep(150);

  ok('X5 手动绝版链路无 JS 报错', err5.filter(function (e) {
    return e.indexOf('ERR_CONNECTION_REFUSED') === -1 && e.indexOf('Failed to load resource') === -1;
  }).length === 0, err5.join(' | ').slice(0, 300));
  await page5.evaluate(() => {
    ['booklib.v1', 'booklib.cloud', 'booklib.doubancloud', 'booklib.dirty'].forEach(function (k) {
      localStorage.removeItem(k);
    });
  });
  await page5.close();
  mock.close();

  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) { console.log('失败项：\n - ' + fails.join('\n - ')); process.exitCode = 1; }
  await browser.close();
})().catch(e => { console.error('SMOKE CRASH: ' + e.message); process.exit(1); });
