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
  /* A clipped element (clip-path: inset(0 0 100% 0)) reports no intersection,
     so wipe blocks are watched through their parent. A rect check in the
     scroll loop is the safety net: nothing can stay hidden once it is on screen. */
  var watch = qsa('[data-reveal],[data-wipe],[data-lines],[data-stagger]');
  var pending = watch.slice();

  function show(el) {
    if (!el || el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    var i = pending.indexOf(el);
    if (i > -1) pending.splice(i, 1);
    if (el.hasAttribute('data-stagger')) {
      Array.prototype.slice.call(el.children).forEach(function (k, j) {
        k.style.setProperty('--sd', (j * 55) + 'ms');
        k.classList.add('is-in');
      });
    }
  }

  if (!('IntersectionObserver' in window) || reduce) {
    watch.forEach(show);
    qsa('[data-stagger] > *').forEach(function (k) { k.classList.add('is-in'); });
    pending = [];
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        if (e.target.__wipe) {
          e.target.__wipe.forEach(show);
        } else {
          show(e.target);
        }
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });

    watch.forEach(function (el) {
      if (el.hasAttribute('data-wipe')) {
        var host = el.parentElement || el;
        (host.__wipe = host.__wipe || []).push(el);
        io.observe(host);
      } else {
        io.observe(el);
      }
    });

    /* Guarantee: anything that has reached the viewport is shown, whatever the
       observer does. Runs until nothing is left, then stops. */
    var net = setInterval(function () {
      if (!pending.length) { clearInterval(net); return; }
      var limit = window.innerHeight * 0.96;
      for (var i = pending.length - 1; i >= 0; i--) {
        if (pending[i].getBoundingClientRect().top < limit) show(pending[i]);
      }
    }, 180);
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


  /* warm the pin image before its section arrives, so entry does not hitch */
  (function () {
    var imgs = document.querySelectorAll('.pour-pin img, .rooms-pin img, .unit-pin img');
    Array.prototype.forEach.call(imgs, function (img) {
      if (!img.decode) return;
      var warm = function () { img.decode().catch(function () {}); };
      if ('IntersectionObserver' in window) {
        var wio = new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (e.isIntersecting) { warm(); wio.disconnect(); } });
        }, { rootMargin: '150% 400%' });
        wio.observe(img);
      } else { warm(); }
    });
  })();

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

  /* images travel inside their frames as the page moves; the frame scales by
     just enough that the travel never uncovers an edge */
  qsa('[data-parallax]').forEach(function (el) {
    var amt = parseFloat(el.getAttribute('data-parallax')) || 40;
    var target = el.tagName === 'IMG' ? el : (el.querySelector('img') || el);
    var need = 0;
    addTrack(el.closest('section') || el.parentElement, 'centre', function (p) {
      if (!need) {
        var box = target.getBoundingClientRect();
        need = 1 + (2 * Math.abs(amt) + 6) / Math.max(1, box.height);
      }
      target.style.transform = 'translate3d(0,' + (-p * amt).toFixed(1) + 'px,0) scale(' + need.toFixed(3) + ')';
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
  var heroImg = heroMedia && heroMedia.querySelector('img');
  if (heroMedia && hero) {
    addTrack(hero, 'centre', function (p) {
      heroMedia.style.setProperty('--hs', (1 + clamp((p + 1) / 2, 0, 1) * 0.05).toFixed(3));
      if (heroImg) {
        heroImg.style.transform = 'translate3d(' + (p * 3).toFixed(2) + '%,' + (p * 5).toFixed(2) + '%,0) scale(1.1)';
      }
    });
  }

  /* ---------- pinned horizontal sequence ---------- */
  var pins = [];

  function setupPins() {
    pins = [];
    if (reduce) return;
    qsa('.unit-pin').forEach(function (sec) {
      var track = sec.querySelector('[data-track]');
      var stage = sec.querySelector('.unit-pin__stage');
      if (!track || !stage) return;
      track.style.transform = 'translate3d(0,0,0)';
      var travel = Math.max(0, track.scrollWidth - track.clientWidth);
      sec.style.height = travel > 0 ? (stage.offsetHeight + travel) + 'px' : '';
      var items = qsa('[data-stop]', track);
      pins.push({
        sec: sec, track: track, travel: travel, items: items,
        centres: items.map(function (el) { return el.offsetLeft + el.offsetWidth / 2; }),
        top: 0, active: -1
      });
    });
  }

  function drawPins() {
    for (var i = 0; i < pins.length; i++) {
      var pin = pins[i];
      if (!pin.travel) continue;
      if (pin.top > y + vh || pin.top + pin.travel + vh < y) continue;
      var p = clamp((y - pin.top) / pin.travel, 0, 1);
      pin.track.style.transform = 'translate3d(' + (-p * pin.travel).toFixed(2) + 'px,0,0)';
      var mid = p * pin.travel + pin.track.clientWidth / 2;
      var fade = window.matchMedia('(max-width:759px)').matches;
      var best = 0, bestD = Infinity;
      for (var k = 0; k < pin.centres.length; k++) {
        var d = Math.abs(pin.centres[k] - mid);
        if (fade && pin.items[k]) {
          var el = pin.items[k];
          var rc = el.getBoundingClientRect();
          var vw = document.documentElement.clientWidth;
          var off = Math.abs(rc.left + rc.width / 2 - vw / 2);
          var u = Math.min(1.5, off / (rc.width / 2));
          var op;
          if (u < 0.15) op = 1;
          else if (u < 0.26) op = 1 - (u - 0.15) / 0.11 * 0.65;
          else if (u < 1.1) op = 0.35;
          else op = Math.max(0, 0.35 - (u - 1.1) / 0.3 * 0.35);
          el.style.setProperty('--o', op.toFixed(3));
        }
        if (d < bestD) { bestD = d; best = k; }
      }
      if (best !== pin.active) {
        pin.active = best;
        for (var j = 0; j < pin.items.length; j++) {
          pin.items[j].classList.toggle('is-on', j === best);
        }
      }
    }
  }

  function measure() {
    vh = window.innerHeight;
    for (var i = 0; i < tracks.length; i++) {
      var r = tracks[i].host.getBoundingClientRect();
      tracks[i].top = r.top + y;
      tracks[i].h = r.height;
    }
    setupPins();
    for (var k = 0; k < pins.length; k++) {
      var box = pins[k].sec.getBoundingClientRect();
      pins[k].top = box.top + y;
    }
  }

  function write() {
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.top > y + vh * 1.2 || t.top + t.h < y - vh * 0.2) continue;
      var p = clamp((y + vh - t.top) / (t.h + vh), 0, 1) * 2 - 1;
      t.fn(p);
    }
    drawPins();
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

    /* one late re-measure: fonts, images and the first layout settle after load,
       and a pin measured too early can come out with no travel at all */
    setTimeout(function () { measure(); write(); }, 400);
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
