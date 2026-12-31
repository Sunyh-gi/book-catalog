/* ============================================================
 * 藏书阁 · 移动端触屏交互检查
 * ------------------------------------------------------------
 * 用法（PowerShell）：
 *   $env:NODE_PATH = "$env:USERPROFILE\.workbuddy\binaries\node\workspace\node_modules"
 *   & <node.exe> _touch_check.js
 * 可用环境变量：EDGE_PATH（默认系统 Edge 路径）
 * 被测对象：file://.../index.html?svc=...（svc 指向死端口，强制豆瓣离线）
 *
 * 为什么单独一个：
 *   _layout_check.js 盯版式（1440 定稿口径）、_smoke.js 盯功能（也是 1440 视口），
 *   两个都跑在桌面档 —— ≤1023px 那一整层（抽屉、滑动手势、长按、触屏反馈）
 *   一直没有常驻检查。2026-09-30 那次「CSS 媒体查询写了，但 ☰ 按钮和切换脚本没落地」
 *   就是这么漏过去的：桌面档全绿，手机上导航根本唤不出来。
 *
 * ⚠ 触摸必须用 CDP Input.dispatchTouchEvent 真实派发：page.click / page.tap
 *   走的是鼠标事件，测不到任何 touch 分支（拖不动抽屉、长按不触发）。
 * ⚠ setViewport 会把 touch 模拟关掉，每次切换视口后都要重新开。
 * ============================================================ */
const puppeteer = require('puppeteer-core');
const path = require('path');

const ROOT = path.join(__dirname, '..');   /* 工具在 tools/，项目根在上一层 */
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
/* 与 _smoke.js 同一套隔离手法：svc 指向不存在的端口 → 豆瓣探测只试它、不兜底，
   既不依赖真实云端，也不会去连内置的云端代理地址 */
const PAGE_URL = 'file:///' + path.join(ROOT, 'index.html').replace(/\\/g, '/') + '?svc=http://127.0.0.1:59999';

/* 12 本，标题互不相同 —— 长按那条用例要断言「面板指向的正是被按住的那本」 */
const TITLES = ['百年孤独', '人类简史', '活着', '置身事内', '波斯札记', '世界小史',
  '城南旧事', '一九八四', '四川', '青海', '魏晋南北朝', '地道风物003'];
const CATS = [['社会科学', '文学'], ['自然科学', '物理学'], ['社会科学', '历史学'], ['社会科学', '社会学']];
/* ⚠ 上面 12 本最长 8 字，390 档（卡片 110px / 书名 13px）**一行就放得下** ——
   场景 G 要测「书名折行时绿点位置」，必须有本会折行的书，故另加一本 9 字长书名。
   pubDate 取最早 → 默认排序（出版日期新→旧）把它压到最后，不影响首卡用例 */
const LONG_TITLE_BOOK = {
  id: 'b-2999', title: '地道风物012·火锅', subtitle: '', author: '[中] 中国国家地理', translator: '',
  publisher: '中信出版社', year: 2019, pubDate: '2019-01', pages: 260, binding: '平装', isbn: '',
  cat1: '社会科学', cat2: '地理学', series: '', status: 'owned', addedAt: '2026-09-21', doubanUrl: '', cover: ''
};
const FIXTURE = {
  status: {},
  added: TITLES.map(function (t, i) {
    return {
      id: 'b-' + (2001 + i), title: t, subtitle: i === 0 ? '副标题测试' : '', author: '[美] 作者' + (i + 1), translator: '',
      publisher: '南海出版公司', year: 2020, pubDate: '2020-' + String(12 - i).padStart(2, '0'),
      pages: 300, binding: '平装', isbn: '', cat1: CATS[i % 4][0], cat2: CATS[i % 4][1], series: '',
      status: i % 3 === 0 ? 'pending' : 'owned', addedAt: '2026-09-21', doubanUrl: '', cover: ''
    };
  }).concat([LONG_TITLE_BOOK]),
  g: { list: null, map: {} }, cover: {}, deleted: []
};

let pass = 0, fail = 0;
const fails = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; const msg = name + (extra ? ' :: ' + extra : ''); fails.push(msg); console.log('  FAIL ' + msg); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(PAGE_URL, { waitUntil: 'load' });
  await sleep(300);
  await page.evaluate(() => localStorage.removeItem('booklib.v1'));
  await page.evaluate(d => localStorage.setItem('booklib.v1', JSON.stringify(d)), FIXTURE);
  await page.reload({ waitUntil: 'load' });
  await sleep(500);

  const cdp = await page.target().createCDPSession();
  async function useMobile(w, h) {
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    /* setViewport 会顺带关掉 touch 模拟，必须补开，否则派发的 touch 事件被丢弃 */
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await sleep(400);
  }
  const tStart = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  const tMove = (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
  const tEnd = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  /* 12 步 × 16ms ≈ 200ms —— 慢速拖动。快甩会走「速度 > 0.45 即关」那条分支，
     想测「位移不够就弹回」的用例必须用慢速，否则量到的是速度而不是位移 */
  async function swipe(x0, y0, x1, y1, steps = 12, delay = 16) {
    await tStart(x0, y0);
    for (let i = 1; i <= steps; i++) {
      await tMove(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps);
      await sleep(delay);
    }
    await tEnd();
    await sleep(140);
  }
  async function tap(x, y) {
    await tStart(x, y); await sleep(40); await tEnd(); await sleep(200);
  }
  const state = () => page.evaluate(() => {
    const sb = document.querySelector('.sidebar').getBoundingClientRect();
    const mk = getComputedStyle(document.getElementById('navMask'));
    return {
      navOpen: document.body.classList.contains('nav-open'),
      sbLeft: Math.round(sb.left), sbRight: Math.round(sb.right),
      maskOpacity: mk.opacity, maskPE: mk.pointerEvents,
      status: !document.getElementById('statusOverlay').hidden,
      detail: !document.getElementById('detailOverlay').hidden,
      statusTitle: document.getElementById('statusBookTitle').textContent,
      pressing: !!document.querySelector('.card.pressing'),
    };
  });
  const reset = async () => {
    await page.evaluate(() => {
      ['statusOverlay', 'detailOverlay', 'addOverlay', 'cloudOverlay']
        .forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
      document.body.classList.remove('nav-open');
    });
    await sleep(350);
  };
  const geom = () => page.evaluate(() => {
    const c = document.querySelector('.grid .card');
    const mid = e => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    return {
      card: mid(c), cover: mid(c.querySelector('.cover')), info: mid(c.querySelector('.info')),
      title: c.querySelector('.c-title').textContent.trim(),
    };
  });

  await useMobile(390, 844);
  const g = await geom();

  /* ---------- 场景 A：抽屉边缘滑动 ---------- */
  console.log('\n[1/8] 场景 A：抽屉边缘滑动');
  await reset();
  await swipe(10, 400, 240, 400);
  await sleep(320);
  let s = await state();
  ok('A1 左边缘右滑 → 抽屉拉出', s.navOpen && s.sbLeft === 0 && s.sbRight === 280,
    'navOpen=' + s.navOpen + ' left=' + s.sbLeft + ' right=' + s.sbRight);
  ok('A2 遮罩随之亮起且可点', s.maskOpacity === '1' && s.maskPE === 'auto',
    'opacity=' + s.maskOpacity + ' pe=' + s.maskPE);

  await swipe(240, 400, 20, 400);
  await sleep(320);
  s = await state();
  ok('A3 左滑 → 抽屉收起', !s.navOpen && s.sbRight <= 0, 'navOpen=' + s.navOpen + ' right=' + s.sbRight);

  await swipe(10, 300, 12, 120);
  await sleep(200);
  s = await state();
  ok('A4 纵向滑动不误开抽屉（滚动优先）', !s.navOpen, 'navOpen=' + s.navOpen);

  await swipe(10, 400, 100, 400);
  await sleep(320);
  s = await state();
  ok('A5 拉不到一半 → 弹回关闭', !s.navOpen, 'navOpen=' + s.navOpen);

  /* ---------- 场景 B：卡片长按 ---------- */
  console.log('\n[2/8] 场景 B：卡片长按');
  await reset();
  await tStart(g.card.x, g.card.y);
  await sleep(160);
  s = await state();
  ok('B1 按住 160ms 出现按压态', s.pressing, 'pressing=' + s.pressing);
  await sleep(500);
  s = await state();
  ok('B2 长按 480ms → 标记面板弹出', s.status, 'statusOverlay=' + s.status);
  ok('B3 面板指向被长按的那本', s.statusTitle === g.title, '"' + s.statusTitle + '" vs "' + g.title + '"');
  ok('B4 弹出后按压态已撤', !s.pressing, 'pressing=' + s.pressing);
  await tEnd();
  await sleep(250);
  await reset();

  await tStart(g.card.x, g.card.y);
  await sleep(120);
  await tEnd();
  await sleep(300);
  s = await state();
  ok('B5 短按（120ms）不误触发长按', !s.status, 'statusOverlay=' + s.status);

  /* ---------- 场景 C：短按两条老路径未被长按改变 ---------- */
  console.log('\n[3/8] 场景 C：短按语义回归');
  await reset();
  await tap(g.cover.x, g.cover.y);
  s = await state();
  ok('C1 点封面 → 详情弹层', s.detail, 'detailOverlay=' + s.detail);
  await reset();
  await tap(g.info.x, g.info.y);
  s = await state();
  ok('C2 点文字区 → 标记面板', s.status, 'statusOverlay=' + s.status);
  await reset();

  /* ---------- 场景 D：弹层下滑关闭 ---------- */
  console.log('\n[4/8] 场景 D：弹层下滑关闭');
  const panelTop = sel => page.evaluate(q => Math.round(document.querySelector(q).getBoundingClientRect().top), sel);
  await tap(g.cover.x, g.cover.y);
  await sleep(150);
  if (!(await state()).detail) {
    ok('D0 详情弹层未打开，本场景跳过', false);
  } else {
    let top = await panelTop('#detailPanel');
    await swipe(195, top + 30, 195, top + 30 + 240);
    await sleep(400);
    s = await state();
    ok('D1 面板下滑 240px → 详情关闭', !s.detail, 'detailOverlay=' + s.detail);

    await tap(g.cover.x, g.cover.y);
    await sleep(250);
    top = await panelTop('#detailPanel');
    const h = await page.evaluate(() => Math.round(document.querySelector('#detailPanel').getBoundingClientRect().height));
    await swipe(195, top + h - 60, 195, top + h - 60 - 220);
    await sleep(400);
    s = await state();
    ok('D2 面板上滑 → 不关闭（上滑是看内容）', s.detail, 'detailOverlay=' + s.detail);
    await reset();

    await tap(g.cover.x, g.cover.y);
    await sleep(250);
    top = await panelTop('#detailPanel');
    await swipe(195, top + 30, 195, top + 60);
    await sleep(400);
    s = await state();
    ok('D3 只下滑 30px → 弹回不关闭', s.detail, 'detailOverlay=' + s.detail);
    await reset();

    /* 关闭时若漏清内联样式，下次打开面板会停在屏外 —— 这条专门守它 */
    await tap(g.cover.x, g.cover.y);
    await sleep(250);
    const back = await page.evaluate(() => {
      const p = document.querySelector('#detailPanel');
      return { top: Math.round(p.getBoundingClientRect().top), inline: p.style.transform };
    });
    ok('D4 重开面板回到原位（内联样式已清）',
      back.top >= 0 && back.top < 200 && back.inline === '', 'top=' + back.top + ' inline="' + back.inline + '"');
    await reset();
  }

  await tap(g.info.x, g.info.y);
  await sleep(250);
  const spTop = await panelTop('.status-panel');
  await swipe(195, spTop + 20, 195, spTop + 240);
  await sleep(400);
  s = await state();
  ok('D5 标记面板下滑 → 关闭', !s.status, 'statusOverlay=' + s.status);
  await reset();

  /* ---------- 场景 E：跟手（拖动过程中实时跟随，不是松手才动） ---------- */
  console.log('\n[5/8] 场景 E：跟手');
  await reset();
  await tStart(10, 400);
  await tMove(60, 400); await sleep(40);
  await tMove(140, 400); await sleep(60);
  const mid = await page.evaluate(() => {
    const sb = document.querySelector('.sidebar').getBoundingClientRect();
    return { left: Math.round(sb.left), opacity: parseFloat(getComputedStyle(document.getElementById('navMask')).opacity) };
  });
  ok('E1 抽屉跟手：松手前已半开', mid.left > -280 && mid.left < 0 && mid.opacity > 0 && mid.opacity < 1,
    'left=' + mid.left + ' opacity=' + mid.opacity);
  await tEnd();
  await sleep(320);
  await reset();

  await tap(g.cover.x, g.cover.y);
  await sleep(250);
  const dpTop = await panelTop('#detailPanel');
  /* 手指总位移取 120px（> 96px 阈值）—— 别停在 90px 附近：
     那样关闭与否就只由「速度 > 0.45」决定，而速度取决于这两次 sleep 之外的真实耗时，
     机器一忙就翻转，是个假红 */
  await tStart(195, dpTop + 30);
  await tMove(195, dpTop + 70); await sleep(40);
  await tMove(195, dpTop + 150); await sleep(60);
  const midp = await page.evaluate(() => {
    const p = document.querySelector('#detailPanel');
    return { tf: p.style.transform, shift: Math.round(p.getBoundingClientRect().top) };
  });
  ok('E2 弹层跟手：位移 = 手指位移', midp.shift - dpTop >= 115 && midp.shift - dpTop <= 125,
    'transform=' + midp.tf + ' 位移=' + (midp.shift - dpTop) + 'px');
  await tEnd();
  await sleep(400);
  s = await state();
  ok('E3 拉过 96px → 松手后关闭', !s.detail, 'detailOverlay=' + s.detail);
  await reset();

  /* ---------- 场景 G：书卡底部信息行（作者→豆瓣 logo+评分→状态圆点）与折行书名 ----------
     2026-12-18 晚书卡定稿：状态圆点不再跟书名，而是放在底部信息行最后、豆瓣信息右侧；
     整行左对齐、10px、垂直居中。这里同时卡「圆点不随书名折行跑到卡片最右」和
     「圆点与作者/评分/logo 同一水平线」。 */
  console.log('\n[6/8] 场景 G：书卡底部信息行与状态圆点');
  const dotRows = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('.grid .card').forEach(card => {
      const title = card.querySelector('.c-title'), meta = card.querySelector('.c-meta');
      const dot = meta && meta.querySelector('.dot-owned');
      if (!title || !meta || !dot) return;
      const auth = meta.querySelector('.c-author'), db = meta.querySelector('.c-douban');
      const logo = db && db.querySelector('.db-logo');
      const tr = title.getBoundingClientRect(), mr = meta.getBoundingClientRect(), dr = dot.getBoundingClientRect();
      const ar = auth ? auth.getBoundingClientRect() : null, br = db ? db.getBoundingClientRect() : null;
      const lr = logo ? logo.getBoundingClientRect() : null;
      const cs = getComputedStyle(meta), mid = dr.top + dr.height / 2;
      out.push({
        title: title.textContent,
        inTitle: title.contains(dot),
        inMeta: meta.contains(dot),
        last: meta.lastElementChild === dot,
        prevIsDb: dot.previousElementSibling === db,
        lines: tr.height / parseFloat(getComputedStyle(title).lineHeight),
        dotGap: br ? dr.left - br.right : -1,
        dyAuthor: ar ? mid - (ar.top + ar.height / 2) : 999,
        dyRating: br ? mid - (br.top + br.height / 2) : 999,
        dyLogo: lr ? mid - (lr.top + lr.height / 2) : 999,
        metaJustify: cs.justifyContent, metaAlign: cs.alignItems,
        dotSize: dr.width,
        leftAligned: ar ? Math.abs(ar.left - mr.left) : 999,
      });
    });
    return out;
  });
  /* 先确认夹具真的覆盖到「折行」—— 全是单行的话这条用例等于没测 */
  const wrapped = dotRows.filter(r => r.lines >= 1.5);
  ok('G0 夹具含折行书名（用例真覆盖折行）', wrapped.length > 0,
    '折行 ' + wrapped.length + '/' + dotRows.length + ' 本');
  ok('G1 状态圆点在底部信息行内且排在豆瓣信息之后（不在书名文字流里）',
    dotRows.length > 0 && dotRows.every(r => !r.inTitle && r.inMeta && r.last && r.prevIsDb),
    dotRows.filter(r => r.inTitle || !r.inMeta || !r.last || !r.prevIsDb).map(r => r.title).join('/'));
  const badGap = dotRows.filter(r => !(r.dotGap >= 5.5 && r.dotGap <= 6.5));
  ok('G2 圆点紧跟豆瓣信息（间距 = 6px，不随书名折行跑到最右）', badGap.length === 0,
    badGap.map(r => r.title + ' gap=' + Math.round(r.dotGap)).join(' / '));
  const badDy = dotRows.filter(r =>
    Math.abs(r.dyAuthor) > 1.5 || Math.abs(r.dyRating) > 1.5 || Math.abs(r.dyLogo) > 1.5);
  ok('G3 圆点与作者/豆瓣评分/logo 视觉同一水平线，整行靠左、圆点 6px',
    badDy.length === 0 && dotRows.every(r =>
      (r.metaJustify === 'flex-start' || r.metaJustify === 'flow-start') && r.metaAlign === 'center' &&
      r.leftAligned <= 1 && r.dotSize === 6),
    badDy.map(r => r.title + ' dy=' + r.dyAuthor.toFixed(1)).join(' / ') ||
      (dotRows[0] ? JSON.stringify(dotRows[0]) : '无圆点'));

  /* ---------- 场景 H：触屏两级分类（手指点一级显示二级 → 点二级选定） ---------- */
  console.log('\n[7/8] 场景 H：触屏两级分类选择');
  await reset();
  await useMobile(390, 844);
  const tapSel = async sel => {
    const pt = await page.evaluate(q => {
      const el = document.querySelector(q);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      return true;
    }, sel);
    if (!pt) return false;
    await sleep(180);
    const c = await page.evaluate(q => {
      const el = document.querySelector(q);
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, sel);
    if (!c) return false;
    await tap(c.x, c.y);
    await sleep(180);
    return true;
  };
  await tap(g.cover.x, g.cover.y); await sleep(250);
  ok('H1 触屏点开详情可进入编辑', (await state()).detail && await tapSel('#dEdit'));
  await sleep(250);
  ok('H2 触屏点开分类选择器默认只列一级（二级未显示）',
    await tapSel('#edCatBtn') && await page.evaluate(() => {
      const pop = document.getElementById('edCatPop');
      return !!pop && !pop.hidden && pop.querySelectorAll('.cat1-opt').length === 3 &&
        pop.querySelector('.cat-col2').hidden && pop.querySelectorAll('.cat2-opt').length === 0;
    }));
  ok('H3 手指点一级分类 → 显示对应二级分类（15 个，含 文学 与 文学（非虚构））',
    await tapSel('#edCatPop .cat1-opt[data-cat1="社会科学"]') && await page.evaluate(() => {
      const c2 = document.querySelector('#edCatPop .cat-col2');
      const opts = [...c2.querySelectorAll('.cat2-opt')].map(x => x.dataset.cat2);
      return !c2.hidden && opts.length === 15 && opts.indexOf('文学') > -1 && opts.indexOf('文学（非虚构）') > -1;
    }));
  ok('H4 手指点二级分类完成选定并收起',
    await tapSel('#edCatPop .cat2-opt[data-cat2="社会学"]') && await page.evaluate(() => ({
      popHidden: document.getElementById('edCatPop').hidden,
      text: document.querySelector('#edCatBtn .d-combo-text').textContent.trim(),
      v1: document.getElementById('edCat1').value,
      v2: document.getElementById('edCat2').value,
    })).then(r => r.popHidden && r.text === '社会科学 / 社会学' && r.v1 === '社会科学' && r.v2 === '社会学'));
  await reset();

  /* ---------- 场景 I：添加图书弹层不超出手机视口（2026-12-21 用户报卡片太大） ---------- */
  console.log('\n[8/10] 场景 I：添加图书弹层适配手机宽度');
  for (const vp of [{ w: 390, h: 844 }, { w: 320, h: 568 }]) {
    await useMobile(vp.w, vp.h);
    await page.evaluate(() => { document.getElementById('btnAdd').click(); });
    await sleep(300);
    const box = await page.evaluate(() => {
      const panel = document.querySelector('#addOverlay .add-panel');
      const p = panel.getBoundingClientRect();
      const close = document.getElementById('btnCloseAdd').getBoundingClientRect();
      const search = document.getElementById('btnSearchDouban').getBoundingClientRect();
      return {
        left: p.left, right: p.right, top: p.top, bottom: p.bottom,
        sw: panel.scrollWidth, cw: panel.clientWidth,
        closeRight: close.right, closeLeft: close.left, closeTop: close.top,
        searchRight: search.right, iw: innerWidth, ih: innerHeight,
      };
    });
    ok('I' + (vp.w === 390 ? '1' : '2') + ' ' + vp.w + 'px 下添加图书弹层完整落在屏幕内且可滚动',
      box.left >= 0 && box.right <= box.iw + 0.5 && box.top >= 0 && box.bottom <= box.ih + 0.5 &&
      box.sw <= box.cw + 1 && box.closeLeft >= 0 && box.closeRight <= box.iw + 0.5 &&
      box.closeTop >= 0 && box.searchRight <= box.iw + 0.5,
      JSON.stringify(box));
    await reset();
  }
  await useMobile(390, 844);
  await page.evaluate(() => { document.getElementById('btnAdd').click(); });
  await sleep(300);
  const focusInfo = await page.evaluate(() => ({
    active: document.activeElement && document.activeElement.id,
    fs: parseFloat(getComputedStyle(document.getElementById('addTitle')).fontSize),
    isbFs: parseFloat(getComputedStyle(document.getElementById('addIsbn')).fontSize),
    vp: (document.querySelector('meta[name="viewport"]') || {}).content || '',
  }));
  ok('I3 手机打开添加弹层不自动聚焦书名、输入框保持 13px 且 viewport 禁止缩放',
    focusInfo.active !== 'addTitle' && Math.abs(focusInfo.fs - 13) < 0.5 && Math.abs(focusInfo.isbFs - 13) < 0.5 &&
    focusInfo.vp.indexOf('maximum-scale=1') > -1,
    JSON.stringify(focusInfo));
  await reset();

  /* ---------- 场景 J：云服务 / 导入 / 编辑三个新面板移动端适配（2026-12-23） ---------- */
  console.log('\n[9/10] 场景 J：云服务、导入与编辑面板移动端适配');
  for (const vp of [{ w: 390, h: 844 }, { w: 320, h: 568 }]) {
    const tag = vp.w === 390 ? 'J1' : 'J2';
    await useMobile(vp.w, vp.h);
    await page.evaluate(() => { document.getElementById('btnCloud').click(); });
    await sleep(250);
    const cloudBox = await page.evaluate(() => {
      const p = document.querySelector('.cloud-panel');
      const r = p.getBoundingClientRect();
      const fold = document.getElementById('doubanFold');
      const fr = fold.getBoundingClientRect();
      const input = document.getElementById('cloudKey').getBoundingClientRect();
      const main = document.getElementById('btnCloudUp').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom,
        iw: innerWidth, ih: innerHeight, sw: p.scrollWidth, cw: p.clientWidth,
        padL: parseFloat(getComputedStyle(p).paddingLeft), inputH: input.height, mainH: main.height,
        foldH: fr.height, lh: parseFloat(getComputedStyle(fold).lineHeight) };
    });
    ok(tag + 'a ' + vp.w + 'px 云同步面板贴合视口、说明不折行、输入与主按钮 40px',
      cloudBox.left >= 0 && cloudBox.right <= cloudBox.iw + 0.5 &&
      cloudBox.top >= 0 && cloudBox.bottom <= cloudBox.ih + 0.5 &&
      cloudBox.sw <= cloudBox.cw + 1 && cloudBox.padL === 16 &&
      cloudBox.inputH === 40 && cloudBox.mainH === 40 && cloudBox.foldH <= cloudBox.lh + 10,
      JSON.stringify(cloudBox));
    await reset();

    await page.evaluate(() => { document.getElementById('btnAdd').click(); });
    await sleep(250);
    const addBox = await page.evaluate(() => {
      const p = document.querySelector('.add-panel');
      const pr = p.getBoundingClientRect();
      const inp = document.getElementById('mTitle').getBoundingClientRect();
      const price = document.querySelector('.form-grid .price-box').getBoundingClientRect();
      const oop = document.getElementById('mOopBtn').getBoundingClientRect();
      const binding = document.getElementById('mBindingBtn').getBoundingClientRect();
      const btn = document.getElementById('btnManualAdd').getBoundingClientRect();
      return { sw: p.scrollWidth, cw: p.clientWidth, contentL: pr.left + 16, contentR: pr.right - 16,
        inpH: inp.height, inpW: inp.width, priceH: price.height, oopH: oop.height, oopW: oop.width,
        bindingH: binding.height, bindingW: binding.width, btnH: btn.height,
        btnL: btn.left, btnR: btn.right, inpL: inp.left, inpR: inp.right };
    });
    ok(tag + 'b ' + vp.w + 'px 导入面板输入/价格框/装帧与绝版选择器/提交按钮 40px，与输入框同宽，加书按钮通栏且无横向溢出',
      addBox.sw <= addBox.cw + 1 && addBox.inpH === 40 && addBox.priceH === 40 &&
      addBox.oopH === 40 && addBox.bindingH === 40 &&
      Math.abs(addBox.oopW - addBox.inpW) < 0.6 && Math.abs(addBox.bindingW - addBox.inpW) < 0.6 &&
      addBox.btnH === 40 &&
      Math.abs(addBox.btnL - addBox.contentL) < 0.6 && Math.abs(addBox.btnR - addBox.contentR) < 0.6 &&
      Math.abs(addBox.inpR - addBox.contentR) < 0.6,
      JSON.stringify(addBox));
    await reset();

    await page.evaluate(() => { document.querySelector('.card .cover').click(); });
    await sleep(250);
    const detailBox = await page.evaluate(() => {
      const p = document.getElementById('detailPanel');
      const pr = p.getBoundingClientRect();
      const info = p.querySelector('.d-info');
      const ir = info.getBoundingClientRect();
      const cover = p.querySelector('.d-cover').getBoundingClientRect();
      const h2 = p.querySelector('.d-info h2').getBoundingClientRect();
      const sub = p.querySelector('.d-sub');
      const sr = sub ? sub.getBoundingClientRect() : null;
      const acts = p.querySelector('.d-acts');
      const ar = acts.getBoundingClientRect();
      const line = p.querySelector('.d-hairline').getBoundingClientRect();
      const meta = p.querySelector('.d-meta').getBoundingClientRect();
      const mid = r => r.left + r.width / 2;
      const btnTops = Array.from(acts.querySelectorAll('.d-linkish')).map(b => Math.round(b.getBoundingClientRect().top));
      const buy = p.querySelector('.d-buy-row');
      const pcs = getComputedStyle(p), bcs = getComputedStyle(buy);
      return {
        panelCx: mid(pr), coverCx: mid(cover), h2Cx: mid(h2), subCx: sr ? mid(sr) : 999,
        actsCx: mid(ar), hasSub: !!sr && sub.textContent.trim().length > 0,
        topGap: cover.top - pr.top,
        leftGap: ir.left - pr.left, rightGap: pr.right - ir.right,
        bottomGap: parseFloat(pcs.paddingBottom) + parseFloat(bcs.marginBottom),
        orderOk: cover.bottom <= h2.top + 0.5 && !!sr && h2.bottom <= sr.top + 0.5 &&
          sr.bottom <= ar.top + 0.5 && ar.bottom <= line.top + 0.5,
        btnTops, btnCount: btnTops.length,
        lineW: line.width, infoW: ir.width, lineR: line.right, metaW: meta.width,
        contentR: pr.right - 20, sw: p.scrollWidth, cw: p.clientWidth,
      };
    });
    ok(tag + 'd ' + vp.w + 'px 详情卡封面居上居中，标题/副标题两行居中，上传/编辑/删除同行居中，分隔线铺到内容右端',
      Math.abs(detailBox.coverCx - detailBox.panelCx) < 0.6 &&
      Math.abs(detailBox.h2Cx - detailBox.panelCx) < 0.6 &&
      Math.abs(detailBox.subCx - detailBox.panelCx) < 0.6 &&
      Math.abs(detailBox.actsCx - detailBox.panelCx) < 0.6 &&
      detailBox.hasSub && detailBox.orderOk && detailBox.btnCount === 3 &&
      detailBox.btnTops.every(t => Math.abs(t - detailBox.btnTops[0]) <= 1) &&
      Math.abs(detailBox.lineW - detailBox.infoW) < 0.6 &&
      Math.abs(detailBox.lineR - detailBox.contentR) < 0.6 &&
      Math.abs(detailBox.metaW - detailBox.infoW) < 0.6 && detailBox.sw <= detailBox.cw + 1 &&
      Math.abs(detailBox.topGap - 28) < 0.6 && Math.abs(detailBox.bottomGap - 28) < 0.6 &&
      Math.abs(detailBox.leftGap - 20) < 0.6 && Math.abs(detailBox.rightGap - 20) < 0.6,
      JSON.stringify(detailBox));
    await page.evaluate(() => { document.getElementById('dEdit').click(); });
    await sleep(250);
    const editBox = await page.evaluate(() => {
      const p = document.getElementById('detailPanel');
      const pr = p.getBoundingClientRect();
      const inp = document.getElementById('edTitle').getBoundingClientRect();
      const price = document.querySelector('.d-form .price-box').getBoundingClientRect();
      const acts = document.querySelector('.d-edit-acts');
      const ar = acts.getBoundingClientRect();
      const save = document.getElementById('dEditSave').getBoundingClientRect();
      return { sw: p.scrollWidth, cw: p.clientWidth,
        rows: document.querySelectorAll('#detailPanel .d-form > .m-row').length,
        emptyRows: document.querySelectorAll('#detailPanel .d-form .m-row-empty').length,
        inpH: inp.height, priceH: price.height, saveH: save.height,
        pos: getComputedStyle(acts).position, actsTop: ar.top, actsBottom: ar.bottom,
        panelTop: pr.top, panelBottom: pr.bottom };
    });
    ok(tag + 'c ' + vp.w + 'px 编辑面板两列共 14 个字段且无空占位、输入框 36px、保存栏吸底且无横向溢出',
      editBox.sw <= editBox.cw + 1 && editBox.rows === 14 && editBox.emptyRows === 0 &&
      editBox.inpH === 36 && editBox.priceH === 36 && editBox.saveH === 36 &&
      editBox.pos === 'sticky' && editBox.actsBottom <= editBox.panelBottom + 0.5 &&
      editBox.actsTop >= editBox.panelTop - 0.5,
      JSON.stringify(editBox));
    await reset();
  }
  await useMobile(390, 844);

  /* ---------- 场景 F：桌面档不受影响 ---------- */
  console.log('\n[10/10] 场景 F：桌面档不受影响');
  await page.setViewport({ width: 1440, height: 900, isMobile: false, hasTouch: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(500);
  const gd = await geom();

  /* ⚠ 宽屏档不能用「左边缘长距离横滑」来测：这里我们的代码不做 preventDefault，
     Chrome 会把这个手势识别成浏览器的「后退」，直接把页面导航到 about:blank
     （DOM 全空，连 .sidebar 都取不到）。那是浏览器自己的手势，不归我们管 ——
     390 档之所以没事，只是因为我们的手势先接管并 preventDefault 了。
     改用短距离拖动（35px）：不足以触发浏览器手势，但足以观测我们的手势层有没有接管 ——
     真接管了就会往 .sidebar 写内联 transform，这里断言它自始至终为空。 */
  await tStart(10, 400);
  for (let i = 1; i <= 4; i++) { await tMove(10 + 35 * i / 4, 400); await sleep(16); }
  await sleep(120);
  const wide = await page.evaluate(() => ({
    navOpen: document.body.classList.contains('nav-open'),
    inline: document.querySelector('.sidebar').style.transform,
    samePage: /index\.html/.test(location.href),
  }));
  ok('F1 1440 下横向拖动不拉抽屉（手势层未接管）',
    wide.samePage && !wide.navOpen && wide.inline === '',
    'samePage=' + wide.samePage + ' navOpen=' + wide.navOpen + ' inline="' + wide.inline + '"');
  await tEnd();
  await sleep(320);
  s = await state();
  const lay = await page.evaluate(() => {
    const sb = document.querySelector('.sidebar');
    return {
      pos: getComputedStyle(sb).position, w: Math.round(sb.getBoundingClientRect().width),
      toggle: getComputedStyle(document.getElementById('navToggle')).display,
      mask: getComputedStyle(document.getElementById('navMask')).display,
    };
  });
  ok('F2 1440 下侧栏仍是桌面定宽（抽屉样式没漏到宽屏）',
    !s.navOpen && lay.pos !== 'fixed' && lay.w === 320,
    'navOpen=' + s.navOpen + ' position=' + lay.pos + ' width=' + lay.w);
  ok('F3 1440 下 ☰ 与遮罩均隐藏', lay.toggle === 'none' && lay.mask === 'none',
    'toggle=' + lay.toggle + ' mask=' + lay.mask);
  /* 桌面用鼠标事件测真实交互路径，坐标按 1440 重新取 */
  await page.mouse.click(gd.cover.x, gd.cover.y);
  await sleep(300);
  s = await state();
  ok('F4 1440 下点封面仍开详情（click 未被误吞）', s.detail, 'detailOverlay=' + s.detail);
  await reset();

  const realErrors = errors.filter(e =>
    e.indexOf('ERR_CONNECTION_REFUSED') === -1 && e.indexOf('Failed to load resource') === -1);
  ok('F5 全程无 JS 报错', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) { console.log('失败项：\n - ' + fails.join('\n - ')); process.exitCode = 1; }
  await browser.close();
})().catch(e => { console.error('TOUCH CHECK CRASH: ' + (e.stack || e.message)); process.exit(1); });