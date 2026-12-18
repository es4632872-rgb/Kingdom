import { Chess } from './vendor/chess.js';
import { cloudTransition } from './clouds.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PIECE = (color, type) => `./pieces/${color}${type.toUpperCase()}.svg`;

/* =================================================================== UI helpers */
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}
function modal(title, body, actions = [{ label: 'Ok', primary: true }]) {
  return new Promise(res => {
    $('#modal-title').textContent = title;
    const b = $('#modal-body'); b.innerHTML = '';
    if (typeof body === 'string') b.innerHTML = body; else if (body) b.append(body);
    const a = $('#modal-actions'); a.innerHTML = '';
    actions.forEach(act => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (act.primary ? 'btn-gold' : 'btn-ghost');
      btn.textContent = act.label;
      btn.onclick = () => { if (act.validate && !act.validate()) return; close(); res(act.value ?? act.label); };
      a.append(btn);
    });
    const m = $('#modal'); m.hidden = false;
    const inp = b.querySelector('input'); if (inp) setTimeout(() => inp.focus(), 50);
    function close() { m.hidden = true; }
    modal.close = () => { close(); res(null); };
  });
}
function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

/* ---------- sons (WebAudio, sem arquivos) ---------- */
let actx;
function sound(kind) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    const map = { move: [420, 0.06, 'triangle'], capture: [240, 0.09, 'square'], check: [660, 0.12, 'sawtooth'], bad: [140, 0.18, 'sawtooth'], good: [880, 0.14, 'sine'], end: [520, 0.35, 'sine'] };
    const [f, d, type] = map[kind] || map.move;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.08, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + d + 0.02);
    if (kind === 'good') { const o2 = actx.createOscillator(), g2 = actx.createGain(); o2.frequency.value = 1320; g2.gain.setValueAtTime(0.06, actx.currentTime + 0.1); g2.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.3); o2.connect(g2).connect(actx.destination); o2.start(actx.currentTime + 0.1); o2.stop(actx.currentTime + 0.32); }
  } catch {}
}
function moveSound(m, ch) { sound(ch.inCheck() ? 'check' : m && m.captured ? 'capture' : 'move'); }

/* =================================================================== Tabuleiro */
class Board {
  constructor(el, { onMove } = {}) {
    this.el = el; this.onMove = onMove; this.orientation = 'w'; this.chess = new Chess();
    this.movable = null; this.lastMove = null; this.sel = null; this.marks = {};
    el.addEventListener('pointerdown', e => this.down(e));
    window.addEventListener('pointermove', e => this.moveDrag(e));
    window.addEventListener('pointerup', e => this.up(e));
    this.render();
  }
  set(o) { Object.assign(this, o); this.sel = null; this.render(); }
  sqAt(x, y) {
    const r = this.el.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return null;
    let f = Math.floor((x - r.left) / (r.width / 8)), rk = Math.floor((y - r.top) / (r.height / 8));
    if (this.orientation === 'w') return 'abcdefgh'[f] + (8 - rk);
    return 'abcdefgh'[7 - f] + (rk + 1);
  }
  canMove(sq) {
    const p = this.chess.get(sq);
    if (!p || !this.movable) return false;
    if (this.movable !== 'both' && p.color !== this.movable) return false;
    return p.color === this.chess.turn();
  }
  dests(sq) { return this.chess.moves({ square: sq, verbose: true }); }
  down(e) {
    if (e.button && e.button !== 0) return;
    const sq = this.sqAt(e.clientX, e.clientY); if (!sq) return;
    if (this.sel && this.sel !== sq && this.dests(this.sel).some(m => m.to === sq)) { this.tryMove(this.sel, sq); return; }
    if (this.canMove(sq)) {
      e.preventDefault();
      this.sel = sq; this.render();
      const p = this.chess.get(sq);
      const size = this.el.getBoundingClientRect().width / 8;
      const g = document.createElement('img'); g.src = PIECE(p.color, p.type); g.className = 'drag-ghost';
      g.style.width = g.style.height = size + 'px'; g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
      document.body.append(g);
      this.drag = { from: sq, ghost: g, moved: false, x: e.clientX, y: e.clientY };
      const img = this.el.querySelector(`[data-sq="${sq}"] .pc`); if (img) img.style.opacity = '0.25';
    } else { this.sel = null; this.render(); }
  }
  moveDrag(e) {
    if (!this.drag) return;
    this.drag.ghost.style.left = e.clientX + 'px'; this.drag.ghost.style.top = e.clientY + 'px';
    if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 6) this.drag.moved = true;
  }
  up(e) {
    if (!this.drag) return;
    const d = this.drag; this.drag = null; d.ghost.remove();
    const to = this.sqAt(e.clientX, e.clientY);
    if (to && to !== d.from && this.dests(d.from).some(m => m.to === to)) this.tryMove(d.from, to);
    else this.render();
  }
  tryMove(from, to) {
    const legal = this.dests(from).filter(m => m.to === to);
    this.sel = null;
    if (!legal.length) { this.render(); return; }
    if (legal.some(m => m.promotion)) { this.render(); this.askPromo(from, to, legal[0].color); return; }
    this.onMove && this.onMove(from, to);
  }
  askPromo(from, to, color) {
    const box = document.createElement('div'); box.className = 'promo';
    const file = 'abcdefgh'.indexOf(to[0]);
    const col = this.orientation === 'w' ? file : 7 - file;
    const top = (this.orientation === 'w') === (color === 'w');
    box.style.left = (col * 12.5) + '%'; box.style.width = '12.5%';
    box.style[top ? 'top' : 'bottom'] = '0';
    ['q', 'n', 'r', 'b'].forEach(t => {
      const b = document.createElement('button'); b.innerHTML = `<img src="${PIECE(color, t)}" alt="${t}">`;
      b.onclick = ev => { ev.stopPropagation(); box.remove(); this.onMove && this.onMove(from, to, t); };
      b.onpointerdown = ev => ev.stopPropagation();
      box.append(b);
    });
    this.el.append(box);
  }
  flash(sq, cls, ms = 700) { this.marks[sq] = cls; this.render(); setTimeout(() => { delete this.marks[sq]; this.render(); }, ms); }
  shake() { this.el.classList.remove('shake-b'); void this.el.offsetWidth; this.el.classList.add('shake-b'); }
  render() {
    const ch = this.chess, board = ch.board();
    const dests = this.sel ? this.dests(this.sel) : [];
    let checkSq = null;
    if (ch.inCheck()) { for (const row of board) for (const p of row) if (p && p.type === 'k' && p.color === ch.turn()) checkSq = p.square; }
    let html = '';
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8), f = i % 8;
      const rank = this.orientation === 'w' ? 8 - r : r + 1;
      const file = this.orientation === 'w' ? f : 7 - f;
      const sq = 'abcdefgh'[file] + rank;
      const light = (file + rank) % 2 === 0;
      const p = ch.get(sq);
      const cls = ['sq', light ? 'l' : 'd'];
      if (this.lastMove && (this.lastMove[0] === sq || this.lastMove[1] === sq)) cls.push('last');
      if (this.sel === sq) cls.push('sel');
      if (checkSq === sq) cls.push('check');
      if (this.marks[sq]) cls.push(this.marks[sq]);
      let inner = '';
      if (f === 0) inner += `<span class="coord r">${rank}</span>`;
      if (r === 7) inner += `<span class="coord f">${'abcdefgh'[file]}</span>`;
      if (p) inner += `<img class="pc" src="${PIECE(p.color, p.type)}" alt="" draggable="false">`;
      const dm = dests.find(m => m.to === sq);
      if (dm) inner += `<span class="dot${dm.captured ? ' cap' : ''}"></span>`;
      html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    this.el.innerHTML = html;
  }
}

/* =================================================================== Motor (worker) */
let worker = null, workerReq = 0, workerCbs = {}, mainEngine = null;
async function initEngine() {
  try {
    const [chessSrc, engSrc] = await Promise.all([fetch('./vendor/chess.js').then(r => r.text()), fetch('./engine-core.js').then(r => r.text())]);
    const plain = chessSrc.replace(/^export \{[^}]*\};?\s*$/m, '');
    try {
      const url = URL.createObjectURL(new Blob([plain + '\n' + engSrc], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = e => { const cb = workerCbs[e.data.id]; delete workerCbs[e.data.id]; cb && cb(e.data.move); };
      worker.onerror = () => { worker = null; };
    } catch { worker = null; }
    mainEngine = new Function('Chess', engSrc + '\nreturn makeEngine(Chess);')(Chess);
  } catch (err) { console.warn('engine init', err); }
}
function engineMove(fen, level) {
  return new Promise(res => {
    if (worker) {
      const id = ++workerReq; let done = false;
      workerCbs[id] = m => { done = true; res(m); };
      worker.postMessage({ id, fen, level });
      setTimeout(() => { if (!done) { delete workerCbs[id]; res(fallbackMove(fen, level)); } }, (level.time || 2000) + 6000);
    } else setTimeout(() => res(fallbackMove(fen, level)), 30);
  });
}
function fallbackMove(fen, level) {
  if (mainEngine) return mainEngine.search(fen, { ...level, time: Math.min(level.time || 800, 800), depth: Math.min(level.depth, 3) });
  const ms = new Chess(fen).moves({ verbose: true }); const m = ms[Math.floor(Math.random() * ms.length)]; return m && { from: m.from, to: m.to, promotion: m.promotion };
}

const BOTS = [
  { id: 'pedro', name: 'Pedro Peão', elo: 400, img: 'wP', desc: 'Joga por diversão, erra muito.', level: { depth: 1, random: 0.45, noise: 220 } },
  { id: 'bia', name: 'Bia Bispo', elo: 800, img: 'bB', desc: 'Conhece o básico, deixa peças às vezes.', level: { depth: 2, random: 0.15, noise: 120, qdepth: 1, time: 900 } },
  { id: 'caio', name: 'Cavaleiro Caio', elo: 1200, img: 'wN', desc: 'Táticas simples, ataca sem medo.', level: { depth: 2, noise: 40, qdepth: 3, time: 1200 } },
  { id: 'teresa', name: 'Torre Teresa', elo: 1600, img: 'bR', desc: 'Sólida e paciente.', level: { depth: 3, noise: 15, qdepth: 4, time: 2000 } },
  { id: 'arthur', name: 'Rei Arthur', elo: 2000, img: 'wK', desc: 'O soberano do reino. Calcula fundo.', level: { depth: 5, qdepth: 6, time: 3000 } },
];
const CUP_EXTRA = [
  { id: 'diana', name: 'Dama Diana', elo: 1400, img: 'bQ', level: { depth: 3, noise: 35, qdepth: 3, time: 1600 } },
  { id: 'merlin', name: 'Mago Merlin', elo: 1800, img: 'bK', level: { depth: 4, noise: 8, qdepth: 5, time: 2500 } },
];

/* =================================================================== Navegação */
let current = 'home';
function go(view) {
  if (view !== 'game' && game && (game.mode === 'online' || game.mode === 'cup') && !game.over) {
    toast(game.mode === 'cup' ? 'Termine sua partida da Copa (ou desista) antes de sair.' : 'Você está em uma partida online. Termine ou desista antes de sair.');
    view = 'game';
  }
  if (view !== 'game' && game && game.mode !== 'online' && !game.over && current === 'game' && view !== current) {
    stopGame();
  }
  current = view;
  $$('.view').forEach(v => (v.hidden = v.id !== 'view-' + view));
  $$('.nav button').forEach(b => b.classList.toggle('on', b.dataset.nav === view));
  window.scrollTo({ top: 0 });
  if (view === 'online') ensureName();
  if (view === 'puzzles') puzzleEnter();
  if (view === 'tournaments') renderCup();
}
document.addEventListener('click', e => {
  const n = e.target.closest('[data-nav]'); if (n) go(n.dataset.nav);
});
function seg(id, cb) {
  const el = $(id);
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', el).forEach(x => x.classList.toggle('on', x === b)); cb && cb(b.dataset.v);
  });
  return () => $('button.on', el)?.dataset.v;
}

/* =================================================================== Portão + nuvens */
const PASS = 'kingdom';
$('#gate-form').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#gate-pass').value.trim().toLowerCase();
  if (v !== PASS) {
    $('#gate-msg').textContent = 'Senha incorreta. Os portões continuam fechados.';
    $('#gate-form').classList.remove('shake'); void $('#gate-form').offsetWidth; $('#gate-form').classList.add('shake');
    $('#gate-pass').select();
    return;
  }
  $('#gate-msg').textContent = '';
  sound('good');
  $('#gate').classList.add('leaving');
  cloudTransition($('#clouds'), {
    onPeak: () => { $('#gate').hidden = true; const app = $('#app'); app.hidden = false; app.classList.add('reveal'); go('home'); },
    onDone: () => { $('#app').classList.remove('reveal'); },
  });
  connect();
  initEngine();
  loadPuzzles();
});

/* =================================================================== WebSocket */
let ws = null, wsOpen = false, myName = null, myId = null, lobby = { players: [], tournaments: [] }, retry = 0, myTournament = null, queued = null;
function apiBase() {
  const raw = window.__WS_BASE__ || '';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (raw.startsWith('__PORT_')) return local ? `http://${location.hostname}:8000` : null;
  return `${location.origin}${location.pathname.replace(/\/[^/]*$/, '')}/${raw.replace(/^\//, '')}`.replace(/\/$/, '');
}
let transport = 'sse', es = null, sseCid = null, sendChain = Promise.resolve(), wsTimer = null;
function onOpen() { wsOpen = true; retry = 0; setConn(true); if (myName) wsSend({ type: 'hello', name: myName }); }
function connect() {
  const base = apiBase();
  if (!base) { setConn(false, 'sem servidor'); return; }
  if (transport === 'sse') return connectSSE(base);
  let opened = false;
  try { ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws'); } catch { transport = 'sse'; return connectSSE(base); }
  clearTimeout(wsTimer);
  wsTimer = setTimeout(() => { if (!opened) { transport = 'sse'; try { ws.onclose = null; ws.close(); } catch {} ws = null; connectSSE(base); } }, 4500);
  ws.onopen = () => { opened = true; clearTimeout(wsTimer); onOpen(); };
  ws.onclose = () => {
    clearTimeout(wsTimer); wsOpen = false; setConn(false);
    if (!opened) { transport = 'sse'; return connectSSE(base); }
    setTimeout(connect, Math.min(8000, 800 * 2 ** retry++));
  };
  ws.onerror = () => {};
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onServer(m); };
}
function connectSSE(base) {
  if (es) try { es.close(); } catch {}
  sseCid = sseCid || (Math.random().toString(36).slice(2) + Date.now().toString(36));
  es = new EventSource(`${base}/api/events?cid=${sseCid}`);
  es.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.type === 'sse_ready') { onOpen(); return; } onServer(m); };
  es.onerror = () => { if (wsOpen) { wsOpen = false; setConn(false); } };
}
setInterval(() => wsOpen && transport === 'ws' && wsSend({ type: 'ping' }), 25000);
function wsSend(m) {
  if (!wsOpen) { toast('Sem conexão com o servidor. Tentando reconectar…'); return false; }
  if (transport === 'ws' && ws) { ws.send(JSON.stringify(m)); return true; }
  const base = apiBase();
  sendChain = sendChain.then(() => fetch(`${base}/api/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cid: sseCid, msg: m }), credentials: 'same-origin' })
    .then(r => { if (r.status === 409) { wsOpen = false; connectSSE(base); } })).catch(() => {});
  return true;
}
function setConn(ok, label) { $('#conn').classList.toggle('ok', ok); $('#conn-label').textContent = label || (ok ? (myName ? myName : 'online') : 'offline'); }

async function ensureName() {
  if (myName) return true;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<p class="muted small" style="margin-bottom:10px">Como você quer ser chamado no reino? Outros jogadores verão este nome.</p><input class="input" id="name-in" maxlength="20" placeholder="Seu nome">`;
  const inp = wrap.querySelector('input');
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') $('#modal-actions .btn-gold').click(); });
  const r = await modal('Seu nome de jogador', wrap, [{ label: 'Entrar', primary: true, value: 'ok', validate: () => inp.value.trim().length > 0 || (inp.focus(), false) }]);
  if (r !== 'ok') return false;
  myName = inp.value.trim().slice(0, 20);
  setConn(wsOpen);
  if (wsOpen) wsSend({ type: 'hello', name: myName });
  return true;
}

function onServer(m) {
  switch (m.type) {
    case 'welcome': myId = m.id; setConn(true, m.name); break;
    case 'lobby': lobby = m; renderLobby(); renderTList(); break;
    case 'queued': queued = m.tc; renderQueue(); break;
    case 'unqueued': queued = null; renderQueue(); break;
    case 'error': toast(m.msg); break;
    case 'info': toast(m.msg); break;
    case 'challenge_sent': toast(`Desafio enviado para ${m.to}.`); break;
    case 'challenge_in': incomingChallenge(m); break;
    case 'game': onlineGameUpdate(m); break;
    case 'tournament': myTournament = m.t; renderTDetail(); renderTList(); break;
    case 'tournament_left': if (myTournament && myTournament.id === m.id) { myTournament = null; renderTDetail(); } break;
  }
}

/* =================================================================== Lobby online */
const TCS = [['1+0', 'Bullet'], ['3+2', 'Blitz'], ['5+0', 'Blitz'], ['10+0', 'Rápida'], ['15+10', 'Rápida']];
$('#quick-grid').innerHTML = TCS.map(([tc, n]) => `<button class="tc" data-tc="${tc}"><b>${tc}</b><span>${n}</span></button>`).join('');
$('#quick-grid').addEventListener('click', async e => {
  const b = e.target.closest('.tc'); if (!b) return;
  if (!(await ensureName())) return;
  if (wsSend({ type: 'quick', tc: b.dataset.tc })) { queued = b.dataset.tc; renderQueue(); }
});
$('#cancel-queue').onclick = () => { wsSend({ type: 'cancel_quick' }); queued = null; renderQueue(); };
function renderQueue() {
  $('#queue-status').hidden = !queued;
  $$('#quick-grid .tc').forEach(b => b.classList.toggle('on', b.dataset.tc === queued));
  if (queued) $('#queue-text').textContent = `Procurando adversário (${queued})… Se alguém escolher o mesmo ritmo, a partida começa.`;
}
function renderLobby() {
  const ps = lobby.players || [];
  $('#online-count').textContent = ps.length;
  const ul = $('#player-list');
  if (!ps.length) { ul.innerHTML = '<li class="empty">Ninguém por aqui ainda.</li>'; return; }
  ul.innerHTML = ps.map(p => `<li><span class="nm">${esc(p.name)}</span>${p.id === myId ? '<span class="me">você</span>' : `<span class="st">${p.status} · ${p.rating}</span>${p.status === 'livre' ? `<button class="btn btn-ghost btn-sm" data-challenge="${esc(p.id)}" data-name="${esc(p.name)}">Desafiar</button>` : ''}`}</li>`).join('');
}
$('#player-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-challenge]'); if (!b) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="field"><span class="field-label">Ritmo</span><div class="seg" id="ch-tc">${TCS.map(([tc], i) => `<button data-v="${tc}" class="${i === 2 ? 'on' : ''}">${tc}</button>`).join('')}</div></div>
  <div class="field" style="margin-top:10px"><span class="field-label">Sua cor</span><div class="seg" id="ch-color"><button data-v="white">Brancas</button><button data-v="random" class="on">Aleatória</button><button data-v="black">Pretas</button></div></div>`;
  wrap.addEventListener('click', ev => { const x = ev.target.closest('.seg button'); if (!x) return; $$('button', x.parentElement).forEach(y => y.classList.toggle('on', y === x)); });
  const r = await modal(`Desafiar ${b.dataset.name}`, wrap, [{ label: 'Cancelar' }, { label: 'Enviar desafio', primary: true, value: 'go' }]);
  if (r === 'go') wsSend({ type: 'challenge', to: b.dataset.challenge, tc: $('#ch-tc button.on', wrap).dataset.v, color: $('#ch-color button.on', wrap).dataset.v });
});
async function incomingChallenge(m) {
  const colorTxt = { white: 'Ele(a) joga de brancas', black: 'Ele(a) joga de pretas', random: 'Cores aleatórias' }[m.color] || '';
  sound('check');
  const r = await modal('Desafio recebido', `<p><b>${esc(m.from)}</b> desafiou você para uma partida <b>${esc(m.tc)}</b>.</p><p class="muted small">${colorTxt}</p>`, [{ label: 'Recusar', value: 'no' }, { label: 'Aceitar', primary: true, value: 'yes' }]);
  wsSend({ type: 'challenge_reply', id: m.id, accept: r === 'yes' });
}

/* =================================================================== Partida (controlador) */
let game = null, clockTimer = null;
const gameBoard = new Board($('#game-board'), { onMove: (f, t, p) => userMove(f, t, p) });

function fmt(s) {
  if (s == null) return '';
  s = Math.max(0, s);
  if (s < 10) return `0:0${s.toFixed(1)}`.replace('0:0', '0:0');
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}
function fmtClock(s) { if (s == null) return ''; s = Math.max(0, s); if (s < 10) return '0:' + s.toFixed(1).padStart(4, '0'); return fmt(s); }

function material(ch) {
  const v = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }; let w = 0, b = 0;
  for (const row of ch.board()) for (const p of row) if (p) (p.color === 'w' ? (w += v[p.type]) : (b += v[p.type]));
  return w - b;
}

function startBotGame(bot, color, tc, cupMatch = null) {
  stopGame();
  const my = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  const base = tc && tc !== 'none' ? parseInt(tc) * 60 : null;
  game = {
    mode: cupMatch ? 'cup' : 'bot', bot, my, ch: new Chess(), orientation: my, over: false, cupMatch, tc,
    names: { [my]: myName || 'Você', [my === 'w' ? 'b' : 'w']: `${bot.name} (${bot.elo})` },
    clock: base ? { w: base, b: base } : null, lastTick: performance.now(), thinking: false,
  };
  $('#g-mode').textContent = cupMatch ? `Copa dos Bots · ${cupMatch.roundName}` : 'Contra bot';
  $('#g-undo').hidden = !!cupMatch; $('#g-draw').hidden = true; $('#g-chat').hidden = true; $('#g-drawoffer').hidden = true;
  $('#g-after').hidden = true; $('#g-resign').hidden = false;
  go('game'); renderGame();
  if (game.clock) startClock();
  if (game.my !== 'w') botTurn();
}
function stopGame() { clearInterval(clockTimer); clockTimer = null; if (game) game.over = true; }
function startClock() {
  clearInterval(clockTimer);
  game.lastTick = performance.now();
  clockTimer = setInterval(() => {
    if (!game || game.over || !game.clock) return;
    const now = performance.now(), dt = (now - game.lastTick) / 1000; game.lastTick = now;
    if (game.mode === 'online') { renderClocks(); return; }
    if (game.ch.history().length === 0 && game.ch.turn() === 'w' && game.my === 'w') { renderClocks(); return; }
    const side = game.ch.turn();
    game.clock[side] -= dt;
    if (game.clock[side] <= 0) { game.clock[side] = 0; finishLocal(side === 'w' ? '0-1' : '1-0', 'tempo esgotado'); }
    renderClocks();
  }, 100);
}
function renderClocks() {
  if (!game) return;
  const top = game.orientation === 'w' ? 'b' : 'w', bot = game.orientation;
  let c = null;
  if (game.mode === 'online' && game.srv) {
    const el = (performance.now() - game.srvAt) / 1000, ck = game.srv.clock;
    c = { w: ck.w, b: ck.b };
    if (ck.running && !game.over) c[ck.turn] = Math.max(0, c[ck.turn] - el);
  } else if (game.clock) c = game.clock;
  for (const [id, side] of [['#pbar-top', top], ['#pbar-bot', bot]]) {
    const el = $(id + ' .clock');
    if (!c) { el.textContent = ''; continue; }
    el.textContent = fmtClock(c[side]);
    el.classList.toggle('run', !game.over && game.ch.turn() === side);
    el.classList.toggle('low', c[side] < 20);
  }
}
function renderGame() {
  if (!game) return;
  const ch = game.ch;
  const hist = ch.history({ verbose: true });
  const last = hist[hist.length - 1];
  gameBoard.set({ chess: ch, orientation: game.orientation, movable: game.over || game.thinking ? null : game.my, lastMove: last ? [last.from, last.to] : null });
  const top = game.orientation === 'w' ? 'b' : 'w', bot = game.orientation;
  const mat = material(ch);
  $('#pbar-top .pname').textContent = (top === 'w' ? '♔ ' : '♚ ') + game.names[top];
  $('#pbar-bot .pname').textContent = (bot === 'w' ? '♔ ' : '♚ ') + game.names[bot];
  const adv = s => { const d = s === 'w' ? mat : -mat; return d > 0 ? `+${d}` : ''; };
  $('#pbar-top .pmat').textContent = adv(top); $('#pbar-bot .pmat').textContent = adv(bot);
  // lances
  const san = hist.map(h => h.san);
  let html = '';
  for (let i = 0; i < san.length; i += 2) html += `<li class="n">${i / 2 + 1}.</li><li class="mv${i === san.length - 1 ? ' cur' : ''}">${san[i]}</li><li class="mv${i + 1 === san.length - 1 ? ' cur' : ''}">${san[i + 1] || ''}</li>`;
  const ml = $('#g-moves'); ml.innerHTML = html || '<li class="n" style="grid-column:1/-1">Nenhum lance ainda.</li>'; ml.scrollTop = ml.scrollHeight;
  // status
  let st;
  if (game.over) st = game.resultText || 'Fim de jogo';
  else if (game.thinking) st = `${game.bot.name} está pensando…`;
  else if (ch.turn() === game.my) st = ch.inCheck() ? 'Xeque! Sua vez' : 'Sua vez';
  else st = game.mode === 'online' ? 'Vez do adversário' : 'Vez do bot';
  $('#g-status').textContent = st;
  $('#g-resign').disabled = game.over; $('#g-draw').disabled = game.over;
  $('#g-undo').disabled = game.over || game.thinking || hist.length < 1;
  $('#g-after').hidden = !game.over;
  $('#g-again').textContent = game.mode === 'cup' ? 'Voltar à Copa' : game.mode === 'online' ? (game.tournament ? 'Ver torneio' : 'Nova partida online') : 'Jogar de novo';
  $('#g-back').hidden = game.mode === 'cup';
  renderClocks();
}
function checkLocalEnd() {
  const ch = game.ch;
  if (ch.isCheckmate()) return finishLocal(ch.turn() === 'w' ? '0-1' : '1-0', 'xeque-mate'), true;
  if (ch.isStalemate()) return finishLocal('1/2-1/2', 'afogamento'), true;
  if (ch.isInsufficientMaterial()) return finishLocal('1/2-1/2', 'material insuficiente'), true;
  if (ch.isThreefoldRepetition()) return finishLocal('1/2-1/2', 'repetição tripla'), true;
  if (ch.isDraw()) return finishLocal('1/2-1/2', 'regra dos 50 lances'), true;
  return false;
}
function resultFor(result, my) {
  if (result === '1/2-1/2') return 'draw';
  if (result === '*') return 'abort';
  return (result === '1-0') === (my === 'w') ? 'win' : 'loss';
}
function finishLocal(result, reason) {
  if (game.over) return;
  game.over = true; game.thinking = false; clearInterval(clockTimer);
  const r = resultFor(result, game.my);
  game.resultText = { win: 'Vitória!', loss: 'Derrota', draw: 'Empate' }[r] + ` · ${reason}`;
  sound('end'); renderGame();
  if (game.mode === 'cup') cupGameFinished(result);
  setTimeout(() => modal({ win: 'Você venceu!', loss: 'Você perdeu', draw: 'Empate' }[r], `<p class="muted">${esc(reason[0].toUpperCase() + reason.slice(1))}.</p>`, [{ label: 'Ver tabuleiro' }, { label: game.mode === 'cup' ? 'Voltar à Copa' : 'Jogar de novo', primary: true, value: 'again' }]).then(v => { if (v === 'again') $('#g-again').click(); }), 500);
}
function userMove(from, to, promotion) {
  if (!game || game.over) return;
  if (game.mode === 'online') {
    let m; try { m = game.ch.move({ from, to, promotion }); } catch { renderGame(); return; }
    moveSound(m, game.ch);
    const uci = from + to + (promotion || '');
    wsSend({ type: 'move', game: game.id, uci });
    renderGame();
    return;
  }
  let m; try { m = game.ch.move({ from, to, promotion }); } catch { renderGame(); return; }
  moveSound(m, game.ch);
  if (game.clock && game.ch.history().length === 1) game.lastTick = performance.now();
  renderGame();
  if (!checkLocalEnd()) botTurn();
}
async function botTurn() {
  if (!game || game.over) return;
  const g = game;
  g.thinking = true; renderGame();
  const t0 = performance.now();
  const mv = await engineMove(g.ch.fen(), g.bot.level);
  const wait = Math.max(0, 450 - (performance.now() - t0));
  await new Promise(r => setTimeout(r, wait));
  if (game !== g || g.over) return;
  g.thinking = false;
  if (!mv) { renderGame(); return; }
  let m; try { m = g.ch.move(mv); } catch { m = null; }
  if (!m) { const ms = g.ch.moves({ verbose: true }); m = g.ch.move(ms[0]); }
  moveSound(m, g.ch);
  renderGame(); checkLocalEnd();
}
$('#g-flip').onclick = () => { if (!game) return; game.orientation = game.orientation === 'w' ? 'b' : 'w'; renderGame(); };
$('#g-undo').onclick = () => {
  if (!game || game.mode !== 'bot' || game.over || game.thinking) return;
  game.ch.undo(); if (game.ch.turn() !== game.my) game.ch.undo();
  renderGame();
};
$('#g-resign').onclick = async () => {
  if (!game || game.over) return;
  const r = await modal('Desistir da partida?', '<p class="muted">A partida será contada como derrota.</p>', [{ label: 'Continuar jogando' }, { label: 'Desistir', primary: true, value: 'y' }]);
  if (r !== 'y') return;
  if (game.mode === 'online') wsSend({ type: 'resign', game: game.id });
  else finishLocal(game.my === 'w' ? '0-1' : '1-0', 'desistência');
};
$('#g-draw').onclick = () => { if (game && game.mode === 'online' && !game.over) { wsSend({ type: 'draw_offer', game: game.id }); toast('Empate oferecido.'); } };
$('#g-draw-accept').onclick = () => wsSend({ type: 'draw_offer', game: game.id });
$('#g-draw-decline').onclick = () => wsSend({ type: 'draw_decline', game: game.id });
$('#g-again').onclick = () => {
  if (!game) return;
  if (game.mode === 'cup') { go('tournaments'); showTTab('cup'); return; }
  if (game.mode === 'online') { const tid = game.tournament; wsSend({ type: 'leave_game' }); game = null; go(tid ? 'tournaments' : 'online'); if (tid) showTTab('people'); return; }
  startBotGame(game.bot, game.my, game.tc);
};
$('#g-back').onclick = () => { if (!game) return; const mode = game.mode; if (mode === 'online') { wsSend({ type: 'leave_game' }); game = null; go('online'); } else { game = null; go('bots'); } };
$('#g-chat-form').addEventListener('submit', e => {
  e.preventDefault(); const v = $('#g-chat-input').value.trim(); if (!v || !game) return;
  wsSend({ type: 'chat', game: game.id, text: v }); $('#g-chat-input').value = '';
});

/* ---------- partida online ---------- */
function onlineGameUpdate(s) {
  const amWhite = s.white.id === myId, amBlack = s.black.id === myId;
  if (!amWhite && !amBlack) return;
  const my = amWhite ? 'w' : 'b';
  const isNew = !game || game.mode !== 'online' || game.id !== s.id;
  if (isNew) {
    if (s.result) return; // partida antiga já terminada
    stopGame();
    queued = null; renderQueue();
    game = { mode: 'online', id: s.id, my, orientation: my, ch: new Chess(), over: false, names: {}, tournament: s.tournament };
    $('#g-mode').textContent = s.tournament ? `Torneio · ${s.tc}` : `Online · ${s.tc}`;
    $('#g-undo').hidden = true; $('#g-draw').hidden = false; $('#g-chat').hidden = false; $('#g-resign').hidden = false;
    if (!$('#modal').hidden && modal.close) modal.close();
    go('game');
    sound('good');
    toast(`Partida começou! Você joga de ${my === 'w' ? 'brancas' : 'pretas'}.`);
  }
  const prevLen = game.ch.history().length;
  const ch = new Chess();
  for (const u of s.moves) { try { ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch {} }
  const opMoved = s.moves.length > prevLen && ch.turn() === my;
  game.ch = ch;
  game.names = { w: `${s.white.name}`, b: `${s.black.name}` };
  game.srv = s; game.srvAt = performance.now(); game.clock = s.clock;
  if (opMoved) { const h = ch.history({ verbose: true }); moveSound(h[h.length - 1], ch); }
  $('#g-drawoffer').hidden = !(s.drawOffer && s.drawOffer !== myId && !s.result);
  $('#g-chat-log').innerHTML = (s.chat || []).map(c => `<li><b>${esc(c.name)}:</b> ${esc(c.text)}</li>`).join('') || '<li class="muted">Diga olá ao seu adversário.</li>';
  $('#g-chat-log').scrollTop = 1e6;
  if (s.result && !game.over) {
    game.over = true;
    const r = resultFor(s.result, my);
    game.resultText = r === 'abort' ? 'Partida abortada' : `${{ win: 'Vitória!', loss: 'Derrota', draw: 'Empate' }[r]} · ${s.reason}`;
    sound('end');
    setTimeout(() => modal(r === 'abort' ? 'Partida abortada' : { win: 'Você venceu!', loss: 'Você perdeu', draw: 'Empate' }[r], `<p class="muted">${esc(s.reason)}.</p>`), 400);
  }
  if (!clockTimer) startClock();
  renderGame();
}

/* =================================================================== Bots */
let chosenBot = BOTS[2];
$('#bot-grid').innerHTML = BOTS.map(b => `<button class="bot${b === chosenBot ? ' on' : ''}" data-bot="${b.id}"><img src="./pieces/${b.img}.svg" alt=""><b>${b.name}</b><small>${b.desc}</small><span class="elo">≈ ${b.elo}</span></button>`).join('');
$('#bot-chosen').textContent = chosenBot.name;
$('#bot-grid').addEventListener('click', e => {
  const b = e.target.closest('.bot'); if (!b) return;
  chosenBot = BOTS.find(x => x.id === b.dataset.bot);
  $$('#bot-grid .bot').forEach(x => x.classList.toggle('on', x === b));
  $('#bot-chosen').textContent = chosenBot.name;
});
const botColor = seg('#bot-color'), botTc = seg('#bot-tc');
$('#bot-start').onclick = () => startBotGame(chosenBot, botColor(), botTc());

/* =================================================================== Torneios */
function showTTab(t) {
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.ttab === t));
  $('#ttab-people').hidden = t !== 'people'; $('#ttab-cup').hidden = t !== 'cup';
  if (t === 'cup') renderCup();
}
$$('.tab').forEach(b => (b.onclick = () => showTTab(b.dataset.ttab)));
const tSize = seg('#t-size'), tTc = seg('#t-tc');
$('#t-create').onclick = async () => {
  if (!(await ensureName())) return;
  if (myTournament && myTournament.status !== 'finished') { toast('Você já está em um torneio.'); return; }
  wsSend({ type: 't_create', name: $('#t-name').value, size: +tSize(), tc: tTc() });
  $('#t-name').value = '';
};
function renderTList() {
  const ul = $('#t-list'); const ts = (lobby.tournaments || []).slice().reverse();
  if (!ts.length) { ul.innerHTML = '<li class="empty">Nenhum torneio ainda. Crie o primeiro.</li>'; return; }
  ul.innerHTML = ts.map(t => {
    const inIt = t.players.some(p => p.id === myId);
    const st = { open: `${t.players.length}/${t.size} inscritos`, running: 'em andamento', finished: `campeão: ${esc(t.winnerName || '?')}` }[t.status];
    let btn = '';
    if (t.status === 'open' && !inIt) btn = `<button class="btn btn-gold btn-sm" data-tjoin="${t.id}">Entrar</button>`;
    else btn = `<button class="btn btn-ghost btn-sm" data-tview="${t.id}">Ver</button>`;
    return `<li><span class="nm">${esc(t.name)}<br><small class="muted">${t.tc} · ${st}</small></span>${btn}</li>`;
  }).join('');
}
$('#t-list').addEventListener('click', async e => {
  const j = e.target.closest('[data-tjoin]'), v = e.target.closest('[data-tview]');
  if (j) { if (!(await ensureName())) return; if (myTournament && myTournament.status !== 'finished' && myTournament.id !== j.dataset.tjoin) { toast('Saia do seu torneio atual antes.'); return; } wsSend({ type: 't_join', id: j.dataset.tjoin }); }
  if (v) { const t = (lobby.tournaments || []).find(x => x.id === v.dataset.tview); if (t) { myTournament = t; renderTDetail(); } }
});
function bracketHTML(rounds, meId, total) {
  if (!rounds.length) return '';
  return `<div class="bracket">${rounds.map(r => `<div class="round"><h4>${esc(r.name)}</h4>${r.matches.map(m => {
    const mine = m.a === meId || m.b === meId;
    const sa = m.winner ? (m.winner === m.a ? 'win' : 'lose') : '', sb = m.winner ? (m.winner === m.b ? 'win' : 'lose') : '';
    return `<div class="match${mine ? ' mine' : ''}"><div class="side ${m.a ? sa : ''}"><span>${esc(m.aName)}</span></div><div class="side ${m.b ? sb : ''}"><span>${esc(m.bName)}</span></div>${m.result ? `<div class="res">${esc(m.result)}</div>` : m.game || m.pending ? '<div class="res">jogando…</div>' : ''}</div>`;
  }).join('')}</div>`).join('')}</div>`;
}
function renderTDetail() {
  const box = $('#t-detail'); const t = myTournament;
  if (!t) { box.hidden = true; return; }
  box.hidden = false;
  const inIt = t.players.some(p => p.id === myId);
  const isCreator = t.creator === myId;
  let actions = '';
  if (t.status === 'open') {
    if (!inIt) actions += `<button class="btn btn-gold" data-tjoin2="${t.id}">Entrar no torneio</button>`;
    if (inIt) actions += `<button class="btn btn-ghost" id="t-leave">Sair</button>`;
    if (isCreator) actions += `<button class="btn btn-gold" id="t-start" ${t.players.length < 2 ? 'disabled' : ''}>Iniciar agora</button>`;
  }
  box.innerHTML = `<div class="panel-row"><div><p class="eyebrow">${{ open: 'Inscrições abertas', running: 'Em andamento', finished: 'Encerrado' }[t.status]}</p><h3 class="panel-title">${esc(t.name)}</h3><p class="muted small">${t.tc} · ${t.players.length}/${t.size} jogadores · criado por ${esc(t.creatorName)}</p></div><div class="btn-row">${actions}</div></div>
  ${t.status === 'finished' ? `<div class="champion"><img src="./pieces/wK.svg" alt=""><div><p class="eyebrow">Campeão</p><b>${esc(t.winnerName)}</b></div></div>` : ''}
  ${t.status === 'open' ? `<ul class="player-list">${t.players.map(p => `<li><span class="nm">${esc(p.name)}</span>${p.id === myId ? '<span class="me">você</span>' : ''}</li>`).join('')}</ul><p class="muted small">Aguardando jogadores… O torneio começa quando lotar ou quando o criador iniciar.</p>` : bracketHTML(t.rounds, myId)}`;
  $('#t-leave', box) && ($('#t-leave', box).onclick = () => wsSend({ type: 't_leave', id: t.id }));
  $('#t-start', box) && ($('#t-start', box).onclick = () => wsSend({ type: 't_start', id: t.id }));
  const j = box.querySelector('[data-tjoin2]'); if (j) j.onclick = async () => { if (await ensureName()) wsSend({ type: 't_join', id: t.id }); };
}

/* ---------- Copa dos Bots (local) ---------- */
let cup = null;
function newCup() {
  const bots = [...BOTS, ...CUP_EXTRA].filter(b => b.id !== 'arthur' || true).slice(0, 7);
  const players = [{ id: 'me', name: myName || 'Você', elo: null }, ...bots.map(b => ({ id: b.id, name: b.name, elo: b.elo, bot: b }))];
  for (let i = players.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [players[i], players[j]] = [players[j], players[i]]; }
  cup = { players, rounds: [], status: 'running' };
  cupMakeRound(players);
}
const byId = id => cup.players.find(p => p.id === id);
function cupMakeRound(ps) {
  const names = { 4: 'Quartas de final', 2: 'Semifinal', 1: 'Final' };
  const matches = [];
  for (let i = 0; i < ps.length; i += 2) matches.push({ a: ps[i].id, b: ps[i + 1].id, aName: ps[i].name + (ps[i].elo ? ` (${ps[i].elo})` : ''), bName: ps[i + 1].name + (ps[i + 1].elo ? ` (${ps[i + 1].elo})` : ''), winner: null, result: null });
  cup.rounds.push({ name: names[matches.length], matches });
}
function simulate(m) {
  const A = byId(m.a), B = byId(m.b);
  const pa = 1 / (1 + 10 ** ((B.elo - A.elo) / 400));
  const r = Math.random();
  const draw = 0.12;
  if (r < pa * (1 - draw)) { m.winner = m.a; m.result = '1-0'; }
  else if (r < (1 - draw)) { m.winner = m.b; m.result = '0-1'; }
  else { m.winner = Math.random() < 0.5 ? m.a : m.b; m.result = '½-½ (pretas avançam)'; }
}
function cupAdvance() {
  const r = cup.rounds[cup.rounds.length - 1];
  r.matches.forEach(m => { if (!m.winner && m.a !== 'me' && m.b !== 'me') simulate(m); });
  if (r.matches.some(m => !m.winner)) return;
  const winners = r.matches.map(m => byId(m.winner));
  if (winners.length === 1) { cup.status = 'finished'; cup.champion = winners[0]; return; }
  cupMakeRound(winners);
  // se o usuário foi eliminado, simula tudo
  if (!winners.some(w => w.id === 'me')) cupAdvance();
}
function cupMyMatch() { if (!cup || cup.status !== 'running') return null; const r = cup.rounds[cup.rounds.length - 1]; return r.matches.find(m => !m.winner && (m.a === 'me' || m.b === 'me')); }
function cupGameFinished(result) {
  const m = cup && cup.current; if (!m) return;
  const meWhite = m.myColor === 'w';
  const r = resultFor(result, meWhite ? 'w' : 'b');
  const opp = m.a === 'me' ? m.b : m.a;
  if (r === 'win') m.winner = 'me'; else if (r === 'loss') m.winner = opp; else m.winner = meWhite ? opp : 'me';
  m.result = r === 'draw' ? '½-½ (pretas avançam)' : (r === 'win') === meWhite ? '1-0' : '0-1';
  if (r === 'draw') m.result = '½-½ (pretas avançam)'; else m.result = r === 'win' ? 'você venceu' : 'você perdeu';
  m.pending = false; cup.current = null;
  cupAdvance();
}
function renderCup() {
  const box = $('#cup-panel');
  if (!cup) {
    box.innerHTML = `<p class="eyebrow">Torneio offline</p><h3 class="panel-title">Copa dos Bots</h3><p class="muted">Você e mais 7 bots em uma eliminatória de 3 rodadas: quartas, semifinal e final. As outras partidas são simuladas conforme a força de cada bot.</p><div class="btn-row"><button class="btn btn-gold" id="cup-new">Começar a Copa</button></div>`;
    $('#cup-new').onclick = () => { newCup(); renderCup(); };
    return;
  }
  const mm = cupMyMatch();
  const opp = mm ? byId(mm.a === 'me' ? mm.b : mm.a) : null;
  const eliminated = cup.status === 'running' && !mm && !cup.current;
  let head = '';
  if (cup.status === 'finished') {
    const me = cup.champion.id === 'me';
    head = `<div class="champion"><img src="./pieces/${me ? 'wK' : cup.champion.bot.img}.svg" alt=""><div><p class="eyebrow">${me ? 'Você é o campeão do reino' : 'Campeão'}</p><b>${esc(cup.champion.name)}</b></div></div>`;
  } else if (mm) head = `<div class="panel-row"><div><p class="eyebrow">${esc(cup.rounds[cup.rounds.length - 1].name)}</p><h3 class="panel-title">Sua partida: contra ${esc(opp.name)} (${opp.elo})</h3><p class="muted small">Você joga de ${mm.a === 'me' ? 'brancas' : 'pretas'}. Empate favorece as pretas.</p></div><button class="btn btn-gold" id="cup-play">Jogar partida</button></div>`;
  box.innerHTML = `<div class="panel-row"><div><p class="eyebrow">Torneio offline</p><h3 class="panel-title">Copa dos Bots</h3></div><button class="btn btn-ghost btn-sm" id="cup-reset">Nova Copa</button></div>${head}${bracketHTML(cup.rounds, 'me')}`;
  $('#cup-reset').onclick = () => { cup = null; newCup(); renderCup(); };
  const p = $('#cup-play');
  if (p) p.onclick = () => {
    const color = mm.a === 'me' ? 'w' : 'b';
    mm.myColor = color; mm.pending = true; cup.current = mm;
    startBotGame(opp.bot, color, 'none', { roundName: cup.rounds[cup.rounds.length - 1].name });
  };
}

/* =================================================================== Puzzles especiais */
let PUZZLES = [], pzOrder = [], pzIdx = -1, pz = null;
const pzState = { totalErr: 0, solved: 0, streak: 0, history: [], diff: 'all' };
const pzBoard = new Board($('#puzzle-board'), { onMove: (f, t, p) => puzzleMove(f, t, p) });
async function loadPuzzles() {
  try { PUZZLES = await fetch('./puzzles.json').then(r => r.json()); } catch { PUZZLES = []; }
  buildOrder();
  if (current === 'puzzles' && !pz) nextPuzzle();
}
function bucket(p) { return p.rating < 1300 ? 'easy' : p.rating < 1800 ? 'mid' : 'hard'; }
function buildOrder() {
  pzOrder = PUZZLES.map((p, i) => i).filter(i => pzState.diff === 'all' || bucket(PUZZLES[i]) === pzState.diff);
  for (let i = pzOrder.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pzOrder[i], pzOrder[j]] = [pzOrder[j], pzOrder[i]]; }
  if (pzState.diff === 'all') pzOrder.sort((a, b) => PUZZLES[a].rating - PUZZLES[b].rating + (Math.random() - 0.5) * 500);
  pzIdx = -1;
}
seg('#pz-diff', v => { pzState.diff = v; buildOrder(); nextPuzzle(); });
function puzzleEnter() { if (!pz && PUZZLES.length) nextPuzzle(); }
const THEMES = { mateIn1: 'Mate em 1', mateIn2: 'Mate em 2', mateIn3: 'Mate em 3', fork: 'Garfo', pin: 'Cravada', skewer: 'Espeto', hangingPiece: 'Peça solta', discoveredAttack: 'Ataque descoberto', sacrifice: 'Sacrifício', endgame: 'Final', advantage: 'Vantagem', crushing: 'Esmagador', backRankMate: 'Mate no corredor', deflection: 'Desvio', promotion: 'Promoção', trappedPiece: 'Peça presa', short: 'Curto', long: 'Longo', middlegame: 'Meio-jogo', opening: 'Abertura', attraction: 'Atração', defensiveMove: 'Defesa', quietMove: 'Lance quieto', doubleCheck: 'Xeque duplo', exposedKing: 'Rei exposto', kingsideAttack: 'Ataque na ala do rei' };
function nextPuzzle() {
  if (!PUZZLES.length) { $('#pz-title').textContent = 'Carregando puzzles…'; return; }
  if (pz && !pz.done) recordPuzzle(false); // pulou
  pzIdx = (pzIdx + 1) % pzOrder.length;
  if (pzIdx === 0 && pz) buildOrder(), pzIdx = 0;
  const p = PUZZLES[pzOrder[pzIdx]];
  const ch = new Chess(p.fen);
  pz = { p, ch, step: 0, errors: 0, done: false, color: ch.turn(), n: pzState.history.length + 1 };
  const tags = p.themes.map(t => THEMES[t]).filter(Boolean).slice(0, 3).join(' · ');
  $('#pz-title').textContent = `Puzzle #${pz.n} · ${p.rating}`;
  setPrompt(`${pz.color === 'w' ? 'Brancas' : 'Pretas'} jogam e ganham${tags ? ' — ' + tags : ''}.`);
  $('#pz-err').textContent = '0';
  pzBoard.marks = {};
  pzBoard.set({ chess: ch, orientation: pz.color, movable: pz.color, lastMove: p.last ? [p.last.slice(0, 2), p.last.slice(2, 4)] : null });
  updatePzStats();
}
function setPrompt(t, cls = '') { const el = $('#pz-prompt'); el.textContent = t; el.className = 'pz-prompt ' + cls; }
function updatePzStats() {
  $('#pz-total-err').textContent = pzState.totalErr; $('#pz-solved').textContent = pzState.solved; $('#pz-streak').textContent = pzState.streak;
  $('#pz-history').innerHTML = pzState.history.slice().reverse().map(h => `<li class="${h.solved ? (h.errors ? 'err' : 'ok') : 'fail'}" title="Puzzle #${h.n}">#${h.n} · ${h.solved ? (h.errors ? `${h.errors} erro${h.errors > 1 ? 's' : ''}` : 'perfeito') : (h.shown ? 'viu solução' : 'pulado') + (h.errors ? ` · ${h.errors} erro${h.errors > 1 ? 's' : ''}` : '')}</li>`).join('') || '<li class="muted">Nenhum puzzle ainda.</li>';
}
function recordPuzzle(solved) { pz.done = true; pzState.history.push({ n: pz.n, errors: pz.errors, solved }); if (solved) { pzState.solved++; if (pz.errors === 0) pzState.streak++; else pzState.streak = 0; } else pzState.streak = 0; updatePzStats(); }
function uciToObj(u) { return { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }; }
function puzzleMove(from, to, promotion) {
  if (!pz || pz.done) return;
  const sol = pz.p.solution[pz.step];
  const uci = from + to + (promotion || '');
  const test = new Chess(pz.ch.fen()); let tm; try { tm = test.move({ from, to, promotion }); } catch { return; }
  const correct = uci === sol || (sol.length === 4 && uci === sol + 'q' && false) || test.isCheckmate();
  if (!correct) {
    pz.errors++; pzState.totalErr++; pzState.streak = 0;
    $('#pz-err').textContent = pz.errors; bump($('#pz-err')); bump($('#pz-total-err'));
    $('#pz-total-err').textContent = pzState.totalErr; $('#pz-streak').textContent = 0;
    sound('bad'); pzBoard.shake(); pzBoard.flash(to, 'bad', 650);
    setPrompt(`Não é esse lance. Erros neste puzzle: ${pz.errors}. Tente de novo.`, 'bad');
    return;
  }
  const m = pz.ch.move({ from, to, promotion });
  moveSound(m, pz.ch);
  pz.step++;
  pzBoard.set({ chess: pz.ch, lastMove: [from, to], movable: null });
  pzBoard.flash(to, 'good', 500);
  if (pz.step >= pz.p.solution.length || pz.ch.isCheckmate()) return puzzleSolved();
  setPrompt('Isso! Continue…', 'good');
  setTimeout(() => {
    if (!pz || pz.done) return;
    const reply = pz.p.solution[pz.step];
    const rm = pz.ch.move(uciToObj(reply)); moveSound(rm, pz.ch);
    pz.step++;
    pzBoard.set({ chess: pz.ch, lastMove: [rm.from, rm.to], movable: pz.color });
    if (pz.step >= pz.p.solution.length) puzzleSolved();
  }, 450);
}
function puzzleSolved() {
  recordPuzzle(true); sound('good');
  setPrompt(pz.errors ? `Resolvido com ${pz.errors} erro${pz.errors > 1 ? 's' : ''}. Trocando para o próximo…` : 'Perfeito, sem nenhum erro! Trocando para o próximo…', 'good');
  pzBoard.set({ movable: null });
  const cur = pz;
  setTimeout(() => { if (pz === cur && current === 'puzzles') nextPuzzle(); }, 1800);
}
$('#pz-next').onclick = () => nextPuzzle();
$('#pz-hint').onclick = () => { if (!pz || pz.done) return; const s = pz.p.solution[pz.step]; pzBoard.flash(s.slice(0, 2), 'hint', 1600); setPrompt('Dica: mova a peça destacada.'); };
$('#pz-show').onclick = async () => {
  if (!pz || pz.done) return;
  const cur = pz; recordPuzzle(false);
  pzState.history[pzState.history.length - 1].shown = true;
  setPrompt('Solução:', '');
  pzBoard.set({ movable: null });
  while (cur.step < cur.p.solution.length) {
    await new Promise(r => setTimeout(r, 650));
    if (pz !== cur) return;
    const m = cur.ch.move(uciToObj(cur.p.solution[cur.step])); cur.step++;
    moveSound(m, cur.ch);
    pzBoard.set({ chess: cur.ch, lastMove: [m.from, m.to], movable: null });
    setPrompt('Solução: ' + cur.ch.history().join(' '));
  }
  setTimeout(() => { if (pz === cur && current === 'puzzles') nextPuzzle(); }, 2200);
};

/* =================================================================== Modo de teste local */
