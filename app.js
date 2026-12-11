/* snap ♡ booth — a cute in-browser photobooth
 * Camera → live canvas (filter + face stickers) → shots → framed layout → JPG / PDF / GIF
 */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const video = $('#video');
  const live = $('#live');
  const lctx = live.getContext('2d');
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  /* ------------------------------------------------------------------ */
  /* Filters                                                             */
  /* ------------------------------------------------------------------ */
  const FILTERS = [
    { id: 'natural', name: 'Natural', css: 'none' },
    { id: 'bnw', name: 'B&W', css: 'grayscale(1) contrast(1.15) brightness(1.03)' },
    { id: 'rustic', name: 'Rustic', css: 'sepia(.6) saturate(1.35) contrast(1.08) brightness(.93) hue-rotate(-8deg)', tint: 'rgba(255,160,80,.10)', vignette: 'rgba(60,28,8,.6)' },
    { id: 'vintage', name: 'Vintage', css: 'sepia(.3) contrast(.88) brightness(1.08) saturate(.75)', tint: 'rgba(255,228,180,.14)', vignette: 'rgba(40,30,20,.4)', grain: .16 },
    { id: 'rosy', name: 'Rosy', css: 'saturate(1.15) brightness(1.06) contrast(.95)', tint: 'rgba(255,130,175,.17)' },
    { id: 'dreamy', name: 'Dreamy', css: 'brightness(1.1) contrast(.86) saturate(1.1)', tint: 'rgba(200,170,255,.16)', glow: true },
    { id: 'cool', name: 'Cool', css: 'saturate(.9) brightness(1.04) hue-rotate(8deg)', tint: 'rgba(110,175,255,.15)' },
    { id: 'noir', name: 'Noir', css: 'grayscale(1) contrast(1.6) brightness(.88)', vignette: 'rgba(0,0,0,.65)', grain: .12 },
    { id: 'film', name: 'Film', css: 'contrast(1.12) saturate(1.22) brightness(1.02)', tint: 'rgba(255,190,110,.08)', grain: .2 },
  ];

  // Grain texture (generated once)
  const noise = document.createElement('canvas');
  noise.width = noise.height = 256;
  {
    const nctx = noise.getContext('2d');
    const img = nctx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
  }

  /** Paint a source with a filter + its extra effects into ctx (0,0,w,h). */
  function paint(ctx, w, h, f, drawSrc) {
    ctx.save();
    ctx.filter = f.css;
    drawSrc(ctx);
    ctx.restore();
    if (f.glow) {
      ctx.save();
      ctx.filter = `${f.css === 'none' ? '' : f.css} blur(${Math.max(2, Math.round(w / 70))}px)`;
      ctx.globalAlpha = 0.45;
      ctx.globalCompositeOperation = 'screen';
      drawSrc(ctx);
      ctx.restore();
    }
    if (f.tint) {
      ctx.save();
      ctx.fillStyle = f.tint;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (f.grain) {
      ctx.save();
      ctx.globalAlpha = f.grain;
      ctx.globalCompositeOperation = 'overlay';
      const pat = ctx.createPattern(noise, 'repeat');
      const ox = Math.random() * 256, oy = Math.random() * 256;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w + 256, h + 256);
      ctx.restore();
    }
    if (f.vignette) {
      ctx.save();
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, f.vignette);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Face stickers                                                       */
  /* ------------------------------------------------------------------ */
  function emoji(c, ch, x, y, size, rot = 0) {
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.font = `${Math.round(size)}px ${EMOJI_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(ch, 0, 0);
    c.restore();
  }

  // Soft, diffused cheek blush: wide, low-opacity gradient with a long feathered falloff.
  function blush(c, w, h) {
    for (const s of [-1, 1]) {
      const x = s * w * 0.29, y = h * 0.16, r = w * 0.22;
      c.save();
      c.translate(x, y);
      c.scale(1, 0.68); // oval cheek shape
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(255,145,180,.42)');
      g.addColorStop(0.35, 'rgba(255,145,180,.3)');
      g.addColorStop(0.65, 'rgba(255,150,185,.12)');
      g.addColorStop(1, 'rgba(255,150,185,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  // Glossy red heart sprite (rendered once, then scaled), for the heart crown.
  const heartSprite = (() => {
    const S = 256, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const c = cv.getContext('2d');
    const path = () => {
      c.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * Math.PI * 2;
        const x = 16 * Math.sin(t) ** 3;
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const k = S * 0.0265;
        i ? c.lineTo(S / 2 + x * k, S * 0.47 - y * k) : c.moveTo(S / 2 + x * k, S * 0.47 - y * k);
      }
      c.closePath();
    };
    // soft drop shadow + body
    c.save();
    c.shadowColor = 'rgba(190,60,110,.3)';
    c.shadowBlur = S * 0.05;
    c.shadowOffsetY = S * 0.02;
    path();
    // baby rose-pink
    const body = c.createRadialGradient(S * 0.38, S * 0.3, S * 0.02, S * 0.5, S * 0.5, S * 0.55);
    body.addColorStop(0, '#ffd6e2');
    body.addColorStop(0.45, '#ffa3bf');
    body.addColorStop(0.85, '#f27fa3');
    body.addColorStop(1, '#de6890');
    c.fillStyle = body;
    c.fill();
    c.restore();
    // glossy highlights on the left lobe
    c.save();
    path();
    c.clip();
    c.translate(S * 0.33, S * 0.27);
    c.rotate(-0.6);
    const hl = c.createRadialGradient(0, 0, 0, 0, 0, S * 0.13);
    hl.addColorStop(0, 'rgba(255,255,255,.85)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = hl;
    c.beginPath(); c.ellipse(0, 0, S * 0.13, S * 0.07, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    c.save();
    path();
    c.clip();
    const sm = c.createRadialGradient(S * 0.68, S * 0.25, 0, S * 0.68, S * 0.25, S * 0.06);
    sm.addColorStop(0, 'rgba(255,255,255,.45)');
    sm.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sm;
    c.fillRect(0, 0, S, S);
    c.restore();
    return cv;
  })();

  // Points evenly spaced by arc length along an ellipse arc (angles measured from the top).
  function arcPoints(n, rx, ry, cy, maxA) {
    const steps = 400, pts = [];
    let len = 0, prev = null;
    for (let i = 0; i <= steps; i++) {
      const a = -maxA + (2 * maxA * i) / steps;
      const p = { x: Math.sin(a) * rx, y: cy - Math.cos(a) * ry, a };
      if (prev) len += Math.hypot(p.x - prev.x, p.y - prev.y);
      p.len = len; pts.push(p); prev = p;
    }
    const out = [];
    for (let k = 0, j = 0; k < n; k++) {
      const target = (len * k) / (n - 1);
      while (j < pts.length - 1 && pts[j].len < target) j++;
      out.push(pts[j]);
    }
    return out;
  }

  // Each sticker draws in face-centred coordinates: (0,0) = face centre, top of face ≈ -h/2.
  const STICKERS = [
    { id: 'none', name: 'None', icon: '🚫', draw() {} },
    {
      id: 'hearts', name: 'Heart crown', icon: '❤️',
      draw(c, w, h, t) {
        // 7 identical glossy red hearts, evenly spaced (with little gaps) on an arc, tilted to follow it
        const pts = arcPoints(7, w * 0.62, h * 0.42, -h * 0.45, 1.2);
        const size = w * 0.185;
        pts.forEach((p, i) => {
          const pulse = 1 + 0.04 * Math.sin(t * 3 - i * 0.6);
          const s = size * pulse;
          c.save();
          c.translate(p.x, p.y + Math.sin(t * 2.2 + i * 0.5) * w * 0.006);
          c.rotate(p.a * 0.85);
          c.drawImage(heartSprite, -s / 2, -s / 2, s, s);
          c.restore();
        });
      },
    },
    {
      id: 'flowers', name: 'Flower crown', icon: '🌸',
      draw(c, w, h, t) {
        const n = 9, fl = ['🌸', '🌼', '🌷', '🌺'];
        for (let i = 0; i < n - 1; i++) {
          const a = ((i + 0.5 - (n - 1) / 2) / ((n - 1) / 2)) * 1.25;
          emoji(c, '🌿', Math.sin(a) * w * 0.56, -h * 0.5 - Math.cos(a) * h * 0.22, w * 0.13, a + 0.8);
        }
        for (let i = 0; i < n; i++) {
          const a = ((i - (n - 1) / 2) / ((n - 1) / 2)) * 1.25;
          const bob = Math.sin(t * 2.5 + i) * w * 0.008;
          emoji(c, fl[i % fl.length], Math.sin(a) * w * 0.56, -h * 0.5 - Math.cos(a) * h * 0.22 + bob, w * 0.18, a * 0.5);
        }
      },
    },
    {
      id: 'bunny', name: 'Bunny ears', icon: '🐰',
      draw(c, w, h, t) {
        for (const s of [-1, 1]) {
          c.save();
          c.translate(s * w * 0.2, -h * 0.6);
          c.rotate(s * 0.2 + Math.sin(t * 2) * 0.04 * s);
          c.fillStyle = '#fff';
          c.strokeStyle = '#f3c6d6';
          c.lineWidth = Math.max(2, w * 0.012);
          c.beginPath(); c.ellipse(0, -h * 0.33, w * 0.12, h * 0.38, 0, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#ffb3cf';
          c.beginPath(); c.ellipse(0, -h * 0.3, w * 0.06, h * 0.28, 0, 0, Math.PI * 2); c.fill();
          c.restore();
        }
        blush(c, w, h);
      },
    },
    {
      id: 'kitty', name: 'Kitty ears', icon: '🐱',
      draw(c, w, h) {
        for (const s of [-1, 1]) {
          const p = [[s * w * 0.1, -h * 0.5], [s * w * 0.4, -h * 1.0], [s * w * 0.48, -h * 0.36]];
          c.fillStyle = '#5c4040';
          c.beginPath(); c.moveTo(...p[0]); c.lineTo(...p[1]); c.lineTo(...p[2]); c.closePath(); c.fill();
          const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3;
          c.fillStyle = '#ffa8c5';
          c.beginPath();
          p.forEach(([x, y], i) => { const X = cx + (x - cx) * 0.55, Y = cy + (y - cy) * 0.55; i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
          c.closePath(); c.fill();
        }
        blush(c, w, h);
      },
    },
    {
      id: 'blush', name: 'Blush & sparkle', icon: '✨',
      draw(c, w, h, t) {
        blush(c, w, h);
        const spots = [[-0.62, -0.35], [0.6, -0.42], [0.55, 0.3], [-0.5, 0.35], [0.1, -0.75]];
        spots.forEach(([x, y], i) => {
          const tw = 0.75 + 0.25 * Math.sin(t * 4 + i * 1.7);
          emoji(c, '✨', x * w, y * h, w * 0.14 * tw);
        });
      },
    },
    {
      id: 'shades', name: 'Cool shades', icon: '🕶️',
      draw(c, w, h) { emoji(c, '🕶️', 0, -h * 0.1, w * 0.8); },
    },
    {
      id: 'butterflies', name: 'Butterflies', icon: '🦋',
      draw(c, w, h, t) {
        for (let i = 0; i < 4; i++) {
          const a = t * 0.8 + (i * Math.PI) / 2;
          const x = Math.cos(a) * w * 0.75, y = -h * 0.15 + Math.sin(a) * h * 0.6;
          c.save();
          c.translate(x, y);
          c.scale(0.55 + 0.45 * Math.abs(Math.sin(t * 7 + i)), 1);
          emoji(c, '🦋', 0, 0, w * 0.17);
          c.restore();
        }
      },
    },
    {
      id: 'halo', name: 'Star halo', icon: '⭐',
      draw(c, w, h, t) {
        const items = [];
        for (let i = 0; i < 8; i++) {
          const a = t * 1.2 + (i * Math.PI * 2) / 8;
          items.push({ x: Math.cos(a) * w * 0.45, y: -h * 0.8 + Math.sin(a) * w * 0.1, d: Math.sin(a), ch: i % 2 ? '✨' : '⭐' });
        }
        items.sort((a, b) => a.d - b.d).forEach((s) => emoji(c, s.ch, s.x, s.y, w * 0.12 * (0.75 + 0.25 * s.d)));
      },
    },
  ];

  /* ------------------------------------------------------------------ */
  /* Layouts + frames                                                    */
  /* ------------------------------------------------------------------ */
  const LAYOUTS = {
    single: { name: 'Single', count: 1, cols: 1, rows: 1, cw: 640, ch: 480, pad: 46, gap: 0, foot: 150 },
    strip: { name: 'Strip', count: 4, cols: 1, rows: 4, cw: 520, ch: 390, pad: 40, gap: 18, foot: 150 },
    grid: { name: 'Grid', count: 4, cols: 2, rows: 2, cw: 480, ch: 360, pad: 42, gap: 18, foot: 150 },
  };

  function rng(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const fill = (color) => (c, W, H) => { c.fillStyle = color; c.fillRect(0, 0, W, H); };
  const vgrad = (a, b) => (c, W, H) => {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, a); g.addColorStop(1, b);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  };
  const dots = (color, r, step) => (c, W, H) => {
    c.fillStyle = color;
    for (let y = step / 2, row = 0; y < H; y += step, row++)
      for (let x = (row % 2 ? step / 2 : 0) + step / 4; x < W; x += step) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
  };

  const FRAMES = [
    {
      id: 'polaroid', name: 'Polaroid', ink: '#5b4a4a', radius: 6, border: 0,
      bg: [fill('#fffdf8')], deco: [],
    },
    {
      id: 'lovey', name: 'Lovey', ink: '#d6336c', radius: 22, border: 8, borderColor: '#fff',
      bg: [vgrad('#ffd6e7', '#ffb8d2'), dots('rgba(255,255,255,.5)', 4, 34)],
      deco: ['💗', '💕', '💖', '❤️'], corner: '💝',
    },
    {
      id: 'picnic', name: 'Picnic', ink: '#c92a2a', radius: 12, border: 10, borderColor: '#fff',
      bg: [fill('#fff'), (c, W, H) => {
        c.fillStyle = 'rgba(240,62,62,.28)';
        for (let x = 0; x < W; x += 48) c.fillRect(x, 0, 24, H);
        for (let y = 0; y < H; y += 48) c.fillRect(0, y, W, 24);
      }],
      deco: ['🍒', '🍓', '🌼'], corner: '🍒',
    },
    {
      id: 'starry', name: 'Starry', ink: '#ffe066', radius: 16, border: 4, borderColor: '#ffe066',
      bg: [vgrad('#2b2d6e', '#6741d9'), (c, W, H) => {
        const r = rng(7);
        c.fillStyle = '#fff';
        for (let i = 0; i < (W * H) / 2500; i++) { c.globalAlpha = 0.3 + r() * 0.7; c.beginPath(); c.arc(r() * W, r() * H, r() * 2 + 0.5, 0, Math.PI * 2); c.fill(); }
        c.globalAlpha = 1;
      }],
      deco: ['⭐', '✨', '🌙', '💫'], corner: '🌙',
    },
    {
      id: 'daisy', name: 'Daisy', ink: '#5c940d', radius: 20, border: 8, borderColor: '#fff',
      bg: [vgrad('#e9fac8', '#c3f0a0')],
      deco: ['🌼', '🌸', '🌿', '🌼'], corner: '🌻',
    },
    {
      id: 'film', name: 'Film', ink: '#f1f3f5', radius: 3, border: 0, captionFont: '"Fredoka", sans-serif',
      bg: [fill('#141414'), (c, W, H) => {
        c.fillStyle = '#f8f9fa';
        for (let y = 14; y < H - 20; y += 36) {
          roundRect(c, 10, y, 16, 22, 4); c.fill();
          roundRect(c, W - 26, y, 16, 22, 4); c.fill();
        }
      }],
      deco: [],
    },
    {
      id: 'sky', name: 'Sky', ink: '#1971c2', radius: 18, border: 8, borderColor: '#fff',
      bg: [vgrad('#d0ebff', '#a5d8ff'), (c, W, H) => {
        const r = rng(11);
        c.fillStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < (W * H) / 60000 + 3; i++) {
          const x = r() * W, y = r() * H, s = 18 + r() * 22;
          [[0, 0, 1], [s * 0.9, -s * 0.3, 0.8], [s * 1.7, 0, 0.9], [s * 0.8, s * 0.25, 0.9]].forEach(([dx, dy, k]) => { c.beginPath(); c.arc(x + dx, y + dy, s * k, 0, Math.PI * 2); c.fill(); });
        }
      }],
      deco: ['☁️', '🌈', '🤍'], corner: '🌈',
    },
    {
      id: 'bow', name: 'Bow', ink: '#7048e8', radius: 22, border: 8, borderColor: '#fff',
      bg: [fill('#f3e8ff'), dots('#e2ccff', 6, 30)],
      deco: ['🎀', '💜', '🤍'], corner: '🎀',
    },
  ];

  function roundRect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawCover(c, img, x, y, w, h) {
    const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    c.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }

  /** Compose a finished photo card. images: array of canvases (one per cell). */
  function renderCard(layoutId, frame, images, caption, dateStr) {
    const L = LAYOUTS[layoutId];
    const W = L.pad * 2 + L.cols * L.cw + (L.cols - 1) * L.gap;
    const H = L.pad + L.rows * L.ch + (L.rows - 1) * L.gap + L.foot;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');

    frame.bg.forEach((fn) => fn(c, W, H));

    const cells = [];
    for (let r = 0; r < L.rows; r++)
      for (let k = 0; k < L.cols; k++)
        cells.push({ x: L.pad + k * (L.cw + L.gap), y: L.pad + r * (L.ch + L.gap), w: L.cw, h: L.ch });

    cells.forEach((cell, i) => {
      if (frame.border) {
        c.fillStyle = frame.borderColor;
        roundRect(c, cell.x - frame.border, cell.y - frame.border, cell.w + frame.border * 2, cell.h + frame.border * 2, frame.radius + frame.border);
        c.fill();
      }
      c.save();
      roundRect(c, cell.x, cell.y, cell.w, cell.h, frame.radius);
      c.clip();
      const img = images[i] || images[images.length - 1];
      if (img) drawCover(c, img, cell.x, cell.y, cell.w, cell.h);
      else { c.fillStyle = '#eee'; c.fillRect(cell.x, cell.y, cell.w, cell.h); }
      c.restore();
    });

    // scattered emoji confetti in the margins
    if (frame.deco.length) {
      const r = rng(frame.id.length * 97 + W);
      const size = Math.min(L.pad * 0.95, 40);
      const placed = [];
      const capBox = { x: W * 0.17, y: H - L.foot + 10, w: W * 0.66, h: L.foot - 20 };
      const want = Math.round((W + H) / 70);
      for (let a = 0; a < want * 40 && placed.length < want; a++) {
        const x = r() * W, y = r() * H;
        const inCell = cells.some((q) => x > q.x + size * 0.15 && x < q.x + q.w - size * 0.15 && y > q.y + size * 0.15 && y < q.y + q.h - size * 0.15);
        const inCap = x > capBox.x && x < capBox.x + capBox.w && y > capBox.y && y < capBox.y + capBox.h;
        const edge = x < size * 0.4 || y < size * 0.4 || x > W - size * 0.4 || y > H - size * 0.4;
        if (inCell || inCap || edge || placed.some((p) => Math.hypot(p.x - x, p.y - y) < size * 1.1)) continue;
        placed.push({ x, y });
        emoji(c, frame.deco[Math.floor(r() * frame.deco.length)], x, y, size * (0.7 + r() * 0.35), (r() - 0.5) * 0.7);
      }
    }
    if (frame.corner) {
      const a = cells[0], b = cells[cells.length - 1];
      emoji(c, frame.corner, a.x + 6, a.y + 6, 64, -0.3);
      emoji(c, frame.corner, b.x + b.w - 6, b.y + b.h - 6, 64, 0.3);
    }

    // caption + date
    const footTop = H - L.foot;
    c.fillStyle = frame.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let fs = 46;
    const font = frame.captionFont || '"Pacifico", cursive';
    do { c.font = `${fs}px ${font}`; fs -= 2; } while (c.measureText(caption).width > W - L.pad * 2 - 20 && fs > 16);
    c.fillText(caption, W / 2, footTop + L.foot * 0.42);
    c.globalAlpha = 0.7;
    c.font = `500 20px "Fredoka", sans-serif`;
    c.fillText(dateStr, W / 2, footTop + L.foot * 0.78);
    c.globalAlpha = 1;
    return cv;
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  const state = {
    filter: FILTERS[0],
    sticker: STICKERS[1],
    frame: FRAMES[1],
    layout: 'strip',
    bg: { id: 'none', kind: 'none' },
    lens: 'normal',
    timer: 3,
    busy: false,
    shots: [],
    ready: false,
  };

  /* ------------------------------------------------------------------ */
  /* Face detection (MediaPipe, loaded lazily from CDN)                  */
  /* ------------------------------------------------------------------ */
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  // Face mesh landmark indices (MediaPipe Face Landmarker, 478 points)
  const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
  const LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
  const EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
  const EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
  const BROW_R = [46, 53, 52, 65, 55, 107, 66, 105, 63, 70];
  const BROW_L = [276, 283, 282, 295, 285, 336, 296, 334, 293, 300];

  let landmarker = null, detectorFailed = false, faces = [], lastSeen = 0, lastVT = -1;
  const faceStatus = $('#faceStatus');

  // MediaPipe is loaded once and shared by face tracking + background segmentation
  let visionP = null;
  function getVision() {
    return (visionP ||= (async () => {
      const vision = await import(`${MP}/vision_bundle.mjs`);
      const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      return { vision, files };
    })());
  }

  async function loadDetector() {
    faceStatus.textContent = 'loading face magic…';
    try {
      const { vision, files } = await getVision();
      const opts = (delegate) => ({
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate,
        },
        runningMode: 'VIDEO',
        numFaces: 4,
      });
      try { landmarker = await vision.FaceLandmarker.createFromOptions(files, opts('GPU')); }
      catch { landmarker = await vision.FaceLandmarker.createFromOptions(files, opts('CPU')); }
      faceStatus.textContent = '';
    } catch (e) {
      console.warn('Face tracking unavailable, stickers will sit in the centre.', e);
      detectorFailed = true;
      faceStatus.textContent = 'face tracking off: stickers centred';
    }
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /** Sticker box (face-centred, roughly square like a face detector box) from landmarks. */
  function faceBox(pts) {
    const top = pts[10], chin = pts[152];
    const [a, b] = pts[33].x < pts[263].x ? [pts[33], pts[263]] : [pts[263], pts[33]];
    const w = dist(pts[234], pts[454]) * 0.95, h = dist(top, chin) * 0.85;
    const cx = (top.x + chin.x) / 2, cy = (top.y + chin.y) / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  function detect(now) {
    if (!landmarker || video.readyState < 2 || video.currentTime === lastVT) return;
    lastVT = video.currentTime;
    let res;
    try { res = landmarker.detectForVideo(video, now); } catch { return; }
    const W = live.width, H = live.height;
    const next = (res.faceLandmarks || [])
      .map((lms) => lms.map((p) => ({ x: (1 - p.x) * W, y: p.y * H })))
      .sort((a, b) => a[1].x - b[1].x);
    if (!next.length) return;
    const m = 0.55; // smoothing so makeup + stickers don't jitter
    const pts = next.length === faces.length
      ? next.map((ps, i) => ps.map((p, j) => { const o = faces[i].pts[j]; return { x: o.x + (p.x - o.x) * m, y: o.y + (p.y - o.y) * m }; }))
      : next;
    faces = pts.map((p) => ({ pts: p, box: faceBox(p) }));
    lastSeen = now;
  }

  function visibleFaces(now) {
    if (landmarker) return now - lastSeen < 400 ? faces : [];
    if (!detectorFailed) return [];
    const W = live.width, H = live.height, s = Math.min(W, H) * 0.42;
    return [{ pts: null, box: { x: (W - s) / 2, y: H * 0.36, w: s, h: s, angle: 0 } }];
  }

  /* ------------------------------------------------------------------ */
  /* Makeup (applied to the raw frame, before the colour filter)         */
  /* ------------------------------------------------------------------ */
  const BLUSH_SHADES = [
    ['Baby pink', '#ffa3c1'], ['Peach', '#ffb08a'], ['Coral', '#ff8a80'], ['Rose', '#e8799e'], ['Berry', '#c94f7c'], ['Lilac', '#d4a5ec'],
  ];
  const LIP_SHADES = [
    ['Nude', '#c98b7f'], ['Baby pink', '#ff9ab8'], ['Rose', '#d9587e'], ['Coral', '#ff6f61'], ['Cherry', '#d0122f'], ['Berry', '#8e1f4a'], ['Plum', '#6b2d5c'],
  ];
  const makeup = { smooth: 0, blush: null, blushOp: 0.6, lips: null, lipOp: 0.6 };

  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
  };
  function polyPath(c, pts, idx, s = 1) {
    idx.forEach((i, k) => { const p = pts[i]; k ? c.lineTo(p.x * s, p.y * s) : c.moveTo(p.x * s, p.y * s); });
    c.closePath();
  }

  const smCv = document.createElement('canvas'), smCtx = smCv.getContext('2d');
  const mkCv = document.createElement('canvas'), mkCtx = mkCv.getContext('2d');

  /** Soft-focus skin: blurred copy of the face, masked to the face oval minus eyes/brows/lips. */
  function smoothSkin(c, pts, amt) {
    const W = c.canvas.width, H = c.canvas.height, s = 0.5;
    const sw = Math.round(W * s), sh = Math.round(H * s);
    if (smCv.width !== sw || smCv.height !== sh) { smCv.width = mkCv.width = sw; smCv.height = mkCv.height = sh; }
    const fw = dist(pts[234], pts[454]) * s;

    mkCtx.clearRect(0, 0, sw, sh);
    mkCtx.save();
    mkCtx.filter = `blur(${Math.max(2, fw * 0.05)}px)`;
    mkCtx.fillStyle = '#fff';
    mkCtx.beginPath(); polyPath(mkCtx, pts, OVAL, s); mkCtx.fill();
    mkCtx.globalCompositeOperation = 'destination-out';
    mkCtx.filter = `blur(${Math.max(1, fw * 0.015)}px)`;
    mkCtx.lineWidth = fw * 0.035;
    mkCtx.lineJoin = 'round';
    for (const ix of [EYE_R, EYE_L, BROW_R, BROW_L, LIPS_OUT]) { mkCtx.beginPath(); polyPath(mkCtx, pts, ix, s); mkCtx.fill(); mkCtx.stroke(); }
    mkCtx.restore();

    smCtx.clearRect(0, 0, sw, sh);
    smCtx.save();
    smCtx.filter = `blur(${Math.max(1.5, fw * 0.022)}px) brightness(1.04)`;
    smCtx.drawImage(c.canvas, 0, 0, sw, sh);
    smCtx.restore();
    smCtx.save();
    smCtx.globalCompositeOperation = 'destination-in';
    smCtx.drawImage(mkCv, 0, 0);
    smCtx.restore();

    c.save();
    c.globalAlpha = amt;
    c.drawImage(smCv, 0, 0, W, H);
    c.restore();
  }

  function drawBlushMakeup(c, f, color, op) {
    const fw = dist(f.pts[234], f.pts[454]);
    const r = fw * 0.2;
    for (const i of [50, 280]) {
      const p = f.pts[i];
      c.save();
      c.translate(p.x, p.y);
      c.rotate(f.box.angle);
      c.scale(1, 0.7);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, rgba(color, 0.6 * op));
      g.addColorStop(0.4, rgba(color, 0.42 * op));
      g.addColorStop(0.7, rgba(color, 0.15 * op));
      g.addColorStop(1, rgba(color, 0));
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }

  function drawLips(c, f, color, op) {
    const fw = dist(f.pts[234], f.pts[454]);
    c.save();
    c.filter = `blur(${Math.max(1, fw * 0.006)}px)`;
    c.beginPath();
    polyPath(c, f.pts, LIPS_OUT);
    polyPath(c, f.pts, LIPS_IN);
    c.fillStyle = color;
    c.globalCompositeOperation = 'color'; // tint while keeping the lips' natural shading
    c.globalAlpha = op * 0.8;
    c.fill('evenodd');
    c.globalCompositeOperation = 'source-over'; // a little real pigment on top
    c.globalAlpha = op * 0.28;
    c.fill('evenodd');
    c.restore();
  }

  function applyMakeup(c, f) {
    if (!f.pts) return;
    if (makeup.smooth > 0) smoothSkin(c, f.pts, makeup.smooth);
    if (makeup.blush && makeup.blushOp > 0) drawBlushMakeup(c, f, makeup.blush, makeup.blushOp);
    if (makeup.lips && makeup.lipOp > 0) drawLips(c, f, makeup.lips, makeup.lipOp);
  }

  /* ------------------------------------------------------------------ */
  /* Backgrounds (person segmentation + drawn scenes)                    */
  /* ------------------------------------------------------------------ */
  let segmenter = null, segLoading = null, segFailed = false, segReady = false, segVT = -1, segImg = null;
  const segMaskCv = document.createElement('canvas'), segMaskCtx = segMaskCv.getContext('2d');
  const personCv = document.createElement('canvas'), pctx = personCv.getContext('2d');

  function loadSegmenter() {
    return (segLoading ||= (async () => {
      try {
        const { vision, files } = await getVision();
        const opts = (delegate) => ({
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
            delegate,
          },
          runningMode: 'VIDEO',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
        try { segmenter = await vision.ImageSegmenter.createFromOptions(files, opts('GPU')); }
        catch { segmenter = await vision.ImageSegmenter.createFromOptions(files, opts('CPU')); }
      } catch (e) {
        console.warn('Background segmentation unavailable', e);
        segFailed = true;
      }
    })());
  }

  function segment(now) {
    if (!segmenter || state.bg.kind === 'none' || video.readyState < 2 || video.currentTime === segVT) return;
    segVT = video.currentTime;
    try {
      segmenter.segmentForVideo(video, now, (res) => {
        const masks = res.confidenceMasks;
        if (!masks || !masks.length) return;
        const m = masks[masks.length - 1]; // person confidence
        const data = m.getAsFloat32Array();
        if (segMaskCv.width !== m.width || segMaskCv.height !== m.height || !segImg) {
          segMaskCv.width = m.width; segMaskCv.height = m.height;
          segImg = segMaskCtx.createImageData(m.width, m.height);
        }
        const d = segImg.data;
        for (let i = 0, j = 3; i < data.length; i++, j += 4) d[j] = data[i] * 255;
        segMaskCtx.putImageData(segImg, 0, 0);
        segReady = true;
      });
    } catch (e) {
      if (!segment.warned) { console.warn('segmentation error', e); segment.warned = true; }
    }
  }

  // ---- scene painters (all drawn in code, scale to any size) ----
  function star4(c, x, y, r) {
    c.beginPath();
    c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r, y);
    c.quadraticCurveTo(x, y, x, y - r);
    c.closePath();
  }
  const lin = (c, x0, y0, x1, y1, stops) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  };
  const glow = (c, x, y, r, color) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  };

  function sceneCafe(c, W, H) {
    const u = H / 100;
    c.fillStyle = lin(c, 0, 0, 0, H, ['#f1e3d0', '#dcc4a6']); c.fillRect(0, 0, W, H);
    c.fillStyle = '#b98a62'; c.fillRect(0, H * 0.62, W, H * 0.38);
    c.fillStyle = 'rgba(0,0,0,.08)';
    for (let x = 0; x < W; x += 6 * u) c.fillRect(x, H * 0.62, u * 0.4, H * 0.38);
    c.fillStyle = lin(c, 0, H * 0.8, 0, H, ['#7a5035', '#573823']); c.fillRect(0, H * 0.8, W, H * 0.2);
    c.fillStyle = '#9d6d4b'; c.fillRect(0, H * 0.8, W, u * 1.6);
    [0.16, 0.5, 0.84].forEach((px) => {
      const x = W * px, y = u * 14;
      glow(c, x, y + u * 6, u * 30, 'rgba(255,212,140,.5)');
      c.strokeStyle = '#3a2a20'; c.lineWidth = u * 0.4;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, y); c.stroke();
      c.fillStyle = '#2e2a27'; c.beginPath(); c.arc(x, y + u * 5, u * 6, Math.PI, 0); c.fill();
      c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(x, y + u * 5, u * 2.2, 0, Math.PI); c.fill();
    });
    // neon sign + shelf
    c.save();
    c.font = `${u * 5.5}px "Pacifico", cursive`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#ff4f99'; c.shadowBlur = u * 2.5; c.fillStyle = '#ffd4e6';
    c.fillText('but first, coffee', W * 0.2, H * 0.31);
    c.restore();
    const sx = W * 0.04, sw = W * 0.32, sy = H * 0.5;
    c.fillStyle = '#8a5a3a'; c.fillRect(sx, sy, sw, u * 1.6);
    ['☕', '🫖', '🥐', '🍰'].forEach((e, i) => emoji(c, e, sx + sw * (0.13 + i * 0.25), sy - u * 4, u * 7));
    // chalkboard menu
    const bx = W * 0.66, by = H * 0.27, bw = W * 0.29, bh = H * 0.31;
    c.fillStyle = '#8a5a3a'; roundRect(c, bx - u, by - u, bw + 2 * u, bh + 2 * u, u); c.fill();
    c.fillStyle = '#2f3a33'; c.fillRect(bx, by, bw, bh);
    c.fillStyle = 'rgba(255,255,255,.9)'; c.textBaseline = 'middle';
    c.textAlign = 'center'; c.font = `600 ${u * 4}px "Fredoka", sans-serif`;
    c.fillText('MENU', bx + bw / 2, by + bh * 0.15);
    c.font = `${u * 2.7}px "Fredoka", sans-serif`;
    [['latte', '4.5'], ['matcha', '5.0'], ['mocha', '4.8'], ['croissant', '3.5']].forEach(([n, p], i) => {
      const y = by + bh * (0.36 + i * 0.16);
      c.textAlign = 'left'; c.fillText(n, bx + bw * 0.1, y);
      c.textAlign = 'right'; c.fillText(p, bx + bw * 0.9, y);
    });
    emoji(c, '🪴', W * 0.06, H * 0.73, u * 15);
    emoji(c, '🪴', W * 0.95, H * 0.73, u * 13);
  }

  function sceneElevator(c, W, H) {
    const u = H / 100;
    c.fillStyle = lin(c, 0, 0, W, 0, ['#9ea3a8', '#dcdfe2', '#b2b6bb', '#e4e6e8', '#a0a5aa']); c.fillRect(0, 0, W, H);
    const r = rng(3);
    for (let i = 0; i < W / 1.5; i++) {
      c.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.12})` : `rgba(0,0,0,${r() * 0.06})`;
      c.fillRect(r() * W, 0, Math.max(1, u * 0.15), H);
    }
    c.fillStyle = 'rgba(60,64,70,.35)';
    [0.33, 0.67].forEach((p) => c.fillRect(W * p - u * 0.3, H * 0.08, u * 0.6, H));
    // ceiling + light strip
    c.fillStyle = '#2b2d31'; c.fillRect(0, 0, W, H * 0.08);
    glow(c, W / 2, H * 0.06, u * 45, 'rgba(255,246,220,.55)');
    c.save(); c.shadowColor = '#fff6dc'; c.shadowBlur = u * 3; c.fillStyle = '#fffbea';
    roundRect(c, W * 0.2, u * 3, W * 0.6, u * 2, u); c.fill(); c.restore();
    // floor indicator
    c.fillStyle = '#121212'; roundRect(c, W / 2 - u * 8, u * 11, u * 16, u * 6.5, u); c.fill();
    c.save(); c.fillStyle = '#ff7a3d'; c.shadowColor = '#ff7a3d'; c.shadowBlur = u * 1.5;
    c.font = `600 ${u * 4.2}px "Fredoka", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('▲ 7', W / 2, u * 14.4); c.restore();
    // handrail
    const y = H * 0.64;
    c.fillStyle = 'rgba(0,0,0,.25)';
    [0.08, 0.5, 0.92].forEach((p) => c.fillRect(W * p - u * 0.6, y, u * 1.2, u * 4));
    c.fillStyle = lin(c, 0, y, 0, y + u * 2.4, ['#f4dfb0', '#c9a462', '#8f7038']);
    roundRect(c, W * 0.03, y, W * 0.94, u * 2.4, u * 1.2); c.fill();
    // floor
    c.fillStyle = lin(c, 0, H * 0.9, 0, H, ['#46484d', '#2c2d31']); c.fillRect(0, H * 0.9, W, H * 0.1);
    // button panel
    const px = W * 0.86, py = H * 0.27, pw = W * 0.09, ph = H * 0.33;
    c.fillStyle = lin(c, px, 0, px + pw, 0, ['#7d8288', '#b9bdc2', '#7d8288']);
    roundRect(c, px, py, pw, ph, u); c.fill();
    c.font = `600 ${u * 2}px "Fredoka", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let n = 1; n <= 10; n++) {
      const col = (n - 1) % 2, row = Math.floor((n - 1) / 2);
      const bx = px + pw * (col ? 0.7 : 0.3), by = py + ph * (0.88 - row * 0.19);
      if (n === 7) glow(c, bx, by, u * 4, 'rgba(255,170,60,.7)');
      c.fillStyle = '#e3e5e8'; c.strokeStyle = n === 7 ? '#ffae42' : '#5d6168'; c.lineWidth = u * (n === 7 ? 0.5 : 0.25);
      c.beginPath(); c.arc(bx, by, u * 1.9, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#444'; c.fillText(n, bx, by);
    }
  }

  const sceneStudio = (center, edge) => (c, W, H) => {
    const g = c.createRadialGradient(W / 2, H * 0.4, H * 0.05, W / 2, H * 0.45, Math.hypot(W, H) * 0.62);
    g.addColorStop(0, center); g.addColorStop(1, edge);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = lin(c, 0, H * 0.72, 0, H, ['rgba(255,255,255,0)', 'rgba(255,255,255,.18)']);
    c.fillRect(0, H * 0.72, W, H * 0.28);
  };

  function sceneFairy(c, W, H) {
    const u = H / 100, r = rng(21);
    c.fillStyle = lin(c, 0, 0, 0, H, ['#4b3652', '#261b2b']); c.fillRect(0, 0, W, H);
    const pastel = ['#ffd6e5', '#d4ebff', '#fff1b8', '#e5d4ff', '#d3f5e4'];
    [[0.09, 0.62], [0.23, 0.7], [0.78, 0.63], [0.92, 0.72], [0.15, 0.36], [0.86, 0.38]].forEach(([px, py], i) => {
      c.save(); c.translate(W * px, H * py); c.rotate((r() - 0.5) * 0.4);
      c.fillStyle = '#fbfaf7'; c.fillRect(-u * 6, -u * 7, u * 12, u * 14);
      c.fillStyle = pastel[i % pastel.length]; c.fillRect(-u * 5, -u * 6, u * 10, u * 9.5);
      c.restore();
    });
    [0.1, 0.27, 0.46].forEach((y0, k) => {
      const sag = u * (9 + k * 2);
      const Y = (t) => H * y0 + sag * 4 * t * (1 - t);
      c.strokeStyle = 'rgba(20,14,16,.8)'; c.lineWidth = u * 0.35;
      c.beginPath();
      for (let i = 0; i <= 40; i++) { const t = i / 40; i ? c.lineTo(t * W * 1.1 - W * 0.05, Y(t)) : c.moveTo(-W * 0.05, Y(0)); }
      c.stroke();
      for (let t = 0.03 + k * 0.02; t < 1; t += 0.065) {
        const x = t * W * 1.1 - W * 0.05, y = Y(t) + u * 1.2;
        glow(c, x, y, u * 4.5, 'rgba(255,214,130,.75)');
        c.fillStyle = '#fff6d5'; c.beginPath(); c.arc(x, y, u * 0.9, 0, Math.PI * 2); c.fill();
      }
    });
  }

  function sceneY2K(c, W, H) {
    const u = H / 100, r = rng(9);
    c.fillStyle = lin(c, 0, 0, W, H, ['#bde8ff', '#f3c9ff', '#fff4b8']); c.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) {
      const x = r() * W, y = r() * H, s = u * (3 + r() * 7);
      c.fillStyle = lin(c, x - s, y - s, x + s, y + s, ['#ffffff', '#c3cad9', '#ffffff', '#9aa3b8']);
      star4(c, x, y, s); c.fill();
      c.strokeStyle = 'rgba(110,120,150,.45)'; c.lineWidth = u * 0.2; c.stroke();
    }
    for (let i = 0; i < 4; i++) emoji(c, '🦋', r() * W, r() * H, u * (6 + r() * 4), (r() - 0.5) * 0.6);
  }

  function sceneKawaii(c, W, H) {
    const u = H / 100;
    c.fillStyle = lin(c, 0, 0, 0, H, ['#ffd9ec', '#ffc4de']); c.fillRect(0, 0, W, H);
    const step = u * 16;
    c.globalAlpha = 0.55;
    for (let y = 0, row = 0; y < H + step; y += step, row++)
      for (let x = row % 2 ? step / 2 : 0; x < W + step; x += step) c.drawImage(heartSprite, x - u * 4, y - u * 4, u * 8, u * 8);
    c.globalAlpha = 1;
    const r = rng(5);
    c.fillStyle = '#fff';
    for (let i = 0; i < 26; i++) { star4(c, r() * W, r() * H, u * (1 + r() * 2.2)); c.fill(); }
  }

  function sceneBeach(c, W, H) {
    const u = H / 100;
    c.fillStyle = lin(c, 0, 0, 0, H * 0.6, ['#ff9a8b', '#ffc3a0', '#ffe5b4']); c.fillRect(0, 0, W, H * 0.62);
    glow(c, W / 2, H * 0.56, u * 28, 'rgba(255,240,190,.8)');
    c.fillStyle = '#fff1c1'; c.beginPath(); c.arc(W / 2, H * 0.58, u * 11, Math.PI, 0); c.fill();
    c.fillStyle = lin(c, 0, H * 0.58, 0, H * 0.85, ['#7fb2e0', '#3d6e9e']); c.fillRect(0, H * 0.58, W, H * 0.27);
    const r = rng(4);
    c.fillStyle = 'rgba(255,235,190,.55)';
    for (let i = 0; i < 18; i++) { const y = H * (0.6 + r() * 0.22), w = u * (4 + r() * 14); c.fillRect(W / 2 - w / 2 + (r() - 0.5) * u * 10, y, w, u * 0.5); }
    c.fillStyle = lin(c, 0, H * 0.83, 0, H, ['#f6dfae', '#e9c98a']); c.fillRect(0, H * 0.83, W, H * 0.17);
    emoji(c, '🌴', W * 0.07, H * 0.6, u * 42);
    emoji(c, '🌴', W * 0.95, H * 0.64, u * 36);
  }

  function sceneChecker(c, W, H) {
    const s = H / 8;
    for (let y = 0; y < H; y += s)
      for (let x = 0; x < W; x += s) {
        c.fillStyle = (Math.round(x / s) + Math.round(y / s)) % 2 ? '#fff6fa' : '#ffcfe0';
        c.fillRect(x, y, s + 1, s + 1);
      }
  }

  function sceneSakura(c, W, H) {
    const u = H / 100, r = rng(8);
    c.fillStyle = lin(c, 0, 0, 0, H, ['#bfe3ff', '#ffe6f1']); c.fillRect(0, 0, W, H);
    const branch = (p0, p1, p2, p3) => {
      c.strokeStyle = '#5b3a2e'; c.lineWidth = u * 1.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(...p0); c.bezierCurveTo(...p1, ...p2, ...p3); c.stroke();
      for (let t = 0.15; t <= 1; t += 0.09) {
        const mt = 1 - t;
        const x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0];
        const y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1];
        emoji(c, '🌸', x + (r() - 0.5) * u * 4, y + (r() - 0.3) * u * 4, u * (5 + r() * 3), r() * 6);
      }
    };
    branch([-u, H * 0.05], [W * 0.15, H * 0.28], [W * 0.25, H * 0.05], [W * 0.42, H * 0.1]);
    branch([W + u, H * 0.12], [W * 0.85, H * 0.3], [W * 0.78, H * 0.08], [W * 0.62, H * 0.16]);
    c.fillStyle = 'rgba(255,170,200,.85)';
    for (let i = 0; i < 40; i++) {
      c.save(); c.translate(r() * W, r() * H); c.rotate(r() * 6);
      c.beginPath(); c.ellipse(0, 0, u * 1.2, u * 0.7, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
  }

  const solid = (color) => (c, W, H) => { c.fillStyle = color; c.fillRect(0, 0, W, H); };
  const gradient = (...stops) => (c, W, H) => { c.fillStyle = lin(c, 0, 0, W * 0.3, H, stops); c.fillRect(0, 0, W, H); };

  const BACKGROUNDS = [
    { id: 'none', name: 'None', kind: 'none', icon: '🚫', group: 'scene' },
    { id: 'blur', name: 'Blur', kind: 'blur', icon: '🌫️', group: 'scene' },
    { id: 'upload', name: 'Your photo', kind: 'upload', icon: '📁', group: 'scene' },
    { id: 'cafe', name: 'Café', kind: 'scene', draw: sceneCafe, group: 'scene' },
    { id: 'elevator', name: 'Elevator', kind: 'scene', draw: sceneElevator, group: 'scene' },
    { id: 'studio', name: 'Studio', kind: 'scene', draw: sceneStudio('#f6f3ef', '#aaa39b'), group: 'scene' },
    { id: 'studioblue', name: 'Studio blue', kind: 'scene', draw: sceneStudio('#eef4fb', '#8fa6c2'), group: 'scene' },
    { id: 'fairy', name: 'Fairy lights', kind: 'scene', draw: sceneFairy, group: 'scene' },
    { id: 'y2k', name: 'Y2K', kind: 'scene', draw: sceneY2K, group: 'scene' },
    { id: 'kawaii', name: 'Kawaii', kind: 'scene', draw: sceneKawaii, group: 'scene' },
    { id: 'beach', name: 'Sunset beach', kind: 'scene', draw: sceneBeach, group: 'scene' },
    { id: 'sakura', name: 'Sakura', kind: 'scene', draw: sceneSakura, group: 'scene' },
    { id: 'checker', name: 'Checker', kind: 'scene', draw: sceneChecker, group: 'scene' },
    { id: 'pink', name: 'Baby pink', kind: 'scene', draw: solid('#ffd6e5'), group: 'color' },
    { id: 'butter', name: 'Butter', kind: 'scene', draw: solid('#fff1b8'), group: 'color' },
    { id: 'lilac', name: 'Lilac', kind: 'scene', draw: solid('#e5d4ff'), group: 'color' },
    { id: 'mint', name: 'Mint', kind: 'scene', draw: solid('#d3f5e4'), group: 'color' },
    { id: 'sky', name: 'Sky', kind: 'scene', draw: solid('#d4ebff'), group: 'color' },
    { id: 'cream', name: 'Cream', kind: 'scene', draw: solid('#fbf4ea'), group: 'color' },
    { id: 'black', name: 'Black', kind: 'scene', draw: solid('#1b1b1e'), group: 'color' },
    { id: 'sunset', name: 'Sunset', kind: 'scene', draw: gradient('#ff9a8b', '#ffc3a0', '#ffe5b4'), group: 'color' },
    { id: 'candy', name: 'Cotton candy', kind: 'scene', draw: gradient('#a1c4fd', '#fbc2eb'), group: 'color' },
    { id: 'matcha', name: 'Matcha', kind: 'scene', draw: gradient('#e6f4d7', '#b5d99c'), group: 'color' },
  ];

  const bgCache = new Map();
  let uploadImg = null;
  function sceneCanvas(bg, W, H) {
    const key = `${bg.id}:${W}x${H}`;
    if (!bgCache.has(key)) {
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      bg.draw(cv.getContext('2d'), W, H);
      bgCache.set(key, cv);
    }
    return bgCache.get(key);
  }

  function drawBackground(c, w, h) {
    const bg = state.bg;
    if (bg.kind === 'blur') {
      c.save(); c.filter = `blur(${Math.round(w / 60)}px)`; mirrored(video, w, h)(c); c.restore();
    } else if (bg.kind === 'upload') {
      if (uploadImg) drawCover(c, uploadImg, 0, 0, w, h); else { c.fillStyle = '#ffd6e5'; c.fillRect(0, 0, w, h); }
    } else {
      c.drawImage(sceneCanvas(bg, w, h), 0, 0);
    }
  }

  /** Swap the background behind the person in ctx `c` (which holds the mirrored frame). */
  function applyBackground(c, w, h) {
    if (state.bg.kind === 'none' || !segReady) return;
    if (personCv.width !== w || personCv.height !== h) { personCv.width = w; personCv.height = h; }
    pctx.clearRect(0, 0, w, h);
    pctx.save();
    pctx.filter = `blur(${Math.max(1, Math.round(w / 300))}px)`; // soft edges
    pctx.translate(w, 0); pctx.scale(-1, 1);
    pctx.drawImage(segMaskCv, 0, 0, w, h);
    pctx.restore();
    pctx.save();
    pctx.globalCompositeOperation = 'source-in';
    pctx.drawImage(c.canvas, 0, 0);
    pctx.restore();
    drawBackground(c, w, h);
    c.drawImage(personCv, 0, 0);
  }

  /* ------------------------------------------------------------------ */
  /* Fisheye lens                                                        */
  /* ------------------------------------------------------------------ */
  const fe = { cv: document.createElement('canvas'), lut: null, w: 0, h: 0 };
  fe.ctx = fe.cv.getContext('2d', { willReadFrequently: true });

  function buildFisheye(w, h) {
    fe.w = fe.cv.width = w; fe.h = fe.cv.height = h;
    fe.out = fe.ctx.createImageData(w, h);
    fe.lut = new Int32Array(w * h);
    const cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const nx = (x - cx) / R, ny = (y - cy) / R, r = Math.hypot(nx, ny);
        const k = 0.42 + 0.58 * r * r; // bulge: magnify the centre, squeeze the edges
        const sx = Math.min(w - 1, Math.max(0, Math.round(cx + nx * k * R)));
        const sy = Math.min(h - 1, Math.max(0, Math.round(cy + ny * k * R)));
        fe.lut[y * w + x] = sy * w + sx;
      }
  }

  function applyFisheye(c, W, H) {
    const s = Math.min(1, 960 / W);
    const w = Math.round(W * s), h = Math.round(H * s);
    if (fe.w !== w || fe.h !== h) buildFisheye(w, h);
    fe.ctx.drawImage(c.canvas, 0, 0, w, h);
    const src = new Uint32Array(fe.ctx.getImageData(0, 0, w, h).data.buffer);
    const out = new Uint32Array(fe.out.data.buffer), lut = fe.lut;
    for (let i = 0; i < lut.length; i++) out[i] = src[lut[i]];
    fe.ctx.putImageData(fe.out, 0, 0);
    c.drawImage(fe.cv, 0, 0, W, H);
    // round dark lens edge
    const R = Math.hypot(W, H) / 2;
    const g = c.createRadialGradient(W / 2, H / 2, R * 0.72, W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,.75)'); g.addColorStop(1, '#000');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }

  /* ------------------------------------------------------------------ */
  /* Live rendering                                                      */
  /* ------------------------------------------------------------------ */
  const mirrored = (src, w, h) => (c) => { c.translate(w, 0); c.scale(-1, 1); c.drawImage(src, 0, 0, w, h); };

  // Raw mirrored frame + makeup goes here first, then the colour filter is applied on top.
  const base = document.createElement('canvas');
  const bctx = base.getContext('2d');

  function renderLive(now) {
    const w = live.width, h = live.height;
    if (base.width !== w || base.height !== h) { base.width = w; base.height = h; }
    bctx.save();
    mirrored(video, w, h)(bctx);
    bctx.restore();
    const vis = visibleFaces(now);
    for (const f of vis) applyMakeup(bctx, f);
    applyBackground(bctx, w, h);
    paint(lctx, w, h, state.filter, (c) => c.drawImage(base, 0, 0));
    const t = now / 1000;
    for (const { box: f } of vis) {
      lctx.save();
      lctx.translate(f.x + f.w / 2, f.y + f.h / 2);
      lctx.rotate(f.angle);
      state.sticker.draw(lctx, f.w, f.h, t);
      lctx.restore();
    }
    if (state.lens === 'fisheye') applyFisheye(lctx, w, h);
  }

  let frameNo = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!state.ready) return;
    detect(now);
    segment(now);
    renderLive(now);
    if (frameNo++ % 12 === 0) { updateFilterThumbs(); updateMakeupNote(); updateBgNote(); }
  }

  /* ------------------------------------------------------------------ */
  /* Camera                                                              */
  /* ------------------------------------------------------------------ */
  const camMsg = $('#camMsg'), camMsgText = $('#camMsgText'), retryCam = $('#retryCam');

  async function useStream(stream) {
    video.srcObject = stream;
    await video.play().catch(() => {});
    await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
    live.width = video.videoWidth;
    live.height = video.videoHeight;
    $('#viewfinder').style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
    document.documentElement.style.setProperty('--ar', (video.videoWidth / video.videoHeight).toFixed(4));
    camMsg.hidden = true;
    state.ready = true;
    $('#snap').disabled = false;
  }

  async function startCamera() {
    camMsg.hidden = false;
    retryCam.hidden = true;
    camMsgText.textContent = 'Waking up the camera…';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access here (try https or localhost).');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      await useStream(stream);
    } catch (e) {
      camMsgText.textContent = e.name === 'NotAllowedError'
        ? 'Camera is blocked 🥺 allow it in your browser, then try again.'
        : e.name === 'NotFoundError'
          ? 'No webcam found 📷 plug one in (or use a laptop or phone), then tap the button below.'
          : `Couldn't start the camera: ${e.message || e.name}`;
      retryCam.hidden = false;
    }
  }
  retryCam.addEventListener('click', startCamera);

  /* ------------------------------------------------------------------ */
  /* Capturing                                                           */
  /* ------------------------------------------------------------------ */
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function snapCanvas(src, maxW) {
    const s = maxW ? Math.min(1, maxW / src.width) : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(src.width * s);
    c.height = Math.round(src.height * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  let audio;
  function shutterSound() {
    try {
      audio = audio || new AudioContext();
      const len = audio.sampleRate * 0.12;
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = audio.createBufferSource();
      const g = audio.createGain();
      g.gain.value = 0.35;
      src.buffer = buf; src.connect(g).connect(audio.destination); src.start();
    } catch {}
  }

  const cd = $('#countdown'), flashEl = $('#flash'), shotDots = $('#shotDots');

  async function countdown(sec) {
    for (let i = sec; i > 0; i--) {
      cd.textContent = i;
      cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop');
      await wait(1000);
    }
    cd.textContent = '';
  }

  async function runSession() {
    if (state.busy || !state.ready) return;
    state.busy = true;
    $('#snap').disabled = true;
    const n = LAYOUTS[state.layout].count;
    state.shots = [];
    shotDots.innerHTML = n > 1 ? '<span></span>'.repeat(n) : '';
    for (let i = 0; i < n; i++) {
      await countdown(state.timer);
      await new Promise(requestAnimationFrame); // make sure the live canvas holds a fresh frame
      shutterSound();
      flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go');
      const shot = { photo: snapCanvas(live), burst: [snapCanvas(live, 560)] };
      for (let k = 0; k < 7; k++) { await wait(110); shot.burst.push(snapCanvas(live, 560)); }
      state.shots.push(shot);
      if (n > 1) shotDots.children[i].classList.add('done');
      if (i < n - 1) await wait(600);
    }
    state.shotLayout = state.layout;
    state.date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    await wait(300);
    shotDots.innerHTML = '';
    state.busy = false;
    $('#snap').disabled = false;
    openResult();
  }

  /* ------------------------------------------------------------------ */
  /* Result + exports                                                    */
  /* ------------------------------------------------------------------ */
  const modal = $('#result'), resultImg = $('#resultImg'), captionInput = $('#caption'), dlStatus = $('#dlStatus');
  let resultCanvas = null;

  function refreshResult() {
    resultCanvas = renderCard(state.shotLayout, state.frame, state.shots.map((s) => s.photo), captionInput.value, state.date);
    resultImg.src = resultCanvas.toDataURL('image/jpeg', 0.9);
  }

  function openResult() {
    dlStatus.textContent = '';
    buildFrameChips($('#resultFrameGrid'), state.shotLayout, true);
    refreshResult();
    modal.hidden = false;
  }

  captionInput.addEventListener('input', refreshResult);
  $('#retake').addEventListener('click', () => { modal.hidden = true; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const toBlob = (cv, type, q) => new Promise((r) => cv.toBlob(r, type, q));

  /** Minimal single-page A4 PDF with the JPEG centred. */
  function makePdf(jpg, w, h) {
    const PW = 595.28, PH = 841.89, M = 36;
    const s = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
    const dw = w * s, dh = h * s, dx = (PW - dw) / 2, dy = (PH - dh) / 2;
    const content = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /Im0 Do Q`;
    const enc = new TextEncoder();
    const parts = [], offs = [];
    let len = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    push('%PDF-1.4\n%âãÏÓ\n');
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
    obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
    obj(4, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      push(jpg);
      push('\nendstream');
    });
    obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    const xref = len;
    let x = 'xref\n0 6\n0000000000 65535 f \n';
    for (let n = 1; n <= 5; n++) x += `${String(offs[n]).padStart(10, '0')} 00000 n \n`;
    push(`${x}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  async function makeGif() {
    const { GIFEncoder, quantize, applyPalette } = await import('https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm');
    const caption = captionInput.value;
    // Every shot's mini burst, played forward then backward (boomerang)
    const seq = [];
    state.shots.forEach((s) => {
      const b = s.burst;
      seq.push(...b, ...b.slice(1, -1).reverse());
    });
    const scale = 0.55;
    const gif = GIFEncoder();
    let i = 0;
    for (const img of seq) {
      const card = renderCard('single', state.frame, [img], caption, state.date);
      const c = document.createElement('canvas');
      c.width = Math.round(card.width * scale);
      c.height = Math.round(card.height * scale);
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(card, 0, 0, c.width, c.height);
      const { data } = cx.getImageData(0, 0, c.width, c.height);
      const palette = quantize(data, 256);
      const index = applyPalette(data, palette);
      gif.writeFrame(index, c.width, c.height, { palette, delay: 110 });
      if (++i % 4 === 0) { dlStatus.textContent = `making GIF… ${Math.round((i / seq.length) * 100)}%`; await wait(0); }
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: 'image/gif' });
  }

  async function doDownload(kind) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const buttons = document.querySelectorAll('[data-dl]');
    buttons.forEach((b) => (b.disabled = true));
    try {
      if (kind === 'jpg') {
        download(await toBlob(resultCanvas, 'image/jpeg', 0.95), `photobooth-${stamp}.jpg`);
      } else if (kind === 'pdf') {
        const jpg = new Uint8Array(await (await toBlob(resultCanvas, 'image/jpeg', 0.95)).arrayBuffer());
        download(makePdf(jpg, resultCanvas.width, resultCanvas.height), `photobooth-${stamp}.pdf`);
      } else if (kind === 'gif') {
        dlStatus.textContent = 'making GIF…';
        download(await makeGif(), `photobooth-${stamp}.gif`);
      }
      dlStatus.textContent = `saved ${kind.toUpperCase()} 💾`;
    } catch (e) {
      console.error(e);
      dlStatus.textContent = `oops, couldn't make the ${kind.toUpperCase()} (${e.message})`;
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  document.querySelectorAll('[data-dl]').forEach((b) => b.addEventListener('click', () => doDownload(b.dataset.dl)));

  /* ------------------------------------------------------------------ */
  /* UI building                                                         */
  /* ------------------------------------------------------------------ */
  function chip(inner, name, active, onClick) {
    const b = document.createElement('button');
    b.className = 'chip' + (active ? ' active' : '');
    if (typeof inner === 'string') { const s = document.createElement('span'); s.className = 'emoji'; s.textContent = inner; b.append(s); }
    else b.append(inner);
    const n = document.createElement('span'); n.className = 'name'; n.textContent = name; b.append(n);
    b.addEventListener('click', () => {
      b.parentElement.querySelectorAll('.chip').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      onClick();
    });
    return b;
  }

  function seg(el, items, current, onPick) {
    el.innerHTML = '';
    items.forEach(([val, label]) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (val === current) b.classList.add('active');
      b.addEventListener('click', () => {
        if (state.busy) return;
        el.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        onPick(val);
      });
      el.append(b);
    });
  }

  // Filters (with live mini previews)
  const filterThumbs = [];
  FILTERS.forEach((f) => {
    const c = document.createElement('canvas');
    c.width = 120; c.height = 90;
    filterThumbs.push({ c, f });
    $('#filterGrid').append(chip(c, f.name, f === state.filter, () => (state.filter = f)));
  });
  function updateFilterThumbs() {
    if ($('#pane-filters').classList.contains('active') === false) return;
    for (const { c, f } of filterThumbs) {
      const x = c.getContext('2d');
      paint(x, c.width, c.height, f, (ctx) => drawCover(ctx, base, 0, 0, c.width, c.height));
    }
  }

  // Stickers
  STICKERS.forEach((s) => $('#stickerGrid').append(chip(s.icon, s.name, s === state.sticker, () => (state.sticker = s))));

  // Makeup controls
  function swatches(el, shades, key, opInput) {
    const all = [[ 'None', null ], ...shades];
    el.innerHTML = '';
    all.forEach(([name, hex]) => {
      const b = document.createElement('button');
      b.className = 'sw' + (hex ? '' : ' none') + (makeup[key] === hex ? ' active' : '');
      if (hex) b.style.background = hex;
      b.title = name;
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => {
        makeup[key] = hex;
        el.querySelectorAll('.sw').forEach((x) => x.classList.toggle('active', x === b));
        opInput.disabled = !hex;
      });
      el.append(b);
    });
    opInput.disabled = !makeup[key];
  }
  function slider(input, label, key) {
    const set = () => { makeup[key] = input.value / 100; label.textContent = `${input.value}%`; };
    input.addEventListener('input', set);
    set();
  }
  slider($('#smooth'), $('#smoothVal'), 'smooth');
  slider($('#blushOp'), $('#blushVal'), 'blushOp');
  slider($('#lipOp'), $('#lipVal'), 'lipOp');
  swatches($('#blushSw'), BLUSH_SHADES, 'blush', $('#blushOp'));
  swatches($('#lipSw'), LIP_SHADES, 'lips', $('#lipOp'));
  $('#mkReset').addEventListener('click', () => {
    makeup.blush = makeup.lips = null;
    $('#smooth').value = 0; $('#smooth').dispatchEvent(new Event('input'));
    swatches($('#blushSw'), BLUSH_SHADES, 'blush', $('#blushOp'));
    swatches($('#lipSw'), LIP_SHADES, 'lips', $('#lipOp'));
  });
  function updateMakeupNote() {
    const note = $('#mkNote');
    if (detectorFailed) note.textContent = 'Makeup needs face tracking, which couldn’t load (check your internet) 🥺';
    else if (!landmarker) note.textContent = 'Loading face tracking…';
    else if (performance.now() - lastSeen > 400) note.textContent = 'Look at the camera so I can find your face 💕';
    else note.textContent = '';
  }

  // Backgrounds + lens
  state.bg = BACKGROUNDS[0];
  const bgUpload = $('#bgUpload');
  function pickBg(bg) {
    state.bg = bg;
    if (bg.kind !== 'none') loadSegmenter();
  }
  BACKGROUNDS.forEach((bg) => {
    let inner = bg.icon;
    if (bg.draw) {
      const t = document.createElement('canvas');
      t.width = 160; t.height = 120;
      bg.draw(t.getContext('2d'), 160, 120);
      inner = t;
    }
    const grid = bg.group === 'color' ? $('#colorGrid') : $('#sceneGrid');
    grid.append(chip(inner, bg.name, bg === state.bg, () => {
      // one selection across both grids
      document.querySelectorAll('#sceneGrid .chip, #colorGrid .chip').forEach((x) => x.classList.remove('active'));
      if (bg.kind === 'upload' && !uploadImg) bgUpload.click();
      pickBg(bg);
    }));
  });
  // make the chip click handler's own "active" toggle apply after the clear above
  document.querySelectorAll('#sceneGrid .chip, #colorGrid .chip').forEach((b) => b.addEventListener('click', () => b.classList.add('active')));
  bgUpload.addEventListener('change', () => {
    const file = bgUpload.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => { uploadImg = img; };
    img.src = URL.createObjectURL(file);
    bgUpload.value = '';
  });
  $('#changeUpload').addEventListener('click', () => bgUpload.click());

  [['normal', 'Normal', '👁️'], ['fisheye', 'Fisheye', '🐟']].forEach(([id, name, icon]) =>
    $('#lensGrid').append(chip(icon, name, state.lens === id, () => (state.lens = id))));

  function updateBgNote() {
    const note = $('#bgNote');
    $('#changeUpload').hidden = state.bg.kind !== 'upload';
    if (state.bg.kind === 'none') note.textContent = '';
    else if (segFailed) note.textContent = 'Background magic couldn’t load (check your internet) 🥺';
    else if (!segReady) note.textContent = 'Loading background magic…';
    else note.textContent = 'Tip: stand in front of a plain wall for the cleanest cut-out ✨';
  }

  // Ring light (saved between visits)
  const RING_KEY = 'booth-ring';
  const RING_COLOURS = [['Natural white', '#fffaf0'], ['Warm', '#ffd9a8'], ['Cool', '#e3f0ff'], ['Pink', '#ffc2dc'], ['Lilac', '#e3ccff'], ['Peach', '#ffcbb0']];
  let ring = { on: true, color: '#fffaf0', bright: 100, thick: 34 };
  try { Object.assign(ring, JSON.parse(localStorage.getItem(RING_KEY) || '{}')); } catch {}
  const ringEl = $('#ring'), ringPop = $('#ringPop');

  function applyRing() {
    ringEl.classList.toggle('off', !ring.on);
    ringEl.style.setProperty('--rc', ring.color);
    ringEl.style.setProperty('--rb', ring.bright / 100);
    ringEl.style.setProperty('--rt', `${ring.thick}px`);
    $('#ringBtn').classList.toggle('on', ring.on);
    $('#ringOn').checked = ring.on;
    $('#ringBright').value = ring.bright; $('#ringBrightVal').textContent = `${ring.bright}%`;
    $('#ringThick').value = ring.thick; $('#ringThickVal').textContent = `${ring.thick}px`;
    $('#ringSw').querySelectorAll('.sw').forEach((s) => s.classList.toggle('active', s.dataset.color === ring.color || (s.classList.contains('custom') && !RING_COLOURS.some(([, c]) => c === ring.color))));
    try { localStorage.setItem(RING_KEY, JSON.stringify(ring)); } catch {}
  }

  RING_COLOURS.forEach(([name, hex]) => {
    const b = document.createElement('button');
    b.className = 'sw'; b.style.background = hex; b.title = name; b.setAttribute('aria-label', name); b.dataset.color = hex;
    b.addEventListener('click', () => { ring.color = hex; applyRing(); });
    $('#ringSw').append(b);
  });
  {
    const b = document.createElement('label');
    b.className = 'sw custom'; b.title = 'Pick any colour';
    const inp = document.createElement('input');
    inp.type = 'color'; inp.value = ring.color;
    inp.addEventListener('input', () => { ring.color = inp.value; applyRing(); });
    b.append(inp);
    $('#ringSw').append(b);
  }
  $('#ringOn').addEventListener('change', (e) => { ring.on = e.target.checked; applyRing(); });
  $('#ringBright').addEventListener('input', (e) => { ring.bright = +e.target.value; applyRing(); });
  $('#ringThick').addEventListener('input', (e) => { ring.thick = +e.target.value; applyRing(); });
  $('#ringBtn').addEventListener('click', (e) => { e.stopPropagation(); ringPop.hidden = !ringPop.hidden; });
  ringPop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { ringPop.hidden = true; });
  applyRing();

  // Dark / light mode (saved; defaults to the computer's setting)
  const THEME_KEY = 'booth-theme';
  function setTheme(dark) {
    document.body.classList.toggle('dark', dark);
    $('#themeBtn').textContent = dark ? '☀️' : '🌙';
    $('#themeBtn').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch {}
  }
  let savedTheme = null;
  try { savedTheme = localStorage.getItem(THEME_KEY); } catch {}
  setTheme(savedTheme ? savedTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  $('#themeBtn').addEventListener('click', () => setTheme(!document.body.classList.contains('dark')));

  // Page layout: side-by-side (default) or big-screen "theater" (camera on top, settings below)
  const VIEW_KEY = 'booth-view';
  function setView(theater) {
    document.body.classList.toggle('theater', theater);
    $('#viewBtn').textContent = theater ? '🧩' : '🎬';
    $('#viewBtn').title = theater ? 'Switch to side-by-side layout' : 'Switch to big-screen layout';
    try { localStorage.setItem(VIEW_KEY, theater ? 'theater' : 'side'); } catch {}
  }
  let savedView = null;
  try { savedView = localStorage.getItem(VIEW_KEY); } catch {}
  setView(savedView === 'theater');
  $('#viewBtn').addEventListener('click', () => setView(!document.body.classList.contains('theater')));

  // Frames (thumbnails depend on layout)
  const placeholder = (() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 400, 300);
    g.addColorStop(0, '#f1e3ea'); g.addColorStop(1, '#d9c7d1');
    x.fillStyle = g; x.fillRect(0, 0, 400, 300);
    emoji(x, '🙂', 200, 150, 120);
    return c;
  })();

  const frameGrids = [];
  function buildFrameChips(grid, layoutId, isResult) {
    grid.innerHTML = '';
    FRAMES.forEach((fr) => {
      const card = renderCard(layoutId, fr, [placeholder], 'photobooth ♡', 'date');
      const t = document.createElement('canvas');
      const s = 220 / Math.max(card.width, card.height);
      t.width = Math.round(card.width * s); t.height = Math.round(card.height * s);
      t.getContext('2d').drawImage(card, 0, 0, t.width, t.height);
      grid.append(chip(t, fr.name, fr === state.frame, () => {
        state.frame = fr;
        syncFrameChips();
        if (isResult) refreshResult();
      }));
    });
    if (!frameGrids.includes(grid)) frameGrids.push(grid);
  }
  function syncFrameChips() {
    frameGrids.forEach((g) => [...g.children].forEach((ch, i) => ch.classList.toggle('active', FRAMES[i] === state.frame)));
  }

  // Tabs
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${t.dataset.tab}`));
  }));

  seg($('#layoutSeg'), Object.entries(LAYOUTS).map(([k, v]) => [k, v.name]), state.layout, (v) => { state.layout = v; buildFrameChips($('#frameGrid'), v); });
  seg($('#timerSeg'), [[3, '3s'], [5, '5s'], [10, '10s']], state.timer, (v) => (state.timer = v));

  $('#snap').addEventListener('click', runSession);
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && modal.hidden && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); runSession(); }
    if (e.key === 'Escape') modal.hidden = true;
  });

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */
  (async () => {
    try { await Promise.race([Promise.all([document.fonts.load('40px Pacifico'), document.fonts.load('500 20px Fredoka')]), wait(2500)]); } catch {}
    buildFrameChips($('#frameGrid'), state.layout);
    requestAnimationFrame(loop);
    startCamera();
    loadDetector();
  })();

  // handy for debugging / testing without a webcam
  window.booth = { useStream, state, renderCard, makePdf, makeGif, FRAMES, LAYOUTS, STICKERS, makeup, applyMakeup, faceBox, BACKGROUNDS, applyFisheye, get faces() { return faces; }, get seg() { return { loaded: !!segmenter, segReady, segFailed, frames: frameNo }; } };
})();
