/* IPTV Player for LG webOS — Xtream Codes (Spectre) API
 * Videoyu doğrudan TV'nin donanım oynatıcısına verir (hls.js yok).
 */
(function () {
  'use strict';

  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, BACKSPACE: 8, ESC: 27,
    CH_UP: 33, CH_DOWN: 34, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, PLAY: 415, PAUSE: 19,
    PLAYPAUSE: 10252, INFO: 457, FF: 417, RW: 412, STOP: 413 };

  var APPVER = '1.9.7';
  var $ = function (id) { return document.getElementById(id); };
  // Platform: webos (LG TV) · desktop (Windows/Electron) · web (tarayıcı)
  var PLATFORM = window.BORA && window.BORA.platform ? window.BORA.platform
    : window.BoraAndroid ? 'android'
    : (typeof PalmServiceBridge !== 'undefined' || /Web0S|webOS/i.test(navigator.userAgent) ? 'webos' : 'web');
  var IS_TV = PLATFORM === 'webos';                                       // LG'ye özgü özellikler (dahili altyazı, renkli tuş adları)
  var IS_ANDROID = PLATFORM === 'android';
  var ANDROID_TV = IS_ANDROID && (function () { try { return !!BoraAndroid.isTv(); } catch (e) { return false; } })();
  var TOUCH = IS_ANDROID && !ANDROID_TV;
  if (TOUCH) document.documentElement.className += ' touch';
  // Telefon/tablet/tarayıcı: 1920×1080 arayüzü ekrana sığdır (TV ve Windows kendi ölçekliyor)
  // Geniş ekranlarda (20:9 telefon) arayüz yatayda esner: SW × SH sanal ekran boyutu
  var SW = 1920, SH = 1080;
  function fitScreen() {
    if (PLATFORM === 'webos' || PLATFORM === 'desktop') return;
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    SW = Math.round(window.innerWidth / s); SH = Math.round(window.innerHeight / s);
    var hs = document.documentElement.style, b = document.body.style;
    b.zoom = s; b.width = SW + 'px'; b.height = SH + 'px';
    hs.width = '100%'; hs.height = '100%';
    document.documentElement.classList.toggle('wide', SW > 1940);
    layoutVideo();
  }
  // Video konumu: tam ekranda tüm ekranı, canlı TV önizlemesinde sağ paneli kaplar
  function layoutVideo() {
    var vs = video.style;
    if (SW === 1920 && SH === 1080) { vs.left = vs.top = vs.width = vs.height = ''; var p0 = $('l-prev'); if (p0) p0.style.height = ''; return; }
    if (video.classList.contains('preview')) {
      var w = SW - 1100 - 60, h = Math.min(Math.round(w * 9 / 16), 560);
      w = Math.round(h * 16 / 9);
      vs.left = '1100px'; vs.top = '125px'; vs.width = w + 'px'; vs.height = h + 'px';
      $('l-prev').style.height = h + 'px'; $('l-prev').style.width = w + 'px';
    } else { vs.left = '0'; vs.top = '0'; vs.width = SW + 'px'; vs.height = SH + 'px'; }
  }
  window.addEventListener('resize', fitScreen);
  document.documentElement.className += ' plat-' + PLATFORM;
  var video = $('video');

  // ---------- Kalıcı ayarlar ----------
  // Favoriler, geçmiş, kaldığı yer vb. her hesap için ayrı tutulur
  var PER_ACC = /^(hash_|favs|recentCh|history|vfav|lastCat|userInfo|sort_|pos_|meta_|subtxt_|nsub_c_|nsub_s_)/;
  function K(k) { return acc && acc.id && PER_ACC.test(k) ? 'A' + acc.id + ':' + k : k; }
  function load(k, d) { try { var v = localStorage.getItem(K(k)); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(K(k), JSON.stringify(v)); } catch (e) {} }
  function lsRemove(k) { try { localStorage.removeItem(K(k)); } catch (e) {} }

  var acc = null;
  var accounts = load('accounts', null);
  if (!accounts) {                             // eski tek hesaplı sürümden geçiş
    accounts = [];
    var old = load('acc', null);
    if (old && old.user) {
      old.id = '1'; old.type = 'xtream'; old.name = old.user; accounts.push(old);
      Object.keys(localStorage).forEach(function (k) {
        if (PER_ACC.test(k)) { localStorage.setItem('A1:' + k, localStorage.getItem(k)); localStorage.removeItem(k); }
      });
      save('activeAcc', '1');
    }
    save('accounts', accounts);
  }
  acc = accounts.filter(function (a) { return a.id === load('activeAcc', null); })[0] || accounts[0] || null;
  function saveAccounts() { save('accounts', accounts); }
  var settings = load('settings', { format: 'm3u8' });
  if (!settings.quality) settings.quality = 'auto';
  var favs = load('favs', {});                 // stream_id -> {name, stream_id} (hesaba özel)
  var lastChannel = load('lastChannel', null);

  // ---------- Yardımcılar ----------
  var toastTimer;
  function toast(t, ms) {
    var el = $('toast'); el.textContent = t; el.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.add('hidden'); }, ms || 2500);
  }
  function loading(on) { $('loading').classList.toggle('hidden', !on); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function b64(s) { try { return decodeURIComponent(escape(atob(s || ''))); } catch (e) { return s || ''; } }
  function isM3U() { return acc && acc.type === 'm3u'; }
  function servers() { return isM3U() ? [] : [acc.server].concat(acc.backups || []).filter(Boolean); }
  function base() { var s = servers(); return s.length ? (s[acc.active || 0] || s[0]).replace(/\/+$/, '') : ''; }
  function nextServer() {
    var s = servers(); if (s.length < 2) return false;
    acc.active = ((acc.active || 0) + 1) % s.length; saveAccounts();
    toast('Yedek sunucuya geçildi: ' + base().replace(/^https?:\/\//, ''), 3500); return true;
  }

  function api(params) {
    if (isM3U()) return Promise.reject(new Error('M3U hesabında bu bilgi yok'));
    var q = 'username=' + encodeURIComponent(acc.user) + '&password=' + encodeURIComponent(acc.pass);
    for (var k in params) if (k !== '_retry') q += '&' + k + '=' + encodeURIComponent(params[k]);
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, 20000);
    return fetch(base() + '/player_api.php?' + q, { signal: ctrl.signal })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) {
        // Sunucu yanıt vermezse bir kez yedek sunucuyu dene
        if (!params._retry && nextServer()) { var p2 = {}; for (var k2 in params) p2[k2] = params[k2]; p2._retry = 1; return api(p2); }
        throw e;
      });
  }

  // Basit önbellek (listeler 10 dk)
  var cache = {};
  function cached(key, fn) {
    var c = cache[key];
    if (c && Date.now() - c.t < 600000) return Promise.resolve(c.v);
    return fn().then(function (v) { cache[key] = { t: Date.now(), v: v }; return v; });
  }

  function liveUrl(id) { return base() + '/live/' + acc.user + '/' + acc.pass + '/' + id + '.' + settings.format; }
  function vodUrl(id, ext) { return base() + '/movie/' + acc.user + '/' + acc.pass + '/' + id + '.' + (ext || 'mp4'); }
  function epUrl(id, ext) { return base() + '/series/' + acc.user + '/' + acc.pass + '/' + id + '.' + (ext || 'mp4'); }

  // ---------- Ekran yönetimi ----------
  var mode = 'login'; // login | home | live | grid | list | player | search
  function show(m) {
    mode = m;
    ['login', 'home', 'live', 'grid', 'listv'].forEach(function (id) { $(id).classList.add('hidden'); });
    var map = { login: 'login', home: 'home', live: 'live', grid: 'grid', list: 'listv' };
    if (map[m]) $(map[m]).classList.remove('hidden');
    $('header').classList.toggle('hidden', m === 'login' || m === 'player');
    document.body.classList.toggle('in-player', m === 'player');
    // Önizleme: video canlı TV ekranında küçük pencerede
    video.classList.toggle('preview', m === 'live');
    video.classList.toggle('hidden-v', m !== 'live' && m !== 'player');
    layoutVideo();
    if (m !== 'player') hideOsd();
  }

  // ---------- Hesap ekleme / düzenleme formu ----------
  var form = null;
  function openLogin(edit) {
    var a = edit ? JSON.parse(JSON.stringify(edit)) : { type: 'xtream' };
    if (a.backups && a.backups.join) a.backups = a.backups.join(', ');
    form = { a: a, isNew: !edit, idx: 0 };
    show('login'); $('login-msg').textContent = ''; renderForm();
  }
  function formFields() {
    var a = form.a, f = [
      { k: 'type', toggle: true, label: 'Hesap türü (OK: değiştir)', val: a.type === 'm3u' ? 'M3U liste adresi' : 'Xtream Codes (sunucu + kullanıcı adı)' },
      { k: 'name', label: 'Hesap adı (örn. Ev, Spectre, Yedek)' }];
    if (a.type === 'm3u') f.push({ k: 'url', label: 'M3U liste adresi (http://…)' });
    else f.push({ k: 'server', label: 'Sunucu (http://adres:port)' }, { k: 'user', label: 'Kullanıcı adı' },
      { k: 'pass', label: 'Şifre', secret: true }, { k: 'backups', label: 'Yedek sunucular (isteğe bağlı, virgülle ayırın)' });
    f.push({ k: '_save', btn: true, label: form.isNew ? 'Hesabı ekle' : 'Değişiklikleri kaydet' });
    if (accounts.length) f.push({ k: '_cancel', btn: true, ghost: true, label: 'Vazgeç' });
    else f.push({ k: '_restore', btn: true, ghost: true, label: 'Yedekten geri yükle (kod + PIN)' });
    return f;
  }
  function collectForm() {
    var ins = document.querySelectorAll('#login-form input');
    for (var i = 0; i < ins.length; i++) form.a[ins[i].getAttribute('data-k')] = ins[i].value;
  }
  function renderForm() {
    var f = formFields(); form.idx = Math.min(form.idx, f.length - 1);
    $('login-title').textContent = form.isNew ? (accounts.length ? 'Yeni hesap ekle' : 'Bora IPTV Player') : 'Hesabı düzenle';
    $('login-form').innerHTML = f.map(function (x, i) {
      var cls = 'field' + (x.btn ? ' btn' : '') + (x.ghost ? ' ghost' : '') + (x.toggle ? ' toggle' : '') + (i === form.idx ? ' focus' : '');
      if (x.btn) return '<div class="' + cls + '">' + esc(x.label) + '</div>';
      if (x.toggle) return '<div class="' + cls + '"><label>' + esc(x.label) + '</label><div class="tv">◀ ' + esc(x.val) + ' ▶</div></div>';
      return '<div class="' + cls + '"><label>' + esc(x.label) + '</label><input data-k="' + x.k + '" type="' + (x.secret ? 'password' : 'text') + '" value="' + esc(form.a[x.k] || '') + '"></div>';
    }).join('');
  }
  function focusLogin(i) {
    collectForm();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    form.idx = Math.max(0, Math.min(formFields().length - 1, i)); renderForm();
  }
  function normUrl(x) { x = String(x || '').trim(); return x && !/^https?:\/\//i.test(x) ? 'http://' + x : x; }
  function submitForm() {
    collectForm();
    var a = form.a, msg = $('login-msg');
    // get.php?username=…&password=… şeklindeki M3U adresini Xtream hesabına çevir (EPG, film ve dizi bilgisi için daha iyi)
    if (a.type === 'm3u') {
      a.url = normUrl(a.url);
      var m = a.url.match(/^(https?:\/\/[^\/]+)\/get\.php\?(.*)$/i);
      if (m) {
        var q = {}; m[2].split('&').forEach(function (p) { var kv = p.split('='); q[kv[0]] = decodeURIComponent(kv[1] || ''); });
        if (q.username && q.password) { a.type = 'xtream'; a.server = m[1]; a.user = q.username; a.pass = q.password; toast('Bu adres bir Xtream hesabı; EPG ve diziler için Xtream olarak eklendi', 4000); }
      }
    }
    if (a.type === 'xtream') {
      a.server = normUrl(a.server);
      a.backups = String(a.backups || '').split(',').map(normUrl).filter(Boolean);
      if (!a.server || !a.user) { msg.textContent = 'Sunucu ve kullanıcı adı gerekli'; return; }
    } else if (!a.url) { msg.textContent = 'M3U adresi gerekli'; return; }
    if (!a.name) a.name = a.type === 'm3u' ? 'M3U listesi' : a.user;
    a.active = 0;
    msg.textContent = 'Bağlanılıyor…';
    var prev = acc; acc = a;
    var test = a.type === 'm3u'
      ? fetch(a.url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (t) {
          if (t.indexOf('#EXTINF') < 0) throw new Error('Bu adres geçerli bir M3U listesi değil'); a._m3uText = t; })
      : api({}).then(function (r) {
          if (!r || !r.user_info || r.user_info.auth == 0) throw new Error('Kullanıcı adı veya şifre hatalı');
          var fmts = (r.user_info.allowed_output_formats || []);
          if (fmts.length && fmts.indexOf(settings.format) < 0) { settings.format = fmts[0]; save('settings', settings); }
          a._ui = r.user_info; });
    test.then(function () {
      var txt = a._m3uText, ui = a._ui; delete a._m3uText; delete a._ui;
      if (form.isNew) { a.id = String(Date.now()); accounts.push(a); }
      else accounts = accounts.map(function (x) { return x.id === a.id ? a : x; });
      saveAccounts(); msg.textContent = '';
      switchAccount(a.id, txt);
      if (ui) { userInfo = ui; save('userInfo', ui); }
    }).catch(function (e) { acc = prev; msg.textContent = 'Hata: ' + e.message; });
  }
  function loginKey(k) {
    var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
    var f = formFields(), cur = f[form.idx];
    if (k === KEY.UP) return focusLogin(form.idx - 1);
    if (k === KEY.DOWN) return focusLogin(form.idx + 1);
    if (cur.toggle && (k === KEY.OK || k === KEY.LEFT || k === KEY.RIGHT)) { collectForm(); form.a.type = form.a.type === 'm3u' ? 'xtream' : 'm3u'; return renderForm(); }
    if (k === KEY.OK && !inInput) {
      if (cur.k === '_save') return submitForm();
      if (cur.k === '_cancel') return leaveForm();
      if (cur.k === '_restore') return askRestore();
      var inp = document.querySelector('#login-form .field.focus input'); if (inp) inp.focus();
    }
    if ((k === KEY.BACK || k === KEY.ESC) && !inInput) leaveForm();
  }
  // Masaüstü: hesap formunda fareyle tıklama
  document.addEventListener('click', function (e) {
    if (mode !== 'login') return;
    var f = e.target.closest && e.target.closest('#login-form .field'); if (!f) return;
    var all = document.querySelectorAll('#login-form .field'), i = Array.prototype.indexOf.call(all, f);
    if (i < 0) return;
    var isInput = e.target.tagName === 'INPUT';
    if (i !== form.idx) { collectForm(); form.idx = i; if (!isInput) renderForm(); else all.forEach ? all.forEach(function (x, j) { x.classList.toggle('focus', j === i); }) : 0; }
    if (!isInput) loginKey(KEY.OK);
  });
  function leaveForm() { if (!accounts.length) return; if (VIEW) { show(VIEW.mode); VIEW.render(); } else openRoot(); }

  // Hesap değiştir: o hesabın favorileri, geçmişi ve listeleri yüklenir
  function switchAccount(id, m3uText) {
    if (player.active) stopPlayer();
    acc = accounts.filter(function (a) { return a.id === id; })[0] || accounts[0];
    save('activeAcc', acc.id);
    favs = load('favs', {}); recentCh = load('recentCh', []); history = load('history', []); userInfo = load('userInfo', null);
    D = { live: null, liveCats: null, vod: null, vodCats: null, ser: null, serCats: null };
    cache = {}; epgCache = {};
    if (m3uText) { try { parseM3U(m3uText); } catch (e) {} }
    toast('Hesap: ' + acc.name, 2000);
    openRoot();
  }

  // =====================================================================
  //  ARAYÜZ: Ana ekran · Canlı TV (3 sütun + önizleme) · Film/Dizi ızgara · Listeler
  // =====================================================================
  var userInfo = load('userInfo', null);
  var recentCh = load('recentCh', []);      // son izlenen kanallar
  var history = load('history', []);        // izlemeye devam et (film/bölüm)
  var D = { live: null, liveCats: null, vod: null, vodCats: null, ser: null, serCats: null };
  var VIEW = null;                          // aktif ekran nesnesi {key(k), render()}
  var viewStack = [];

  function fail(e) { loading(false); toast('Hata: ' + (e && e.message || e), 4000); }
  function fmtDate(ts) { var d = new Date(ts * 1000); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear(); }
  function hhmm(d) { return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  var GUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  function trLower(s) { return String(s || '').toLocaleLowerCase('tr'); }
  function img(u, cls) { return u ? '<img class="' + (cls || '') + '" src="' + esc(u) + '" onerror="this.style.visibility=\'hidden\'">' : ''; }

  function openView(v, replace) {
    if (VIEW && !replace) viewStack.push(VIEW);
    VIEW = v; show(v.mode); v.render();
  }
  function backView() {
    if (!viewStack.length) return false;
    VIEW = viewStack.pop(); show(VIEW.mode); VIEW.render(); return true;
  }
  function setHeader(title, keys) {
    $('h-title').textContent = title || '';
    var FK = { r: 'F1', g: 'F2', y: 'F3', b: 'F4' };
    var KC = { r: 403, g: 404, y: 405, b: 406 };
    $('h-keys').innerHTML = (keys || []).map(function (k) { return '<span data-key="' + KC[k[0]] + '"><i class="ck ' + k[0] + '"></i>' + (PLATFORM === 'desktop' ? '<kbd>' + FK[k[0]] + '</kbd>' : '') + k[1] + '</span>'; }).join('');
    $('h-back').classList.toggle('hidden', IS_TV || ANDROID_TV || mode === 'home');
  }

  // Basit sanal liste: sadece görünen satırları çizer
  function vlist(el, items, idx, visible, rowFn) {
    var start = Math.max(0, Math.min(idx - Math.floor(visible / 2), items.length - visible));
    var h = '';
    for (var i = start; i < Math.min(start + visible, items.length); i++) h += rowFn(items[i], i, i === idx).replace(/^<div /, '<div data-i="' + i + '" ');
    el.innerHTML = h || '<div class="empty">Liste boş</div>';
  }

  // ---------------- M3U listesi ----------------
  function hashId(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'm' + (h >>> 0).toString(36); }
  function parseM3U(txt) {
    var lines = txt.split(/\r?\n/), cur = null, live = [], vod = [], serMap = {}, ser = [];
    var cats = { live: [], vod: [], ser: [] }, seen = {};
    function addCat(t, g) { var id = t + ':' + g; if (!seen[id]) { seen[id] = 1; cats[t].push({ category_id: id, category_name: g }); } return id; }
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (l.indexOf('#EXTINF') === 0) {
        var attrs = {}, re = /([\w-]+)="([^"]*)"/g, m;
        while ((m = re.exec(l))) attrs[m[1].toLowerCase()] = m[2];
        var ci = l.lastIndexOf('",'); var name = (ci >= 0 ? l.slice(ci + 2) : l.slice(l.indexOf(',') + 1)).trim();
        cur = { name: name || attrs['tvg-name'] || 'Kanal', logo: attrs['tvg-logo'] || '', group: attrs['group-title'] || 'Diğer' };
        continue;
      }
      if (l[0] === '#' || !cur) continue;
      var url = l, g = cur.group, file = /\.(mp4|mkv|avi|mov|m4v)(\?|$)/i.test(url);
      var se = cur.name.match(/^(.*?)[\s._\-]*S(\d{1,2})[\s._]*E(\d{1,3})/i);
      if (/\/series\//i.test(url) || (se && file)) {
        var sname = se ? se[1].replace(/[\s._\-]+$/, '').trim() : cur.name, skey = g + '|' + sname;
        var sobj = serMap[skey];
        if (!sobj) { sobj = serMap[skey] = { name: sname, id: hashId('s' + skey), icon: cur.logo, cat: addCat('ser', g), rating: 0, added: ser.length, type: 'series', m3u: {} }; ser.push(sobj); }
        var sn = se ? +se[2] : 1; (sobj.m3u[sn] = sobj.m3u[sn] || []).push({ id: hashId(url), episode_num: se ? +se[3] : sobj.m3u[sn].length + 1, title: '', url: url, season: sn });
      } else if (/\/movie\//i.test(url) || file) {
        vod.push({ name: cur.name, id: hashId(url), url: url, icon: cur.logo, cat: addCat('vod', g), rating: 0, added: vod.length, type: 'vod' });
      } else {
        live.push({ name: cur.name, stream_id: hashId(url), url: url, cat: addCat('live', g), icon: cur.logo, num: live.length + 1 });
      }
      cur = null;
    }
    D.live = live; D.liveCats = cats.live; D.vod = vod; D.vodCats = cats.vod; D.ser = ser; D.serCats = cats.ser;
  }
  function loadM3U() {
    loading(true);
    return fetch(acc.url).then(function (r) { if (!r.ok) throw new Error('Liste indirilemedi (HTTP ' + r.status + ')'); return r.text(); })
      .then(function (t) { parseM3U(t); loading(false); })
      .catch(function (e) { fail(e); throw e; });
  }

  // ---------------- Veri yükleme (tek sefer, sonra önbellekten) ----------------
  function loadLive() {
    if (D.live) return Promise.resolve();
    if (isM3U()) return loadM3U();
    loading(true);
    return Promise.all([api({ action: 'get_live_categories' }), api({ action: 'get_live_streams' })]).then(function (r) {
      D.liveCats = r[0] || []; D.live = (r[1] || []).map(function (s, i) {
        return { name: s.name, stream_id: s.stream_id, cat: String(s.category_id), icon: s.stream_icon, num: s.num || i + 1, epg: s.epg_channel_id, archive: s.tv_archive };
      });
      loading(false);
    }).catch(function (e) { fail(e); throw e; });
  }
  function loadVod() {
    if (D.vod) return Promise.resolve();
    if (isM3U()) return loadM3U();
    loading(true);
    return Promise.all([api({ action: 'get_vod_categories' }), api({ action: 'get_vod_streams' })]).then(function (r) {
      D.vodCats = r[0] || []; D.vod = (r[1] || []).map(function (m) {
        return { name: m.name, id: m.stream_id, ext: m.container_extension, icon: m.stream_icon, cat: String(m.category_id),
          rating: parseFloat(m.rating) || 0, added: +m.added || 0, type: 'vod' };
      });
      loading(false);
    }).catch(function (e) { fail(e); throw e; });
  }
  function loadSeries() {
    if (D.ser) return Promise.resolve();
    if (isM3U()) return loadM3U();
    loading(true);
    return Promise.all([api({ action: 'get_series_categories' }), api({ action: 'get_series' })]).then(function (r) {
      D.serCats = r[0] || []; D.ser = (r[1] || []).map(function (s) {
        return { name: s.name, id: s.series_id, icon: s.cover, cat: String(s.category_id), rating: parseFloat(s.rating) || 0,
          added: +s.last_modified || 0, plot: s.plot, year: s.releaseDate || s.release_date, type: 'series' };
      });
      loading(false);
    }).catch(function (e) { fail(e); throw e; });
  }

  // ---------------- Arama (yeşil tuş) ----------------
  function askSearch(cb) {
    var box = $('search'), inp = $('search-input');
    box.classList.remove('hidden'); inp.value = ''; inp.focus();
    mode = 'search';
    searchCb = function (q) { box.classList.add('hidden'); inp.blur(); mode = VIEW.mode; if (q) cb(q.trim()); };
  }
  var searchCb = null;
  function askText(title, val, cb, secret) {
    var box = $('search'), inp = $('search-input'), back = mode;
    box.classList.remove('hidden'); inp.type = secret ? 'password' : 'text'; inp.placeholder = title + ' — yazıp OK';
    inp.value = val || ''; inp.focus(); mode = 'search';
    searchCb = function (q) { box.classList.add('hidden'); inp.blur(); inp.type = 'text'; inp.placeholder = 'Aramak istediğinizi yazın, sonra OK'; mode = back === 'search' ? (VIEW ? VIEW.mode : 'login') : back; if (q !== '' && q != null) cb(q.trim()); };
  }

  // =================== ANA EKRAN ===================
  function homeView() {
    var tiles = [
      { name: 'Canlı TV', ico: '📺', go: function () { loadLive().then(function () { openView(liveView()); }); } },
      { name: 'Filmler', ico: '🎬', go: function () { loadVod().then(function () { openView(gridView('vod')); }); } },
      { name: 'Diziler', ico: '🎞', go: function () { loadSeries().then(function () { openView(gridView('series')); }); } },
      { name: 'Ayarlar', ico: '⚙', go: function () { openView(settingsView()); } }
    ];
    var v = { mode: 'home', row: 0, col: 0 };
    function rows() {
      var r = [tiles];
      if (recentCh.length) r.push(recentCh.slice(0, 8).map(function (c) { return { name: c.name, icon: c.icon, ch: c, go: function () { playRecent(c); } }; }));
      if (history.length) r.push(history.slice(0, 8).map(function (h) { return { name: h.title, icon: h.icon, h: h, go: function () { playVod(h.title, base() + h.path, h.key, h.icon); } }; }));
      return r;
    }
    v.render = function () {
      setHeader('', (v.row > 0 ? [['r', 'Kaldır']] : []).concat([['g', 'Hesaplar'], ['y', 'Kanal ara'], ['b', 'Ayarlar']]));
      var R = rows(); v.row = Math.min(v.row, R.length - 1); v.col = Math.min(v.col, R[v.row].length - 1);
      var labels = ['', 'Son izlenen kanallar', 'İzlemeye devam et'];
      var h = '<div class="tiles">' + tiles.map(function (t, i) {
        return '<div data-r="0" data-c="' + i + '" class="tile' + (v.row === 0 && v.col === i ? ' focus' : '') + '"><span class="ti">' + t.ico + '</span><span>' + t.name + '</span></div>';
      }).join('') + '</div>';
      for (var r = 1; r < R.length; r++) {
        var lbl = R[r][0].ch ? labels[1] : labels[2];
        h += '<div class="shelf"><div class="shelf-t">' + lbl + '</div><div class="shelf-r">' + R[r].map(function (it, i) {
          var f = v.row === r && v.col === i ? ' focus' : '';
          if (it.ch) return '<div data-r="' + r + '" data-c="' + i + '" class="chip' + f + '"><span class="logo">' + img(it.icon) + '</span><span class="nm">' + esc(it.name) + '</span></div>';
          var p = it.h.dur ? Math.min(100, it.h.pos / it.h.dur * 100) : 0;
          return '<div data-r="' + r + '" data-c="' + i + '" class="poster sm' + f + '"><div class="pimg">' + img(it.icon) + '</div><div class="bar"><i style="width:' + p + '%"></i></div><div class="pt">' + esc(it.name) + '</div></div>';
        }).join('') + '</div></div>';
      }
      if (R.length === 1) h += '<div class="hint-home">İzlediğiniz kanallar ve yarıda kalan film/diziler burada görünecek.</div>';
      var exp = userInfo && userInfo.exp_date ? 'Abonelik bitişi: <b>' + fmtDate(+userInfo.exp_date) + '</b>' : '';
      var conn = userInfo ? ' · Bağlantı: <b>' + (userInfo.active_cons || 0) + '/' + (userInfo.max_connections || '?') + '</b>' : '';
      h += '<div class="acct"><span class="dotg"></span><b>' + esc(acc.name) + '</b>' + (accounts.length > 1 ? ' <span class="dim">(' + accounts.length + ' hesap · Yeşil: değiştir)</span>' : '') + ' · ' + esc(isM3U() ? 'M3U · ' + shortHost(acc.url) : acc.user + ' · ' + base().replace(/^https?:\/\//, '')) + (exp ? ' · ' + exp : '') + conn + '</div>';
      $('home').innerHTML = h;
    };
    v.tap = function (what, c, r) { homeTap(v, c, r); };
    v.key = function (k) {
      var R = rows();
      if (k === KEY.LEFT) v.col = Math.max(0, v.col - 1);
      else if (k === KEY.RIGHT) v.col = Math.min(R[v.row].length - 1, v.col + 1);
      else if (k === KEY.UP) v.row = Math.max(0, v.row - 1);
      else if (k === KEY.DOWN) v.row = Math.min(R.length - 1, v.row + 1);
      else if (k === KEY.OK) return R[v.row][Math.min(v.col, R[v.row].length - 1)].go();
      else if (k === KEY.GREEN) return openView(accountsView());
      else if (k === KEY.YELLOW) return loadLive().then(function () { var lv = liveView(); openView(lv); lv.search(); });
      else if (k === KEY.BLUE) return openView(settingsView());
      else if (k === KEY.RED && v.row > 0) return homeRemoveMenu(R[v.row][Math.min(v.col, R[v.row].length - 1)], v);
      else if (k === KEY.BACK || k === KEY.ESC) { if (player.active) stopPlayer(); if (IS_TV) window.close(); else if (IS_ANDROID) try { BoraAndroid.exit(); } catch (e) {} return; }
      v.col = Math.min(v.col, R[v.row].length - 1); v.render();
    };
    return v;
  }
  // Ana ekrandaki satırlardan kaldırma (kırmızı tuş)
  function homeRemoveMenu(it, v) {
    var isCh = !!it.ch, label = isCh ? 'Son izlenen kanallar' : 'İzlemeye devam et';
    openPicker(it.name, [
      { name: 'Listeden kaldır', act: function () {
        if (isCh) { recentCh = recentCh.filter(function (c) { return c.stream_id !== it.ch.stream_id; }); save('recentCh', recentCh); }
        else { history = history.filter(function (h) { return h.key !== it.h.key; }); save('history', history); lsRemove('pos_' + it.h.key); }
        toast('Kaldırıldı'); v.col = Math.max(0, v.col - 1); v.render();
      } },
      { name: '"' + label + '" listesini tamamen temizle', act: function () {
        if (isCh) { recentCh = []; save('recentCh', recentCh); }
        else { history.forEach(function (h) { lsRemove('pos_' + h.key); }); history = []; save('history', history); }
        toast('Liste temizlendi'); v.row = 0; v.col = 0; v.render();
      } }
    ]);
  }
  function homeTap(v, c, r) { v.row = r; v.col = c; v.render(); v.key(KEY.OK); }
  function playRecent(c) {
    loadLive().then(function () {
      var lv = liveView(); openView(lv);
      var i = lv.chans().findIndex(function (x) { return x.stream_id === c.stream_id; });
      if (i >= 0) { lv.chIdx = i; lv.col = 1; lv.render(); lv.preview(true); }
    });
  }

  // =================== CANLI TV (3 sütun) ===================
  function liveView() {
    var v = { mode: 'live', col: 1, catIdx: 0, chIdx: 0, searchQ: '', epgFor: null, epgTimer: null };
    var lastCat = load('lastCat', null);
    function cats() {
      var c = [{ id: 'all', name: 'Tümü', n: D.live.length }, { id: 'fav', name: '★ Favoriler', n: Object.keys(favs).length },
        { id: 'recent', name: 'Son izlenenler', n: recentCh.length }];
      if (v.searchQ) c.unshift({ id: 'search', name: '🔍 "' + v.searchQ + '"', n: 0 });
      var counts = {}; D.live.forEach(function (s) { counts[s.cat] = (counts[s.cat] || 0) + 1; });
      return c.concat(D.liveCats.map(function (x) { return { id: String(x.category_id), name: x.category_name, n: counts[String(x.category_id)] || 0 }; }));
    }
    v.cats = cats();
    if (lastCat) { var li = v.cats.findIndex(function (c) { return c.id === lastCat; }); if (li >= 0) v.catIdx = li; }
    v.chans = function () {
      var c = v.cats[v.catIdx]; if (!c) return [];
      if (c.id === 'all') return D.live;
      if (c.id === 'fav') return D.live.filter(function (s) { return favs[s.stream_id]; });
      if (c.id === 'recent') return recentCh.map(function (r) { return D.live.find(function (s) { return s.stream_id === r.stream_id; }); }).filter(Boolean);
      if (c.id === 'search') { var q = trLower(v.searchQ); return D.live.filter(function (s) { return trLower(s.name).indexOf(q) >= 0; }); }
      return D.live.filter(function (s) { return s.cat === c.id; });
    };
    v.search = function () {
      askSearch(function (q) { v.searchQ = q; v.cats = cats(); v.catIdx = 0; v.chIdx = 0; v.col = 1; v.render(); });
    };
    v.preview = function (start) {
      var list = v.chans(), ch = list[v.chIdx]; if (!ch) return;
      if (start || !(player.active && player.live && player.list && player.list[player.idx] === ch)) playLive(list, v.chIdx, true);
    };
    v.render = function () {
      setHeader('Canlı TV', [['r', 'Önizleme kapat'], ['g', 'Ara'], ['y', 'Favori'], ['b', 'Ana menü']]);
      var cl = v.cats, ch = v.chans();
      v.chIdx = Math.min(v.chIdx, Math.max(0, ch.length - 1));
      vlist($('l-cats'), cl, v.catIdx, 13, function (c, i, f) {
        return '<div class="row cat' + (f ? (v.col === 0 ? ' focus' : ' sel') : '') + '"><span class="name">' + esc(c.name) + '</span><span class="cnt">' + (c.n || '') + '</span></div>';
      });
      var playing = player.active && player.live && player.list ? player.list[player.idx] : null;
      vlist($('l-chans'), ch, v.chIdx, 13, function (s, i, f) {
        return '<div class="row ch' + (f ? (v.col === 1 ? ' focus' : ' sel') : '') + (playing === s ? ' playing' : '') + '"><span class="num">' + (i + 1) + '</span>' +
          '<span class="logo">' + img(s.icon) + '</span><span class="name">' + esc(s.name) + '</span>' + (favs[s.stream_id] ? '<span class="fav">★</span>' : '') + (playing === s ? '<span class="eq"><i></i><i></i><i></i></span>' : '') + '</div>';
      });
      var cur = ch[v.chIdx];
      $('l-info').innerHTML = cur ? '<span class="big-num">' + (v.chIdx + 1) + '</span><span class="logo lg">' + img(cur.icon) + '</span><div><div class="i-name">' + esc(cur.name) + '</div><div id="l-now" class="i-now"></div></div>' : '';
      $('l-prev-hint').classList.toggle('hidden', !!(player.active && player.live));
      $('l-prev-hint').innerHTML = cur ? 'Önizleme için <b>OK</b><br><span>İkinci OK: tam ekran</span>' : '';
      scheduleEpg(cur);
    };
    function scheduleEpg(ch) {
      clearTimeout(v.epgTimer);
      if (!ch) { $('l-epg').innerHTML = ''; return; }
      if (v.epgFor === ch.stream_id) return;
      $('l-epg').innerHTML = '<div class="epg-empty">Yayın akışı yükleniyor…</div>';
      v.epgTimer = setTimeout(function () { loadFullEpg(ch, $('l-epg'), $('l-now')); v.epgFor = ch.stream_id; }, 350);
    }
    v.tap = function (box, i) {
      if (box === 'preview') { if (player.active && player.live) goFullscreen(); return; }
      if (box === 'l-cats') { v.col = 0; v.catIdx = i; v.chIdx = 0; save('lastCat', v.cats[i].id); return v.render(); }
      if (box === 'l-chans') { v.col = 1; v.chIdx = i; v.key(KEY.OK); }
    };
    v.key = function (k) {
      var ch = v.chans();
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) {
        if (v.col === 1 && v.searchQ && v.cats[v.catIdx].id === 'search') { v.searchQ = ''; v.cats = cats(); v.catIdx = 0; v.render(); return; }
        if (v.col === 1 && !byPointer) { v.col = 0; v.render(); return; }
        if (player.active) stopPlayer();
        backView(); return;
      }
      if (k === KEY.GREEN) return v.search();
      if (k === KEY.BLUE) { if (player.active) stopPlayer(); viewStack = []; VIEW = null; openView(homeView()); return; }
      if (k === KEY.RED) { if (player.active) { stopPlayer(); v.render(); } return; }
      if (v.col === 0) {
        if (k === KEY.UP) v.catIdx = (v.catIdx - 1 + v.cats.length) % v.cats.length;
        else if (k === KEY.DOWN) v.catIdx = (v.catIdx + 1) % v.cats.length;
        else if (k === KEY.CH_UP) v.catIdx = Math.max(0, v.catIdx - 12);
        else if (k === KEY.CH_DOWN) v.catIdx = Math.min(v.cats.length - 1, v.catIdx + 12);
        else if (k === KEY.RIGHT || k === KEY.OK) { v.col = 1; }
        if (k === KEY.UP || k === KEY.DOWN || k === KEY.CH_UP || k === KEY.CH_DOWN) { v.chIdx = 0; save('lastCat', v.cats[v.catIdx].id); }
        return v.render();
      }
      // kanal sütunu
      var n = ch.length;
      if (k === KEY.LEFT) v.col = 0;
      else if (k === KEY.UP && n) v.chIdx = (v.chIdx - 1 + n) % n;
      else if (k === KEY.DOWN && n) v.chIdx = (v.chIdx + 1) % n;
      else if (k === KEY.CH_UP && n) v.chIdx = Math.max(0, v.chIdx - 12);
      else if (k === KEY.CH_DOWN && n) v.chIdx = Math.min(n - 1, v.chIdx + 12);
      else if (k === KEY.YELLOW && n) { toggleFav(ch[v.chIdx]); v.cats = cats(); }
      else if (k === KEY.OK && n) {
        var same = player.active && player.live && player.list && player.list[player.idx] === ch[v.chIdx];
        if (same) { goFullscreen(); return; }
        v.preview(true);
      } else if (k >= 48 && k <= 57 && n) { // numarayla kanala atla
        v.num = (v.num || '') + (k - 48); toast('Kanal: ' + v.num, 1200);
        clearTimeout(v.numT); v.numT = setTimeout(function () { var x = parseInt(v.num, 10) - 1; v.num = ''; if (x >= 0 && x < n) { v.chIdx = x; v.render(); } }, 1200);
      }
      v.render();
    };
    return v;
  }

  function toggleFav(it) {
    if (favs[it.stream_id]) { delete favs[it.stream_id]; toast('Favorilerden çıkarıldı'); }
    else { favs[it.stream_id] = { name: it.name, stream_id: it.stream_id, icon: it.icon }; toast('Favorilere eklendi ★'); }
    save('favs', favs);
  }

  // Tam gün yayın akışı (sağ panel)
  var epgCache = {};
  function loadFullEpg(ch, listEl, nowEl) {
    var c = epgCache[ch.stream_id];
    var p = c && Date.now() - c.t < 300000 ? Promise.resolve(c.v) : api({ action: 'get_short_epg', stream_id: ch.stream_id, limit: 10 }).then(function (r) {
      var l = ((r && r.epg_listings) || []).map(function (e) { return { s: +e.start_timestamp * 1000, e: +e.stop_timestamp * 1000, t: b64(e.title), d: b64(e.description) }; });
      epgCache[ch.stream_id] = { t: Date.now(), v: l }; return l;
    });
    p.then(function (l) {
      if (!l.length) { listEl.innerHTML = '<div class="epg-empty">Bu kanal için yayın akışı yok</div>'; if (nowEl) nowEl.textContent = ''; return; }
      var now = Date.now();
      listEl.innerHTML = l.slice(0, 7).map(function (e) {
        var live = now >= e.s && now < e.e, past = now >= e.e;
        var pr = live ? Math.round((now - e.s) / (e.e - e.s) * 100) : 0;
        return '<div class="epg-row' + (live ? ' live' : past ? ' past' : '') + '"><span class="et">' + hhmm(new Date(e.s)) + '</span><span class="en">' + esc(e.t) + '</span>' +
          (live ? '<span class="ep"><i style="width:' + pr + '%"></i></span>' : '<span class="ee">' + hhmm(new Date(e.e)) + '</span>') + '</div>';
      }).join('');
      var cur = l.find(function (e) { return now >= e.s && now < e.e; });
      if (nowEl) nowEl.innerHTML = cur ? '<b>Şimdi</b> ' + esc(cur.t) : '';
    }).catch(function () { listEl.innerHTML = '<div class="epg-empty">Yayın akışı alınamadı</div>'; });
  }

  // =================== FİLM / DİZİ IZGARASI ===================
  var SORTS = [['def', 'Varsayılan'], ['new', 'Son eklenen'], ['az', 'A → Z'], ['rate', 'Puan']];
  function gridView(type) {
    var isV = type === 'vod';
    var data = isV ? D.vod : D.ser, catsRaw = isV ? D.vodCats : D.serCats;
    var v = { mode: 'grid', col: 0, catIdx: 0, gi: 0, sort: load('sort_' + type, 'def'), searchQ: '' };
    var COLS = 6, VIS_ROWS = 2;
    function favKey(it) { return type + '_' + it.id; }
    var vfav = load('vfav', {});
    function cats() {
      var counts = {}; data.forEach(function (s) { counts[s.cat] = (counts[s.cat] || 0) + 1; });
      var c = [];
      if (v.searchQ) c.push({ id: 'search', name: '🔍 "' + v.searchQ + '"' });
      c.push({ id: 'all', name: 'Tümü', n: data.length }, { id: 'new', name: 'Son eklenenler', n: Math.min(60, data.length) },
        { id: 'cont', name: 'İzlemeye devam et', n: history.filter(function (h) { return h.type === type; }).length },
        { id: 'fav', name: '★ Favoriler', n: data.filter(function (x) { return vfav[favKey(x)]; }).length });
      return c.concat(catsRaw.map(function (x) { return { id: String(x.category_id), name: x.category_name, n: counts[String(x.category_id)] || 0 }; }));
    }
    v.cats = cats();
    function items() {
      var c = v.cats[v.catIdx], l;
      if (c.id === 'all') l = data.slice();
      else if (c.id === 'new') l = data.slice().sort(function (a, b) { return b.added - a.added; }).slice(0, 60);
      else if (c.id === 'fav') l = data.filter(function (x) { return vfav[favKey(x)]; });
      else if (c.id === 'cont') l = history.filter(function (h) { return h.type === type; }).map(function (h) { return { name: h.title, icon: h.icon, h: h }; });
      else if (c.id === 'search') { var q = trLower(v.searchQ); l = data.filter(function (x) { return trLower(x.name).indexOf(q) >= 0; }); }
      else l = data.filter(function (x) { return x.cat === c.id; });
      if (c.id !== 'new' && c.id !== 'cont') {
        if (v.sort === 'new') l.sort(function (a, b) { return b.added - a.added; });
        else if (v.sort === 'az') l.sort(function (a, b) { return a.name.localeCompare(b.name, 'tr'); });
        else if (v.sort === 'rate') l.sort(function (a, b) { return b.rating - a.rating; });
      }
      return l;
    }
    v.items = items();
    v.render = function () {
      setHeader(isV ? 'Filmler' : 'Diziler', [['r', 'Sırala: ' + SORTS.find(function (s) { return s[0] === v.sort; })[1]], ['g', 'Ara'], ['y', 'Favori'], ['b', 'Ana menü']]);
      vlist($('g-cats'), v.cats, v.catIdx, 13, function (c, i, f) {
        return '<div class="row cat' + (f ? (v.col === 0 ? ' focus' : ' sel') : '') + '"><span class="name">' + esc(c.name) + '</span><span class="cnt">' + (c.n || '') + '</span></div>';
      });
      var L = v.items; v.gi = Math.min(v.gi, Math.max(0, L.length - 1));
      var row = Math.floor(v.gi / COLS), startRow = Math.max(0, row - (VIS_ROWS - 1));
      var h = '';
      for (var i = startRow * COLS; i < Math.min(L.length, (startRow + VIS_ROWS + 1) * COLS); i++) {
        var it = L[i], f = v.col === 1 && i === v.gi ? ' focus' : '';
        var pr = it.h && it.h.dur ? '<div class="bar"><i style="width:' + Math.min(100, it.h.pos / it.h.dur * 100) + '%"></i></div>' : '';
        h += '<div data-i="' + i + '" class="poster' + f + '"><div class="pimg">' + (it.icon ? img(it.icon) : '<span class="noimg">' + esc(it.name.slice(0, 1)) + '</span>') +
          (it.rating ? '<span class="rate">' + it.rating.toFixed(1) + '</span>' : '') + (vfav[favKey(it)] ? '<span class="pfav">★</span>' : '') + '</div>' + pr +
          '<div class="pt">' + esc(it.name) + '</div></div>';
      }
      $('g-grid').innerHTML = h || '<div class="empty">Bu kategoride içerik yok</div>';
      var cur = L[v.gi];
      $('g-title').innerHTML = cur && v.col === 1 ? esc(cur.name) + (cur.year ? ' <span class="dim">' + esc(String(cur.year).slice(0, 4)) + '</span>' : '') +
        '<span class="gcount">' + (v.gi + 1) + ' / ' + L.length + '</span>' : esc(v.cats[v.catIdx].name) + '<span class="gcount">' + L.length + ' içerik</span>';
    };
    v.tap = function (box, i) {
      if (box === 'g-cats') { v.col = 0; v.catIdx = i; v.items = items(); v.gi = 0; return v.render(); }
      if (box === 'g-grid') { v.col = 1; v.gi = i; v.key(KEY.OK); }
    };
    v.key = function (k) {
      var L = v.items, n = L.length;
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { if (v.col === 1 && !byPointer) { v.col = 0; v.render(); } else backView(); return; }
      if (k === KEY.BLUE) { viewStack = []; VIEW = null; openView(homeView()); return; }
      if (k === KEY.GREEN) return askSearch(function (q) { v.searchQ = q; v.cats = cats(); v.catIdx = 0; v.items = items(); v.gi = 0; v.col = 1; v.render(); });
      if (k === KEY.RED) {
        var si = SORTS.findIndex(function (s) { return s[0] === v.sort; }); v.sort = SORTS[(si + 1) % SORTS.length][0]; save('sort_' + type, v.sort);
        v.items = items(); v.gi = 0; toast('Sıralama: ' + SORTS[(si + 1) % SORTS.length][1], 1500); return v.render();
      }
      if (v.col === 0) {
        if (k === KEY.UP) v.catIdx = (v.catIdx - 1 + v.cats.length) % v.cats.length;
        else if (k === KEY.DOWN) v.catIdx = (v.catIdx + 1) % v.cats.length;
        else if ((k === KEY.RIGHT || k === KEY.OK) && n) v.col = 1;
        if (k === KEY.UP || k === KEY.DOWN) { v.items = items(); v.gi = 0; }
        return v.render();
      }
      if (k === KEY.LEFT) { if (v.gi % COLS === 0) v.col = 0; else v.gi--; }
      else if (k === KEY.RIGHT) v.gi = Math.min(n - 1, v.gi + 1);
      else if (k === KEY.UP) { if (v.gi >= COLS) v.gi -= COLS; }
      else if (k === KEY.DOWN) v.gi = Math.min(n - 1, v.gi + COLS);
      else if (k === KEY.CH_DOWN) v.gi = Math.min(n - 1, v.gi + COLS * 2);
      else if (k === KEY.CH_UP) v.gi = Math.max(0, v.gi - COLS * 2);
      else if (k === KEY.YELLOW && n && !L[v.gi].h) {
        var fk = favKey(L[v.gi]); if (vfav[fk]) delete vfav[fk]; else vfav[fk] = 1; save('vfav', vfav);
        toast(vfav[fk] ? 'Favorilere eklendi ★' : 'Favorilerden çıkarıldı'); v.cats = cats();
      } else if (k === KEY.OK && n) {
        var it = L[v.gi];
        if (it.h) return playVod(it.h.title, base() + it.h.path, it.h.key, it.h.icon);
        if (isV) return playVod(it.name, it.url || vodUrl(it.id, it.ext), 'vod_' + it.id, it.icon, 'vod', { type: 'vod', id: it.id });
        return openSeries(it);
      }
      v.render();
    };
    return v;
  }

  // =================== DİZİ DETAY / LİSTE EKRANLARI ===================
  // Listede ekrana sığan satır sayısı (alt kısım boş kalmasın)
  function listFit(hasHead) {
    var el = $('list'), top = el.getBoundingClientRect().top, z = parseFloat(document.body.style.zoom) || 1;
    var avail = (window.innerHeight / z) - (top > 0 ? top / z : (hasHead ? 260 : 200)) - 50;
    var row = 80; // alt yazılı satır yüksekliği + boşluk
    return Math.max(5, Math.min(14, Math.floor(avail / row)));
  }
  function listView(title, items, onSelect, opts) {
    var v = { mode: 'list', idx: 0, title: title, items: items };
    v.render = function () {
      setHeader(title, opts && opts.onRed ? [['r', 'Düzenle / sil'], ['b', 'Ana menü']] : [['b', 'Ana menü']]);
      $('list-head').innerHTML = opts && opts.head ? opts.head : '';
      vlist($('list'), v.items, v.idx, listFit(opts && opts.head), function (it, i, f) {
        return '<div class="row' + (f ? ' focus' : '') + (it.big ? ' big' : '') + '"><span class="name">' + esc(it.name) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' +
          (it.right ? '<span class="cnt">' + esc(it.right) + '</span>' : '') + '</div>';
      });
      var vis = listFit(opts && opts.head), n = v.items.length;
      if (n > vis) {
        var st = Math.max(0, Math.min(v.idx - Math.floor(vis / 2), n - vis)), below = n - st - vis;
        $('list').insertAdjacentHTML('beforeend', '<div class="pk-more">' + (st ? '▲ ' + st + ' yukarıda' : '') + (st && below ? ' · ' : '') + (below ? '▼ ' + below + ' ayar daha aşağıda' : '') + '</div>');
      }
    };
    v.tap = function (box, i) { v.idx = i; v.key(KEY.OK); };
    v.key = function (k) {
      var n = v.items.length;
      if (k === KEY.UP && n) v.idx = (v.idx - 1 + n) % n;
      else if (k === KEY.DOWN && n) v.idx = (v.idx + 1) % n;
      else if (k === KEY.OK && n) return onSelect(v.items[v.idx], v);
      else if (k === KEY.RED && n && opts && opts.onRed) return opts.onRed(v.items[v.idx], v);
      else if (k === KEY.BLUE) { viewStack = []; VIEW = null; openView(homeView()); return; }
      else if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) { backView(); return; }
      v.render();
    };
    return v;
  }

  function openSeries(s) {
    if (s.m3u) return showSeries(s, { episodes: s.m3u, info: {} });
    loading(true);
    api({ action: 'get_series_info', series_id: s.id }).then(function (info) { loading(false); showSeries(s, info); }).catch(fail);
  }
  function showSeries(s, info) {
    (function () {
      var eps = info.episodes || {}, inf = info.info || {};
      var seasons = Object.keys(eps).sort(function (a, b) { return a - b; });
      var head = '<div class="sdetail">' + (s.icon ? '<div class="scover">' + img(s.icon) + '</div>' : '') + '<div><div class="stitle">' + esc(s.name) + '</div>' +
        '<div class="smeta">' + [inf.releaseDate ? String(inf.releaseDate).slice(0, 4) : '', inf.genre, s.rating ? '★ ' + s.rating.toFixed(1) : ''].filter(Boolean).map(esc).join(' · ') + '</div>' +
        '<div class="splot">' + esc((inf.plot || s.plot || '').slice(0, 320)) + '</div></div></div>';
      openView(listView(s.name, seasons.map(function (n) { return { name: n + '. Sezon', right: eps[n].length + ' bölüm', n: n }; }), function (se) {
        openView(listView(s.name + ' · ' + se.name, eps[se.n].map(function (e) {
          var key = 'ep_' + e.id, pos = load('pos_' + key, 0);
          return { name: (e.episode_num ? e.episode_num + '. Bölüm' : 'Bölüm') + (e.title && !/^\s*$/.test(e.title) ? ' – ' + e.title.replace(s.name, '').replace(/^[\s\-–]+/, '') : ''),
            right: pos > 30 ? 'Kaldığınız yer ' + fmtT(pos) : '', e: e, key: key };
        }), function (it) { playVod(s.name + ' · ' + it.name, it.e.url || epUrl(it.e.id, it.e.container_extension), it.key, s.icon, 'series',
          { type: 'episode', name: s.name, tmdb: inf.tmdb || inf.tmdb_id, season: it.e.season || se.n, episode: it.e.episode_num }); }, { head: head }));
      }, { head: head }));
    })();
  }

  // =================== YEDEKLEME (şifreli, internette) ===================
  // Ayarlar, hesaplar, favoriler ve izleme geçmişi TV'de şifrelenip ücretsiz bir JSON deposuna yüklenir.
  // Servis yalnızca şifreli veriyi görür; açmak için yedek kodu + PIN gerekir.
  // Depolar uzun süre okunmayan kaydı silebilir: uygulama haftada bir okuyarak canlı tutar.
  var BK_SKIP = /(^|:)(hash_|meta_|subtxt_|nsub_c_|nsub_s_)|^bkp$/;
  function bkGet() { try { return JSON.parse(localStorage.getItem('bkp') || 'null'); } catch (e) { return null; } }
  function bkSet(b) { try { if (b) localStorage.setItem('bkp', JSON.stringify(b)); else localStorage.removeItem('bkp'); } catch (e) {} }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function bkDump() {
    var o = {}; Object.keys(localStorage).sort().forEach(function (k) { if (!BK_SKIP.test(k)) o[k] = localStorage.getItem(k); });
    return JSON.stringify(o);
  }
  function bkSig(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ':' + s.length; }
  function bkKey(pin, salt) {
    var sub = window.crypto && crypto.subtle;
    if (!sub) return Promise.reject(new Error('Bu cihazda şifreleme desteklenmiyor'));
    return sub.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return sub.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function bkSeal(pin, text) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    var data = fflate.deflateSync(new TextEncoder().encode(text));
    return bkKey(pin, salt).then(function (key) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, data); })
      .then(function (enc) { return { app: 'bora-iptv', v: 1, t: Date.now(), s: b64(salt), i: b64(iv), d: b64(new Uint8Array(enc)) }; });
  }
  function bkOpen(pin, obj) {
    if (!obj || obj.app !== 'bora-iptv' || !obj.d) return Promise.reject(new Error('Bu kod bir Bora IPTV yedeği değil'));
    return bkKey(pin, unb64(obj.s)).then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.i) }, key, unb64(obj.d)); })
      .then(function (plain) { return JSON.parse(new TextDecoder().decode(fflate.inflateSync(new Uint8Array(plain)))); },
        function (e) { throw new Error(/decrypt|Operation/i.test(String(e && (e.name + e.message))) ? 'PIN yanlış' : (e.message || 'Açılamadı')); });
  }
  function bkCode(id) { id = String(id || ''); if (id[0] === 'g') id = id.slice(1); return id.replace(/(.{4})(?=.)/g, '$1 '); }
  function bkNorm(code) { return String(code || '').replace(/[^0-9a-z\-_]/gi, ''); }
  // Yedek sunucuları: biri engellerse diğeri denenir. Kodun ilk harfi hangisi olduğunu söyler.
  function ghHdr() { return { 'Authorization': 'Bearer ' + (localStorage.getItem('bkTok') || ''), 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' }; }
  function ghBody(body) { return JSON.stringify({ description: 'Bora IPTV yedeği (şifreli)', public: false, files: { 'bora-yedek.json': { content: body } } }); }
  function ghErr(r) { return r.status === 401 ? 'GitHub anahtarı geçersiz' : r.status === 403 || r.status === 404 ? 'GitHub anahtarının gist izni yok' : 'GitHub HTTP ' + r.status; }
  var BK_PROV = {
    g: { name: 'GitHub',
      create: function (body) { return fetch('https://api.github.com/gists', { method: 'POST', headers: ghHdr(), body: ghBody(body) })
        .then(function (r) { if (!r.ok) throw new Error(ghErr(r)); return r.json(); }).then(function (j) { return j.id; }); },
      update: function (id, body) { return fetch('https://api.github.com/gists/' + id, { method: 'PATCH', headers: ghHdr(), body: ghBody(body) }).then(function (r) { return r.ok; }); },
      read: function (id) {
        return fetch('https://api.github.com/gists/' + id, { headers: { 'Accept': 'application/vnd.github+json' } }).then(function (r) {
          if (!r.ok) return r;
          return r.json().then(function (j) {
            var f = j.files && j.files['bora-yedek.json'];
            var txt = f && !f.truncated ? Promise.resolve(f.content) : fetch(f.raw_url).then(function (x) { return x.text(); });
            return txt.then(function (t) { return { ok: true, status: 200, json: function () { return Promise.resolve(JSON.parse(t)); } }; });
          });
        });
      } },
    e: { name: 'ExtendsClass', base: 'https://json.extendsclass.com/bin',
      create: function (body, sk) { return fetch(this.base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Security-key': sk }, body: body })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) { if (!j || !j.id) throw new Error('kod yok'); return j.id; }); },
      update: function (id, body, sk) { return fetch(this.base + '/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Security-key': sk }, body: body }).then(function (r) { return r.ok; }); },
      read: function (id) { return fetch(this.base + '/' + id); } },
    j: { name: 'jsonblob', base: 'https://jsonblob.com/api/jsonBlob',
      create: function (body) { return fetch(this.base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: body })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); var loc = r.headers.get('Location') || r.headers.get('X-jsonblob-id') || ''; var id = loc.split('/').pop(); if (!id) throw new Error('kod yok'); return id; }); },
      update: function (id, body) { return fetch(this.base + '/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: body }).then(function (r) { return r.ok; }); },
      read: function (id) { return fetch(this.base + '/' + id, { headers: { 'Accept': 'application/json' } }); } }
  };
  var BK_ORDER = ['g'];
  function bkSplit(code) { var c = bkNorm(code), k = (c[0] || '').toLowerCase(); if (/^[0-9a-f]{20,}$/i.test(c)) return { p: 'g', id: c.toLowerCase() }; return BK_PROV[k] ? { p: k, id: k === 'g' ? c.slice(1).toLowerCase() : c.slice(1) } : { p: 'g', id: c.toLowerCase() }; }
  function bkSk(pin) { var h = 5381, s = 'bora:' + pin; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return 'bora' + h.toString(36) + s.length; }
  // Yedeği yükle (ilk kez: yeni kayıt oluşturur)
  function bkUpload(force) {
    var b = bkGet(); if (!b || !b.pin) return Promise.resolve(false);
    var dump = bkDump(), sig = bkSig(dump);
    if (!force && b.id && b.sig === sig) return Promise.resolve(false);
    return bkSeal(b.pin, dump).then(function (payload) {
      var body = JSON.stringify(payload), sk = bkSk(b.pin), cur = b.id ? bkSplit(b.id) : null;
      var upd = cur ? BK_PROV[cur.p].update(cur.id, body, sk).catch(function () { return false; }) : Promise.resolve(false);
      return upd.then(function (ok) {
        if (ok) return b.id;
        var errs = [], i = 0;
        function next() {
          if (i >= BK_ORDER.length) throw new Error('Yedek sunucularına ulaşılamadı (' + errs.join(', ') + ')');
          var k = BK_ORDER[i++], P = BK_PROV[k];
          return P.create(body, sk).then(function (id) { return k + id; }, function (e) { errs.push(P.name + ': ' + (e && e.message || 'hata')); return next(); });
        }
        return next();
      }).then(function (id) { var nb = bkGet() || b; nb.id = id; nb.sig = sig; nb.at = Date.now(); nb.seen = Date.now(); bkSet(nb); return true; });
    });
  }
  function bkFetch(code) {
    var c = bkSplit(code);
    return BK_PROV[c.p].read(c.id).then(function (r) {
      if (r.status === 404) throw new Error('Bu koda ait yedek bulunamadı');
      if (!r.ok) throw new Error(BK_PROV[c.p].name + ' yanıt vermedi (' + r.status + ')');
      return r.json();
    }).then(function (j) { return j && j.app ? j : (j && j.data && j.data.app ? j.data : j); });
  }
  // Açılışta ve arada bir: değişiklik varsa yükle, yoksa haftada bir okuyup canlı tut
  function bkAuto() {
    var b = bkGet(); if (!b || !b.pin || !b.id) return;
    bkUpload(false).then(function (sent) {
      if (!sent && Date.now() - (b.seen || 0) > 7 * 864e5) return bkFetch(b.id).then(function () { var nb = bkGet(); if (nb) { nb.seen = Date.now(); bkSet(nb); } });
    }).catch(function () {});
  }
  setTimeout(bkAuto, 20000); setInterval(bkAuto, 15 * 60000);
  function bkRestore(code, pin) {
    loading(true);
    return bkFetch(code).then(function (obj) { return bkOpen(pin, obj); }).then(function (data) {
      loading(false);
      localStorage.clear();
      Object.keys(data).forEach(function (k) { try { localStorage.setItem(k, data[k]); } catch (e) {} });
      bkSet({ id: bkSplit(code).p + bkSplit(code).id, pin: String(pin), sig: bkSig(bkDump()), at: Date.now(), seen: Date.now() });
      toast('Yedek geri yüklendi, uygulama yeniden açılıyor…', 3000);
      setTimeout(function () { location.reload(); }, 1500);
    }).catch(function (e) { loading(false); toast('Geri yükleme başarısız: ' + e.message, 5000); throw e; });
  }
  function askRestore() {
    askText('Yedek kodu (Ayarlar → Yedekleme ekranında yazar)', '', function (code) {
      if (!bkNorm(code)) return;
      askText('Yedeğin PIN kodu', '', function (pin) { if (pin) bkRestore(code, pin).catch(function () {}); }, true);
    });
  }
  function backupView() {
    function items() {
      var b = bkGet(), on = b && b.id;
      var list = [];
      if (on) {
        list.push({ name: 'Yedek kodu', right: bkCode(b.id), sub: 'Bunu bir yere not edin (veya telefonla fotoğrafını çekin). Geri yüklemek için kod + PIN gerekir.', act: function () { return true; } });
        list.push({ name: 'Son yedek', right: b.at ? new Date(b.at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '—', sub: 'Değişiklikler kendiliğinden yedeklenir', act: function () { return true; } });
        list.push({ name: 'Şimdi yedekle', sub: 'Hemen güncel yedeği gönder', act: function () { doBackup(true); return true; } });
        list.push({ name: 'GitHub anahtarını değiştir', sub: 'Anahtarın süresi dolduysa yenisini girin', act: function () { askTok(function () { doBackup(true); }); return true; } });
        list.push({ name: 'PIN kodunu değiştir', act: function () { askPin(function (pin) { var nb = bkGet(); nb.pin = pin; nb.sig = ''; bkSet(nb); doBackup(true); }); return true; } });
      } else {
        list.push({ name: 'Yedeklemeyi aç', sub: 'Ayarlar, hesaplar, favoriler ve kaldığınız yerler şifrelenip GitHub hesabınıza (gizli gist) yedeklenir', act: function () {
          askTok(function () { askPin(function (pin) { bkSet({ pin: pin }); doBackup(true); }); }); return true; } });
      }
      list.push({ name: 'Yedekten geri yükle', sub: 'Uygulamayı yeniden kurduysanız: kod + PIN girin', act: function () { askRestore(); return true; } });
      if (on) list.push({ name: 'Yedeklemeyi kapat', sub: 'Bu TV yedek göndermeyi bırakır (internetteki yedek silinmez)', act: function () { bkSet(null); toast('Yedekleme kapatıldı'); VIEW.items = items(); VIEW.render(); return true; } });
      return list;
    }
    function askTok(cb) {
      var cur = localStorage.getItem('bkTok') || '';
      askText('GitHub anahtarı (github.com → Settings → Developer settings → Tokens (classic), yalnızca "gist" izni)', cur, function (t) {
        t = String(t || '').trim();
        if (!/^(ghp_|github_pat_)/.test(t)) return toast('Bu bir GitHub anahtarına benzemiyor (ghp_ ile başlamalı)', 4000);
        localStorage.setItem('bkTok', t); cb();
      }, true);
    }
    function askPin(cb) {
      askText('Yedek için bir PIN belirleyin (en az 4 rakam/harf)', '', function (pin) {
        pin = String(pin || '').trim();
        if (pin.length < 4) return toast('PIN en az 4 karakter olmalı', 3000);
        cb(pin);
      }, true);
    }
    function doBackup(force) {
      loading(true);
      bkUpload(force).then(function () {
        loading(false); var b = bkGet();
        toast('Yedeklendi · Kod: ' + bkCode(b.id), 6000);
        if (VIEW && VIEW.title === 'Yedekleme') { VIEW.items = items(); VIEW.render(); }
      }).catch(function (e) { loading(false); toast('Yedeklenemedi: ' + e.message, 5000); });
    }
    return listView('Yedekleme', items(), function (it) { it.act(); }, { head: '<div class="about">Yedekleme <span class="dim">· şifreli, kod + PIN ile geri yüklenir</span></div>' });
  }

  // =================== AYARLAR ===================
  function settingsView() {
    function items() {
      return [
        { name: 'Canlı yayın formatı', right: settings.format.toUpperCase(), sub: 'M3U8 genelde daha kararlı', act: function () { settings.format = settings.format === 'm3u8' ? 'ts' : 'm3u8'; } },
        IS_ANDROID ? { name: 'Film ve dizi oynatıcı', right: settings.vodPlayer === 'web' ? 'Uygulama içi' : 'ExoPlayer (önerilen)', sub: 'ExoPlayer: donanım kod çözücü, gömülü altyazı ve ses parçaları', act: function () { settings.vodPlayer = settings.vodPlayer === 'web' ? 'exo' : 'web'; } } : null,
        { name: 'TS oynatma motoru', right: settings.tsEngine === 'native' ? 'TV oynatıcısı' : 'mpegts.js', sub: 'TS seçiliyken kullanılan oynatıcı', act: function () { settings.tsEngine = settings.tsEngine === 'native' ? 'mpegts' : 'native'; } },
        { name: 'Görüntü kalitesi', right: settings.quality === 'max' ? 'En yüksek' : 'Otomatik', act: function () { settings.quality = settings.quality === 'max' ? 'auto' : 'max'; } },
        { name: 'Donma koruması', right: settings.watchdog === 'off' ? 'Kapalı' : 'Açık', sub: 'Görüntü 20 sn durursa yayını yeniden açar', act: function () { settings.watchdog = settings.watchdog === 'off' ? 'on' : 'off'; } },
        { name: 'Açılışta son kanalı başlat', right: settings.autoLast ? 'Açık' : 'Kapalı', act: function () { settings.autoLast = !settings.autoLast; } },
        { name: 'OpenSubtitles API anahtarı', right: settings.osKey ? '••••' + settings.osKey.slice(-4) : 'Girilmedi', sub: 'Çevrimiçi altyazı için (opensubtitles.com → API Consumers)', act: function () { askText('OpenSubtitles API anahtarı', settings.osKey, function (v) { settings.osKey = v; settings.osToken = ''; save('settings', settings); VIEW.items = items(); VIEW.render(); }); return true; } },
        { name: 'OpenSubtitles kullanıcı adı / şifre', right: settings.osUser || 'İsteğe bağlı', sub: 'Girerseniz günlük indirme hakkı artar', act: function () { askText('OpenSubtitles kullanıcı adı', settings.osUser, function (u) { askText('OpenSubtitles şifresi', '', function (pw) { settings.osUser = u; settings.osPass = pw; settings.osToken = ''; save('settings', settings); osLogin().then(function () { toast(settings.osToken ? 'Giriş başarılı' : 'Giriş yapılamadı'); VIEW.items = items(); VIEW.render(); }); }, true); }); return true; } },
        { name: 'SubDL API anahtarı', right: settings.subdlKey ? '••••' + settings.subdlKey.slice(-4) : 'Girilmedi', sub: 'Türkçe arşivi geniş ikinci altyazı sitesi (subdl.com → panel → API)', act: function () { askText('SubDL API anahtarı', settings.subdlKey, function (v) { settings.subdlKey = v; save('settings', settings); VIEW.items = items(); VIEW.render(); }); return true; } },
        { name: 'Otomatik altyazı', right: settings.autoSub === 'off' ? 'Kapalı' : 'Açık', sub: 'Gömülü Türkçe altyazı yoksa sitelerden kendisi indirir', act: function () { settings.autoSub = settings.autoSub === 'off' ? 'on' : 'off'; } },
        { name: 'Varsayılan altyazı dili', right: (LANGS.find(function (l) { return l[0] === (settings.subLang || 'tr'); }) || [0, ''])[1], act: function () { var li = LANGS.findIndex(function (l) { return l[0] === (settings.subLang || 'tr'); }); settings.subLang = LANGS[(li + 1) % LANGS.length][0]; } },
        { name: 'Listeleri yenile', sub: 'Kanal, film ve dizi listelerini sunucudan tekrar çeker', act: function () { D = { live: null, liveCats: null, vod: null, vodCats: null, ser: null, serCats: null }; cache = {}; epgCache = {}; toast('Listeler yenilenecek'); } },
        { name: 'İzleme geçmişini temizle', act: function () { history = []; recentCh = []; save('history', history); save('recentCh', recentCh); toast('Geçmiş temizlendi'); } },
        { name: 'Yedekleme', right: bkGet() && bkGet().id ? 'Açık' : 'Kapalı', sub: 'Uygulama silinirse ayarları kod + PIN ile geri getirin', act: function () { openView(backupView()); return true; } },
        { name: 'Hesaplar', right: acc ? acc.name : '', sub: 'Hesap ekle, değiştir, düzenle veya sil', act: function () { openView(accountsView()); return true; } }
      ].filter(Boolean);
    }
    var v = listView('Ayarlar', items(), function (it, lv) {
      if (it.act()) return;
      save('settings', settings); lv.items = items(); lv.render();
    }, { head: '<div class="about">Bora IPTV Player <span class="dim">v' + APPVER + '</span></div>' });
    return v;
  }

  // ---- Geçmiş kayıtları ----
  function rememberChannel(ch) {
    recentCh = recentCh.filter(function (c) { return c.stream_id !== ch.stream_id; });
    recentCh.unshift({ stream_id: ch.stream_id, name: ch.name, icon: ch.icon });
    recentCh = recentCh.slice(0, 20); save('recentCh', recentCh);
  }
  // Android: ExoPlayer ile oynatma. Önce uygun altyazıyı bulur (varsa) ve oynatıcıya verir.
  function cuesToSrt(cues) {
    function t(s) { var ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sc = Math.floor(ms / 1000) % 60;
      return ('0' + h).slice(-2) + ':' + ('0' + m).slice(-2) + ':' + ('0' + sc).slice(-2) + ',' + ('00' + ms % 1000).slice(-3); }
    return cues.map(function (c, i) { return (i + 1) + '\n' + t(c.s) + ' --> ' + t(c.e) + '\n' + c.t + '\n'; }).join('\n');
  }
  function bestSubForNative() {
    // Daha önce seçilmiş altyazı varsa onu, yoksa sitelerdeki en uygun ve süresi tutan altyazıyı getirir
    var saved = load('subtxt_' + player.key, null);
    if (saved && saved.c) return Promise.resolve(saved);
    if (settings.autoSub === 'off' || !hasSubSites()) return Promise.resolve(null);
    var lang = settings.subLang || 'tr', done = false;
    var search = searchAllSites(lang).then(function (res) {
      var i = 0;
      return (function next() {
        if (i >= Math.min(res.list.length, 5)) return null;
        var it = res.list[i++];
        return it.get().then(function (txt) {
          var cues = srtToCues(txt), v = validateCues(cues, res.ctx);
          if (!v.ok) return next();
          var s = { l: it.name + ' · ' + it.prov, c: cues }; save('subtxt_' + player.key, s); return s;
        }, next);
      })();
    }).catch(function () { return null; });
    var timeout = new Promise(function (r) { setTimeout(function () { r(null); }, 9000); });
    return Promise.race([search, timeout]);
  }
  function playVodNative(title, url, key, icon, vtype, meta) {
    if (player.active) stopPlayer();
    player.meta = meta || (key.indexOf('vod_') === 0 ? { type: 'vod', id: key.slice(4) } : (load('meta_' + key, null)));
    if (meta) save('meta_' + key, meta);
    player.key = key; player.title = title; player.icon = icon; player.vtype = vtype || (key.indexOf('ep_') === 0 ? 'series' : 'vod');
    player.path = url.slice(base().length);
    var pos = load('pos_' + key, 0);
    loading(true);
    bestSubForNative().then(function (s) {
      loading(false);
      try {
        BoraAndroid.playVod(JSON.stringify({ url: url, title: title, key: key, pos: pos > 30 ? pos - 5 : 0,
          subLang: settings.subLang || 'tr', srt: s ? cuesToSrt(s.c) : '', subLabel: s ? s.l : '' }));
      } catch (e) { toast('Yerel oynatıcı açılamadı: ' + e.message, 4000); }
    });
  }
  // ExoPlayer kapanınca kaldığı yer ve izleme geçmişi güncellenir
  window.BoraNativeDone = function (key, pos, dur, err) {
    pos = Math.floor(pos || 0); dur = Math.floor(dur || 0);
    if (err && pos < 5 && key) {                                          // ExoPlayer açamadıysa uygulama içi oynatıcıyla dene
      toast('ExoPlayer oynatamadı (' + err + '), uygulama içi oynatıcı deneniyor…', 3500);
      var keep = settings.vodPlayer; settings.vodPlayer = 'web';
      playVod(player.title, base() + player.path, key, player.icon, player.vtype, player.meta);
      settings.vodPlayer = keep; return;
    }
    if (pos > 30) save('pos_' + key, pos);
    history = history.filter(function (h) { return h.key !== key; });
    if (pos > 30 && !(dur && pos > dur * 0.95)) {
      history.unshift({ key: key, title: player.title, icon: player.icon, path: player.path, type: player.vtype, pos: pos, dur: dur });
      history = history.slice(0, 30);
    }
    save('history', history);
    if (VIEW && VIEW.render) VIEW.render();
  };

  function rememberVod() {
    if (!player.active || player.live || !player.key || video.currentTime < 30) return;
    var dur = isFinite(video.duration) ? video.duration : 0;
    history = history.filter(function (h) { return h.key !== player.key; });
    if (dur && video.currentTime > dur * 0.95) { save('history', history); return; } // bitti → listeden çıkar
    history.unshift({ key: player.key, title: player.title, icon: player.icon, path: player.path, type: player.vtype, pos: Math.floor(video.currentTime), dur: Math.floor(dur) });
    history = history.slice(0, 30); save('history', history);
  }

  function shortHost(u) { return String(u || '').replace(/^https?:\/\//, '').split('/')[0]; }
  function accountsView() {
    function items() {
      return accounts.map(function (a) {
        return { name: (a.id === acc.id ? '✓  ' : '') + a.name, a: a,
          sub: a.type === 'm3u' ? 'M3U · ' + shortHost(a.url) : 'Xtream · ' + a.user + ' @ ' + shortHost(a.server),
          right: a.id === acc.id ? 'Açık' : '' };
      }).concat([{ name: '＋  Yeni hesap ekle', add: true }]);
    }
    var lv = listView('Hesaplar', items(), function (it) {
      if (it.add) return openLogin();
      if (it.a.id === acc.id) return toast('Bu hesap zaten açık · Kırmızı tuş: düzenle / sil', 2500);
      switchAccount(it.a.id);
    }, { head: '<div class="about">Hesaplar <span class="dim">OK: geçiş yap · Kırmızı: düzenle / sil</span></div>',
      onRed: function (it, v) {
        if (!it.a) return;
        openPicker(it.a.name, [
          { name: 'Düzenle', act: function () { openLogin(it.a); } },
          { name: 'Hesabı sil', act: function () {
            if (accounts.length === 1) return toast('Son hesap silinemez; önce yeni hesap ekleyin', 3000);
            var id = it.a.id;
            accounts = accounts.filter(function (x) { return x.id !== id; }); saveAccounts();
            Object.keys(localStorage).forEach(function (k) { if (k.indexOf('A' + id + ':') === 0) localStorage.removeItem(k); });
            toast('Hesap silindi');
            if (id === acc.id) switchAccount(accounts[0].id); else { v.items = items(); v.render(); }
          } }
        ]);
      } });
    return lv;
  }

  function openRoot() {
    viewStack = []; VIEW = null; openView(homeView());
    refreshUser();
    if (settings.autoLast && recentCh.length) playRecent(recentCh[0]);
  }
  function refreshUser() {
    api({}).then(function (r) { if (r && r.user_info) { userInfo = r.user_info; save('userInfo', userInfo); if (VIEW && VIEW.mode === 'home') VIEW.render(); } }).catch(function () {});
  }

  // ---------- Oynatıcı ----------
  var player = { active: false, list: null, idx: 0, live: true, url: '', title: '', key: '',
    retries: 0, lastTime: 0, lastProgress: 0, watchdog: null, osdTimer: null, numBuf: '', numTimer: null };

  function setStatus(t) { $('osd-status').textContent = t || ''; }

  // Ana m3u8 listesini kanal açılırken tek sefer okur: kalite bilgisi + (istenirse) en yüksek varyant
  function analyze(url) {
    return fetch(url).then(function (r) { var u = r.url || url; return r.text().then(function (t) { return [u, t]; }); })
      .then(function (a) {
        var u = a[0], lines = a[1].split('\n'), best = null, bw = -1, attrs = '', n = 0;
        for (var i = 0; i < lines.length; i++) {
          var m = lines[i].match(/^#EXT-X-STREAM-INF:(.*)$/);
          if (!m) continue;
          n++;
          var b = +((m[1].match(/BANDWIDTH=(\d+)/) || [])[1] || 0);
          if (b > bw) for (var j = i + 1; j < lines.length; j++) { var l = lines[j].trim(); if (l && l[0] !== '#') { best = l; bw = b; attrs = m[1]; break; } }
        }
        var g = function (k) { var x = attrs.match(new RegExp(k + '="([^"]*)"')) || attrs.match(new RegExp(k + '=([^,]*)')); return x ? x[1] : ''; };
        if (bw > 0) stats.bitrate = bw;
        stats.codec = g('CODECS'); stats.srcFps = g('FRAME-RATE'); stats.variants = n || 1;
        return best && settings.quality === 'max' ? absUrl(best, u) : url;
      }).catch(function () { return url; });
  }

  function destroyTs() {
    if (player.hls) { try { player.hls.destroy(); } catch (e) {} player.hls = null; }
    if (!player.ts) return;
    try { player.ts.pause(); player.ts.unload(); player.ts.detachMediaElement(); player.ts.destroy(); } catch (e) {}
    player.ts = null;
  }

  function startStream(url, resumeAt) {
    if (/\.m3u8/i.test(url) && player.bestFor !== url) {
      player.bestFor = url;
      return analyze(url).then(function (best) { player.playUrl = best; startStream(url, resumeAt); });
    }
    var playUrl = player.bestFor === url && player.playUrl ? player.playUrl : url;
    player.url = url;
    player.lastProgress = Date.now();
    video.pause();
    destroyTs();
    video.removeAttribute('src');
    while (video.firstChild) video.removeChild(video.firstChild);
    // Canlı TS: LG oynatıcısı sonsuz akışı "dosya" sanıp bitiriyor → mpegts.js motoruyla oynat
    if (player.live && (/\.ts(\?|$)/i.test(playUrl) || (isM3U() && !/\.(m3u8|mp4|mkv)(\?|$)/i.test(playUrl))) && window.mpegts && mpegts.isSupported() && settings.tsEngine !== 'native') {
      player.ts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: playUrl }, {
        enableWorker: false, enableStashBuffer: true, stashInitialSize: 1024 * 1024, lazyLoad: false,
        liveBufferLatencyChasing: false, autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 60, autoCleanupMinBackwardDuration: 30
      });
      player.ts.on(mpegts.Events.ERROR, function (type, detail) {
        if (player.active) reconnect('TS akışı koptu, yeniden bağlanılıyor…', 'ts ' + (detail || type));
      });
      player.ts.attachMediaElement(video);
      player.ts.load();
      var tp = player.ts.play(); if (tp && tp.catch) tp.catch(function () {});
      startWatchdog();
      return;
    }
    // M3U8: oynatıcı kendisi desteklemiyorsa (Windows/Chrome) hls.js ile oynat
    if (/\.m3u8/i.test(playUrl) && !video.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
      player.hls = new Hls({ maxBufferLength: 30, backBufferLength: 30, liveSyncDurationCount: 3, enableWorker: true, startPosition: resumeAt || -1 });
      player.hls.on(Hls.Events.ERROR, function (ev, d) {
        if (!d.fatal || !player.active) return;
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) { try { player.hls.recoverMediaError(); return; } catch (e) {} }
        reconnect('Yayın koptu, yeniden bağlanılıyor…', 'hls ' + d.details);
      });
      player.hls.on(Hls.Events.MANIFEST_PARSED, function () { var pp = video.play(); if (pp && pp.catch) pp.catch(function () {}); });
      player.hls.loadSource(playUrl); player.hls.attachMedia(video);
      startWatchdog();
      return;
    }
    // Diğerleri: kaynak türünü açıkça bildirerek TV'nin kendi oynatıcısına ver
    var srcEl = document.createElement('source');
    // Kaldığı yerden: oynatıcıya baştan değil doğrudan o saniyeden açmasını söyle (#t=)
    srcEl.src = resumeAt && !player.live ? playUrl.replace(/#.*$/, '') + '#t=' + Math.floor(resumeAt) : playUrl;
    srcEl.type = /\.m3u8/i.test(playUrl) ? 'application/vnd.apple.mpegurl' : /\.ts(\?|$)/i.test(playUrl) ? 'video/mp2t' : '';
    if (!srcEl.type) srcEl.removeAttribute('type');
    video.appendChild(srcEl);
    video.load();
    var go = function () { var p = video.play(); if (p && p.catch) p.catch(function () {}); };
    if (resumeAt && !player.live) {
      // Başı tamponlamadan önce konuma atla, sonra oynat (4K'da baştan tamponlama çok uzun sürüyordu)
      var done = false, fin = function () { if (done) return; done = true; go(); };
      video.addEventListener('loadedmetadata', function once() {
        video.removeEventListener('loadedmetadata', once);
        if (Math.abs(video.currentTime - resumeAt) < 3) return fin();
        video.addEventListener('seeked', function s2() { video.removeEventListener('seeked', s2); fin(); });
        try { video.currentTime = resumeAt; } catch (e) { fin(); }
        setTimeout(fin, 4000);
      });
      setTimeout(fin, 15000);
    } else go();
    startWatchdog();
  }

  // Donma koruması: birden fazla sinyale bakar (oynatma zamanı, çözülen kare sayısı, arabellek).
  // webOS canlı yayında currentTime'ı her zaman güncellemediği için tek başına ona güvenilmez.
  function progressSignal() {
    var q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null;
    var frames = (q && q.totalVideoFrames) || video.webkitDecodedFrameCount || 0;
    var bend = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
    return video.currentTime.toFixed(1) + '|' + frames + '|' + bend.toFixed(1);
  }
  function startWatchdog() {
    clearInterval(player.watchdog);
    player.sig = '';
    player.watchdog = setInterval(function () {
      if (!player.active || settings.watchdog === 'off') return;
      if (video.paused && !player.live) return;
      var s = progressSignal();
      if (s !== player.sig) { player.sig = s; player.lastProgress = Date.now(); return; }
      // Oynatıcı "yeterli veri var" diyorsa yayın akıyordur, dokunma
      if (video.readyState >= 3 && !video.paused) { player.lastProgress = Date.now(); return; }
      if (Date.now() - player.lastProgress > 20000) reconnect('Görüntü 20 sn durdu, yeniden bağlanılıyor…', 'donma');
    }, 1000);
  }

  function reconnect(msg, why) {
    stats.lastWhy = why || '';
    player.retries++;
    player.lastProgress = Date.now() + Math.min(player.retries, 5) * 1000; // her denemede biraz daha bekle
    showOsd(true); setStatus(msg + (player.retries > 1 ? ' (' + player.retries + ')' : ''));
    var resume = player.live ? 0 : video.currentTime;
    if (!navigator.onLine) { setStatus('İnternet bağlantısı yok, bekleniyor…'); return; }
    stats.reconnects++;
    if (player.retries === 3 && nextServer()) { player.url = player.rebuild(); player.bestFor = null; }
    setTimeout(function () { if (player.active) startStream(player.url, resume); }, 800);
  }

  window.addEventListener('offline', function () { if (player.active) { showOsd(true); setStatus('İnternet bağlantısı koptu…'); } });
  window.addEventListener('online', function () { if (player.active) { player.retries = 0; reconnect('Bağlantı geri geldi, yayın açılıyor…'); } });
  video.addEventListener('error', function () {
    if (!player.active) return;
    var code = video.error ? video.error.code : 0;
    stats.lastErr = code;
    setStatus('Oynatıcı hatası (' + code + '), kontrol ediliyor…');
    setTimeout(function () {
      if (player.active && (video.error || video.paused || video.readyState < 2)) reconnect('Oynatıcı hatası (' + code + '), yeniden bağlanılıyor…', 'hata ' + code);
    }, 4000);
  });
  video.addEventListener('waiting', function () { if (player.active) setStatus('Arabelleğe alınıyor…'); });
  video.addEventListener('playing', function () { setStatus(''); player.retries = 0; });
  video.addEventListener('ended', function () {
    if (player.active && player.live) setTimeout(function () {
      if (player.active && (video.ended || video.paused)) reconnect('Yayın kesildi, yeniden bağlanılıyor…', 'bitti');
    }, 3000);
  });

  function playLive(list, idx, preview) {
    player.active = true; player.live = true; player.list = list; player.idx = idx;
    var ch = list[idx];
    player.title = (idx + 1) + '  ' + ch.name;
    player.icon = ch.icon;
    rememberChannel(ch);
    if (!preview) show('player');
    player.rebuild = function () { return ch.url || liveUrl(ch.stream_id); };
    resetStats(); player.bestFor = null;
    startStream(ch.url || liveUrl(ch.stream_id));
    if (preview) { if (VIEW && VIEW.render) VIEW.render(); return; }
    showOsd(); loadEpg(ch);
  }
  function goFullscreen() {
    show('player'); showOsd(); loadEpg(player.list[player.idx]);
  }

  function playVod(title, url, key, icon, vtype, meta) {
    if (IS_ANDROID && settings.vodPlayer !== 'web') return playVodNative(title, url, key, icon, vtype, meta);
    if (player.active) stopPlayer();
    player.meta = meta || (key.indexOf('vod_') === 0 ? { type: 'vod', id: key.slice(4) } : (load('meta_' + key, null)));
    if (meta) save('meta_' + key, meta);
    player.active = true; player.live = false; player.list = null; player.title = title; player.key = key;
    player.icon = icon; player.vtype = vtype || (key.indexOf('ep_') === 0 ? 'series' : 'vod');
    show('player');
    var path = url.slice(base().length);
    player.path = path;
    restoreSubs();
    player.rebuild = function () { return base() + path; };
    resetStats(); player.bestFor = null;
    var pos = load('pos_' + key, 0);
    player.subCands = null; player.subIdx = -1;
    player.fileHash = load('hash_' + key, null);
    var needHash = !player.fileHash && settings.osKey && settings.autoSub !== 'off' && !sub.cues.length;
    player.hashP = needHash ? osHash(url).then(function (h) { if (h) { player.fileHash = h; save('hash_' + key, h); } return h; }) : Promise.resolve(player.fileHash);
    showOsd(); $('osd-epg').textContent = pos > 30 ? 'Kaldığınız yerden devam ediliyor' : '';
    startStream(url, pos > 30 ? pos - 5 : 0);
    player.hashP.then(function () { if (player.active && player.key === key) setStatus(''); });
  }

  // ---------- Bağlantı bilgi paneli (Mavi tuş / INFO) ----------
  var stats = { on: load('statsOn', false), reconnects: 0, frames: 0, ft: 0, fps: 0, started: 0,
    bitrate: 0, speed: 0, res: '', codec: '', srcFps: '', lastProbe: 0, probing: false, hist: [], variants: 0, speedAt: 0 };
  function resetStats() { stats.reconnects = 0; stats.frames = 0; stats.ft = 0; stats.fps = 0; stats.started = Date.now();
    stats.bitrate = 0; stats.speed = 0; stats.res = ''; stats.codec = ''; stats.srcFps = ''; stats.lastProbe = 0;
    stats.hist = []; stats.variants = 0; stats.lastWhy = ''; stats.dframes = 0; stats.dt = 0; }
  function toggleStats() { stats.on = !stats.on; save('statsOn', stats.on); $('stats').classList.toggle('hidden', !stats.on); updateStats(); }

  function absUrl(u, from) {
    if (/^https?:/i.test(u)) return u;
    if (u[0] === '/') return from.match(/^https?:\/\/[^\/]+/)[0] + u;
    return from.replace(/[^\/]*(\?.*)?$/, '') + u;
  }

  // Hız testi: sadece kullanıcı isterse (kırmızı tuş). Yayınla aynı anda ek indirme yapar.
  function speedTest() {
    if (stats.probing) return;
    var url = player.playUrl || player.url;
    if (!/\.m3u8/i.test(url)) { toast('Hız testi sadece M3U8 formatında çalışır'); return; }
    stats.probing = true; toast('Hız testi yapılıyor…', 2000);
    fetch(url).then(function (r) { url = r.url || url; return r.text(); }).then(function (txt) {
      if (/#EXT-X-STREAM-INF/.test(txt)) {
        var sub = txt.split('\n').filter(function (l) { return l.trim() && l[0] !== '#'; })[0].trim();
        var s2 = absUrl(sub, url);
        return fetch(s2).then(function (r) { url = r.url || s2; return r.text(); });
      }
      return txt;
    }).then(function (txt) {
      var lines = txt.split('\n'), seg = '', dur = 0;
      for (var i = lines.length - 1; i >= 0; i--) {
        var l = lines[i].trim();
        if (!seg && l && l[0] !== '#') seg = l;
        else if (seg && l.indexOf('#EXTINF:') === 0) { dur = parseFloat(l.slice(8)); break; }
      }
      if (!seg) throw new Error('parça yok');
      var t0 = performance.now();
      return fetch(absUrl(seg, url)).then(function (r) { return r.arrayBuffer(); }).then(function (b) {
        stats.speed = b.byteLength * 8 / Math.max((performance.now() - t0) / 1000, 0.001);
        if (dur > 0) stats.bitrate = b.byteLength * 8 / dur;
        stats.speedAt = Date.now();
        toast('Hız testi bitti: ' + mbps(stats.speed), 2500);
      });
    }).catch(function () { toast('Hız testi yapılamadı'); }).then(function () { stats.probing = false; updateStats(); });
  }

  function codecName(c) {
    var v = c.split(',')[0];
    return /^avc1/.test(v) ? 'H.264' : /^(hvc1|hev1)/.test(v) ? 'H.265 / HEVC' : /^av01/.test(v) ? 'AV1' : v;
  }
  function mbps(b) { return b ? (b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' Mbps' : '—'; }
  function qualityName(h, w) {
    // Geniş (sinema) formatlarda yükseklik kısalır: 3840×1600 da 4K'dır. Genişliğe de bak.
    if (!h && !w) return '';
    w = w || 0; h = h || 0;
    return (w >= 3200 || h >= 2000) ? '4K' : (w >= 1800 || h >= 1000) ? 'Full HD' : (w >= 1200 || h >= 700) ? 'HD' : 'SD';
  }
  function updateStats() {
    if (!stats.on || !player.active || mode !== 'player') return;
    var q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null;
    var now = performance.now();
    if (q && q.totalVideoFrames) {
      if (stats.ft) stats.fps = (q.totalVideoFrames - stats.frames) / ((now - stats.ft) / 1000);
      stats.frames = q.totalVideoFrames; stats.ft = now;
    }
    var buf = 0;
    for (var i = 0; i < video.buffered.length; i++)
      if (video.buffered.start(i) <= video.currentTime + 0.5 && video.buffered.end(i) > video.currentTime) buf = video.buffered.end(i) - video.currentTime;
    var w = video.videoWidth, h = video.videoHeight;
    stats.hist.push(buf); if (stats.hist.length > 60) stats.hist.shift();
    var state = video.paused ? 'Duraklatıldı' : video.readyState >= 3 ? '<em class="g">● Oynatılıyor</em>' : '<em class="y">● Arabelleğe alınıyor</em>';
    if (!navigator.onLine) state = '<em class="r">● İnternet yok</em>';
    var dec = video.webkitDecodedFrameCount || 0;
    if (!(q && q.totalVideoFrames) && dec) { if (stats.dt) stats.fps = (dec - stats.dframes) / ((now - stats.dt) / 1000); stats.dframes = dec; stats.dt = now; }
    var fpsTxt = stats.fps > 1 ? Math.round(stats.fps) + ' fps' : (stats.srcFps ? Math.round(+stats.srcFps) + ' fps (kaynak)' : '<span class="dim">TV bildirmiyor</span>');
    var health = stats.speed && stats.bitrate ? stats.speed / stats.bitrate : 0;
    var hTxt = !health ? '<span class="dim">Kırmızı tuş: hız testi</span>' : health > 3 ? '<em class="g">Çok iyi</em>' : health > 1.5 ? '<em class="y">İyi</em>' : '<em class="r">Yetersiz (sunucu yavaş)</em>';
    var up = Math.floor((Date.now() - stats.started) / 1000);
    var rows = [
      ['Durum', state],
      ['Çözünürlük', w ? w + '×' + h + '  <b>' + qualityName(h, w) + '</b>' : '—'],
      ['Kare hızı', fpsTxt],
      ['Yayın bit hızı', mbps(stats.bitrate)],
      ['Codec', stats.codec ? esc(codecName(stats.codec)) : '—'],
      ['Kalite seçenekleri', stats.variants > 1 ? stats.variants + ' (' + (settings.quality === 'max' ? 'en yüksek seçili' : 'otomatik') + ')' : 'Tek kalite'],
      ['Sunucudan indirme', stats.speed ? mbps(stats.speed) + ' <span class="dim">' + Math.round((Date.now() - stats.speedAt) / 1000) + ' sn önce</span>' : '—'],
      ['Bağlantı durumu', hTxt],
      ['Atlanan kare', q ? String(q.droppedVideoFrames || 0) : '—'],
      ['Format / Sunucu', settings.format.toUpperCase() + (player.ts ? ' (TS motoru)' : player.hls ? ' (hls.js)' : '') + ' · ' + esc(base().replace(/^https?:\/\//, '')) + ((acc.active || 0) ? ' (yedek)' : '')],
      ['Yeniden bağlanma', String(stats.reconnects) + (stats.lastWhy ? ' <span class="dim">(son: ' + esc(stats.lastWhy) + ')</span>' : '')],
      ['İzleme süresi', fmtT(up)]
    ];
    var maxB = Math.max(10, Math.max.apply(null, stats.hist));
    var pts = stats.hist.map(function (v, i) { return (i * 540 / 59).toFixed(1) + ',' + (60 - v / maxB * 56).toFixed(1); }).join(' ');
    var graph = '<div class="st-g"><div class="st-gl"><span>Arabellek (son 1 dk)</span><span>' + (buf ? buf.toFixed(1) + ' sn' : '—') + '</span></div>' +
      '<svg width="540" height="62" viewBox="0 0 540 62"><polyline points="' + pts + '" fill="none" stroke="#ff9f2e" stroke-width="3" stroke-linejoin="round"/>' +
      '<line x1="0" y1="61" x2="540" y2="61" stroke="rgba(255,255,255,0.15)"/></svg></div>';
    $('stats').innerHTML = '<div class="st-h">Bağlantı Bilgisi<span class="dim">' + (IS_TV ? 'Mavi: kapat · Kırmızı: hız testi' : 'F4: kapat · F1: hız testi') + '</span></div>' + graph + rows.map(function (r) { return '<div class="st-r"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>'; }).join('');
  }
  setInterval(updateStats, 1000);

  // Film/dizi konumunu kaydet
  setInterval(function () {
    if (player.active && !player.live && video.currentTime > 30) { save('pos_' + player.key, Math.floor(video.currentTime)); rememberVod(); }
  }, 10000);

  function loadEpg(ch) {
    $('osd-epg').textContent = '';
    api({ action: 'get_short_epg', stream_id: ch.stream_id, limit: 2 }).then(function (r) {
      if (player.list && player.list[player.idx] !== ch) return;
      var l = (r && r.epg_listings) || [];
      var fmt = function (e) { var d = new Date((e.start_timestamp || 0) * 1000); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + '  ' + b64(e.title); };
      $('osd-epg').innerHTML = l.length ? esc('Şimdi: ' + fmt(l[0])) + (l[1] ? '<br>' + esc('Sonra: ' + fmt(l[1])) : '') : '';
    }).catch(function () {});
  }

  function showOsd(sticky) {
    $('osd-name').textContent = player.title;
    var ic = player.live && player.list ? player.list[player.idx].icon : player.icon;
    $('osd-logo').innerHTML = ic ? '<img src="' + esc(ic) + '" onerror="this.remove()">' : '';
    $('osd-tag').textContent = player.live ? 'CANLI' : '';
    $('osd-tag').classList.toggle('hidden', !player.live);
    $('osd-bar').classList.toggle('hidden', player.live);
    if (PLATFORM !== 'desktop' && !IS_TV) $('osd-keys').innerHTML = player.live
      ? '<span data-key="461">‹ Kanal listesi</span><span data-key="404"><i class="ck g"></i>Ses dili</span><span data-key="405"><i class="ck y"></i>Favori</span><span data-key="406"><i class="ck b"></i>Bilgi</span><span data-key="38">▲ Önceki kanal</span><span data-key="40">▼ Sonraki kanal</span>'
      : '<span data-key="461">‹ Geri</span><span data-key="37">« 10 sn</span><span data-key="10252">⏯ Oynat / duraklat</span><span data-key="39">30 sn »</span><span data-key="404"><i class="ck g"></i>Ses</span><span data-key="405"><i class="ck y"></i>Altyazı</span><span data-key="406"><i class="ck b"></i>Bilgi</span>';
    else $('osd-keys').innerHTML = !IS_TV ? (player.live ? '<span><kbd>F2</kbd>Ses dili</span><span><kbd>F3</kbd>Favori</span><span><kbd>F4</kbd>Bağlantı bilgisi</span><span>◀ Kanal listesi · F11 Tam ekran</span>' : '<span><kbd>Boşluk</kbd>Duraklat</span><span><kbd>F2</kbd>Ses dili</span><span><kbd>F3</kbd>Altyazı</span><span><kbd>F4</kbd>Bağlantı bilgisi</span><span>◀ ▶ Sar · F11 Tam ekran</span>') : player.live ? '<span><i class="ck g"></i>Ses dili</span><span><i class="ck y"></i>Favori</span><span><i class="ck b"></i>Bağlantı bilgisi</span><span>◀ Kanal listesi</span>'
      : '<span><i class="ck g"></i>Ses dili</span><span><i class="ck y"></i>Altyazı menüsü</span><span><i class="ck b"></i>Bağlantı bilgisi</span><span>◀ ▶ Sar</span>';
    $('osd').classList.remove('hidden');
    clearTimeout(player.osdTimer);
    if (!sticky) player.osdTimer = setTimeout(hideOsd, 5000);
  }
  function hideOsd() { $('osd').classList.add('hidden'); }

  function fmtT(s) { s = Math.floor(s || 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2); }
  setInterval(function () {
    var d = new Date(); $('clock').textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    $('h-date').textContent = GUN[d.getDay()] + ', ' + d.getDate() + ' ' + AY[d.getMonth()];
    if (player.active && !player.live && video.duration) {
      $('osd-fill').style.width = (video.currentTime / video.duration * 100) + '%';
      $('osd-time').textContent = fmtT(video.currentTime) + ' / ' + fmtT(video.duration);
    }
  }, 500);

  function zap(d) {
    if (!player.list) return;
    var n = player.list.length;
    playLive(player.list, (player.idx + d + n) % n);
  }

  function stopPlayer() {
    clearInterval(player.watchdog);
    if (!player.live && player.key && video.currentTime > 30) { save('pos_' + player.key, Math.floor(video.currentTime)); rememberVod(); }
    player.active = false;
    if (player.lunaSub) { try { player.lunaSub.cancel(); } catch (e) {} player.lunaSub = null; }
    destroyTs();
    video.pause(); video.removeAttribute('src');
    while (video.firstChild) video.removeChild(video.firstChild);
    video.load();
  }

  var _show = show;
  show = function (m) { _show(m); $('stats').classList.toggle('hidden', !(m === 'player' && stats.on)); };

  // Ses ve altyazı parçaları (dosyada birden fazla varsa)
  function cycleAudio() {
    var a = video.audioTracks;
    if (!a || a.length < 2) { toast('Bu içerikte tek ses dili var'); return; }
    var cur = 0; for (var i = 0; i < a.length; i++) if (a[i].enabled) cur = i;
    var nx = (cur + 1) % a.length;
    for (var j = 0; j < a.length; j++) a[j].enabled = j === nx;
    var t = a[nx]; toast('Ses: ' + (t.label || t.language || ('Parça ' + (nx + 1))), 2500);
  }
  function cycleSubs() {
    var t = video.textTracks;
    if (!t || !t.length) { toast('Bu içerikte altyazı yok'); return; }
    var cur = -1; for (var i = 0; i < t.length; i++) if (t[i].mode === 'showing') cur = i;
    var nx = cur + 1 >= t.length ? -1 : cur + 1;
    for (var j = 0; j < t.length; j++) t[j].mode = j === nx ? 'showing' : 'disabled';
    toast(nx < 0 ? 'Altyazı kapalı' : 'Altyazı: ' + (t[nx].label || t[nx].language || ('Parça ' + (nx + 1))), 2500);
  }

  function playerKey(k) {
    if (k === KEY.BLUE || k === KEY.INFO) return toggleStats();
    if (k === KEY.RED) { if (!stats.on) toggleStats(); return speedTest(); }
    if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE) {
      if (player.live && VIEW && VIEW.mode === 'live') {
        // Canlıda geri: kanal listesine dön, yayın önizleme penceresinde sürsün
        VIEW.chIdx = player.idx; VIEW.col = 1;
        if (VIEW.chans() !== player.list) { var i2 = VIEW.chans().indexOf(player.list[player.idx]); if (i2 >= 0) VIEW.chIdx = i2; }
        show('live'); VIEW.render();
      } else {
        stopPlayer();
        if (VIEW) { show(VIEW.mode); VIEW.render(); } else openRoot();
      }
      return;
    }
    if (player.live) {
      if (k === KEY.UP || k === KEY.CH_UP) return zap(-1);
      if (k === KEY.DOWN || k === KEY.CH_DOWN) return zap(1);
      if (k === KEY.OK) return showOsd();
      if (k === KEY.YELLOW && player.list) { toggleFav(player.list[player.idx]); return; }
      if (k === KEY.GREEN) return cycleAudio();
      if (k === KEY.LEFT && VIEW && VIEW.mode === 'live') return playerKey(KEY.BACK);
      if (k >= 48 && k <= 57) { // numara ile kanal
        player.numBuf += String(k - 48); toast('Kanal: ' + player.numBuf, 1500);
        clearTimeout(player.numTimer);
        player.numTimer = setTimeout(function () {
          var n = parseInt(player.numBuf, 10) - 1; player.numBuf = '';
          if (player.list && n >= 0 && n < player.list.length) playLive(player.list, n);
        }, 1500);
      }
    } else {
      if (k === KEY.OK || k === KEY.PLAYPAUSE || k === KEY.PLAY || k === KEY.PAUSE) {
        if (video.paused) video.play(); else video.pause();
        showOsd(); setStatus(video.paused ? '⏸ Duraklatıldı' : ''); return;
      }
      if (k === KEY.RIGHT || k === KEY.FF) { video.currentTime += 30; showOsd(); return; }
      if (k === KEY.LEFT || k === KEY.RW) { video.currentTime = Math.max(0, video.currentTime - 10); showOsd(); return; }
      if (k === KEY.GREEN) return cycleAudio();
      if (k === KEY.YELLOW) return subtitleMenu();
      if (k === KEY.UP || k === KEY.DOWN) showOsd();
    }
  }

  // =====================================================================
  //  ALTYAZI: dahili parçalar + OpenSubtitles (çevrimiçi) + kendi çizicimiz
  // =====================================================================
  var OS_API = 'https://api.opensubtitles.com/api/v1';
  var sub = { cues: [], on: false, delay: 0, label: '' };
  var LANGS = [['tr', 'Türkçe'], ['en', 'İngilizce'], ['de', 'Almanca'], ['ar', 'Arapça']];

  function srtToCues(text) {
    var cues = [];
    text = text.replace(/\r/g, '').replace(/^﻿/, '');
    text.split(/\n\s*\n/).forEach(function (blk) {
      var m = blk.match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/);
      if (!m) return;
      var s = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000, e = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      var lines = blk.split('\n'); var i = 0; while (i < lines.length && lines[i].indexOf('-->') < 0) i++;
      var t = lines.slice(i + 1).join('\n').replace(/\{[^}]*\}/g, '').trim();
      if (t) cues.push({ s: s, e: e, t: t });
    });
    return cues.sort(function (a, b) { return a.s - b.s; });
  }
  function decodeSub(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { try { return new TextDecoder('windows-1254').decode(buf); } catch (e2) { return new TextDecoder().decode(buf); } }
  }
  function setSubs(cues, label) {
    sub.cues = cues; sub.on = cues.length > 0; sub.label = label || ''; sub.delay = 0;
    sub.mode = sub.on ? 'online' : sub.mode; applySubStyle();
    toast(sub.on ? 'Altyazı: ' + label : 'Altyazı bulunamadı', 2500);
  }
  function clearSubs() { sub.cues = []; sub.on = false; $('subs').innerHTML = ''; }
  // Kendi çizicimiz: TV oynatıcısı hangi türde olursa olsun çalışır
  setInterval(function () {
    var el = $('subs');
    if (!sub.on || !player.active || player.live || mode !== 'player') { if (el.innerHTML) el.innerHTML = ''; return; }
    var t = video.currentTime - sub.delay, cur = '';
    for (var i = 0; i < sub.cues.length; i++) { var c = sub.cues[i]; if (c.s > t) break; if (t <= c.e) cur += (cur ? '\n' : '') + c.t; }
    var html = cur ? '<span>' + esc(cur).replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>').replace(/\n/g, '<br>') + '</span>' : '';
    if (el.innerHTML !== html) el.innerHTML = html;
  }, 150);

  // ---- Çevrimiçi altyazı siteleri: OpenSubtitles + SubDL ----
  function osHeaders(json) {
    var h = { 'Api-Key': settings.osKey || '', 'X-User-Agent': 'BoraIPTV v' + APPVER };
    if (json) h['Content-Type'] = 'application/json';
    if (settings.osToken) h.Authorization = 'Bearer ' + settings.osToken;
    return h;
  }
  function osLogin() {
    if (!settings.osUser || !settings.osPass) return Promise.resolve();
    return fetch(OS_API + '/login', { method: 'POST', headers: osHeaders(true), body: JSON.stringify({ username: settings.osUser, password: settings.osPass }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.token) { settings.osToken = j.token; save('settings', settings); } }).catch(function () {});
  }
  function hasSubSites() { return !!(settings.osKey || settings.subdlKey); }
  function contentMeta() {
    var m = player.meta || {}, yr = (String(player.title).match(/\((\d{4})\)/) || [])[1] || '';
    if (m.type === 'vod' && !isM3U()) return api({ action: 'get_vod_info', vod_id: m.id }).then(function (r) {
      var i = (r && r.info) || {};
      var vi = i.video || {}, fr = String(vi.r_frame_rate || vi.avg_frame_rate || '').split('/');
      return { type: 'vod', tmdb: i.tmdb_id || i.tmdb, imdb: i.imdb_id || '', name: (r.movie_data && r.movie_data.name) || player.title, year: (i.releasedate || i.release_date || yr).slice(0, 4),
        duration: +i.duration_secs || 0, height: +vi.height || 0, fps: fr.length === 2 && +fr[1] ? +fr[0] / +fr[1] : (+fr[0] || 0) };
    }).catch(function () { return { type: 'vod', name: player.title, year: yr }; });
    if (m.type === 'episode') return Promise.resolve(m);
    return Promise.resolve({ type: 'vod', name: player.title, year: yr });
  }
  function cleanName(n) { return String(n || '').replace(/\(\d{4}\)/, '').replace(/^[A-Z]{2,3}\s*[:|\-∞]\s*/, '').replace(/[\[\(].*?[\]\)]/g, '').replace(/\s+S\d+\s*E\d+.*$/i, '').trim(); }
  var SUBDL_LANG = { tr: 'TR', en: 'EN', de: 'DE', ar: 'AR' };

  // Her site aynı biçimde sonuç döner: { prov, name, score, get() → Promise<altyazı metni> }
  function osSearch(m, lang) {
    if (!settings.osKey) return Promise.resolve([]);
    var q = 'languages=' + lang + '&order_by=download_count';
    if (player.fileHash) q += '&moviehash=' + player.fileHash.hash;
    if (m.type === 'episode') q += (m.tmdb ? '&parent_tmdb_id=' + m.tmdb : '&query=' + encodeURIComponent(cleanName(m.name))) + '&season_number=' + m.season + '&episode_number=' + m.episode;
    else if (m.tmdb) q += '&tmdb_id=' + m.tmdb;
    else q += '&query=' + encodeURIComponent(cleanName(m.name)) + (m.year ? '&year=' + m.year : '');
    return fetch(OS_API + '/subtitles?' + q, { headers: osHeaders() }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('OpenSubtitles anahtarı geçersiz');
      return r.json();
    }).then(function (j) {
      return (j.data || []).filter(function (d) { return d.attributes && d.attributes.files && d.attributes.files.length; }).slice(0, 15).map(function (d) {
        var a = d.attributes;
        return { prov: 'OpenSubtitles', lang: a.language || lang, name: a.release || a.files[0].file_name, downloads: a.download_count || 0, hashMatch: !!a.moviehash_match,
          machine: !!(a.ai_translated || a.machine_translated), trusted: !!a.from_trusted, hi: !!a.hearing_impaired, fps: parseFloat(a.fps) || 0,
          get: function () { return osDownload(a.files[0].file_id); } };
      });
    });
  }
  function osDownload(fileId, retried) {
    return fetch(OS_API + '/download', { method: 'POST', headers: osHeaders(true), body: JSON.stringify({ file_id: fileId, sub_format: 'srt' }) })
      .then(function (r) { return r.json().then(function (j) { return [r.status, j]; }); })
      .then(function (a) {
        if (a[0] === 401 && !retried && settings.osUser) return osLogin().then(function () { return osDownload(fileId, true); });
        if (!a[1].link) throw new Error(a[1].message || 'OpenSubtitles indirme hakkı dolmuş olabilir');
        if (a[1].remaining !== undefined) setTimeout(function () { toast('OpenSubtitles kalan günlük indirme: ' + a[1].remaining, 2500); }, 2700);
        return fetch(a[1].link).then(function (r) { return r.arrayBuffer(); }).then(decodeSub);
      });
  }
  function subdlSearch(m, lang) {
    if (!settings.subdlKey) return Promise.resolve([]);
    var q = 'api_key=' + encodeURIComponent(settings.subdlKey) + '&languages=' + (SUBDL_LANG[lang] || lang.toUpperCase()) + '&subs_per_page=30';
    if (m.type === 'episode') q += '&type=tv' + (m.tmdb ? '&tmdb_id=' + m.tmdb : '&film_name=' + encodeURIComponent(cleanName(m.name))) + '&season_number=' + m.season + '&episode_number=' + m.episode;
    else q += '&type=movie' + (m.tmdb ? '&tmdb_id=' + m.tmdb : '&film_name=' + encodeURIComponent(cleanName(m.name)) + (m.year ? '&year=' + m.year : ''));
    return fetch('https://api.subdl.com/api/v1/subtitles?' + q).then(function (r) { return r.json(); }).then(function (j) {
      if (j.status === false && /key/i.test(j.error || '')) throw new Error('SubDL anahtarı geçersiz');
      return (j.subtitles || []).slice(0, 15).map(function (s, i) {
        return { prov: 'SubDL', lang: s.lang || s.language || lang, name: s.release_name || s.name || 'SubDL altyazısı', downloads: 0, hi: !!s.hi,
          get: function () { return subdlDownload(s.url, m); } };
      });
    });
  }
  // SubDL altyazıları ZIP içinde verir: doğru .srt dosyasını seçip açar
  function subdlDownload(url, m) {
    return fetch('https://dl.subdl.com' + (url[0] === '/' ? '' : '/') + url).then(function (r) { if (!r.ok) throw new Error('SubDL HTTP ' + r.status); return r.arrayBuffer(); })
      .then(function (buf) {
        var files = fflate.unzipSync(new Uint8Array(buf)), names = Object.keys(files).filter(function (n) { return /\.(srt|vtt|sub)$/i.test(n); });
        if (!names.length) throw new Error('ZIP içinde altyazı yok');
        var pick = names[0];
        if (m.type === 'episode') {
          var re = new RegExp('s0*' + m.season + '[ ._-]*e0*' + m.episode + '(?!\\d)', 'i'), re2 = new RegExp('(^|\\D)0*' + m.season + 'x0*' + m.episode + '(?!\\d)', 'i');
          pick = names.filter(function (n) { return re.test(n) || re2.test(n); })[0] || pick;
        } else names.forEach(function (n) { if (files[n].length > files[pick].length) pick = n; });
        return decodeSub(files[pick].buffer.slice(files[pick].byteOffset, files[pick].byteOffset + files[pick].byteLength));
      });
  }
  // =====================================================================
  //  AKILLI ALTYAZI EŞLEŞTİRME
  //  1) Dosya parmak izi (OpenSubtitles hash) → tam bu dosyaya ait altyazı
  //  2) Puanlama: fps, çözünürlük, yıl, güvenilirlik, indirme sayısı, makine çevirisi cezası
  //  3) İndirince süre kontrolü; fps farkıysa zamanlamayı düzeltir, uymuyorsa sıradakine geçer
  // =====================================================================
  function osHash(url) {
    // OpenSubtitles hash: dosya boyutu + ilk ve son 64 KB'ın 64 bit toplamı
    var CH = 65536, ctrl = new AbortController(), t = setTimeout(function () { ctrl.abort(); }, 4000);
    function part(range) { return fetch(url, { headers: { Range: 'bytes=' + range }, signal: ctrl.signal }).then(function (r) {
      if (r.status !== 206) throw new Error('aralık desteklenmiyor'); var cr = r.headers.get('Content-Range') || '';
      return r.arrayBuffer().then(function (b) { return { b: b, total: +(cr.split('/')[1] || 0) }; }); }); }
    return part('0-' + (CH - 1)).then(function (a) {
      var size = a.total; if (!size || size < CH * 2) throw new Error('boyut yok');
      return part((size - CH) + '-' + (size - 1)).then(function (z) {
        clearTimeout(t);
        var sum = BigInt(size), M = (BigInt(1) << BigInt(64)) - BigInt(1);
        [a.b, z.b].forEach(function (buf) {
          var dv = new DataView(buf), n = Math.floor(buf.byteLength / 8);
          for (var i = 0; i < n; i++) sum = (sum + dv.getBigUint64(i * 8, true)) & M;
        });
        var hx = sum.toString(16); while (hx.length < 16) hx = '0' + hx;
        return { hash: hx, size: size };
      });
    }).catch(function () { clearTimeout(t); try { ctrl.abort(); } catch (e) {} return null; });
  }

  // Oynatılan içeriğin bilgileri (puanlama ve kontrol için)
  function subContext(m) {
    var c = { title: cleanName(m.name || player.title), year: m.year || '', height: video.videoHeight || 0, fps: parseFloat(stats.srcFps) || 0,
      duration: isFinite(video.duration) && video.duration > 60 ? video.duration : (m.duration || 0), hash: player.fileHash };
    if (!c.fps && m.fps) c.fps = m.fps;
    if (!c.height && m.height) c.height = m.height;
    return c;
  }
  function scoreSub(it, c) {
    var s = Math.log(1 + (it.downloads || 0)) * 3, n = String(it.name || '').toLowerCase(), why = [];
    if (it.hashMatch) { s += 100; why.push('tam eşleşme'); }
    if (it.machine) s -= 40;
    if (it.trusted) s += 8;
    if (it.hi) s -= 3;
    if (it.fps && c.fps) { if (Math.abs(it.fps - c.fps) < 0.1) { s += 15; why.push('fps uyumlu'); } else s -= 12; }
    var res = c.height >= 2000 ? '2160p' : c.height >= 1000 ? '1080p' : c.height >= 700 ? '720p' : '';
    if (res && n.indexOf(res) >= 0) { s += 8; why.push(res); }
    if (c.year && n.indexOf(String(c.year)) >= 0) s += 4;
    var words = c.title.toLowerCase().split(/[^a-z0-9çğıöşü]+/).filter(function (w) { return w.length > 2; });
    if (words.length && words.every(function (w) { return n.indexOf(w) >= 0; })) s += 5;
    if (/\b(web[-. ]?dl|webrip|web)\b/.test(n)) s += 1;
    it.score = s; it.why = why; return s;
  }
  // İndirilen altyazının bu filme uyup uymadığını süreye göre kontrol eder
  function validateCues(cues, c) {
    if (!cues.length) return { ok: false, why: 'boş' };
    var last = cues[cues.length - 1].e, first = cues[0].s, D = c.duration;
    if (first > 900) return { ok: false, why: 'başlangıç çok geç' };
    if (!D) return { ok: true };
    var r = last / D;
    if (r > 1.03 && r < 1.06) {                                         // 23,976 ↔ 25 fps farkı: zamanlamayı düzelt
      var f = 23.976 / 25; cues.forEach(function (q) { q.s *= f; q.e *= f; });
      return { ok: true, fixed: true };
    }
    if (last > D + 120) return { ok: false, why: 'film süresinden uzun (farklı sürüm)' };
    if (r < 0.55) return { ok: false, why: 'film süresinden çok kısa' };
    return { ok: true };
  }

  // Tüm sitelerde aynı anda arar, sonuçları birleştirir ve en uygundan başlayarak sıralar
  function searchAllSites(lang) {
    return contentMeta().then(function (m) {
      var errs = [];
      function safe(p) { return p.catch(function (e) { errs.push(e.message); return []; }); }
      return Promise.all([safe(osSearch(m, lang)), safe(subdlSearch(m, lang))]).then(function (r) {
        var c = subContext(m), all = r[0].concat(r[1]);
        all.forEach(function (it) { scoreSub(it, c); });
        all.sort(function (a, b) { return b.score - a.score; });
        return { list: all, errs: errs, ctx: c };
      });
    });
  }
  function applyOnline(item, quiet, ctx) {
    if (!quiet) toast('Altyazı indiriliyor…', 2000);
    return item.get().then(function (txt) {
      var cues = srtToCues(txt), c = ctx || subContext(player.meta || {}), v = validateCues(cues, c);
      if (!v.ok) { item.bad = v.why; throw new Error('uymadı: ' + v.why); }
      if (nativeMediaId() && sub.mode === 'native') luna('luna://com.webos.media/setSubtitleEnable', { mediaId: nativeMediaId(), enable: false });
      var label = item.name + ' · ' + item.prov + (v.fixed ? ' · fps düzeltildi' : '');
      setSubs(cues, label);
      sub.lang = langCode(item.lang); sub.prov = item.prov + (v.fixed ? ' · fps düzeltildi' : ''); sub.rel = item.name;
      save('subtxt_' + player.key, { l: label, c: cues, lang: sub.lang, prov: sub.prov, rel: sub.rel });
      return v;
    });
  }
  // Sıralı adayları dener; uymayanı atlar
  function tryCandidates(from, quiet) {
    var C = player.subCands; if (!C || !C.list.length) return Promise.resolve(false);
    var i = from;
    return (function next() {
      if (i >= C.list.length || i >= from + 6) { if (!quiet) toast('Uygun altyazı bulunamadı; listeden elle seçebilirsiniz', 3500); return false; }
      var it = C.list[i]; player.subIdx = i++;
      if (it.bad) return next();
      return applyOnline(it, true, C.ctx).then(function (v) {
        toast((it.hashMatch ? '✓ Tam eşleşen altyazı' : 'En uygun altyazı') + ' yüklendi (' + it.prov + ')' + (v.fixed ? ' · zamanlama düzeltildi' : '') + ' · Sarı tuş: değiştir', 4000);
        return true;
      }, next);
    })();
  }
  function nextCandidate() {
    if (!player.subCands) return searchOnline(true);
    toast('Sıradaki uygun altyazı deneniyor…', 1500);
    return tryCandidates((player.subIdx || 0) + 1, false);
  }
  function searchOnline(auto) {
    if (!hasSubSites()) { if (!auto) toast('Önce Ayarlar\'dan OpenSubtitles veya SubDL API anahtarı girin', 4000); return Promise.resolve(false); }
    if (!auto) toast('Altyazı sitelerinde aranıyor…', 2000);
    var lang = settings.subLang || 'tr', langName = (LANGS.find(function (l) { return l[0] === lang; }) || [0, lang])[1], key = player.key;
    return (player.hashP || Promise.resolve(null)).then(function () { return searchAllSites(lang); }).then(function (res) {
      if (player.key !== key) return false;
      player.subCands = res; player.subIdx = -1;
      var list = res.list;
      if (!list.length) {
        if (!auto) toast(res.errs.length ? 'Altyazı aranamadı: ' + res.errs.join(' · ') : 'Bu içerik için ' + langName + ' altyazı bulunamadı', 4000);
        return false;
      }
      if (auto) return tryCandidates(0, true);
      openPicker('Sitelerdeki altyazılar', list.map(function (it, i) {
        var tags = [it.hashMatch ? '✓ tam eşleşme' : i === 0 ? '★ en uygun' : ''].concat(it.why.filter(function (w) { return w !== 'tam eşleşme'; })).filter(Boolean);
        return { badge: it.lang || lang, name: (it.bad ? '✕ ' : '') + it.name, sub: langLabel(it.lang || lang) + ' · ' + it.prov + (it.downloads ? ' · ' + it.downloads + ' indirme' : '') + (tags.length ? ' · ' + tags.join(', ') : ''), act: function () {
          player.subIdx = i;
          applyOnline(it, false, res.ctx).catch(function (e) {
            toast(e.message.indexOf('uymadı') === 0 ? 'Bu altyazı filme uymuyor (' + it.bad + '), sıradaki deneniyor…' : 'İndirilemedi: ' + e.message, 3500);
            if (e.message.indexOf('uymadı') === 0) tryCandidates(i + 1, false);
          }); } };
      }), null, { subtitle: list.length + ' sonuç · ' + langName + ' · en uygundan sıralı' });
      return true;
    }).catch(function (e) { if (!auto) toast('Altyazı aranamadı: ' + e.message, 4000); return false; });
  }

  // ---- DENEYSEL: LG oynatıcısının kendi (MKV içi) altyazıları ----
  // webOS medya servisine doğrudan komut gönderir. Belgelenmemiş bir yol; TV'de denenmeli.
  function luna(uri, params, onEach) {
    return new Promise(function (res) {
      if (typeof PalmServiceBridge === 'undefined') return res({ returnValue: false, errorText: 'PalmServiceBridge yok' });
      var b = new PalmServiceBridge(), first = true;
      b.onservicecallback = function (m) {
        var j = {}; try { j = JSON.parse(m); } catch (e) {}
        if (onEach) onEach(j);
        if (first) { first = false; res(j); }
      };
      b.call(uri, JSON.stringify(params || {}));
      if (onEach) player.lunaSub = b; // aboneliği canlı tut
    });
  }
  // Gelen olay verisinin içinde altyazı parçası bilgisini her düzeyde arar
  function findSubTracks(o, d) {
    if (!o || typeof o !== 'object' || d > 6) return null;
    var arr = o.subtitleTrackInfo || o.subtitleTracks || o.textTrackInfo;
    if (Array.isArray(arr)) return arr.map(function (t, i) { return { i: i, lang: String(t.language || t.lang || t.languageCode || '') }; });
    if (o.numSubtitleTrack > 0) { var r = []; for (var n = 0; n < o.numSubtitleTrack; n++) r.push({ i: n, lang: '' }); return r; }
    for (var k in o) { var f = findSubTracks(o[k], d + 1); if (f) return f; }
    return null;
  }
  function isLang(l, want) {
    l = String(l || '').toLowerCase();
    var map = { tr: ['tr', 'tur', 'turkish', 'türkçe'], en: ['en', 'eng', 'english'], de: ['de', 'ger', 'deu', 'german'], ar: ['ar', 'ara', 'arabic'] };
    return (map[want] || [want]).some(function (x) { return l === x || l.indexOf(x + '-') === 0 || (x.length > 2 && l.indexOf(x) === 0); });
  }
  function nsubKey() { var m = player.meta || {}; return m.type === 'episode' && m.name ? 'nsub_s_' + m.name : null; }
  function rememberNativeIdx(idx) { save('nsub_global', idx); var k = nsubKey(); if (k) save(k, idx); save('nsub_c_' + player.key, idx); }

  // Otomatik altyazı: film/bölüm açılınca en uygun altyazıyı kendisi açar
  function autoSubtitles() {
    if (settings.autoSub === 'off' || !player.active || player.live) return;
    if (sub.cues.length) { sub.on = true; return; }                       // bu içerik için daha önce indirilen altyazı var
    var want = settings.subLang || 'tr', key = player.key, tries = 0;
    (function wait() {
      if (!player.active || player.key !== key) return;
      var list = player.nativeSubs;
      if (!list && IS_TV && tries++ < 8) return setTimeout(wait, 500);   // sadece TV parça bildirebilir             // TV'nin parça bildirmesini 4 sn bekle
      var rem = load('nsub_c_' + key, null);
      if (rem === -1) return;                                             // bu içerikte kullanıcı altyazıyı kapattı
      // 1) TV parçaları dilleriyle bildirdiyse: istenen dil gömülüyse onu aç
      if (list && list.length) {
        var hit = list.filter(function (t) { return isLang(t.lang, want); })[0];
        if (hit) return nativeSubSelect(hit.i, true);
        var hasLang = list.some(function (t) { return t.lang; });
        if (!hasLang) {                                                   // dil bilgisi yok ama parça var
          var r1 = rem != null ? rem : (nsubKey() ? load(nsubKey(), null) : null);
          if (r1 == null) r1 = load('nsub_global', null);
          if (r1 != null && r1 >= 0 && r1 < list.length) return nativeSubSelect(r1, true);
        }
        return onlineOrNative(null);                                      // gömülüler başka dilde → sitelerden çek
      }
      // 2) TV "gömülü altyazı yok" dedi → sitelerden çek
      if (list && !list.length) return onlineOrNative(null);
      // 3) TV hiçbir bilgi vermedi: bu film/dizi için önceki seçiminiz varsa onu kullan, yoksa önce siteler
      var r2 = rem != null ? rem : (nsubKey() ? load(nsubKey(), null) : null);
      if (r2 != null && r2 >= 0 && nativeMediaId()) return nativeSubSelect(r2, true);
      onlineOrNative(load('nsub_global', null));
    })();
  }
  // Sitelerden bulunamazsa (ve verildiyse) gömülü parçayı son çare olarak dener
  function onlineOrNative(fallbackIdx) {
    var key = player.key;
    searchOnline(true).then(function (ok) {
      if (ok || !player.active || player.key !== key) return;
      if (fallbackIdx != null && fallbackIdx >= 0 && nativeMediaId()) nativeSubSelect(fallbackIdx, true);
      else if (hasSubSites()) toast('Bu içerik için altyazı bulunamadı', 2500);
    });
  }

  function nativeMediaId() { return video.mediaId || (video.getAttribute && video.getAttribute('mediaId')) || ''; }
  function watchNativeTracks() {
    player.nativeSubs = null;
    var id = nativeMediaId(); if (!id) return;
    luna('luna://com.webos.media/subscribe', { mediaId: id, subscribe: true }, function (j) {
      try { var ks = Object.keys(j).filter(function (k) { return k !== 'mediaId'; }); if (ks.length) player.lastMediaEv = ks.join(', '); } catch (e) {}
      var found = findSubTracks(j, 0);
      if (found) player.nativeSubs = found;
    });
  }
  video.addEventListener('loadedmetadata', function () { if (player.active && !player.live) { setTimeout(watchNativeTracks, 500); setTimeout(autoSubtitles, 900); } });
  function nativeSubSelect(idx, auto) {
    var id = nativeMediaId();
    if (!id) { if (!auto) toast('Dahili altyazı bu içerikte kullanılamıyor (oynatıcı kimliği yok)', 4000); return; }
    clearSubs();
    if (!auto) rememberNativeIdx(idx);
    luna('luna://com.webos.media/selectTrack', { mediaId: id, type: 'text', index: idx }).then(function (r1) {
      return luna('luna://com.webos.media/setSubtitleEnable', { mediaId: id, enable: true }).then(function (r2) {
        var ok = r1.returnValue !== false && r2.returnValue !== false;
        if (ok) { sub.mode = 'native'; sub.nIdx = idx; sub.nDelay = 0; applyNativeStyle(false); }
        var t = player.nativeSubs && player.nativeSubs[idx], nm = (t && t.lang ? langLabel(t.lang) + ' · ' : '') + 'Parça ' + (idx + 1);
        if (auto) { if (ok) toast('Altyazı otomatik açıldı: ' + nm + ' · Sarı tuş: değiştir', 3500); return; }
        toast(ok ? 'Dahili altyazı açıldı: ' + nm + ' · Bundan sonra otomatik açılacak' : 'Dahili altyazı açılamadı: ' + (r1.errorText || r2.errorText || 'bilinmiyor'), 5000);
      });
    });
  }
  function nativeSubOff() {
    var id = nativeMediaId(); if (!id) return;
    save('nsub_c_' + player.key, -1);
    sub.mode = null;
    luna('luna://com.webos.media/setSubtitleEnable', { mediaId: id, enable: false }).then(function () { toast('Altyazı kapatıldı'); });
  }
  function nativeSubMenu() {
    var list = player.nativeSubs, items = [];
    if (list && list.length) list.forEach(function (t) { items.push({ badge: t.lang || '', name: 'Parça ' + (t.i + 1) + ' · ' + langLabel(t.lang), check: sub.mode === 'native' && sub.nIdx === t.i, act: function () { nativeSubSelect(t.i); } }); });
    else for (var i = 0; i < 4; i++) (function (i) { items.push({ badge: '', name: 'Parça ' + (i + 1), sub: 'Dili bilinmiyor; açıp ekranda bakın', check: sub.mode === 'native' && sub.nIdx === i, act: function () { nativeSubSelect(i); } }); })(i);
    items.push({ name: 'Filmin içindeki altyazıyı kapat', act: nativeSubOff });
    items.push({ name: 'Teşhis bilgisi', right: list ? list.length + ' parça' : 'bilgi yok', act: function () {
      toast('TV olayları: ' + (player.lastMediaEv || 'hiç gelmedi') + ' · mediaId: ' + (nativeMediaId() ? 'var' : 'yok'), 7000); } });
    openPicker('Filmin içindeki altyazılar', items, null, { subtitle: list && list.length ? list.length + ' parça bulundu' : 'TV parçaların dilini bildirmiyor' });
  }

  // ---- Altyazı menüsü (sarı tuş) ----
  // ---- Altyazı görünümü (her iki tür için ortak ayarlar) ----
  var ST = load('subStyle', { size: 2, color: 0, bg: 1, pos: 0, font: 0 });
  var ST_SIZES = [{ n: 'Çok küçük', px: 34 }, { n: 'Küçük', px: 42 }, { n: 'Orta', px: 50 }, { n: 'Büyük', px: 60 }, { n: 'Çok büyük', px: 72 }];
  var ST_COLORS = [{ n: 'Beyaz', c: '#ffffff' }, { n: 'Sarı', c: '#ffe14d' }, { n: 'Açık gri', c: '#d6dbe8' }];
  var ST_BG = [{ n: 'Sadece gölge' }, { n: 'Yarı saydam kutu' }, { n: 'Koyu kutu' }, { n: 'Kalın kontur' }];
  var ST_FONTS = [{ n: 'Standart', f: '"LG Smart UI", Arial, sans-serif', w: 600 }, { n: 'Kalın', f: '"LG Smart UI", Arial, sans-serif', w: 800 }, { n: 'Klasik (serif)', f: 'Georgia, "Times New Roman", serif', w: 600 }];
  function applySubStyle() {
    var el = $('subs'), c = ST_COLORS[ST.color].c, f = ST_FONTS[ST.font];
    el.style.fontSize = ST_SIZES[ST.size].px + 'px';
    el.style.bottom = (70 + ST.pos * 60) + 'px';
    el.style.setProperty('--sc', c); el.style.fontFamily = f.f; el.style.fontWeight = f.w;
    el.className = 'bg' + ST.bg;
  }
  function saveStyle() { save('subStyle', ST); applySubStyle(); if (sub.mode === 'native') applyNativeStyle(true); }

  // LG oynatıcısına görünüm komutları (her biri için birkaç olası parametre adı denenir)
  function nativeCall(method, variants) {
    var id = nativeMediaId(); if (!id) return Promise.resolve(false);
    var i = 0;
    return (function next() {
      if (i >= variants.length) return Promise.resolve(false);
      var p = variants[i++]; p.mediaId = id;
      return luna('luna://com.webos.media/' + method, p).then(function (r) { return r.returnValue === false ? next() : true; });
    })();
  }
  function applyNativeStyle(report) {
    var jobs = [
      ['Boyut', nativeCall('setSubtitleFontSize', [{ fontSize: ST.size }, { size: ST.size }])],
      ['Renk', nativeCall('setSubtitleColor', [{ color: ST.color }, { charColor: ST.color }]).then(function (ok) { return ok || nativeCall('setSubtitleCharacterColor', [{ charColor: ST.color }, { color: ST.color }]); })],
      ['Arka plan', nativeCall('setSubtitleBackgroundOpacity', [{ bgOpacity: [0, 50, 90, 0][ST.bg] }, { opacity: [0, 50, 90, 0][ST.bg] }])],
      ['Konum', nativeCall('setSubtitlePosition', [{ position: ST.pos }])]
    ];
    return Promise.all(jobs.map(function (j) { return j[1]; })).then(function (res) {
      if (!report) return;
      var bad = jobs.filter(function (j, i) { return !res[i]; }).map(function (j) { return j[0]; });
      if (bad.length) toast('TV şu ayarları kabul etmedi: ' + bad.join(', '), 3500);
    });
  }
  function nativeSync(ms) {
    return nativeCall('setSubtitleSync', [{ sync: ms }, { syncValue: ms }, { delay: ms }]).then(function (ok) {
      toast(ok ? 'Senkron: ' + (ms / 1000).toFixed(1) + ' sn' : 'TV senkron ayarını kabul etmedi', 1800);
    });
  }
  function cycle(key, arr) { ST[key] = (ST[key] + 1) % arr.length; saveStyle(); }

  // ---- Altyazı menüsü (sarı tuş): ortada iki sütunlu panel ----
  var LANG_NAMES = { tr: 'Türkçe', en: 'İngilizce', de: 'Almanca', ar: 'Arapça', fr: 'Fransızca', es: 'İspanyolca', it: 'İtalyanca',
    ru: 'Rusça', nl: 'Felemenkçe', pt: 'Portekizce', el: 'Yunanca', bg: 'Bulgarca', ro: 'Romence', fa: 'Farsça', az: 'Azerice' };
  var LANG_ALIAS = { tur: 'tr', turkish: 'tr', eng: 'en', english: 'en', ger: 'de', deu: 'de', german: 'de', ara: 'ar', arabic: 'ar',
    fre: 'fr', fra: 'fr', french: 'fr', spa: 'es', spanish: 'es', ita: 'it', italian: 'it', rus: 'ru', russian: 'ru', dut: 'nl', nld: 'nl',
    por: 'pt', portuguese: 'pt', gre: 'el', ell: 'el', bul: 'bg', rum: 'ro', ron: 'ro', per: 'fa', fas: 'fa', aze: 'az' };
  function langCode(l) { l = String(l || '').toLowerCase().trim(); if (!l) return ''; var b = l.split(/[-_ ]/)[0]; return LANG_NAMES[b] ? b : (LANG_ALIAS[b] || LANG_ALIAS[l] || b.slice(0, 3)); }
  function langLabel(l) { var c = langCode(l); return c ? (LANG_NAMES[c] || c.toUpperCase()) : 'Dil belirtilmemiş'; }
  function langBadge(l) { var c = langCode(l); return '<b class="lg' + (c === 'tr' ? ' tr' : '') + '">' + (c ? esc(c.toUpperCase()) : '?') + '</b>'; }

  function subStatus() {
    if (sub.mode === 'native') { var t = player.nativeSubs && player.nativeSubs[sub.nIdx]; return { on: true, lang: t ? t.lang : '', src: 'Filmin içinden · Parça ' + ((sub.nIdx || 0) + 1) }; }
    if (sub.mode === 'online' && sub.on) return { on: true, lang: sub.lang || settings.subLang || 'tr', src: sub.label };
    return { on: false };
  }
  function subtitleMenu() {
    var it = [], st = subStatus(), nl = player.nativeSubs, want = settings.subLang || 'tr';
    var sites = [settings.osKey ? 'OpenSubtitles' : '', settings.subdlKey ? 'SubDL' : ''].filter(Boolean).join(' + ');
    // Sol sütun: altyazı seç
    it.push({ col: 0, header: 'Altyazı seç' });
    it.push({ col: 0, name: 'Kapalı', check: !st.on, act: function () {
      if (sub.mode === 'native') nativeSubOff(); else { sub.on = false; sub.mode = null; save('nsub_c_' + player.key, -1); toast('Altyazı kapatıldı'); } } });
    if (IS_TV) {
      if (nl && nl.length) nl.forEach(function (t) {
        it.push({ col: 0, badge: t.lang || '', name: (t.lang ? langLabel(t.lang) : 'Dili bilinmiyor') + ' · filmin içinden', right: 'Parça ' + (t.i + 1),
          check: sub.mode === 'native' && sub.nIdx === t.i, act: function () { nativeSubSelect(t.i); } });
      });
      else it.push({ col: 0, name: 'Filmin içindeki altyazılar', right: nl ? 'TV bildirmedi' : 'dil bilgisi yok', more: true, act: nativeSubMenu });
    }
    if (sub.mode === 'online' && sub.cues.length) it.push({ col: 0, badge: st.lang || want, name: langLabel(st.lang || want) + ' · ' + (sub.prov || 'sitelerden'), right: shortRel(sub.rel), check: sub.on,
      act: function () { sub.on = true; toast('Altyazı açık'); } });
    it.push({ col: 0, name: 'Sitelerde ara', right: langLabel(want) + (sites ? '' : ' · anahtar yok'), more: true, act: function () { searchOnline(false); } });
    if (sub.mode === 'online' && player.subCands && player.subCands.list.length > 1)
      it.push({ col: 0, name: 'Uymadı, sonrakini dene', right: 'Aday ' + ((player.subIdx || 0) + 2) + ' / ' + player.subCands.list.length, act: nextCandidate });
    // Sağ sütun: ayarlar
    var d = sub.mode === 'native' ? (sub.nDelay || 0) / 1000 : sub.delay, ds = (d > 0 ? '+' : '') + d.toFixed(1).replace('.', ',') + ' sn';
    it.push({ col: 1, header: 'Zamanlama' });
    it.push({ col: 1, name: 'Altyazı erken gelsin', right: ds, keep: true, act: function () { shiftSync(-0.5); } });
    it.push({ col: 1, name: 'Altyazı geç gelsin', right: ds, keep: true, act: function () { shiftSync(0.5); } });
    it.push({ col: 1, header: 'Görünüm' });
    it.push({ col: 1, name: 'Boyut', right: ST_SIZES[ST.size].n, keep: true, act: function () { cycle('size', ST_SIZES); } });
    it.push({ col: 1, name: 'Renk', right: ST_COLORS[ST.color].n, keep: true, act: function () { cycle('color', ST_COLORS); } });
    it.push({ col: 1, name: 'Arka plan', right: ST_BG[ST.bg].n, keep: true, act: function () { cycle('bg', ST_BG); } });
    it.push({ col: 1, name: 'Konum', right: ['En altta', 'Biraz yukarı', 'Yukarı'][ST.pos], keep: true, act: function () { ST.pos = (ST.pos + 1) % 3; saveStyle(); } });
    if (sub.mode !== 'native') it.push({ col: 1, name: 'Yazı tipi', right: ST_FONTS[ST.font].n, keep: true, act: function () { cycle('font', ST_FONTS); } });
    it.push({ col: 1, name: 'Aranacak dil', right: langLabel(want), keep: true, act: function () {
      var li = LANGS.findIndex(function (l) { return l[0] === want; }); settings.subLang = LANGS[(li + 1) % LANGS.length][0]; save('settings', settings); } });
    var sline = st.on ? langBadge(st.lang) + ' <span>' + esc(langLabel(st.lang)) + '</span> <em>' + esc(st.src || '') + '</em>' : '<span class="off">Altyazı kapalı</span>';
    openPicker('Altyazı', it, subtitleMenu, { status: sline, wide: true });
  }
  function shortRel(s) { s = String(s || ''); return s.length > 34 ? s.slice(0, 32) + '…' : s; }
  function shiftSync(s) {
    if (sub.mode === 'native') { sub.nDelay = (sub.nDelay || 0) + s * 1000; return nativeSync(sub.nDelay); }
    sub.delay += s; toast('Altyazı ' + (sub.delay > 0 ? sub.delay.toFixed(1) + ' sn geç' : sub.delay < 0 ? (-sub.delay).toFixed(1) + ' sn erken' : 'normal zamanda'), 1300);
  }
  // Önceden indirilen altyazıyı geri yükle
  function restoreSubs() {
    clearSubs(); sub.mode = null; sub.nDelay = 0; applySubStyle();
    try { var s = load('subtxt_' + player.key, null); if (s && s.c) { sub.cues = s.c; sub.on = true; sub.label = s.l; sub.lang = s.lang || ''; sub.prov = s.prov || ''; sub.rel = s.rel || s.l; sub.delay = 0; sub.mode = 'online'; } } catch (e) {}
  }

  // ---- Seçim penceresi (ortada; isteğe bağlı iki sütun ve bölüm başlıkları) ----
  var picker = null;
  var pickerReopen = false;
  function openPicker(title, items, rebuild, opt) {
    picker = { title: title, items: items, idx: 0, rebuild: rebuild, prevMode: picker ? picker.prevMode : mode, opt: opt || {} };
    var ci = picker.items.findIndex(function (x) { return x.check; });
    if (ci >= 0) picker.idx = ci;
    while (picker.items[picker.idx] && picker.items[picker.idx].header) picker.idx++;
    mode = 'picker'; $('picker').classList.remove('hidden'); picker.fresh = !pickerReopen; renderPicker();
  }
  function pickerRow(it, i) {
    if (it.header) return '<div class="pk-sec">' + esc(it.header) + '</div>';
    return '<div data-i="' + i + '" class="row' + (i === picker.idx ? ' focus' : '') + (it.check ? ' on' : '') + '">' +
      '<span class="ck2">' + (it.check ? '✓' : '') + '</span>' + (it.badge !== undefined ? langBadge(it.badge) : '') +
      '<span class="name">' + esc(it.name) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' +
      (it.right ? '<span class="cnt">' + esc(it.right) + '</span>' : '') + (it.more ? '<span class="more">›</span>' : '') + '</div>';
  }
  function renderPicker() {
    var P = picker, root = $('picker');
    // Yalnızca odak değiştiyse paneli yeniden çizme: sınıfları değiştir (titreme olmasın)
    if (!P.fresh && P.sig === pickerSig(P) && root.querySelector('.pk')) {
      var old = root.querySelector('.row.focus'), nw = root.querySelector('.row[data-i="' + P.idx + '"]');
      if (nw) { if (old && old !== nw) old.classList.remove('focus'); nw.classList.add('focus'); return; }
    }
    var two = P.items.some(function (x) { return x.col === 1; }), h = '';
    h += '<div class="pk' + (two ? ' two' : '') + (P.fresh ? ' anim' : '') + '"><div class="pk-top"><div class="pk-t">' + esc(P.title) + '</div>' +
      (P.opt.status ? '<div class="pk-st">' + P.opt.status + '</div>' : '') + (P.opt.subtitle ? '<div class="pk-sub">' + esc(P.opt.subtitle) + '</div>' : '') + '</div>';
    if (two) {
      h += '<div class="pk-cols">' + [0, 1].map(function (c) {
        return '<div class="pk-col">' + P.items.map(function (it, i) { return it.col === c ? pickerRow(it, i) : ''; }).join('') + '</div>';
      }).join('') + '</div>';
    } else {
      var n = P.items.length, vis = 9, start = Math.max(0, Math.min(P.idx - 4, n - vis));
      h += '<div class="pk-list">' + (start > 0 ? '<div class="pk-more">▲ ' + start + ' tane daha</div>' : '') +
        P.items.slice(start, start + vis).map(function (it, j) { return pickerRow(it, start + j); }).join('') +
        (start + vis < n ? '<div class="pk-more">▼ ' + (n - start - vis) + ' tane daha</div>' : '') + '</div>';
    }
    h += '<div class="pk-h">' + (two ? '◀ ▶ sütun değiştir · ' : '') + 'OK: seç · Geri: kapat</div></div>';
    root.innerHTML = h; P.fresh = false; P.sig = pickerSig(P);
  }
  function pickerSig(P) {
    var two = P.items.some(function (x) { return x.col === 1; });
    var win = two ? '' : Math.max(0, Math.min(P.idx - 4, P.items.length - 9));
    return P.title + '|' + (P.opt.status || '') + '|' + win + '|' + P.items.map(function (x) { return (x.header || x.name) + (x.check ? '✓' : '') + (x.right || '') + (x.sub || ''); }).join('¦');
  }
  function closePicker() { $('picker').classList.add('hidden'); mode = picker ? picker.prevMode : 'player'; picker = null; }
  function pickerMove(dir) {
    var P = picker, n = P.items.length, cur = P.items[P.idx], col = cur && cur.col, i = P.idx;
    for (var s = 0; s < n; s++) { i = (i + dir + n) % n; var x = P.items[i]; if (!x.header && x.col === col) { P.idx = i; return; } }
  }
  function pickerSwitchCol(to) {
    var P = picker, cur = P.items[P.idx]; if (!cur || cur.col === to) return;
    var mine = P.items.filter(function (x) { return x.col === cur.col && !x.header; }).indexOf(cur);
    var other = []; P.items.forEach(function (x, i) { if (x.col === to && !x.header) other.push(i); });
    if (other.length) P.idx = other[Math.min(mine, other.length - 1)];
  }
  function pickerKey(k) {
    if (k === KEY.UP) pickerMove(-1);
    else if (k === KEY.DOWN) pickerMove(1);
    else if (k === KEY.LEFT) pickerSwitchCol(0);
    else if (k === KEY.RIGHT) pickerSwitchCol(1);
    else if (k === KEY.BACK || k === KEY.ESC || k === KEY.BACKSPACE || k === KEY.YELLOW) return closePicker();
    else if (k === KEY.OK) {
      var it = picker.items[picker.idx]; if (!it || it.header) return;
      var keep = it.keep, rb = picker.rebuild, idx = picker.idx;
      if (!keep) closePicker();
      it.act();
      if (keep && rb && picker) { closePicker(); pickerReopen = true; try { rb(); } finally { pickerReopen = false; } if (picker) { picker.idx = idx; renderPicker(); } }
      return;
    }
    if (picker) renderPicker();
  }

  // ---------- Tuş yönlendirme ----------
  var DESK_KEYS = { 112: 403, 113: 404, 114: 405, 115: 406, 27: 461, 32: 10252, 73: 457 };
  function mapKey(e, inInput) {
    var k = e.keyCode;
    if (IS_TV) return k;
    if (k === 8 && !inInput) return 461;                                  // Backspace = Geri
    if (inInput && (k === 32 || k === 73)) return k;                       // yazarken boşluk ve "i" harf olarak kalsın
    return DESK_KEYS[k] || k;
  }
  document.addEventListener('keydown', function (e) {
    var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
    var k = mapKey(e, inInput);
    if (k === 122 && window.BORA && window.BORA.toggleFullscreen) { e.preventDefault(); return window.BORA.toggleFullscreen(); } // F11
    if (mode === 'search') {
      if (k === KEY.OK || k === 13) { e.preventDefault(); searchCb($('search-input').value); }
      else if (k === KEY.BACK || k === KEY.ESC) { e.preventDefault(); searchCb(''); }
      return;
    }
    if (mode === 'login') {
      if (inInput && k !== KEY.UP && k !== KEY.DOWN && k !== KEY.BACK) return; // yazı girişi
      e.preventDefault(); return loginKey(k);
    }
    e.preventDefault();
    if (mode === 'picker') pickerKey(k);
    else if (mode === 'player') playerKey(k);
    else if (VIEW && VIEW.mode === mode) VIEW.key(k);
  });

  // ---------- Dokunma ve fare: tıklanan öğeyi seçip OK'e basılmış gibi davranır ----------
  var byPointer = false;                                                // tuş dokunma/fareyle mi geldi
  function sendKey(kc, ptr) { byPointer = !!ptr; document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: kc, bubbles: true })); byPointer = false; }
  document.addEventListener('click', function (e) {
    if (mode === 'login' || mode === 'search' || swipe.moved) return;
    var t = e.target, kEl = t.closest && t.closest('[data-key]');
    if (kEl) return sendKey(+kEl.getAttribute('data-key'), true);
    if (mode === 'picker') { var pr = t.closest('#picker [data-i]'); if (pr) { picker.idx = +pr.getAttribute('data-i'); pickerKey(KEY.OK); } else closePicker(); return; }
    if (mode === 'player') { if (!player.live && $('osd').classList.contains('hidden')) showOsd(); else if (player.live) showOsd(); else showOsd(); return; }
    if (!VIEW || !VIEW.tap) return;
    if (t.id === 'video' || t.closest('#l-prev')) return VIEW.tap('preview', 0);
    var el = t.closest('[data-i],[data-r]'); if (!el) return;
    if (el.hasAttribute('data-r')) return VIEW.tap('home', +el.getAttribute('data-c'), +el.getAttribute('data-r'));
    var box = el.parentElement && el.parentElement.closest('[id]');
    VIEW.tap(box ? box.id : '', +el.getAttribute('data-i'));
  });
  // Parmakla kaydırma: listelerde yukarı/aşağı, canlı yayında kanal değiştirme
  var swipe = { y: 0, x: 0, moved: false, acc: 0 };
  document.addEventListener('touchstart', function (e) { var p = e.touches[0]; swipe.y = p.clientY; swipe.x = p.clientX; swipe.moved = false; swipe.acc = 0; }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (mode === 'login' || mode === 'search') return;
    var p = e.touches[0], dy = p.clientY - swipe.y, step = 48;
    if (Math.abs(dy) < step) return;
    swipe.moved = true; swipe.y = p.clientY;
    if (mode === 'player') { if (player.live && !swipe.acc) { swipe.acc = 1; sendKey(dy < 0 ? 40 : 38); } return; }
    sendKey(dy < 0 ? 40 : 38);
  }, { passive: true });
  document.addEventListener('touchend', function () { setTimeout(function () { swipe.moved = false; }, 50); }, { passive: true });

  // Masaüstü: fare tekerleği listelerde yukarı/aşağı gezinir
  if (!IS_TV) document.addEventListener('wheel', function (e) {
    if (mode === 'login' || mode === 'search') return;
    var kc = e.deltaY > 0 ? 40 : 38;
    document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: kc, bubbles: true }));
  }, { passive: true });

  // TV uygulamadan çıkıp dönerse yayını yeniden başlat
  document.addEventListener('visibilitychange', function () {
    if (!player.active) return;
    if (document.hidden) video.pause();
    else startStream(player.url, player.live ? 0 : video.currentTime);
  });

  // ---------- Başlat ----------
  fitScreen();
  if (acc) openRoot(); else openLogin();
})();
