// "Watch it in action": a short cinematic video of an opening, drawn live on a canvas.
// Nothing is pre-recorded, so every opening and variation has one, offline and in a few KB.
//
// A film is a list of segments on one clock; draw(t) paints any moment of it, which is what makes
// pausing, scrubbing and changing the speed work.
import { Chess } from './vendor/chess.mjs';
import { pieceUrl } from './themes.js';
import { sfx, buzz } from './sfx.js';
import { icon } from './icons.js';
import { P, save } from './progress.js';

const W = 400, H = 500, SQ = 47, B = SQ * 8;      // the picture and board, in film units
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const SIDE = { w: 'White', b: 'Black' };
const TONE = {
  book: ['#e0a15c', ''], good: ['#9db98a', ''], best: ['#a8d94a', '★'], brilliant: ['#37d3dd', '!!'],
  inaccuracy: ['#e8c34a', '?!'], mistake: ['#f0913a', '?'], blunder: ['#f0453a', '??'], mate: ['#a8d94a', '#'],
};
const LEAD = 0.16;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const out = (x) => 1 - (1 - x) ** 3;
const pop = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- turning a list of moves into something to film ----------
/** Positions, the squares each move touches, forks and a caption for every ply. */
function study(moves, side) {
  const g = new Chess();
  const plies = [];
  const pos = [snapshot(g)];
  for (const san of moves) {
    const m = g.move(san);
    pos.push(snapshot(g));
    const foe = m.color === 'w' ? 'b' : 'w';
    const enemies = pos[pos.length - 1].filter((p) => p.c === foe);
    const king = enemies.find((p) => p.r === 'k').s;
    const checkers = g.inCheck() ? g.attackers(king, m.color) : [];
    // a fork: the piece that moved now attacks two things worth more than itself (or left undefended)
    const hits = enemies.filter((p) => p.r !== 'p' && g.attackers(p.s, m.color).includes(m.to)
      && (p.r === 'k' || VAL[p.r] > VAL[m.piece] || !g.attackers(p.s, foe).length)).map((p) => p.s);
    const safe = !g.attackers(m.to, foe).length || (g.inCheck() && !g.moves({ verbose: true }).some((x) => x.to === m.to));
    plies.push({
      m, san: m.san, king, checkers, mate: g.isCheckmate(), mine: m.color === side,
      fork: hits.length > 1 && safe ? hits : [],
      gone: m.captured ? { s: m.isEnPassant() ? m.to[0] + m.from[1] : m.to, c: foe, r: m.captured } : null,
      rook: m.san.startsWith('O-O-O') ? ['a' + m.from[1], 'd' + m.from[1]] : m.san.startsWith('O-O') ? ['h' + m.from[1], 'f' + m.from[1]] : null,
    });
  }
  return { pos, plies };
}
const snapshot = (g) => g.board().flat().filter(Boolean).map((p) => ({ s: p.square, c: p.color, r: p.type }));

function say(p) {
  const { m } = p, who = SIDE[m.color], end = p.mate ? ' — checkmate!' : p.checkers.length ? ' — check!' : '';
  if (m.san.startsWith('O-O')) return `${who} castles: the king is safe${end}`;
  if (m.promotion) return `${who}'s pawn becomes a ${NAME[m.promotion]}${end}`;
  if (m.captured) return `${who}'s ${NAME[m.piece]} takes the ${NAME[m.captured]} on ${m.to}${end}`;
  return `${who}'s ${NAME[m.piece]} goes to ${m.to}${end}`;
}

/** Builds the film: { segs, total, chapters }. */
export function makeFilm({ opening: o, variation, show }) {
  const side = o.side, segs = [], chapters = [];
  let t = 0, cam = { x: 4, y: 4, z: 0.94, r: 0 };
  const calm = P.settings.animation === 'off' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const push = (s) => { s.t0 = t; s.from = cam; s.to = s.to || cam; t += s.dur; cam = s.to; segs.push(s); };
  const at = (sq) => { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return side === 'w' ? { x: f + 0.5, y: 7.5 - r } : { x: 7.5 - f, y: r + 0.5 }; };
  const aim = (sq, z, i, pull = 0.55) => {
    if (calm) return { x: 4, y: 4, z: 0.94, r: 0 };
    const p = at(sq);
    return { x: mix(4, p.x, pull), y: mix(4, p.y, pull), z, r: (i % 2 ? 1 : -1) * (z - 0.9) * 0.045 };
  };
  const chapter = (name) => chapters.push({ t, name });

  const main = variation ? variation.moves : o.main || o.levels[9].moves;
  const A = study(main, side);
  const evA = !variation && show ? show.main.ev : null;
  chapter('Moves');
  push({ kind: 'title', dur: 2.6, st: A, ply: 0, name: variation ? variation.name : o.name, sub: variation ? o.name : `An opening for ${SIDE[side]}`, to: { x: 4, y: 4, z: 0.94, r: 0 } });
  let idea = 0;
  A.plies.forEach((p, i) => {
    let note = '';
    if (p.fork.length) note = 'Two pieces are attacked at once. That is a fork.';
    else if (variation && i === A.plies.length - 1) note = variation.idea;
    else if (!variation && p.mine && i >= o.coreLen - 1 && idea < o.ideas.length) note = `Plan: ${o.ideas[idea++]}`;
    const last = i === A.plies.length - 1;
    push({ kind: 'move', st: A, ply: i, tone: p.mate ? 'mate' : 'book', text: say(p), note, ev: evA, dur: p.mate ? 4 : last ? 2.8 : note ? 2.3 : i < 4 ? 1.15 : 1.5, to: aim(p.m.to, p.mate ? 1.6 : 1.08 + (p.fork.length || p.checkers.length ? 0.3 : (i % 3) * 0.08), i) });
  });

  if (!variation && show) {
    const S = study(show.show.moves, side), g = show.show.g, ev = show.show.ev;
    let same = 0;
    while (same < main.length && same < S.plies.length && main[same] === S.plies[same].san) same++;
    chapter('In action');
    push({ kind: 'rewind', dur: 1.5, st: A, back: main.length, stop: same, name: show.show.title, sub: show.show.real ? 'See how it can win' : 'A sample game: watch what happens after a mistake', to: { x: 4, y: 4, z: 0.94, r: 0 } });
    push({ kind: 'card', dur: 1.7, st: S, ply: same, name: show.show.title, sub: show.show.real ? 'See how it can win' : 'A sample game: watch what happens after a mistake' });
    for (let i = same; i < S.plies.length; i++) {
      const p = S.plies[i], k = p.mate ? 'mate' : g[i], last = i === S.plies.length - 1;
      const foe = SIDE[side === 'w' ? 'b' : 'w'];
      const hot = k === 'brilliant' || k === 'blunder' || k === 'mate';
      let note = '';
      if (k === 'mate') note = `${SIDE[p.m.color]} wins the game.`;
      else if (k === 'brilliant') note = `A sacrifice! ${SIDE[p.m.color]} gives up material to attack.`;
      else if (p.mine && p.fork.length) note = 'Two pieces are attacked at once. That is a fork.';
      else if (!p.mine && k === 'blunder') note = `A big mistake by ${foe}.`;
      else if (!p.mine && k === 'mistake') note = `${foe} slips here.`;
      else if (last) note = `${SIDE[side]} is winning.`;
      push({
        kind: 'move', st: S, ply: i, tone: k, text: say(p), note, ev,
        dur: k === 'mate' ? 4.4 : last ? 3 : k === 'brilliant' ? 2.3 : k === 'blunder' ? 2 : note ? 1.8 : p.checkers.length ? 1.2 : k === 'book' ? 0.72 : 0.95,
        to: aim(p.m.to, k === 'mate' ? 1.75 : hot ? 1.6 : p.fork.length ? 1.4 : p.checkers.length ? 1.35 : 1.1 + (i % 3) * 0.07, i, hot ? 0.72 : 0.5),
      });
    }
    chapter('How good?');
    push({ kind: 'score', dur: 7, st: S, ply: S.plies.length, show, o, to: { x: 4, y: 4, z: 0.9, r: 0 } });
  }
  return { segs, total: t, chapters, side, at, calm };
}

/** How the engine judges the opening, in plain words. */
export function verdict(cp) {
  if (cp >= 60) return ['Strong', 'The computer says you stand better after these moves.'];
  if (cp >= -35) return ['Sound', 'The computer says the game is about equal. You can trust it.'];
  if (cp >= -90) return ['A bit risky', 'The computer slightly prefers your opponent, who must know the right answers.'];
  return ['Risky surprise', 'Great against players who do not know it. A prepared opponent gets the better game.'];
}

// older Android WebViews have no roundRect
const bar = (c, x, y, w, h) => (c.roundRect ? c.roundRect(x, y, w, h, h / 2) : c.rect(x, y, w, h));

// ---------- pictures ----------
let art = { set: null, imgs: null };
async function loadPieces() {
  const key = pieceUrl('w', 'k');
  if (art.set === key) return art.imgs;
  const imgs = {};
  await Promise.all(['w', 'b'].flatMap((c) => Object.keys(NAME).map(async (r) => {
    const im = new Image();
    im.src = pieceUrl(c, r);
    await im.decode().catch(() => new Promise((res) => { if (im.complete) res(); else { im.onload = res; im.onerror = res; } }));
    // a sprite with a thin light rim, so black pieces stay readable on the dark board
    const S = 192, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x = cv.getContext('2d');
    if (c === 'b') { x.shadowColor = 'rgba(255,226,190,0.95)'; x.shadowBlur = 5; for (let i = 0; i < 3; i++) x.drawImage(im, 12, 12, S - 24, S - 24); x.shadowBlur = 0; }
    x.drawImage(im, 12, 12, S - 24, S - 24);
    imgs[c + r] = cv;
  })));
  art = { set: key, imgs };
  return imgs;
}
let boardArt = null;
function boardPicture() {
  if (boardArt) return boardArt;
  const k = 2.5, pad = 14, cv = document.createElement('canvas');
  cv.width = cv.height = (B + pad * 2) * k;
  const x = cv.getContext('2d'); x.scale(k, k); x.translate(pad, pad);
  x.fillStyle = '#120f0d'; x.fillRect(-pad, -pad, B + pad * 2, B + pad * 2);
  x.strokeStyle = 'rgba(240,160,90,0.5)'; x.lineWidth = 1.2; x.strokeRect(-5, -5, B + 10, B + 10);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const v = rnd(r * 8 + f) * 8, light = (r + f) % 2 === 0;
    x.fillStyle = light ? `rgb(${128 + v},${116 + v},${104 + v})` : `rgb(${66 + v},${57 + v},${51 + v})`;
    x.fillRect(f * SQ, r * SQ, SQ + 0.3, SQ + 0.3);
  }
  return (boardArt = { cv, pad });
}

// ---------- the painter ----------
function painter(film, imgs) {
  const { at } = film;
  const xy = (sq) => { const p = at(sq); return { x: p.x * SQ, y: p.y * SQ }; };
  const board = boardPicture();

  function piece(c, p, x, y, { k = 1, a = 1, rot = 0, lift = 0 } = {}) {
    const s = SQ * 1.06 * k;
    c.save(); c.globalAlpha *= a; c.translate(x, y);
    c.fillStyle = 'rgba(0,0,0,0.38)';
    c.beginPath(); c.ellipse(2 + lift * 9, SQ * 0.33 + lift * 12, SQ * 0.3 * k, SQ * 0.1 * k, 0, 0, 7); c.fill();
    c.translate(0, -lift * 9); c.rotate(rot);
    c.drawImage(imgs[p.c + p.r], -s / 2, -s / 2, s, s);
    c.restore();
  }
  function tile(c, sq, color, a) { const p = xy(sq); c.save(); c.globalAlpha *= a; c.fillStyle = color; c.fillRect(p.x - SQ / 2, p.y - SQ / 2, SQ, SQ); c.restore(); }
  function bloom(c, x, y, r, color, a) {
    if (a <= 0.01) return;
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a;
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
  }
  function beam(c, a, b, color, k, alpha) {
    const p = xy(a), q = xy(b), ex = mix(p.x, q.x, k), ey = mix(p.y, q.y, k);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.strokeStyle = color;
    for (const [w, al] of [[SQ * 0.62, 0.16], [SQ * 0.34, 0.24], [4, 0.75]]) { c.lineWidth = w; c.globalAlpha = al * alpha; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(ex, ey); c.stroke(); }
    c.restore();
  }
  /** The captured piece breaks into tumbling tiles. */
  function shatter(c, p, u) {
    if (u >= 1) return;
    const o = xy(p.s), n = 4, img = imgs[p.c + p.r], sz = SQ * 1.06, d = sz / n, src = img.width / n;
    c.save(); c.globalAlpha = 1 - u * u;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const s = i * 7 + j * 13 + o.x, vx = (i - 1.5) * 26 + (rnd(s) - 0.5) * 60, vy = (j - 1.5) * 20 - 30 * rnd(s + 1);
      c.save(); c.translate(o.x - sz / 2 + (i + 0.5) * d + vx * out(u), o.y - sz / 2 + (j + 0.5) * d + vy * out(u) + 60 * u * u); c.rotate((rnd(s + 2) - 0.5) * 6 * u);
      c.drawImage(img, i * src, j * src, src, src, -d / 2, -d / 2, d, d); c.restore();
    }
    c.restore();
  }
  function badge(c, sq, tone, u, t) {
    const [color, text] = TONE[tone];
    const p = xy(sq), k = pop(clamp(u)), x = p.x + SQ * 0.42, y = p.y - SQ * 0.42 + Math.sin(t * 2.4) * 0.7;
    bloom(c, x, y, 26, color, 0.45 * clamp(u));
    c.save(); c.translate(x, y); c.scale(k, k);
    c.fillStyle = color; c.beginPath(); c.arc(0, 0, 9.5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.1; c.stroke();
    if (tone === 'book') { c.lineWidth = 1.3; c.strokeStyle = '#2a1605'; c.beginPath(); c.moveTo(0, -3.4); c.lineTo(0, 4.4); c.moveTo(0, -3.4); c.quadraticCurveTo(-3, -5, -5.2, -3.8); c.lineTo(-5.2, 3.4); c.quadraticCurveTo(-3, 2.4, 0, 4.4); c.quadraticCurveTo(3, 2.4, 5.2, 3.4); c.lineTo(5.2, -3.8); c.quadraticCurveTo(3, -5, 0, -3.4); c.stroke(); } else {
      c.fillStyle = '#17120d'; c.font = `800 ${text.length > 1 ? 10.5 : 13}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 0.8);
    }
    c.restore();
  }

  // ----- one move -----
  function drawMove(c, s, u, t) {
    const p = s.st.plies[s.ply], m = p.m, travel = p.m.piece === 'n' ? 0.4 : 0.34, land = LEAD + travel;
    const k = ease(clamp((u - LEAD) / travel)), after = u - land, done = after >= 0;
    const color = TONE[s.tone] ? TONE[s.tone][0] : TONE.good[0];
    const a = xy(m.from), b = xy(m.to);
    tile(c, m.from, color, 0.38 * clamp(u / 0.15));
    tile(c, m.to, color, 0.62 * clamp((after + 0.08) / 0.12));
    const fresh = done ? 1 - clamp(after / 1.4) * 0.6 : 0;
    if (done) bloom(c, b.x, b.y, SQ * 1.7, color, 0.42 * fresh);
    if (done && p.checkers.length) {
      tile(c, p.king, '#ff2d22', 0.55 + 0.2 * Math.sin(t * 7));
      const q = xy(p.king); bloom(c, q.x, q.y, SQ * 1.5, '#ff2d22', 0.5);
      for (const x of p.checkers) beam(c, x, p.king, p.mate ? '#ffb35c' : '#ff5a4a', out(clamp((after - 0.05) / 0.28)), p.mate ? 1 : 1 - clamp((after - 0.7) / 0.5) * 0.7);
    }
    if (done) for (const sq of p.fork) { tile(c, sq, '#ff3b30', 0.42 * clamp((after - 0.1) / 0.2)); beam(c, m.to, sq, '#ff7a5c', out(clamp((after - 0.12) / 0.25)), 0.7); }

    const list = done ? s.st.pos[s.ply + 1] : s.st.pos[s.ply];
    const fall = p.mate && done ? clamp((after - 0.75) / 0.55) : 0;
    const dim = p.mate && done ? 1 - 0.55 * clamp((after - 0.3) / 0.5) : 1;
    for (const q of list) {
      if (q.s === (done ? m.to : m.from) && q.c === m.color) continue;
      if (p.rook && q.c === m.color && q.s === (done ? p.rook[1] : p.rook[0])) continue;
      const o = xy(q.s), hero = p.checkers.includes(q.s) || q.s === p.king;
      if (p.mate && done && q.s === p.king) {
        // the king tips over
        const e = fall < 0.8 ? (fall / 0.8) ** 2 : 1 + Math.sin(((fall - 0.8) / 0.2) * Math.PI) * -0.06;
        const wob = Math.sin(after * 26) * 0.07 * clamp(after / 0.2) * (fall > 0 ? 0 : 1);
        c.save(); c.translate(o.x, o.y + SQ * 0.36); c.rotate(wob + e * 1.5); piece(c, q, 0, -SQ * 0.36); c.restore();
      } else piece(c, q, o.x, o.y, { a: hero ? 1 : dim });
    }
    if (p.rook) { const f = xy(p.rook[0]), g = xy(p.rook[1]); piece(c, { c: m.color, r: 'r' }, mix(f.x, g.x, k), mix(f.y, g.y, k)); }
    if (p.gone && done) { shatter(c, { ...p.gone }, clamp(after / 0.75)); }
    // the moving piece, with ghosts behind it
    const lift = Math.sin(Math.PI * k) * (m.piece === 'n' ? 1.5 : 1), me = { c: m.color, r: done && m.promotion ? m.promotion : m.piece };
    if (!done && !film.calm) for (let g = 3; g > 0; g--) { const kk = ease(clamp((u - LEAD - g * 0.035) / travel)); piece(c, me, mix(a.x, b.x, kk), mix(a.y, b.y, kk), { a: 0.13 * (4 - g) * clamp(k * 6), lift: Math.sin(Math.PI * kk) }); }
    const settle = done ? 1 + 0.13 * Math.exp(-after * 9) * Math.cos(after * 24) : 1 + lift * 0.13;
    piece(c, me, mix(a.x, b.x, k), mix(a.y, b.y, k), { k: settle, lift });
    if (done) {
      const big = s.tone === 'brilliant' || s.tone === 'mate' || s.tone === 'blunder';
      for (let i = 0; i < (big ? 3 : 1); i++) {
        const v = clamp((after - i * 0.14) / 0.7); if (v <= 0 || v >= 1) continue;
        c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = (1 - v) * 0.85; c.strokeStyle = color; c.lineWidth = 2.6 * (1 - v) + 0.4; c.beginPath(); c.arc(b.x, b.y, SQ * (0.45 + out(v) * (big ? 1.7 : 0.75)), 0, 7); c.stroke(); c.restore();
      }
      if (s.tone !== 'good') badge(c, m.to, s.tone, (after - 0.04) / 0.26, t);
    }
  }

  // ----- words -----
  function wrap(c, text, max) { const L = []; let cur = ''; for (const w of text.split(' ')) { const n = cur ? cur + ' ' + w : w; if (c.measureText(n).width > max && cur) { L.push(cur); cur = w; } else cur = n; } L.push(cur); return L; }
  function lines(c, text, x, y, max, lh) { const L = wrap(c, text, max); L.forEach((l, i) => c.fillText(l, x, y + i * lh)); return L.length; }
  function shade(c, y0, y1, a0, a1) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, `rgba(12,10,9,${a0})`); g.addColorStop(1, `rgba(12,10,9,${a1})`); c.fillStyle = g; c.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); }
  function bigTitle(c, name, sub, u, dur) {
    const a = clamp(u / 0.35) * clamp((dur - u) / 0.35);
    c.save(); c.globalAlpha = a; c.fillStyle = 'rgba(12,10,9,0.66)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.fillStyle = '#f7efe4'; let size = 37;
    do { c.font = `700 ${size}px "Noto Serif", Georgia, serif`; size -= 2; } while (size > 24 && wrap(c, name, 350).length > 2);
    const n = wrap(c, name, 350), y = 246 - (n.length - 1) * size * 0.6 + (1 - out(clamp(u / 0.6))) * 16;
    n.forEach((l, i) => c.fillText(l, W / 2, y + i * size * 1.18));
    const by = y + (n.length - 1) * size * 1.18 + 18, w = 74 * out(clamp((u - 0.2) / 0.6));
    c.fillStyle = '#f08a3a'; c.fillRect(W / 2 - w / 2, by, w, 3);
    c.fillStyle = '#d9cbb9'; c.font = '500 16px system-ui, sans-serif'; lines(c, sub, W / 2, by + 30, 320, 21);
    c.restore();
  }
  function chance(c, s, u) {
    if (!s.ev) return;
    const mine = (v) => (film.side === 'w' ? v : 100 - v);
    const a = mine(s.ply ? s.ev[s.ply - 1] : 52), b = mine(s.ev[s.ply]), v = mix(a, b, out(clamp((u - 0.5) / 0.5)));
    c.font = '600 12.5px system-ui, sans-serif'; c.textAlign = 'left'; c.fillStyle = '#e9ddcc'; c.fillText(`${SIDE[film.side]}'s winning chances`, 18, 27);
    c.textAlign = 'right'; c.fillStyle = v >= 50 ? '#bfe370' : '#ffab7d'; c.font = '700 15px system-ui, sans-serif'; c.fillText(`${Math.round(v)}%`, W - 18, 28);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); bar(c, 18, 35, W - 36, 6); c.fill();
    c.fillStyle = v >= 50 ? '#a8d94a' : '#f0913a'; c.beginPath(); bar(c, 18, 35, Math.max(6, (W - 36) * v / 100), 6); c.fill();
  }
  function caption(c, s, u) {
    const a = clamp(u / 0.18);
    c.save(); c.globalAlpha = a; c.textAlign = 'left';
    c.font = '650 17.5px system-ui, sans-serif';
    const L = wrap(c, s.text, W - 36); c.font = '500 14px system-ui, sans-serif'; const N = s.note ? wrap(c, s.note, W - 36) : [];
    let y = H - 20 - N.length * 18 - (L.length - 1) * 21;
    c.fillStyle = TONE[s.tone] ? TONE[s.tone][0] : '#e0a15c'; c.font = '700 13px system-ui, sans-serif'; c.fillText(`${Math.floor(s.ply / 2) + 1}${s.ply % 2 ? '…' : '.'} ${s.st.plies[s.ply].san}`, 18, y - 22);
    c.fillStyle = '#fff8ee'; c.font = '650 17.5px system-ui, sans-serif'; for (const l of L) { c.fillText(l, 18, y); y += 21; }
    c.fillStyle = '#e4d3be'; c.font = '500 14px system-ui, sans-serif'; c.globalAlpha = clamp((u - 0.45) / 0.25); for (const l of N) { c.fillText(l, 18, y); y += 18; }
    c.restore();
  }
  function score(c, s, u) {
    const { w, d, l } = s.show.test, n = w + d + l, [head, body] = verdict(s.show.cp), pts = Math.round(((w + d / 2) / n) * 100);
    c.save(); c.globalAlpha = clamp(u / 0.4); c.fillStyle = 'rgba(12,10,9,0.84)'; c.fillRect(0, 0, W, H); c.textAlign = 'left';
    const row = (i) => { const k = out(clamp((u - 0.25 - i * 0.35) / 0.5)); c.globalAlpha = k; return (1 - k) * 14; };
    let y = row(0); c.fillStyle = '#d9cbb9'; c.font = '600 14px system-ui, sans-serif'; c.fillText('How good is it?', 26, 70 + y);
    c.fillStyle = '#fff8ee'; c.font = '700 36px "Noto Serif", Georgia, serif'; c.fillText(head, 26, 112 + y);
    c.fillStyle = '#e4d3be'; c.font = '500 16px system-ui, sans-serif'; lines(c, body, 26, 142 + y, W - 52, 22);
    y = row(1); c.fillStyle = '#fff8ee'; c.font = '700 54px system-ui, sans-serif'; c.fillText(`${Math.round(pts * out(clamp((u - 0.7) / 0.9)))}%`, 26, 262 + y);
    c.fillStyle = '#e4d3be'; c.font = '500 14.5px system-ui, sans-serif'; lines(c, `of the points for ${SIDE[film.side]} in our ${n} test games`, 146, 243 + y, 226, 19);
    y = row(2); const full = W - 52, g = out(clamp((u - 1) / 0.8)); let x = 26;
    for (const [v, col] of [[w, '#a8d94a'], [d, '#9a9187'], [l, '#f0453a']]) { const ww = (full * v * g) / n; c.fillStyle = col; c.fillRect(x, 290 + y, Math.max(0, ww - 2), 16); x += ww; }
    c.font = '600 14px system-ui, sans-serif'; x = 26;
    for (const [v, col, t] of [[w, '#bfe370', 'won'], [d, '#c9bfb3', 'drawn'], [l, '#ff8f80', 'lost']]) { c.fillStyle = col; const tx = `${v} ${t}`; c.fillText(tx, x, 330 + y); x += c.measureText(tx).width + 20; }
    y = row(3); c.fillStyle = '#b3a594'; c.font = '500 13px system-ui, sans-serif';
    lines(c, 'Two equally strong computer players started from this opening. Treat it as a guide: a few points up or down is luck, and your games depend on how well you know the plans.', 26, 372 + y, W - 52, 18);
    c.restore();
  }

  return function draw(c, t) {
    const s = film.segs.find((x) => t < x.t0 + x.dur) || film.segs[film.segs.length - 1], u = Math.min(t - s.t0, s.dur);
    c.save();
    c.fillStyle = '#0d0b0a'; c.fillRect(0, 0, W, H);
    // camera: glide to the new target, with a slow drift so the picture never freezes
    const e = ease(clamp(u / Math.min(s.dur, 0.95)));
    let x = mix(s.from.x, s.to.x, e), y = mix(s.from.y, s.to.y, e), z = mix(s.from.z, s.to.z, e), r = mix(s.from.r, s.to.r, e), sx = 0, sy = 0;
    if (!film.calm) {
      x += Math.sin(t * 0.7) * 0.05; y += Math.cos(t * 0.55) * 0.05; r += Math.sin(t * 0.45) * 0.006;
      if (s.kind === 'move') { const p = s.st.plies[s.ply], v = u - LEAD - 0.36; if (v > 0 && (p.gone || s.tone === 'mate')) { const am = (s.tone === 'mate' ? 6 : 2.6) * Math.exp(-v * 8); sx = Math.sin(v * 70) * am; sy = Math.cos(v * 58) * am; } }
    }
    c.save(); c.translate(W / 2 + sx, H / 2 + sy); c.rotate(r); c.scale(z, z); c.translate(-x * SQ, -y * SQ);
    c.drawImage(board.cv, -board.pad, -board.pad, B + board.pad * 2, B + board.pad * 2);
    if (s.kind === 'move') drawMove(c, s, u, t);
    else if (s.kind === 'rewind') {
      const span = s.back - s.stop, f = s.back - ease(clamp(u / (s.dur - 0.2))) * span, i = Math.min(s.back - 1, Math.floor(f)), k = f - i;
      if (span <= 0 || f <= s.stop) s.st.pos[s.stop].forEach((q) => { const o = xy(q.s); piece(c, q, o.x, o.y); });
      else { const m = s.st.plies[i].m, a = xy(m.from), b = xy(m.to); for (const q of s.st.pos[i]) { const o = q.s === m.from ? { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) } : xy(q.s); piece(c, q, o.x, o.y); } }
    } else s.st.pos[s.ply].forEach((q) => { const o = xy(q.s); piece(c, q, o.x, o.y); });
    c.restore();
    // light: a warm pool in the middle, dark edges, floating dust
    const g = c.createRadialGradient(W / 2, H * 0.47, 90, W / 2, H * 0.47, 330); g.addColorStop(0, 'rgba(8,6,5,0)'); g.addColorStop(1, 'rgba(8,6,5,0.88)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (!film.calm) for (let i = 0; i < 22; i++) { const px = (rnd(i) * W + t * (4 + rnd(i + 50) * 9)) % W, py = (rnd(i + 9) * H + H - ((t * (5 + rnd(i + 80) * 10)) % H)) % H; c.globalAlpha = 0.1 + 0.16 * Math.sin(t + i) ** 2; c.fillStyle = '#ffd9a8'; c.beginPath(); c.arc(px, py, 0.6 + rnd(i + 30) * 1.2, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    if (s.kind === 'move') {
      if ((s.tone === 'brilliant' || s.tone === 'mate' || s.tone === 'blunder') && u > LEAD + 0.34) { c.globalAlpha = 0.32 * Math.exp(-(u - LEAD - 0.34) * 7); c.fillStyle = TONE[s.tone][0]; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      if (s.ev) shade(c, 0, 74, 0.92, 0); shade(c, H, H - 150, 0.97, 0); if (s.ev) chance(c, s, u); caption(c, s, u);
    } else if (s.kind === 'title' || s.kind === 'card') bigTitle(c, s.name, s.sub, u, s.dur);
    else if (s.kind === 'rewind') { c.globalAlpha = 0.5; c.fillStyle = 'rgba(255,230,200,0.07)'; for (let i = 0; i < 9; i++) c.fillRect(0, (rnd(i) * H + t * 900) % H, W, 2 + rnd(i + 5) * 5); c.globalAlpha = clamp(u / 0.2) * clamp((s.dur - u) / 0.3); c.fillStyle = '#fff8ee'; c.font = '700 18px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('◀◀  Rewind', W / 2, H - 40); c.globalAlpha = 1; } else if (s.kind === 'score') score(c, s, u);
    c.restore();
    return s;
  };
}

/** The poster frame used on the opening page. */
export async function drawPoster(canvas, cfg) {
  const film = makeFilm(cfg), paint = painter(film, await loadPieces());
  const hot = film.segs.filter((s) => s.kind === 'move').reverse().find((s) => s.tone === 'mate' || s.tone === 'brilliant') || film.segs.filter((s) => s.kind === 'move').pop();
  const c = canvas.getContext('2d'), k = canvas.width / W;
  c.setTransform(k, 0, 0, k, 0, (canvas.height - H * k) * 0.42);
  // the picture without its captions
  const words = { text: hot.text, note: hot.note, ev: hot.ev }; hot.text = ''; hot.note = ''; hot.ev = null;
  paint(c, hot.t0 + Math.min(hot.dur, 0.95)); Object.assign(hot, words);
}
export const filmLength = (cfg) => fmt(makeFilm(cfg).total);

/** The watch screen. cfg: { opening, variation, show, onLearn, onBack } */
export function openWatch(root, cfg) {
  const film = makeFilm(cfg);
  const el = document.createElement('main');
  el.className = 'watch';
  el.innerHTML = `
    <div class="w-top"><button class="icon-btn" id="wBack" aria-label="Back">${icon('back')}</button><b>${esc(cfg.variation ? cfg.variation.name : cfg.opening.name)}</b><button class="icon-btn" id="wSound"></button></div>
    <div class="w-stage"><canvas class="w-canvas" role="img" aria-label="Video of the ${esc(cfg.opening.name)}"></canvas><span class="w-big" id="wBig" hidden></span></div>
    <div class="w-bar"><input type="range" id="wSeek" min="0" max="${film.total.toFixed(2)}" step="0.01" value="0" aria-label="Position in the video">
      <div class="w-row"><button class="icon-btn" id="wPrev" aria-label="Previous move">${icon('prev')}</button><button class="icon-btn w-play" id="wPlay"></button><button class="icon-btn" id="wNext" aria-label="Next move">${icon('next')}</button><span class="w-time" id="wTime"></span><button class="w-speed" data-s="0.5" aria-label="Slow motion, half speed">0.5×</button><button class="w-speed" data-s="2" aria-label="Double speed">2×</button></div>
      ${film.chapters.length > 1 ? `<div class="w-chaps">${film.chapters.map((c, i) => `<button data-c="${i}">${esc(c.name)}</button>`).join('')}</div>` : ''}
      <button class="btn primary big" id="wLearn">Learn these moves</button></div>`;
  root.appendChild(el);
  const $ = (s) => el.querySelector(s), cv = $('.w-canvas'), c = cv.getContext('2d');
  let t = 0, playing = true, last = 0, raf = 0, paint = null, dead = false, muted = !P.settings.sound, heard = -1;
  let speed = [0.5, 2].includes(P.settings.watchSpeed) ? P.settings.watchSpeed : 1; // both buttons off = normal speed

  const size = () => { const k = Math.min(3, window.devicePixelRatio || 1), w = cv.clientWidth; if (!w) return; cv.width = Math.round(w * k); cv.height = Math.round(w * k * H / W); frame(); };
  const ro = new ResizeObserver(size);
  function frame() {
    if (!paint) return;
    c.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
    paint(c, t);
    $('#wSeek').value = t; $('#wSeek').style.setProperty('--p', `${(t / film.total) * 100}%`);
    $('#wTime').textContent = `${fmt(t)} / ${fmt(film.total)}`;
    let ch = 0; film.chapters.forEach((x, i) => { if (t >= x.t) ch = i; });
    el.querySelectorAll('.w-chaps button').forEach((b, i) => b.classList.toggle('on', i === ch));
  }
  /** Board sounds, as the clock passes the moment a piece lands. */
  function listen(a, b) {
    film.segs.forEach((s, i) => {
      if (s.kind !== 'move' || i === heard) return;
      const p = s.st.plies[s.ply], hit = s.t0 + LEAD + (p.m.piece === 'n' ? 0.4 : 0.34) - 0.05;
      if (a < hit && b >= hit) { heard = i; if (!muted) sfx.play(p.m); if (p.mate) buzz(60); }
    });
  }
  function tick(now) {
    if (dead) return;
    raf = 0;
    if (!playing) return;
    const dt = Math.min(0.1, (now - last) / 1000) * speed; last = now;
    const before = t; t = Math.min(film.total, t + dt); listen(before, t); frame();
    if (t >= film.total) return setPlaying(false);
    raf = requestAnimationFrame(tick);
  }
  function setPlaying(v) {
    if (v && t >= film.total) t = 0;
    playing = v; heard = -1;
    $('#wPlay').innerHTML = v ? PAUSE : t >= film.total ? icon('restart') : PLAY; $('#wPlay').setAttribute('aria-label', v ? 'Pause' : 'Play');
    if (v && paint && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  const seek = (x) => { t = clamp(x, 0, film.total); heard = -1; frame(); if (!playing) setPlaying(false); };
  const step = (d) => { setPlaying(false); const S = film.segs, i = S.findIndex((s) => t < s.t0 + s.dur), j = clamp((i < 0 ? S.length - 1 : i) + d, 0, S.length - 1); seek(S[j].t0 + Math.min(1, S[j].dur * 0.8)); };
  const drawSound = () => { $('#wSound').innerHTML = muted ? MUTE : SOUND; $('#wSound').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); };
  const drawSpeed = () => el.querySelectorAll('.w-speed').forEach((b) => { const on = +b.dataset.s === speed; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#wBack').onclick = cfg.onBack;
  // a tap on the picture pauses too; the sign fades at once so it never covers the board
  const flash = () => { const b = $('#wBig'); b.innerHTML = playing ? PLAY : PAUSE; b.hidden = true; void b.offsetWidth; b.hidden = false; };
  $('#wPlay').onclick = () => setPlaying(!playing);
  $('.w-stage').onclick = () => { setPlaying(!playing); flash(); };
  $('#wPrev').onclick = () => step(-1); $('#wNext').onclick = () => step(1);
  $('#wSeek').oninput = (e) => seek(+e.target.value);
  $('#wSound').onclick = () => { muted = !muted; if (!muted && !P.settings.sound) { P.settings.sound = true; save(); } drawSound(); };
  el.querySelectorAll('.w-speed').forEach((b) => { b.onclick = () => { speed = speed === +b.dataset.s ? 1 : +b.dataset.s; P.settings.watchSpeed = speed; save(); drawSpeed(); }; });
  el.querySelectorAll('.w-chaps button').forEach((b) => { b.onclick = () => { seek(film.chapters[+b.dataset.c].t + 0.01); setPlaying(true); }; });
  $('#wLearn').onclick = cfg.onLearn;
  const hidden = () => { if (document.hidden) setPlaying(false); };
  document.addEventListener('visibilitychange', hidden);
  drawSound(); drawSpeed();
  loadPieces().then((imgs) => { if (dead) return; paint = painter(film, imgs); ro.observe(cv); size(); setPlaying(playing); });
  return { film, seek, pause: () => setPlaying(false), destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', hidden); } };
}
const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const PLAY = svg('<path d="M8 5v14l11-7z" fill="currentColor"/>');
const PAUSE = svg('<path d="M8 5v14M16 5v14" stroke-width="4"/>');
const SOUND = svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12"/>');
const MUTE = svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9.500 5 5M22 9.500l-5 5"/>');
