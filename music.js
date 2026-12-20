/* music.js — 🎵 بحث وتشغيل أغاني يوتيوب جوه لعبة لودو لولو
   الزرار بيقعد جنب زرار النرد، بيفتح لوحة بحث، والاختيار بيتشغل في مشغّل يوتيوب.
   مفتاح يوتيوب مش هنا: البحث بيمر على السيرفر (lolo-music.pages.dev) اللي شايل المفتاح. */
(function () {
  'use strict';

  var API = 'https://lolo-music.pages.dev';
  var YT_SRC = 'https://www.youtube.com/iframe_api';

  var items = [], cur = -1, skips = 0;
  var ytLoading = false, ytReady = false, player = null, playerReady = false, pendingId = null;
  var isOpen = false, playing = false;

  var btn, backdrop, sheet, input, form, statusEl, listEl, wrap, frame, nowTitle, nowSub, btnPlay;
  var volRow, musicSlider, gameSlider, btnMute, volBtn;
  var musicVol = 70, gameVol = 100, musicMuted = false, gameMuted = false, gameGain = null, gameMuteBtn = null;

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- بناء الواجهة ---------- */
  function build() {
    var controls = document.querySelector('.controls');
    if (!controls || document.getElementById('btn-music')) return !!document.getElementById('btn-music');

    btn = mk('button', 'btn btn-ghost btn-music', '🎵');
    btn.id = 'btn-music';
    btn.type = 'button';
    btn.title = 'موسيقى';
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      openSheet();
    });
    controls.appendChild(btn);

    backdrop = mk('div', 'ms-backdrop hidden');
    backdrop.addEventListener('click', closeSheet);

    sheet = mk('div', 'msheet hidden');
    var head = mk('div', 'msheet-head');
    head.appendChild(mk('span', 'msheet-title', '🎵 أغاني'));
    volBtn = mk('button', 'msheet-vol', '🔊');
    volBtn.type = 'button';
    volBtn.title = 'الصوت';
    volBtn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      volRow.classList.toggle('hidden');
    });
    head.appendChild(volBtn);

    var x = mk('button', 'msheet-x', '✕');
    x.type = 'button';
    x.addEventListener('click', closeSheet);
    head.appendChild(x);
    sheet.appendChild(head);

    form = mk('form', 'msheet-search');
    input = mk('input', 'msheet-input');
    input.type = 'search';
    input.placeholder = 'دور على أغنية…';
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('dir', 'rtl');
    form.appendChild(input);
    var go = mk('button', 'msheet-go', '🔍');
    go.type = 'submit';
    form.appendChild(go);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      touchGame();
      var q = input.value.trim();
      if (!q) { setStatus('اكتب اسم أغنية أو مطرب'); return; }
      doSearch(q);
    });
    input.addEventListener('input', touchGame);
    sheet.appendChild(form);

    // صوت الأغاني وصوت اللعبة، كل واحد لوحده
    volRow = mk('div', 'ms-vols hidden');
    volRow.appendChild(mk('span', 'ms-vol-lab', '🎵 الأغاني'));
    musicSlider = mk('input', 'ms-range');
    musicSlider.type = 'range';
    musicSlider.min = '0'; musicSlider.max = '100';
    musicSlider.value = String(musicVol);
    musicSlider.addEventListener('input', function () {
      musicVol = parseInt(musicSlider.value, 10) || 0;
      musicMuted = musicVol === 0;
      saveVols(); applyMusicVol(); paintMute();
    });
    volRow.appendChild(musicSlider);
    volRow.appendChild(mk('span', 'ms-vol-lab', '🎮 اللعبة'));
    gameSlider = mk('input', 'ms-range');
    gameSlider.type = 'range';
    gameSlider.min = '0'; gameSlider.max = '100';
    gameSlider.value = String(gameVol);
    gameSlider.addEventListener('input', function () {
      gameVol = parseInt(gameSlider.value, 10) || 0;
      if (gameVol > 0) gameMuted = false;
      saveVols(); applyGameVol(); paintGameMute();
    });
    volRow.appendChild(gameSlider);
    sheet.appendChild(volRow);

    statusEl = mk('div', 'msheet-status');
    sheet.appendChild(statusEl);

    listEl = mk('div', 'msheet-list');
    sheet.appendChild(listEl);

    // مشغّل يوتيوب: صندوق ثابت، مش بيتنقل من مكانه عشان الصوت ما يتقطعش
    wrap = mk('div', 'ms-player hidden');
    frame = mk('div', 'ms-player-frame');
    frame.id = 'ms-player-frame';
    wrap.appendChild(frame);
    var bar = mk('div', 'ms-player-bar');
    var info = mk('div', 'ms-player-info');
    nowTitle = mk('div', 'ms-now-title', '');
    nowSub = mk('div', 'ms-now-sub', '');
    info.appendChild(nowTitle);
    info.appendChild(nowSub);
    bar.appendChild(info);

    var ctl = mk('div', 'ms-player-ctl');
    var prev = mk('button', 'ms-mini-btn', '⏮');
    prev.type = 'button';
    prev.addEventListener('click', function (e) { e.stopPropagation(); step(-1); });
    btnPlay = mk('button', 'ms-mini-btn ms-mini-play', '▶️');
    btnPlay.type = 'button';
    btnPlay.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    var next = mk('button', 'ms-mini-btn', '⏭');
    next.type = 'button';
    next.addEventListener('click', function (e) { e.stopPropagation(); step(1); });
    btnMute = mk('button', 'ms-mini-btn', '🔊');
    btnMute.type = 'button';
    btnMute.title = 'صوت الأغاني';
    btnMute.addEventListener('click', function (e) { e.stopPropagation(); toggleMusicMute(); });
    ctl.appendChild(btnMute);
    var stop = mk('button', 'ms-mini-btn', '✕');
    stop.type = 'button';
    stop.title = 'اقفل الموسيقى';
    stop.addEventListener('click', function (e) { e.stopPropagation(); stopAll(); });
    ctl.appendChild(prev); ctl.appendChild(btnPlay); ctl.appendChild(next); ctl.appendChild(stop);
    bar.appendChild(ctl);
    wrap.appendChild(bar);
    wrap.addEventListener('click', function (e) {
      if (e.target.closest('.ms-player-ctl')) return;
      openSheet();
    });

    // زرار كتم صوت اللعبة فوق
    gameMuteBtn = mk('button', 'ms-game-mute', '🎮🔊');
    gameMuteBtn.type = 'button';
    gameMuteBtn.title = 'صوت اللعبة';
    gameMuteBtn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      gameMuted = !gameMuted;
      applyGameVol(); paintGameMute(); saveVols();
    });
    document.body.appendChild(gameMuteBtn);

    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);
    document.body.appendChild(wrap);

    paintMute();
    paintGameMute();
    return true;
  }

  /* ---------- الصوت: الأغاني لوحدها واللعبة لوحدها ---------- */
  function saveVols() {
    try {
      localStorage.setItem('ludo_music_vol', String(musicVol));
      localStorage.setItem('ludo_game_vol', String(gameVol));
      localStorage.setItem('ludo_music_muted', musicMuted ? '1' : '0');
      localStorage.setItem('ludo_game_muted', gameMuted ? '1' : '0');
    } catch (e) {}
  }

  function loadVols() {
    try {
      var m = localStorage.getItem('ludo_music_vol');
      if (m !== null && !isNaN(parseInt(m, 10))) musicVol = Math.max(0, Math.min(100, parseInt(m, 10)));
      var g = localStorage.getItem('ludo_game_vol');
      if (g !== null && !isNaN(parseInt(g, 10))) gameVol = Math.max(0, Math.min(100, parseInt(g, 10)));
      musicMuted = localStorage.getItem('ludo_music_muted') === '1';
      gameMuted = localStorage.getItem('ludo_game_muted') === '1';
    } catch (e) {}
  }

  function applyMusicVol() {
    if (player && playerReady) {
      try { player.setVolume(musicMuted ? 0 : musicVol); } catch (e) {}
    }
  }

  function applyGameVol() {
    if (gameGain) {
      try { gameGain.gain.value = gameMuted ? 0 : gameVol / 100; } catch (e) {}
    }
  }

  function paintMute() {
    if (btnMute) btnMute.textContent = musicMuted ? '🔇' : '🔊';
    if (musicSlider) musicSlider.value = String(musicVol);
    if (volBtn) volBtn.textContent = musicMuted ? '🔇' : '🔊';
  }

  function paintGameMute() {
    if (gameMuteBtn) gameMuteBtn.textContent = gameMuted ? '🎮🔇' : '🎮🔊';
    if (gameSlider) gameSlider.value = String(gameVol);
  }

  function toggleMusicMute() {
    musicMuted = !musicMuted;
    if (!musicMuted && musicVol === 0) musicVol = 60;
    applyMusicVol(); paintMute(); saveVols();
  }

  // اللعبة بتعمل صوتها بـ AudioContext؛ بنحط عليه مفتاح صوت خاص بيه عشان نتحكم فيه لوحده
  function hookGameAudio() {
    ['AudioContext', 'webkitAudioContext'].forEach(function (name) {
      var Orig = window[name];
      if (typeof Orig !== 'function' || Orig.__msHooked) return;
      var Wrapped = function () {
        var ctx = new (Function.prototype.bind.apply(Orig, [null].concat([].slice.call(arguments))))();
        try {
          var g = ctx.createGain();
          g.gain.value = gameMuted ? 0 : gameVol / 100;
          g.connect(ctx.destination);
          Object.defineProperty(ctx, 'destination', { get: function () { return g; }, configurable: true });
          gameGain = g;
        } catch (e) {}
        return ctx;
      };
      Wrapped.prototype = Orig.prototype;
      Wrapped.__msHooked = true;
      window[name] = Wrapped;
    });
  }

  /* ---------- فتح وقفل اللوحة ---------- */
  function openSheet() {
    if (!sheet) return;
    isOpen = true;
    backdrop.classList.remove('hidden');
    sheet.classList.remove('hidden');
    wrap.classList.remove('mini');
    wrap.classList.add('open');
    touchGame();
    if (!items.length && !listEl.childNodes.length) {
      setStatus('اكتب اسم أغنية أو مطرب وادوس 🔍');
    }
    try { input.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeSheet() {
    isOpen = false;
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
    if (playing) {
      wrap.classList.remove('open');
      wrap.classList.add('mini');
    }
  }

  function touchGame() {
    // خلي ضغطات اللوحة نشاط للعبة، عشان الكمبيوتر ما يلعبش دورك وانت بتدور على أغنية
    try {
      if (window.__ludo && typeof window.__ludo.resetIdle === 'function') window.__ludo.resetIdle();
    } catch (e) {}
  }

  function setStatus(msg) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('hidden', !msg);
  }

  /* ---------- البحث ---------- */
  function doSearch(q) {
    setStatus('بيدور…');
    listEl.innerHTML = '';
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);

    fetch(API + '/api/search?q=' + encodeURIComponent(q), ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        clearTimeout(timer);
        if (!d || d.error === 'quota') {
          setStatus('خلصت حصة البحث بتاعة النهاردة 🙏 جرّب تاني بكرة، أو افتح يوتيوب على جنب.');
          return;
        }
        if (d.error === 'busy') {
          setStatus('في ناس كتير بتدور دلوقتي… استنى شوية وجرّب تاني.');
          return;
        }
        if (d.error === 'nokey' || d.error === 'disabled') {
          setStatus('البحث لسه مش شغال عندنا… جرّب كمان شوية.');
          return;
        }
        if (!d.items || !d.items.length) {
          setStatus('مفيش نتايج للكلمة دي… جرّب كلمة تانية.');
          return;
        }
        setStatus('');
        items = d.items;
        renderList();
      })
      .catch(function () {
        clearTimeout(timer);
        setStatus('مش قادر أوصل للبحث… اتأكد من النت وجرّب تاني.');
      });
  }

  function fmtDur(s) { return s || ''; }

  function renderList() {
    listEl.innerHTML = '';
    items.forEach(function (it, i) {
      var row = mk('button', 'ms-item');
      row.type = 'button';
      var thumb = mk('img', 'ms-thumb');
      thumb.src = it.thumb || ('https://i.ytimg.com/vi/' + it.id + '/mqdefault.jpg');
      thumb.alt = '';
      thumb.loading = 'lazy';
      row.appendChild(thumb);
      var txt = mk('div', 'ms-item-txt');
      txt.appendChild(mk('div', 'ms-item-title', it.title || ''));
      var sub = mk('div', 'ms-item-sub', (it.channel || '') + (it.dur ? ' · ' + it.dur : ''));
      txt.appendChild(sub);
      row.appendChild(txt);
      row.addEventListener('click', function (e) { e.stopPropagation(); play(i); });
      listEl.appendChild(row);
    });
    markCurrent();
  }

  function markCurrent() {
    var rows = listEl.querySelectorAll('.ms-item');
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('on', i === cur);
  }

  /* ---------- مشغّل يوتيوب ---------- */
  function loadYT(cb) {
    if (window.YT && window.YT.Player) { ytReady = true; return cb(); }
    if (ytLoading) { setTimeout(function () { loadYT(cb); }, 120); return; }
    ytLoading = true;
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      ytReady = true;
      if (typeof prev === 'function') { try { prev(); } catch (e) {} }
      cb();
    };
    var s = document.createElement('script');
    s.src = YT_SRC;
    document.body.appendChild(s);
  }

  function ensurePlayer() {
    if (player) return;
    loadYT(function () {
      if (player) return;
      player = new window.YT.Player('ms-player-frame', {
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1,
          controls: 1, fs: 0, iv_load_policy: 3, disablekb: 1
        },
        events: {
          onReady: function () {
            playerReady = true;
            applyMusicVol();
            if (pendingId) {
              var id = pendingId; pendingId = null;
              player.loadVideoById(id);
              if (wantPlay) { wantPlay = false; try { player.playVideo(); } catch (e) {} }
            }
          },
          onStateChange: function (ev) {
            var S = window.YT.PlayerState;
            if (ev.data === S.PLAYING) { playing = true; wantPlay = false; hideTap(); btnPlay.textContent = '⏸'; btn.classList.add('on'); }
            else if (ev.data === S.PAUSED) { btnPlay.textContent = '▶️'; }
            else if (ev.data === S.ENDED) { step(1, true); }
          },
          onError: function () {
            setStatus('الأغنية دي مش بتشتغل جوه اللعبة… بندور على اللي بعدها.');
            if (skips < 2) step(1, true); else setStatus('مش لاقي أغنية تشتغل… جرّب بحث تاني.');
          }
        }
      });
    });
  }

  function play(i) {
    if (i < 0 || i >= items.length) return;
    cur = i; skips = 0;
    var it = items[i];
    playing = true;
    wrap.classList.remove('hidden');
    wrap.classList.toggle('open', isOpen);
    wrap.classList.toggle('mini', !isOpen);
    btn.classList.add('on');
    nowTitle.textContent = it.title || '';
    nowSub.textContent = it.channel || '';
    markCurrent();
    touchGame();
    if (!player) { pendingId = it.id; ensurePlayer(); return; }
    if (playerReady) player.loadVideoById(it.id);
    else pendingId = it.id;
  }

  function step(d, auto) {
    if (!items.length) return;
    var n = cur + d;
    if (auto) skips++;
    if (n < 0) n = 0;
    if (n >= items.length) { stopAll(); return; }
    play(n);
  }

  function toggle() {
    if (!player || !playerReady) { if (cur >= 0) play(cur); return; }
    var S = window.YT.PlayerState;
    var st = player.getPlayerState ? player.getPlayerState() : -1;
    if (st === S.PLAYING) player.pauseVideo();
    else player.playVideo();
  }

  function stopAll() {
    try { if (player && playerReady) player.stopVideo(); } catch (e) {}
    playing = false; cur = -1; skips = 0;
    wrap.classList.add('hidden');
    wrap.classList.remove('mini', 'open');
    if (btn) btn.classList.remove('on');
    if (btnPlay) btnPlay.textContent = '▶️';
    markCurrent();
  }

  /* ---------- التشغيل ---------- */
  function boot() {
    loadVols();
    hookGameAudio();
    if (!build()) {
      // شاشة اللعب لسه ما اتعملتش؛ جرّب تاني بعد شوية
      setTimeout(boot, 700);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
