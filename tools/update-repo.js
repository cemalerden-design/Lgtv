// apps.json ve manifest.json'ı yeni sürüme göre günceller (Homebrew Channel deposu)
const fs = require('fs'), crypto = require('crypto');
const [ver, file] = process.argv.slice(2);
const buf = fs.readFileSync(file);
const raw = 'https://raw.githubusercontent.com/cemalerden-design/bora-iptv/main/';
const icon = 'data:image/png;base64,' + fs.readFileSync('app/largeIcon-v2.png').toString('base64');
const m = {
  id: 'com.bora.iptvplayer', version: ver, type: 'web', title: 'Bora IPTV Player',
  appDescription: 'Xtream / M3U uyumlu IPTV oynatıcı', iconUri: icon,
  sourceUrl: 'https://github.com/cemalerden-design/bora-iptv', rootRequired: false,
  ipkUrl: raw + file, ipkSize: buf.length, ipkHash: { sha256: crypto.createHash('sha256').update(buf).digest('hex') }
};
fs.writeFileSync('manifest.json', JSON.stringify(m, null, 2));
const apps = { paging: { page: 1, count: 1, maxPage: 1, itemsTotal: 1, prevUrl: null, nextUrl: null },
  packages: [{ id: m.id, title: m.title, iconUri: icon, manifestUrl: raw + 'manifest.json', manifest: m,
    category: 'multimedia', pool: 'main', shortDescription: 'Xtream / M3U uyumlu IPTV oynatıcı' }] };
fs.writeFileSync('apps.json', JSON.stringify(apps, null, 2));
