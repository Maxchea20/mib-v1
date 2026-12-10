/*
 * Facebook joined-groups link extractor
 *
 * HOW TO USE
 * 1. Log in to Facebook in your desktop browser (Chrome/Firefox/Edge).
 * 2. Open:  https://www.facebook.com/groups/joins/
 * 3. Open DevTools -> Console (F12). If asked, type "allow pasting" first.
 * 4. Paste this whole file and press Enter.
 * 5. Wait while it auto-scrolls. When done it will:
 *      - print the list in the console
 *      - copy the links to your clipboard
 *      - download fb-groups.csv (name,url)
 *
 * It runs only inside your own logged-in page; nothing is sent anywhere.
 * Don't run it repeatedly/aggressively - Facebook may rate-limit you.
 */
(async () => {
  const SKIP = new Set(['joins', 'feed', 'discover', 'create', 'search', 'notifications', 'requests', 'your_groups']);
  const found = new Map(); // url -> name

  const collect = () => {
    document.querySelectorAll('a[href*="/groups/"]').forEach(a => {
      let u;
      try { u = new URL(a.href, location.origin); } catch { return; }
      if (!/(^|\.)facebook\.com$/.test(u.hostname)) return;
      const m = u.pathname.match(/^\/groups\/([^/]+)\/?$/);
      if (!m || SKIP.has(m[1])) return;
      const url = `https://www.facebook.com/groups/${m[1]}/`;
      const name = (a.innerText || a.getAttribute('aria-label') || '').trim().split('\n')[0];
      if (!found.has(url) || (!found.get(url) && name)) found.set(url, name);
    });
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let lastHeight = 0, stable = 0;
  console.log('Scrolling to load all groups...');
  while (stable < 5) {
    collect();
    window.scrollTo(0, document.documentElement.scrollHeight);
    await sleep(1500 + Math.random() * 1000);
    const h = document.documentElement.scrollHeight;
    stable = h === lastHeight ? stable + 1 : 0;
    lastHeight = h;
    console.log(`  ${found.size} groups so far`);
  }
  collect();

  const rows = [...found].map(([url, name]) => ({ name, url }));
  const text = rows.map(r => r.url).join('\n');
  const csv = 'name,url\n' + rows.map(r => `"${r.name.replace(/"/g, '""')}",${r.url}`).join('\n');

  console.log(`Done: ${rows.length} groups`);
  console.table(rows);
  try { await navigator.clipboard.writeText(text); console.log('Links copied to clipboard.'); }
  catch { console.log('Clipboard blocked; copy from the table/CSV instead.'); }

  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'fb-groups.csv';
  a.click();
})();
