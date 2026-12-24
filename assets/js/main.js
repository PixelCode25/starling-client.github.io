
(function () {
  var cv = document.getElementById('bg');
  if (!cv) return;
  var ctx = cv.getContext('2d', { alpha: false });
  if (!ctx) return;

  var CELL = 4, SKY_FPS = 15;

  
  var PAL = [
    { name: 'dawn',  top: [6, 6, 12],   hor: [33, 19, 24],   band: [158, 78, 46],  star: 0.45,
      far: [16, 13, 22],  mid: [10, 9, 15], near: [7, 7, 11] },
    { name: 'day',   top: [6, 8, 14],   hor: [17, 23, 34],   band: [32, 56, 104],  star: 0.12,
      far: [14, 18, 27],  mid: [10, 13, 19], near: [7, 9, 12] },
    { name: 'dusk',  top: [6, 6, 13],   hor: [25, 15, 30],   band: [96, 48, 104],  star: 0.55,
      far: [17, 13, 23],  mid: [11, 9, 16], near: [7, 7, 11] },
    { name: 'night', top: [4, 5, 9],    hor: [15, 13, 28],   band: [58, 42, 130],  star: 1.0,
      far: [12, 12, 22],  mid: [9, 9, 16], near: [6, 7, 10] }
  ];
  function pick(h) {
    if (h >= 5 && h < 8) return 0;
    if (h >= 8 && h < 17) return 1;
    if (h >= 17 && h < 20) return 2;
    return 3;
  }
  var clock = (typeof window.__bgclock === 'number') ? window.__bgclock : new Date().getHours();
  var pal = PAL[pick(clock)];
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(pointer: fine)');
  var W = 0, H = 0;
  var skyCv = document.createElement('canvas');
  var skyCtx = skyCv.getContext('2d', { alpha: false });
  var skyImg = null, skyData = null, xWash = null, skyTick = -1;
  var stars = [], t0 = performance.now(), lastNow = t0, raf = 0;
  var burst = [];
  var ridges = [], ridgeCv = [];
  var skyBody = { day: true, p: 0.5 };
  var palFrom = pal, palMix = 1;
  var mixPal = { top: [0, 0, 0], hor: [0, 0, 0], band: [0, 0, 0], star: 0, far: [0, 0, 0], mid: [0, 0, 0], near: [0, 0, 0] };
  function readSky() {
    var d = new Date();
    var h = d.getHours() + d.getMinutes() / 60;
    skyBody.day = h >= 6 && h < 18;
    skyBody.p = skyBody.day ? (h - 6) / 12 : ((h < 6 ? h + 24 : h) - 18) / 12;
  }
  function blend(a, b, k) {
    for (var i = 0; i < 3; i++) {
      mixPal.top[i] = a.top[i] + (b.top[i] - a.top[i]) * k;
      mixPal.hor[i] = a.hor[i] + (b.hor[i] - a.hor[i]) * k;
      mixPal.band[i] = a.band[i] + (b.band[i] - a.band[i]) * k;
      mixPal.far[i] = a.far[i] + (b.far[i] - a.far[i]) * k;
      mixPal.mid[i] = a.mid[i] + (b.mid[i] - a.mid[i]) * k;
      mixPal.near[i] = a.near[i] + (b.near[i] - a.near[i]) * k;
    }
    mixPal.star = a.star + (b.star - a.star) * k;
    return mixPal;
  }
  readSky();
  var running = false, frozen = false, frames = 0, onScreen = true;

  
  var ptr = { x: -999, y: -999, on: false, k: 0 };
  var R = 26, R2 = R * R;

  
  /* 8x4, two frames: wings up, wings down */
  var BIRD = [
    ["X.......X",
     ".XX...XX.",
     "..XXXXX..",
     "....X...."],
    ["....X....",
     "..XXXXX..",
     ".XX...XX.",
     "X.......X"]
  ];
  var flights = [];            /* {t0, y0, amp, dur} */            
  function planFlights() {
    var seed = 0x5f3a71;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    var t = 2.0;               
    for (var i = 0; i < 40; i++) {
      flights.push({ t0: t, y0: 0.055 + rnd() * 0.05, amp: 0.012 + rnd() * 0.016, dur: 11.5 + rnd() * 1.5 });
      t += 35 + rnd() * 10;
    }
  }

  function build() {
    var ow = W, oh = H;
    var w = Math.max(2, Math.round(cv.clientWidth / CELL));
    var h = Math.max(2, Math.round(cv.clientHeight / CELL));
    if (w === W && h === H) return false;
    W = w; H = h;
    cv.width = W; cv.height = H;
    skyCv.width = W; skyCv.height = H;
    skyImg = skyCtx.createImageData(W, H);
    skyData = skyImg.data;
    xWash = new Float32Array(W);
    skyTick = -1;
    var n = Math.round(W * H / 900);
    if (ow && oh) {
      for (var i = 0; i < stars.length; i++) {
        stars[i].x = Math.min(W - 1, Math.round(stars[i].x * W / ow));
        stars[i].y = Math.min(Math.floor(H * 0.72) - 1, Math.round(stars[i].y * H / oh));
      }
    }
    while (stars.length > n) stars.pop();
    for (var j = stars.length; j < n; j++) {
      stars.push({
        x: (Math.random() * W) | 0,
        y: (Math.random() * H * 0.72) | 0,
        p: Math.random() * Math.PI * 2,
        s: 0.02 + Math.random() * 0.05,
        b: 0.25 + Math.random() * 0.55
      });
    }
    if (!flights.length) planFlights();
    return true;
  }

  
  /* the sky changes slowly: repaint it at 15Hz into an offscreen canvas and blit that
     each frame, drawing only the stars and the bird on top */
  function paintSky(t) {
    var invW = 1 / W, invH = 1 / H;
    var cx = 0.70 - 0.06 * Math.sin(t * 0.022);
    for (var x = 0; x < W; x++) {
      var dx = (x * invW - cx) * 2.6;
      xWash[x] = Math.exp(-dx * dx) * 0.30;
    }
    var cy = 0.44 + 0.04 * Math.sin(t * 0.05);
    var br = 0.55 + 0.45 * Math.sin(t * 0.03);
    var t0r = pal.top[0], t0g = pal.top[1], t0b = pal.top[2];
    var dr = pal.hor[0] - t0r, dg = pal.hor[1] - t0g, db = pal.hor[2] - t0b;
    var wb0 = pal.band[0], wb1 = pal.band[1], wb2 = pal.band[2];
    var br0 = wb0 * 0.10 * br, br1 = wb1 * 0.10 * br, br2 = wb2 * 0.10 * br;

    for (var y = 0; y < H; y++) {
      var vy = y * invH;
      var g = vy / 0.62;
      if (g > 1) g = 1;
      var dy = (vy - cy) * 3.4;
      var band = Math.exp(-dy * dy);
      var base0 = t0r + dr * g + band * br0;
      var base1 = t0g + dg * g + band * br1;
      var base2 = t0b + db * g + band * br2;
      var k0 = band * wb0, k1 = band * wb1, k2 = band * wb2;
      var row = y * W * 4;
      for (var xx = 0; xx < W; xx++) {
        var i = row + xx * 4;
        var wv = xWash[xx];
        skyData[i] = base0 + wv * k0;
        skyData[i + 1] = base1 + wv * k1;
        skyData[i + 2] = base2 + wv * k2;
        skyData[i + 3] = 255;
      }
    }
    skyCtx.putImageData(skyImg, 0, 0);
  }

  function buildRidges() {
    var specs = [
      { base: 0.30, amp: 0.10, key: 'far' },
      { base: 0.20, amp: 0.085, key: 'mid' },
      { base: 0.11, amp: 0.060, key: 'near' }
    ];
    ridges = [];
    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i], hs = new Float32Array(W);
      var p1 = 1.7 + i * 2.3, p2 = 4.1 + i * 1.9, p3 = 0.6 + i * 3.1;
      for (var x = 0; x < W; x++) {
        hs[x] = sp.base + sp.amp * (0.62 * Math.sin(x * 0.045 + p1) + 0.28 * Math.sin(x * 0.121 + p2) + 0.10 * Math.sin(x * 0.293 + p3));
      }
      ridges.push({ hs: hs, key: sp.key });
    }
    drawRidges();
  }

  function frame(now) {
    var dt = Math.min(0.25, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (ptr.k > 0) {
      var decay = Math.pow(ptr.on ? 0.90 : 0.81, dt / 0.066);
      ptr.k *= decay;
      if (ptr.k < 0.001) { ptr.k = 0; ptr.on = false; }
    }

    var t = (now - t0) / 1000;
    if (palMix < 1) {
      palMix = Math.min(1, palMix + dt / 2);
      pal = blend(palFrom, PAL[pick(clock)], palMix);
      skyTick = -1;
    }
    var tick = Math.floor(t * SKY_FPS);
    if (tick !== skyTick) { paintSky(t); skyTick = tick; }

    
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(skyCv, 0, 0);

    var bx = Math.round(W * (0.10 + 0.80 * skyBody.p));
    var by = Math.round(H * (0.46 - Math.sin(Math.PI * skyBody.p) * 0.40));
    if (bx >= 0 && bx < W && by >= 0 && by < H) {
      var cr = skyBody.day ? 255 : 226, cg = skyBody.day ? 240 : 228, cb = skyBody.day ? 205 : 244;
      for (var sdy = -4; sdy <= 4; sdy++) {
        for (var sdx = -4; sdx <= 4; sdx++) {
          var sd = sdx * sdx + sdy * sdy;
          if (sd > 18) continue;
          ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',' + (sd <= 6 ? 0.95 : sd <= 12 ? 0.42 : 0.16) + ')';
          ctx.fillRect(bx + sdx, by + sdy, 1, 1);
        }
      }
    }

    
    var k = ptr.k;
    var usePtr = k > 0.001 && ptr.on;
    var nstars = Math.round(stars.length * pal.star);
    ctx.globalCompositeOperation = 'lighter';
    for (var n = 0; n < nstars; n++) {
      var st = stars[n];
      var tw = 0.5 + 0.5 * Math.sin(t * st.s * 6.283 + st.p);
      var tw2 = tw * tw;
      var a = tw2 * tw2 * tw2 * st.b;
      if (usePtr) {
        var dx = st.x - ptr.x, dy = st.y - ptr.y, d2 = dx * dx + dy * dy;
        if (d2 < R2) a += (1 - d2 / R2) * 0.55 * k;
      }
      if (a < 0.05) continue;
      if (a > 1) a = 1;
      ctx.fillStyle = 'rgba(210,214,226,' + a.toFixed(2) + ')';
      ctx.fillRect(st.x, st.y, 1, 1);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalCompositeOperation = 'lighter';

    for (var f = 0; f < flights.length; f++) {
      var fl = flights[f];
      if (t < fl.t0 || t > fl.t0 + fl.dur) continue;
      var p = (t - fl.t0) / fl.dur;
      var bx = Math.round(-10 + p * (W + 20));
      var by = Math.round(fl.y0 * H + Math.sin(p * Math.PI) * fl.amp * H * -1);
      var spr = BIRD[Math.floor((t - fl.t0) / 0.19) % 2];
      
      ctx.fillStyle = 'rgb(6,6,9)';
      ctx.fillRect(bx - 1, by - 1, 10, 6);
      ctx.fillStyle = 'rgb(214,210,232)';
      for (var ry = 0; ry < spr.length; ry++) {
        for (var rx = 0; rx < spr[ry].length; rx++) {
          if (spr[ry].charAt(rx) === 'X') ctx.fillRect(bx + rx, by + ry, 1, 1);
        }
      }
    }
    for (var b = burst.length - 1; b >= 0; b--) {
      var bs = burst[b];
      bs.t += dt;
      if (bs.t > bs.dur) { burst.splice(b, 1); continue; }
      var bx = Math.round(bs.x + bs.vx * bs.t);
      var by = Math.round(bs.y + bs.vy * bs.t + 30 * bs.t * bs.t);
      var bspr = BIRD[Math.floor(bs.t / 0.16) % 2];
      ctx.fillStyle = 'rgb(6,6,9)';
      ctx.fillRect(bx - 1, by - 1, 10, 6);
      ctx.fillStyle = 'rgb(214,210,232)';
      for (var bry = 0; bry < bspr.length; bry++) {
        for (var brx = 0; brx < bspr[bry].length; brx++) {
          if (bspr[bry].charAt(brx) === 'X') ctx.fillRect(bx + brx, by + bry, 1, 1);
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }


  var RIDGE_LAYERS = [[0, 1], [2]], RIDGE_SLACK = 12;
  function drawRidges() {
    if (!cv.parentNode) return;
    var tall = H + RIDGE_SLACK, unit = cv.clientHeight / H;
    for (var g = 0; g < RIDGE_LAYERS.length; g++) {
      if (!ridgeCv[g]) {
        ridgeCv[g] = document.createElement('canvas');
        ridgeCv[g].className = 'bgridge rg' + (g + 1);
        ridgeCv[g].setAttribute('aria-hidden', 'true');
        cv.parentNode.insertBefore(ridgeCv[g], g ? ridgeCv[g - 1].nextSibling : cv.nextSibling);
      }
      var el = ridgeCv[g];
      if (el.width !== W || el.height !== tall) { el.width = W; el.height = tall; }
      el.style.height = (tall * unit) + 'px';
      var c = el.getContext('2d');
      c.clearRect(0, 0, W, tall);
      for (var k = 0; k < RIDGE_LAYERS[g].length; k++) {
        var rg = ridges[RIDGE_LAYERS[g][k]], rc = pal[rg.key];
        c.fillStyle = 'rgb(' + Math.round(rc[0]) + ',' + Math.round(rc[1]) + ',' + Math.round(rc[2]) + ')';
        for (var x = 0; x < W; x++) {
          var y = Math.round(H * (1 - rg.hs[x]));
          c.fillRect(x, y, 1, tall - y);
        }
      }
    }
  }

  function loop(now) {
    if (!running) return;
    frame(now || performance.now());
    frames++;
    raf = requestAnimationFrame(loop);
  }
  function start() {
    if (running || frozen || reduce.matches || !onScreen || document.hidden) return;
    running = true;
    lastNow = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  var wordmark = document.querySelector('.hmark');
  if (wordmark) {
    wordmark.addEventListener('click', function (e) {
      var r = cv.getBoundingClientRect();
      var sx = (e.clientX - r.left) / CELL, sy = (e.clientY - r.top) / CELL;
      for (var i = 0; i < 9; i++) {
        var a = -Math.PI * (0.12 + Math.random() * 0.76);
        var sp = 34 + Math.random() * 96;
        burst.push({ x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, dur: 1.1 + Math.random() * 0.7 });
      }
    });
  }

  build();
  buildRidges();
  frame(performance.now());
  if (!reduce.matches) {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) {
        onScreen = es[0].isIntersecting;
        if (onScreen) start(); else stop();
      }).observe(cv);
    }
    start();
  }
  reduce.addEventListener('change', function (e) {
    if (e.matches) { stop(); t0 = performance.now(); frame(t0); } else start();
  });
  var resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = 0;
      var was = running; stop(); if (build()) buildRidges(); frame(performance.now()); if (was) start();
    });
  }, { passive: true });

  
  if (fine.matches) {
    window.addEventListener('pointermove', function (e) {
      ptr.x = e.clientX / CELL; ptr.y = e.clientY / CELL; ptr.on = true;
      ptr.k = Math.min(1, ptr.k + 0.5);
    }, { passive: true });
    document.addEventListener('pointerleave', function () { ptr.on = false; });
  }

  
  window.__bgpause = function () { frozen = true; stop(); };
  window.__bgseek = function (sec) {
    frozen = true; stop();
    var now = performance.now();
    t0 = now - sec * 1000;
    lastNow = now;
    frame(now);
  };
  window.__bgplay = function () { frozen = false; start(); };
  window.__bgpaused = function () { return frozen || reduce.matches; };
  window.__bgcount = function () { return frames; };
  window.__bgset = function (hour) {
    palFrom = pal; palMix = 0;
    clock = hour;
    skyTick = -1;                 
    frame(performance.now());
  };

  if (typeof window.__bgclock !== 'number') {
    setInterval(function () {
      var h = new Date().getHours();
      if (pick(h) !== pick(clock)) {
        palFrom = pal; palMix = 0;
        clock = h;
        readSky();
        skyTick = -1;
      }
    }, 60000);
  }
})();

(function () {
  var reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fill = document.querySelector('.rProg i');
  var mark = document.querySelector('[data-drift]');
  var links = Array.prototype.slice.call(document.querySelectorAll('.rNav a'));
  var secs = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });

  var wideMq = window.matchMedia('(min-width: 821px)');
  var tops = null;
  function measure() {
    tops = secs.map(function (s) { return s ? Math.round(s.getBoundingClientRect().top + (window.scrollY || 0)) : 0; });
  }
  function sync() {
    var h = document.documentElement;
    var max = h.scrollHeight - window.innerHeight;
    var y = window.scrollY || h.scrollTop;
    if (fill) fill.style.transform = 'scaleY(' + (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0).toFixed(4) + ')';
    if (!wideMq.matches) return;            
    if (mark && !reduceMq.matches) mark.style.transform = 'translate3d(0,' + Math.min(y * 0.075, 30).toFixed(2) + 'px,0)';
    if (!tops) measure();
    var cur = -1;
    for (var i = 0; i < tops.length; i++) if (tops[i] <= y + window.innerHeight * 0.34) cur = i;
    links.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
  }
  window.__sync = sync;
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { sync(); ticking = false; });
  }
  function bindScroll() {
    window.removeEventListener('scroll', onScroll);
    if (wideMq.matches) window.addEventListener('scroll', onScroll, { passive: true });
  }
  bindScroll();
  wideMq.addEventListener ? wideMq.addEventListener('change', function () { tops = null; bindScroll(); sync(); })
                          : wideMq.addListener(function () { tops = null; bindScroll(); sync(); });
  window.addEventListener('resize', function () { tops = null; sync(); }, { passive: true });
  sync();

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    var t = id ? document.getElementById(id) : null;
    if (!t) return;
    e.preventDefault();
    window.scrollTo({ top: Math.max(0, Math.round(t.getBoundingClientRect().top + (window.scrollY || 0))),
                      behavior: reduceMq.matches ? 'auto' : 'smooth' });
  });

  
  var rows = document.querySelectorAll('.rows .row');
  if (rows.length) {
    var markAbi = function (abi, model) {
      var row = null;
      Array.prototype.forEach.call(rows, function (r) {
        if (r.getAttribute('data-abi') === abi) row = r;
      });
      if (!row) return;
      row.classList.add('pick');
      row.parentNode.insertBefore(row, row.parentNode.firstChild);
      var line = document.createElement('p');
      line.className = 'you';
      line.textContent = model ? 'your phone · ' + model + ' · ' + abi : 'your phone · ' + abi;
      row.parentNode.insertBefore(line, row);
    };
    var ua = navigator.userAgent || '';
    var isPhone = /Android/i.test(ua) ||
      (navigator.userAgentData && navigator.userAgentData.platform === 'Android');
    var fromUa = function () {
      if (/armv7|armeabi/i.test(ua)) return 'armeabi-v7a';
      if (/x86_64/i.test(ua)) return 'x86_64';
      if (/i686|x86/i.test(ua)) return 'x86';
      return /Android/i.test(ua) ? 'arm64-v8a' : null;
    };
    var guess = ua.match(/Android [\d.]+;\s*([^;)]+)[;)]/);
    var model = guess ? guess[1].split(' Build')[0].replace(/_/g, ' ').trim() : '';
    if (model === 'K' || model === 'wv') model = '';
    if (isPhone && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model']).then(function (v) {
        var abi = v.architecture === 'x86'
          ? (v.bitness === '64' ? 'x86_64' : 'x86')
          : (v.bitness === '32' ? 'armeabi-v7a' : 'arm64-v8a');
        markAbi(abi, v.model || model);
      }).catch(function () {
        var abi = fromUa();
        if (abi) markAbi(abi, model);
      });
    } else if (isPhone) {
      var abi = fromUa();
      if (abi) markAbi(abi, model);
    }
    var hint = document.querySelector('.dlhint');
    Array.prototype.forEach.call(rows, function (r) {
      r.addEventListener('click', function () {
        if (!hint) return;
        var size = r.querySelector('.sz');
        hint.hidden = false;
        hint.textContent = 'downloading ' + r.getAttribute('data-abi') +
          (size ? ' · ' + size.textContent : '') + '. allow install from unknown sources when android asks';
      });
    });
  }

  var claimMq = window.matchMedia('(max-width:820px)');
  var claim = document.querySelector('.claim');
  if (claim && claimMq.matches && !reduceMq.matches) {
    var raw = claim.textContent, buf = '', n = 0;
    claim.setAttribute('aria-label', raw);   /* one label for screen readers, not 31 letters */   
    for (var ci = 0; ci < raw.length; ci++) {
      var ch = raw.charAt(ci);
      if (ch === ' ') { buf += ' '; continue; }
      buf += '<span class="tw" aria-hidden="true" style="transition-delay:' + (n * 24) + 'ms">' + ch + '</span>';
      n++;
    }
    claim.innerHTML = buf;
    
    /* two frames, or the browser batches both paints and the transition never runs */
    requestAnimationFrame(function () { requestAnimationFrame(function () { claim.classList.add('on'); }); });
  }

  
  if (claimMq.matches && 'IntersectionObserver' in window) {
    
    var units = document.querySelectorAll('.rv, .maskh');
    if (reduceMq.matches) {
      Array.prototype.forEach.call(units, function (el) { el.classList.add('in'); });
    } else {
      var all = Array.prototype.slice.call(units);
      /* a fast fling can skip a block: reveal anything already scrolled past */
      function sweep() {
        
        var vh = window.innerHeight;
        for (var q = all.length - 1; q >= 0; q--) {
          var el = all[q];
          if (el.classList.contains('in')) { all.splice(q, 1); continue; }
          if (el.getBoundingClientRect().top < vh * 0.94) {
            el.classList.add('in');
            io.unobserve(el);
            all.splice(q, 1);
          }
        }
      }
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          en.target.classList.add('in');
          io.unobserve(en.target);
        });
        sweep();
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
      Array.prototype.forEach.call(units, function (el) { io.observe(el); });
      window.addEventListener('load', sweep, { once: true });
    }
  }

  
  /* the markup already holds the real number for anyone with the script off */
  var counts = document.querySelectorAll('[data-count]');
  if (counts.length && 'IntersectionObserver' in window && !reduceMq.matches) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        cio.unobserve(el);
        var to = parseFloat(el.getAttribute('data-count'));
        var sep = el.getAttribute('data-sep') || '';
        var suf = el.getAttribute('data-suffix') || '';
        if (isNaN(to)) return;
        var t0 = 0;
        var fmt = function (n) {
          var v = Math.round(n);
          return (sep ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(v)) + suf;
        };
        function step(now) {
          if (!t0) t0 = now;
          var p = Math.min(1, (now - t0) / 900);
          var e = 1 - Math.pow(1 - p, 3);
          el.textContent = fmt(to * e);
          if (p < 1) requestAnimationFrame(step);
          else el.textContent = fmt(to);
        }
        el.textContent = fmt(0);
        requestAnimationFrame(step);
      });
    }, { threshold: 0.35 });
    Array.prototype.forEach.call(counts, function (el) { cio.observe(el); });
  }
})();
