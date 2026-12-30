// Data for the "Watch it in action" videos: web/data/showcase.json
//   node tools/showcase.mjs [id,id,...]     (no ids = every opening; runs several workers)
// Per opening: the main line, a sample game where the opening wins, and how well it scores
// (engine verdict + 240 test games between two equally strong bots). Nothing here is made up:
// every evaluation and result comes from the bundled Stockfish.
import { spawn, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { Chess } from '../web/vendor/chess.mjs';

const SF = fileURLToPath(new URL('../web/vendor/stockfish-17.1-lite-single.js', import.meta.url));
const OPS = new URL('../web/data/openings.json', import.meta.url);
const OUT = new URL('../web/data/showcase.json', import.meta.url);
const GAMES = 240;

// Real games and well-known traps. `moves` is played exactly; `from` is continued by the engine.
const FAMOUS = {
  italian: { title: 'Greco’s attack', from: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 Nxe4 O-O Nxc3 bxc3 Bxc3 Qb3 Bxa1 Bxf7+ Kf8 Bg5' },
  'ruy-lopez': { title: 'The Berlin rook trap', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 Re1 Nd6 Nxe5 Nxe5 Rxe5+ Be7 Nc3 Nxb5 Nd5 O-O Nxe7+ Kh8 Qh5 g6 Qh6 d6 Rh5 gxh5 Qf6#' },
  'kings-gambit': { title: 'The Immortal Game (1851)', moves: 'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#' },
  evans: { title: 'The Evergreen Game (1852)', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#' },
  'fried-liver': { title: 'The Fried Liver Attack', from: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3' },
  danish: { title: 'Two raking bishops', from: 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2' },
  'smith-morra': { title: 'The e5 break', from: 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 Nf6 e5' },
  stafford: { title: 'Légal-style queen sacrifice', moves: 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Bg5 Nxe4 Bxd8 Bxf2+ Ke2 Bg4#' },
  budapest: { title: 'The Kieninger Trap', moves: 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4 Nd3#' },
  englund: { title: 'The famous Englund trap', moves: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#' },
  qgd: { title: 'The Elephant Trap', from: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+' },
  muzio: { title: 'Knight for an attack', from: 'e4 e5 f4 exf4 Nf3 g5 Bc4 g4 O-O gxf3 Qxf3' },
  halloween: { title: 'Pawns on the hunt', from: 'e4 e5 Nf3 Nc6 Nc3 Nf6 Nxe5 Nxe5 d4' },
  alien: { title: 'King in the open', from: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7 Nf3' },
  'blackmar-diemer': { title: 'Attack on the king', from: 'd4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3' },
};

class Uci {
  constructor() {
    this.p = spawn(process.execPath, [SF], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.buf = ''; this.lines = []; this.w = null;
    this.p.stdout.on('data', (d) => {
      this.buf += d; let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const l = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); this.lines.push(l);
        if (this.w && l.startsWith(this.w.p)) { const { r } = this.w; this.w = null; r(l); }
      }
    });
  }
  send(s) { this.p.stdin.write(s + '\n'); }
  wait(p) { return new Promise((r) => { this.w = { p, r }; }); }
  async init() { let q = this.wait('uciok'); this.send('uci'); await q; q = this.wait('readyok'); this.send('isready'); await q; }
  async go(fen, how, multipv = 1) {
    this.lines = [];
    this.send(`setoption name MultiPV value ${multipv}`); this.send(`position fen ${fen}`);
    const q = this.wait('bestmove'); this.send(`go ${how}`);
    const best = (await q).split(' ')[1];
    const m = new Map();
    for (const l of this.lines) {
      if (!l.startsWith('info ') || !l.includes(' pv ') || l.includes('bound')) continue;
      const t = l.split(' '), si = t.indexOf('score'), v = +t[si + 2];
      m.set(t.includes('multipv') ? +t[t.indexOf('multipv') + 1] : 1, { cp: t[si + 1] === 'cp' ? v : v > 0 ? 10000 - v : -10000 - v, uci: t[t.indexOf('pv') + 1] });
    }
    return { best, list: [...m.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]) };
  }
}
const mv = (g, u) => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const win = (cp) => 100 / (1 + Math.exp(-0.00368208 * cp));
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const material = (g, side) => g.board().flat().reduce((s, x) => s + (x ? (x.color === side ? 1 : -1) * VAL[x.type] : 0), 0);
function rng(seed) { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** White's winning chances (0-100) after every ply. */
async function evals(eng, moves) {
  const g = new Chess(); const out = [];
  for (const m of moves) {
    g.move(m);
    if (g.isCheckmate()) { out.push(g.turn() === 'b' ? 100 : 0); continue; }
    const r = await eng.go(g.fen(), 'depth 14');
    const cp = r.list[0].cp * (g.turn() === 'w' ? 1 : -1);
    out.push(Math.round(win(cp)));
  }
  return out;
}

/** The learner plays the engine's best moves, the opponent plays like a club player. */
async function sampleGame(eng, start, side, rnd, temp) {
  const g = new Chess(); start.forEach((m) => g.move(m));
  let worst = 0, total = 0, sacs = 0, cp = 0;
  while (!g.isGameOver() && g.history().length < 48) {
    if (g.turn() === side) {
      const r = await eng.go(g.fen(), 'depth 13'); cp = r.list[0].cp;
      const before = material(g, side); mv(g, r.best);
      if (g.isGameOver()) break;
      const reply = await eng.go(g.fen(), 'depth 8');
      const h = new Chess(g.fen()); mv(h, reply.best);
      if (material(h, side) <= before - 2 && !h.isGameOver()) { const b = await eng.go(h.fen(), 'depth 8'); mv(h, b.best); if (material(h, side) <= before - 2) sacs++; }
    } else {
      const { list } = await eng.go(g.fen(), 'depth 10', 6);
      const top = list[0].cp, c = list.filter((x) => top - x.cp <= 260 && x.cp > -9000);
      const pool = c.length ? c : [list[0]];
      const w = pool.map((x) => Math.exp(-(top - x.cp) / temp)); let k = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < pool.length - 1 && (k -= w[i]) > 0) i++;
      const loss = Math.min(1000, top - pool[i].cp); worst = Math.max(worst, loss); total += loss;
      mv(g, pool[i].uci);
    }
  }
  const mate = g.isCheckmate() && g.turn() !== side;
  return { moves: g.history(), mate, cp, score: (mate ? 0 : cp > 500 ? 60 : 1000) + Math.abs(g.history().length - 27) + total / 40 - Math.min(3, sacs) * 6 };
}

/** Results of GAMES games between two equally strong bots, from the learner's side. */
async function testGames(eng, core, side, rnd) {
  eng.send('setoption name UCI_LimitStrength value true'); eng.send('setoption name UCI_Elo value 1500');
  let w = 0, d = 0, l = 0;
  for (let n = 0; n < GAMES; n++) {
    const g = new Chess(); core.forEach((m) => g.move(m));
    let cp = 0;
    while (!g.isGameOver() && g.history().length < 160) {
      const r = await eng.go(g.fen(), `nodes ${2500 + Math.floor(rnd() * 1000)}`);
      cp = r.list.length ? r.list[0].cp * (g.turn() === side ? 1 : -1) : cp;
      mv(g, r.best);
    }
    if (g.isCheckmate()) (g.turn() === side ? l++ : w++); else if (g.isGameOver() || Math.abs(cp) < 300) d++; else if (cp > 0) w++; else l++;
  }
  eng.send('setoption name UCI_LimitStrength value false');
  return { w, d, l };
}

function grade(moves, ev, side, coreLen, from) {
  const g = new Chess(); const mats = [material(g, side)];
  for (const m of moves) { g.move(m); mats.push(material(g, side)); }
  return moves.map((m, i) => {
    if (m.includes('#')) return 'mate';
    if (i < coreLen) return 'book';
    const mover = i % 2 ? 'b' : 'w', before = i ? ev[i - 1] : 52, loss = mover === 'w' ? before - ev[i] : ev[i] - before;
    if (mover === side) {
      const next = mats[Math.min(moves.length, i + 3)];
      if (loss < 6 && next <= mats[i] - 2 && i + 2 < moves.length) return 'brilliant';
      return loss < 4 ? (i < from ? 'book' : 'best') : loss < 10 ? 'good' : loss < 20 ? 'inaccuracy' : 'mistake';
    }
    return loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 6 ? 'inaccuracy' : i < from ? 'book' : 'good';
  });
}

async function build(eng, o, old) {
  let seed = 7; for (const c of o.id) seed = (seed * 31 + c.charCodeAt(0)) | 0;
  const rnd = rng(seed), core = o.core.split(' ');
  if (old) return { ...old, test: await testGames(eng, core, o.side, rnd) }; // OQ_TESTS=1: only replay the test games
  const main = o.main || o.levels[9].moves, f = FAMOUS[o.id];
  let moves, mate, title = f && f.title;
  if (f && f.moves) { const g = new Chess(); f.moves.split(' ').forEach((m) => g.move(m)); moves = g.history(); mate = g.isCheckmate(); } else {
    const start = f ? f.from.split(' ') : core; let best = null;
    for (let i = 0; i < 24; i++) { const r = await sampleGame(eng, start, o.side, rnd, 80 + i * 6); if (!best || r.score < best.score) best = r; if (best.mate && i >= 13) break; }
    ({ moves, mate } = best); title = title || (mate ? 'A sample win' : 'A sample attack');
    if (!mate && (moves.length % 2 ? 'w' : 'b') !== o.side) moves = moves.slice(0, -1);
  }
  const g = new Chess(); core.forEach((m) => g.move(m));
  const v = await eng.go(g.fen(), 'depth 19');
  const cp = v.list[0].cp * (g.turn() === o.side ? 1 : -1);
  const mainEv = await evals(eng, main), ev = await evals(eng, moves);
  const from = f ? (f.moves || f.from).split(' ').length : core.length;
  return { main: { ev: mainEv }, show: { title, moves, ev, g: grade(moves, ev, o.side, core.length, f && f.moves ? core.length : from), mate, real: !!(f && f.moves) }, cp, test: await testGames(eng, core, o.side, rnd) };
}

const data = JSON.parse(fs.readFileSync(OPS, 'utf8'));
if (process.env.OQ_WORKER) {
  const eng = new Uci(); await eng.init();
  process.on('message', async (id) => { if (!id) process.exit(0); process.send({ id, r: await build(eng, data.openings.find((o) => o.id === id), process.env.OQ_TESTS && JSON.parse(fs.readFileSync(OUT, 'utf8'))[id]) }); });
  process.send({ ready: true });
} else {
  const only = process.argv[2] && process.argv[2].split(',');
  const out = only && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  const todo = data.openings.map((o) => o.id).filter((id) => !only || only.includes(id));
  const t0 = Date.now(); let live = 0;
  for (let i = 0; i < Math.min(+process.env.OQ_WORKERS || 12, todo.length); i++) {
    live++;
    const w = fork(fileURLToPath(import.meta.url), { env: { ...process.env, OQ_WORKER: '1' } });
    w.on('message', (m) => {
      if (m.id) { out[m.id] = m.r; console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${m.id} cp=${m.r.cp} test=${m.r.test.w}/${m.r.test.d}/${m.r.test.l} ${m.r.show.mate ? 'MATE' : 'adv'} ${m.r.show.moves.length} plies: ${m.r.show.moves.join(' ')}`); }
      w.send(todo.shift() || null);
    });
    w.on('exit', (c) => { if (c) console.error('worker failed', c); if (--live === 0) { fs.writeFileSync(OUT, JSON.stringify(Object.fromEntries(data.openings.filter((o) => out[o.id]).map((o) => [o.id, out[o.id]])))); console.log('wrote', Object.keys(out).length); } });
  }
}
