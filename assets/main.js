(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  var wipeEls = Array.prototype.slice.call(document.querySelectorAll('[data-wipe]'));

  function showAll(list) {
    list.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---- reveal on scroll ---- */
  if (!('IntersectionObserver' in window) || reduce) {
    showAll(revealEls);
    showAll(wipeEls);
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var host = entry.target;
        var pending = host.__wipes;
        if (pending && pending.length) {
          showAll(pending);
          host.__wipes = [];
        } else {
          host.classList.add('is-in');
        }
        io.unobserve(host);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });

    revealEls.forEach(function (el) { io.observe(el); });

    /* A clipped element reports no intersection, so watch its parent instead. */
    wipeEls.forEach(function (el) {
      var host = el.parentElement || el;
      host.__wipes = host.__wipes || [];
      host.__wipes.push(el);
      io.observe(host);
    });
  }

  /* ---- scroll driven motion ---- */
  var parallax = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
  var heroMedia = document.querySelector('[data-hero-media]');
  var ticking = false;

  function update() {
    ticking = false;

    if (reduce) return;

    var vh = window.innerHeight;

    /* safety net: anything still clipped and on screen gets shown */
    if (wipeEls.length) {
      wipeEls = wipeEls.filter(function (el) {
        if (el.classList.contains('is-in')) return false;
        var r = el.getBoundingClientRect();
        if (r.top < vh * 0.92 && r.bottom > 0) { el.classList.add('is-in'); return false; }
        return true;
      });
    }

    if (heroMedia) {
      var y = window.pageYOffset || document.documentElement.scrollTop;
      var p = Math.min(1, Math.max(0, y / vh));
      heroMedia.style.setProperty('--hs', (1 + p * 0.05).toFixed(3));
    }

    parallax.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > vh + 200) return;
      var amount = parseFloat(el.getAttribute('data-parallax')) || 40;
      var progress = (rect.top + rect.height / 2 - vh / 2) / vh;
      el.style.setProperty('--py', (-progress * amount).toFixed(2) + 'px');
    });
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();

  /* ---- fit oversized display type to the column, never clip letters ---- */
  var fitEls = Array.prototype.slice.call(document.querySelectorAll('[data-fit]'));
  function fitType() {
    fitEls.forEach(function (el) {
      var cs = getComputedStyle(el);
      var avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (!avail || avail < 40) return;
      el.style.fontSize = '';                       // reset to the stylesheet size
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

  /* ---- drop button ---- */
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
