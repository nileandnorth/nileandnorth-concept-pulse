/* PULSEFORM — motion
   One rAF loop drives every scroll-linked move and the equaliser.
   Transform and opacity only; measurements cached, no per-frame layout reads. */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var doc = document.documentElement;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function qsa(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* ---------- wordmark wipes up once painted ---------- */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { document.body.classList.add('ready'); });
  });

  /* ---------- entrances ---------- */
  var oneShot = qsa('[data-reveal],[data-wipe],[data-lines]');

  function show(el) { el.classList.add('is-in'); }

  if (!('IntersectionObserver' in window) || reduce) {
    oneShot.forEach(show);
    qsa('[data-stagger] > *').forEach(show);
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        show(e.target);
        var kids = e.target.hasAttribute('data-stagger') ? Array.prototype.slice.call(e.target.children) : [];
        kids.forEach(function (k, i) {
          k.style.setProperty('--sd', (i * 55) + 'ms');
          show(k);
        });
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    oneShot.forEach(function (el) { io.observe(el); });
    qsa('[data-stagger]').forEach(function (el) { io.observe(el); });
  }

  /* ---------- equaliser ---------- */
  var eq = document.querySelector('[data-eq]');
  var bars = [];
  var barCount = 0;
  var eqLive = false;

  function buildEq() {
    if (!eq || reduce) return;
    var n = Math.round(eq.clientWidth / 13);
    n = clamp(n, 22, 78);
    if (n === barCount) return;
    barCount = n;
    eq.textContent = '';
    bars = [];
    for (var i = 0; i < n; i++) {
      var b = document.createElement('i');
      /* stable per-bar character, so the wave has a shape */
      b.__k = 0.34 + 0.66 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
      b.style.transform = 'scaleY(.07)';
      eq.appendChild(b);
      bars.push(b);
    }
  }

  var energy = 0;
  var t0 = 0;

  function eqStep(now) {
    if (!bars.length) return;
    var v = Math.abs(y - lastY);
    var imp = clamp(v / 46, 0, 1);
    energy = Math.max(energy * 0.86, imp);
    if (!t0) t0 = now;
    var t = (now - t0) / 1000;
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i];
      var wave = 0.5 + 0.5 * Math.sin(t * 1.35 + i * 0.55);
      var h = 0.18 + 0.22 * wave + (0.25 + 0.75 * b.__k) * energy * (0.4 + 0.6 * wave);
      h = clamp(h, 0.06, 1);
      if (Math.abs(h - (b.__h || 0)) > 0.006) {
        b.__h = h;
        b.style.transform = 'scaleY(' + h.toFixed(3) + ')';
      }
    }
  }

  if (eq && !reduce) {
    buildEq();
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        eqLive = entries[0].isIntersecting;
        if (eqLive) requestFrame();
      }, { rootMargin: '120px 0px 120px 0px' }).observe(eq);
    } else {
      eqLive = true;
    }
  }

  /* ---------- ticker only runs while it is on screen ---------- */
  if ('IntersectionObserver' in window && !reduce) {
    var tickIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        e.target.style.setProperty('--run', e.isIntersecting ? 'running' : 'paused');
      });
    }, { rootMargin: '80px 0px' });
    qsa('.ticker-track').forEach(function (t) { tickIo.observe(t); });
  }

  /* ---------- scroll engine ---------- */
  var vh = window.innerHeight;
  var y = window.pageYOffset || doc.scrollTop || 0;
  var lastY = y;
  var tracks = [];
  var rafId = 0;
  var dirty = false;

  function addTrack(host, mode, fn) {
    if (!host) return;
    tracks.push({ host: host, mode: mode, fn: fn, top: 0, h: 0 });
  }

  qsa('[data-parallax]').forEach(function (el) {
    var amt = parseFloat(el.getAttribute('data-parallax')) || 40;
    var target = el.tagName === 'IMG' ? el : (el.querySelector('img') || el);
    addTrack(el.closest('section') || el.parentElement, 'centre', function (p) {
      target.style.transform = 'translate3d(0,' + (-p * amt).toFixed(1) + 'px,0)';
    });
  });

  /* the fitted display line drifts down a touch against the figure beside it.
     Horizontal motion is avoided here: the type is fitted edge to edge, so any
     sideways shift would clip it. */
  qsa('[data-panx]').forEach(function (el) {
    var amt = parseFloat(el.getAttribute('data-panx')) || 3;
    addTrack(el.closest('section') || el.parentElement, 'centre', function (p) {
      el.style.transform = 'translate3d(0,' + (((p + 1) * 0.5 * amt * 4).toFixed(1)) + 'px,0)';
    });
  });

  var heroMedia = document.querySelector('[data-hero-media]');
  var hero = document.querySelector('.hero');
  if (heroMedia && hero) {
    addTrack(hero, 'centre', function (p) {
      heroMedia.style.setProperty('--hs', (1 + clamp((p + 1) / 2, 0, 1) * 0.045).toFixed(3));
    });
  }

  function measure() {
    vh = window.innerHeight;
    for (var i = 0; i < tracks.length; i++) {
      var r = tracks[i].host.getBoundingClientRect();
      tracks[i].top = r.top + y;
      tracks[i].h = r.height;
    }
  }

  function write() {
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.top > y + vh * 1.2 || t.top + t.h < y - vh * 0.2) continue;
      var p = clamp((y + vh - t.top) / (t.h + vh), 0, 1) * 2 - 1;
      t.fn(p);
    }
  }

  function loop(now) {
    rafId = 0;
    y = window.pageYOffset || doc.scrollTop || 0;
    if (dirty) { write(); dirty = false; }
    if (eqLive && !reduce) {
      eqStep(now || performance.now());
      rafId = requestAnimationFrame(loop);
    }
    lastY = y;
  }

  function requestFrame() {
    if (!rafId) rafId = requestAnimationFrame(loop);
  }

  if (!reduce) {
    measure();
    write();
    window.addEventListener('scroll', function () { dirty = true; requestFrame(); }, { passive: true });
    window.addEventListener('resize', function () {
      buildEq();
      requestFrame();
      measure();
      dirty = true;
    }, { passive: true });
    window.addEventListener('load', function () { measure(); dirty = true; requestFrame(); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { measure(); dirty = true; requestFrame(); });
    }
    if ('ResizeObserver' in window) {
      new ResizeObserver(function () { measure(); dirty = true; requestFrame(); }).observe(document.body);
    }
  }

  /* ---------- fit oversized display type, never clip a letter ---------- */
  var fitEls = qsa('[data-fit]');
  function fitType() {
    fitEls.forEach(function (el) {
      var cs = getComputedStyle(el);
      var avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (!avail || avail < 40) return;
      el.style.fontSize = '';
      var base = parseFloat(getComputedStyle(el).fontSize);
      var range = document.createRange();
      range.selectNodeContents(el);
      var textW = range.getBoundingClientRect().width;
      if (!textW) return;
      var size = base * (avail / textW);
      var max = parseFloat(el.getAttribute('data-fit-max')) || 260;
      size = Math.max(24, Math.min(size, max));
      el.style.fontSize = size.toFixed(2) + 'px';
    });
  }
  var fitTimer;
  function queueFit() { clearTimeout(fitTimer); fitTimer = setTimeout(fitType, 80); }
  if (fitEls.length) {
    fitType();
    window.addEventListener('resize', queueFit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitType);
    window.addEventListener('load', fitType);
  }

  /* ---------- drop button ---------- */
  var btn = document.getElementById('dropBtn');
  var note = document.getElementById('dropNote');
  if (btn && note) {
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      note.hidden = open;
    });
  }
})();
