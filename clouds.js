// Transição "entrar e sair da nuvem" — câmera atravessa um banco de nuvens.
export function cloudTransition(canvas, { onPeak, onDone, duration = 3200 } = {}) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let W, H;
  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  canvas.classList.add('on');
  resize();
  addEventListener('resize', resize);

  // sprite de "puff" de nuvem (pré-renderizado)
  function makePuff(tint) {
    const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const x = s / 2 + (Math.random() - 0.5) * s * 0.38, y = s / 2 + (Math.random() - 0.5) * s * 0.26;
      const r = s * (0.18 + Math.random() * 0.2);
      const gr = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,255,255,0.95)`);
      gr.addColorStop(0.55, tint + '0.55)');
      gr.addColorStop(1, tint + '0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    return c;
  }
  const sprites = [makePuff('rgba(236,240,255,'), makePuff('rgba(214,222,246,'), makePuff('rgba(248,246,255,'), makePuff('rgba(200,210,240,')];

  const puffs = [];
  const N = 220;
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = Math.pow(Math.random(), 0.7) * 2.2;
    puffs.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.7, z: 0.3 + Math.random() * 7.5, s: 0.9 + Math.random() * 1.6, sp: sprites[i % 4], rot: Math.random() * 6.28 });
  }

  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  let start = null, peaked = false, raf;
  function frame(ts) {
    if (start === null) start = ts;
    const t = Math.min(1, (ts - start) / duration);
    const cam = ease(t) * 8.2;          // câmera avança pelas nuvens
    ctx.clearRect(0, 0, W, H);

    // céu: escurece no início, fica branco no pico, some no final
    const peak = 1 - Math.abs(t - 0.5) * 2;    // 0 → 1 → 0
    const skyA = t < 0.5 ? Math.min(1, t * 2.4) : Math.max(0, 1 - (t - 0.5) * 3.2);
    if (skyA > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, `rgba(235,240,255,${skyA * (0.4 + peak * 0.6)})`);
      g.addColorStop(1, `rgba(120,140,200,${skyA * 0.85})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }

    const f = Math.min(W, H) * 0.9;
    const list = puffs.map(p => ({ p, rz: p.z - cam })).filter(o => o.rz > 0.08).sort((a, b) => b.rz - a.rz);
    for (const { p, rz } of list) {
      const sx = W / 2 + (p.x / rz) * f, sy = H / 2 + (p.y / rz) * f;
      const size = (p.s / rz) * f * 0.9;
      if (sx + size < -50 || sx - size > W + 50 || sy + size < -50 || sy - size > H + 50) continue;
      let a = Math.min(1, (8 - rz) / 3);            // nasce longe
      a *= Math.min(1, rz / 0.6);                    // some ao passar pela câmera
      if (t > 0.5) a *= Math.max(0, 1 - (t - 0.55) * 2.4);
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot);
      ctx.drawImage(p.sp, -size, -size, size * 2, size * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // véu branco no centro da nuvem
    const veil = Math.max(0, 1 - Math.abs(t - 0.5) / 0.13);
    if (veil > 0) { ctx.fillStyle = `rgba(250,251,255,${veil})`; ctx.fillRect(0, 0, W, H); }

    if (!peaked && t >= 0.5) { peaked = true; onPeak && onPeak(); }
    if (t < 1) raf = requestAnimationFrame(frame);
    else { canvas.classList.remove('on'); removeEventListener('resize', resize); onDone && onDone(); }
  }
  raf = requestAnimationFrame(frame);
}
