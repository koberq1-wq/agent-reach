// X 关注列表清理：找出并取消关注情色/成人类账号
// 用法（在你自己已登录 X 的电脑浏览器里运行）：
//   1. 打开 https://x.com/<你的用户名>/following
//   2. 按 F12 打开开发者工具 → Console（控制台），粘贴本文件全部内容，回车
//   3. 第一步（只扫描，不取关）：   await scan()
//      跑完会列出所有疑似账号（console.table），并存在 window.flagged 里
//   4. 检查名单。想保留的从名单删掉，例如： keep('someHandle', 'another')
//   5. 第二步（真正取关）：         await unfollowFlagged()
//      回到列表顶部重新滚动，只对名单里的账号点「取消关注」
// 判断依据是昵称/用户名/简介里的关键词，会有误判和漏判，一定要先看名单再取关。

const KEYWORDS = [
  // 英文
  'nsfw', '18+', '🔞', 'onlyfans', 'only fans', 'fansly', 'porn', 'xxx', 'hentai', 'r18', 'r-18',
  'nude', 'nudes', 'lewd', 'sexy', 'escort', 'camgirl', 'cam girl', 'jav', 'milf', 'fetish', 'bdsm',
  'adult content', 'adults only', 'xvideos', 'pornhub', 'chaturbate', 'manyvids', 'link in bio 🔞',
  // 中文
  '色情', '成人', '18禁', '十八禁', '约炮', '约p', '同城约', '福利姬', '福利', '涩图', '色图', '黄推',
  '小黄', '擦边', '反差', '母狗', '绿帽', '调教', '露出', '裸', '无码', '有码', '里番', '援交', '外围',
  '楼凤', '上门', '性爱', '做爱', '啪啪', '自慰', '情趣', '骚', '淫', '乳', '巨乳', '丝袜控', '原创视频',
  '付费视频', '电报群', '纸飞机', '成人视频', 'av女优', '女优', '男娘', 'sm',
];

// 太短的词（如 sm、av）只在独立出现时才算，减少误判
const SHORT_WORD = /^[a-z0-9+]{1,3}$/i;

function matchKeyword(text) {
  const t = text.toLowerCase();
  for (const k of KEYWORDS) {
    const kw = k.toLowerCase();
    if (SHORT_WORD.test(kw)) {
      const re = new RegExp(`(^|[^a-z0-9])${kw.replace(/[+]/g, '\\+')}([^a-z0-9]|$)`, 'i');
      if (re.test(t)) return k;
    } else if (t.includes(kw)) {
      return k;
    }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (a, b) => a + Math.random() * (b - a);

function readCell(cell) {
  const link = [...cell.querySelectorAll('a[href^="/"]')].find((a) => /^\/[A-Za-z0-9_]{1,15}$/.test(a.getAttribute('href')));
  const handle = link ? link.getAttribute('href').slice(1) : null;
  return { handle, text: cell.innerText.replace(/\s+/g, ' ').trim() };
}

window.flagged = window.flagged || new Map();

async function scan({ maxIdleRounds = 6 } = {}) {
  window.scrollTo(0, 0);
  await sleep(1500);
  const seen = new Set();
  let idle = 0;
  while (idle < maxIdleRounds) {
    const before = seen.size;
    for (const cell of document.querySelectorAll('[data-testid="UserCell"]')) {
      const { handle, text } = readCell(cell);
      if (!handle || seen.has(handle)) continue;
      seen.add(handle);
      const hit = matchKeyword(text);
      if (hit) window.flagged.set(handle, { handle, keyword: hit, text: text.slice(0, 120) });
    }
    idle = seen.size === before ? idle + 1 : 0;
    window.scrollBy(0, window.innerHeight * 0.9);
    await sleep(jitter(1200, 2000));
  }
  console.log(`扫描了 ${seen.size} 个关注，疑似 ${window.flagged.size} 个：`);
  console.table([...window.flagged.values()]);
  console.log('检查后用 keep("handle") 移除误判，再运行 await unfollowFlagged()');
}

function keep(...handles) {
  for (const h of handles) window.flagged.delete(h.replace(/^@/, ''));
  console.log(`名单剩 ${window.flagged.size} 个`);
}

async function unfollowFlagged({ maxPerRun = 150, maxIdleRounds = 6 } = {}) {
  const todo = new Set(window.flagged.keys());
  if (!todo.size) return console.log('名单为空，先运行 await scan()');
  window.scrollTo(0, 0);
  await sleep(1500);
  let done = 0, idle = 0;
  while (todo.size && done < maxPerRun && idle < maxIdleRounds) {
    let acted = false;
    for (const cell of document.querySelectorAll('[data-testid="UserCell"]')) {
      const { handle } = readCell(cell);
      if (!handle || !todo.has(handle)) continue;
      const btn = cell.querySelector('[data-testid$="-unfollow"]');
      if (!btn) { todo.delete(handle); continue; }
      btn.click();
      await sleep(600);
      const confirm = document.querySelector('[data-testid="confirmationSheetConfirm"]');
      if (confirm) confirm.click();
      todo.delete(handle);
      window.flagged.delete(handle);
      done++;
      acted = true;
      console.log(`已取关 @${handle}（${done}）`);
      await sleep(jitter(2000, 4000)); // 放慢速度，避免触发 X 的频率限制
      if (done >= maxPerRun) break;
    }
    idle = acted ? 0 : idle + 1;
    window.scrollBy(0, window.innerHeight * 0.9);
    await sleep(jitter(1200, 2000));
  }
  console.log(`本轮取关 ${done} 个。${todo.size ? `还有 ${todo.size} 个没处理，可稍后再跑一次 await unfollowFlagged()` : '名单已处理完。'}`);
}

console.log('已加载。先运行 await scan()');
