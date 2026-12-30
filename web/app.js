// Opening Quest — app shell, screens and navigation.
import { UciClient } from './uci.js';
import { openGame } from './play.js';
import { openReview } from './review.js';
import { BOTS, LEVEL_BOTS, botById } from './bots.js';
import { MIN_ELO, MAX_ELO, FULL_STRENGTH } from './bot.js';
import { fetchRecentGames, parsePgn } from './chesscom.js';
import { P, save, resetAll, rankFor, openingProgress, mastery, isLevelUnlocked, MILESTONES, ACHIEVEMENTS, checkAchievements, touchStreak } from './progress.js';
import { sfx } from './sfx.js';
import { applyTheme, themePicker, setAppearance } from './themes.js';
import { icon } from './icons.js';
import { maybeShowOnboarding, showOnboarding } from './onboarding.js';
import { glossaryHtml, levelWord } from './beginner.js';
import { openWatch, drawPoster, filmLength, PLAY } from './watch.js';
import { shareText, openExternal, feedbackMail, DEFAULT_SHARE, STORE_URL } from './share.js';
import { APP_VERSION, checkForUpdate, updateToOffer, remindLater } from './update.js';

const glyph = (x) => (/^[a-z]+$/.test(x || '') ? icon(x) : esc(x || ''));
const portrait = (b, cls = '') => `<img class="portrait ${cls}" src="${b.img}" alt="" loading="lazy">`;

const app = document.getElementById('app');
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let OPENINGS = [];
let LEVEL_ELO = [];
let current = null;          // active game/review controller
const stack = [];            // screen history for the back button

// ---------- engines (created on first use) ----------
let _eng = null;
function engines() {
  if (!_eng) {
    const url = 'vendor/stockfish-17.1-lite-single.js';
    _eng = { bot: new UciClient(url), eval: new UciClient(url) };
    _eng.bot.ready.catch((e) => toast({ icon: 'alert', name: 'Engine problem', desc: e.message }));
  }
  return _eng;
}

const achCtx = () => ({
  total: OPENINGS.length,
  botCount: BOTS.length,
  sideBest: (side) => Math.max(0, ...OPENINGS.filter((o) => o.side === side).map((o) => (P.openings[o.id] ? P.openings[o.id].best : 0))),
});

// ---------- navigation ----------
function show(name, params = {}, { push = true } = {}) {
  if (current && current.destroy) { current.destroy(); current = null; }
  if (push) stack.push({ name, params });
  app.className = 'screen-' + name;
  app.innerHTML = '';
  window.scrollTo(0, 0);
  SCREENS[name](params);
}
function goBack() {
  if (!document.getElementById('modal').hidden) { closeModal(); return true; }
  if (stack.length <= 1) return false;
  stack.pop();
  const prev = stack[stack.length - 1];
  show(prev.name, prev.params, { push: false });
  return true;
}
window.appBack = goBack; // called by the Android back button

function tabbar(active) {
  const t = h('nav', 'tabbar');
  const tabs = [['home', 'home', 'Home'], ['openings', 'book', 'Openings'], ['play', 'knight', 'Play'], ['analyze', 'search', 'Analyze'], ['trophies', 'trophy', 'Achievements']];
  for (const [id, ic, label] of tabs) {
    const b = h('button', id === active ? 'on' : '', `${icon(ic)}<small>${label}</small>`);
    b.onclick = () => { sfx.tap(); stack.length = 0; show(id); };
    t.appendChild(b);
  }
  return t;
}

// ---------- shared UI: toast, modal, confetti ----------
function toast(a) {
  const box = document.getElementById('toasts');
  const t = h('div', 'toast', `<span class="t-icon">${glyph(a.icon)}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc || '')}</small></div>`);
  box.appendChild(t);
  if (a.id) sfx.unlock();
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}

function modal({ icon: ic, img, tone = '', title, body, buttons = [], achievements = [], celebrate = false }) {
  const m = document.getElementById('modal');
  m.innerHTML = '';
  const card = h('div', 'modal-card' + (celebrate ? ' celebrate' : ''));
  card.innerHTML = `<div class="m-medal ${tone}">${img ? `<img src="${img}" alt="">` : glyph(ic)}</div><h2>${esc(title)}</h2><div class="m-body">${body || ''}</div>`;
  if (achievements.length) {
    const a = h('div', 'm-ach', '<h4>Achievements unlocked</h4>');
    achievements.forEach((x) => a.appendChild(h('div', 'm-ach-item', `<span>${glyph(x.icon)}</span><div><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></div>`)));
    card.appendChild(a);
    sfx.unlock();
  }
  const row = h('div', 'm-buttons');
  for (const b of buttons) {
    const el = h('button', 'btn ' + (b.primary ? 'primary' : 'ghost'), esc(b.label));
    el.onclick = () => { closeModal(); b.run && b.run(); };
    row.appendChild(el);
  }
  card.appendChild(row);
  m.appendChild(card);
  m.hidden = false;
}
/** "Chess words explained": a dictionary for people who are new to chess. */
function showGlossary() {
  modal({ icon: 'bulb', title: 'Chess words explained', body: glossaryHtml(), buttons: [{ label: 'Got it', primary: true }] });
  document.querySelector('#modal .modal-card').classList.add('wide');
}
/** Where the player is on the Learn -> Practise -> Play road of an opening. */
function stepState(o) {
  const p = openingProgress(o.id);
  const done = [!!p.lesson, !!p.drill || p.best >= 1, p.best >= 1];
  const cur = !p.lesson ? 0 : p.best >= 1 ? 2 : done[1] ? 2 : 1;
  return { p, done, cur };
}
function closeModal() { const m = document.getElementById('modal'); m.hidden = true; m.innerHTML = ''; }

function confetti() {
  const c = document.getElementById('confetti');
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  // a restrained shower of brass and ivory flecks
  const colors = ['#e0731f', '#f08a3a', '#f3f0ea', '#ffd08a', '#8f7cf0', '#46c2a8', '#f2c94c'];
  // two fountains from the lower corners plus a burst in the middle
  const parts = Array.from({ length: 170 }, (_, i) => {
    const from = i % 3; // 0 = middle, 1 = left, 2 = right
    return {
      x: from === 0 ? innerWidth / 2 + (Math.random() - 0.5) * 120 : from === 1 ? 0 : innerWidth,
      y: from === 0 ? innerHeight / 3 : innerHeight * 0.8,
      vx: from === 0 ? (Math.random() - 0.5) * 9 : (from === 1 ? 1 : -1) * (Math.random() * 7 + 3),
      vy: from === 0 ? -Math.random() * 9 - 3 : -Math.random() * 12 - 8, r: Math.random() * 5 + 3,
      round: Math.random() < 0.3,
      c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3,
    };
  });
  let frames = 0;
  c.style.display = 'block';
  (function step() {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of parts) {
      p.vy += 0.22; p.x += p.vx; p.y += p.vy; p.a += p.va; p.vx *= 0.99;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - frames / 190);
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.r / 2, 0, 6.3); ctx.fill(); } else ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
      ctx.restore();
    }
    if (++frames < 190) requestAnimationFrame(step);
    else { ctx.clearRect(0, 0, c.width, c.height); c.style.display = 'none'; }
  })();
}

function header() {
  const r = rankFor();
  const el = h('header', 'hud');
  el.innerHTML = `
    <button class="monogram" id="hudAvatar" aria-label="Profile">${esc((P.name || 'P').trim().charAt(0).toUpperCase())}</button>
    <div class="hud-main">
      <div class="hud-name">${esc(P.name)} <span class="rank">${r.icon} ${r.title}</span></div>
      <div class="xpbar"><div style="width:${(r.pct * 100).toFixed(1)}%"></div></div>
      <small>${P.xp} XP${r.next ? ` · ${r.next.xp - P.xp} to ${r.next.title}` : ''}</small>
    </div>
    <div class="hud-stats"><span title="Daily streak">${icon('flame')}${P.streak.days} day${P.streak.days === 1 ? '' : 's'}</span><span title="Rating">${icon('chart')}${P.rating}</span></div>`;
  el.querySelector('#hudAvatar').onclick = () => show('settings');
  return el;
}

const sideIcon = (s) => (s === 'w' ? '<span class="side w"><i></i>White</span>' : '<span class="side b"><i></i>Black</span>');

function masteryBadge(id) {
  const m = mastery(id);
  return m.title ? `<span class="mastery">${icon(m.title.icon)}${m.title.title}</span>` : '';
}

/** "A new version is ready" card on the home screen (Android only). */
function updateCard() {
  const v = updateToOffer();
  if (!v) return null;
  const c = h('section', 'updatecard', `<span class="ti">${icon('download')}</span><div><b>A new version is ready</b><small>Version ${esc(v)} is on Google Play. You have ${APP_VERSION}. Your progress is kept.</small></div><div class="update-btns"><button class="btn primary sm">Update</button><button class="btn ghost sm">Later</button></div>`);
  const [go, later] = c.querySelectorAll('button');
  go.onclick = () => { sfx.tap(); openExternal(STORE_URL); };
  later.onclick = () => { sfx.tap(); remindLater(); c.remove(); };
  return c;
}

// ---------- screens ----------
const SCREENS = {
  home() {
    app.appendChild(header());
    const main = h('main', 'home');
    const upd = updateCard();
    if (upd) main.appendChild(upd);
    // continue card: most recently progressed opening
    const recent = OPENINGS.map((o) => ({ o, p: P.openings[o.id] })).filter((x) => x.p && (x.p.lesson || x.p.best)).sort((a, b) => (b.p.best || 0) - (a.p.best || 0))[0];
    const hero = h('section', 'hero');
    if (recent) {
      const nextLevel = Math.min(10, recent.p.best + 1);
      hero.innerHTML = `<img src="img/hero.jpg" alt=""><div class="hero-body"><div class="eyebrow">Continue</div><h2>${esc(recent.o.name)}</h2><p>${recent.p.best >= 10 ? 'All ten levels complete' : `Level ${nextLevel} of 10`} &nbsp;${masteryBadge(recent.o.id)}</p>
        <div class="levelbar">${Array.from({ length: 10 }, (_, i) => `<i class="${i < recent.p.best ? 'on' : ''}"></i>`).join('')}</div>
        <button class="btn primary big">${recent.p.best >= 10 ? 'Review the opening' : `Play level ${nextLevel}`}</button></div>`;
      hero.querySelector('button').onclick = () => (recent.p.best >= 10 ? show('opening', { id: recent.o.id }) : startLevel(recent.o, nextLevel));
    } else {
      hero.innerHTML = `<img src="img/hero.jpg" alt=""><div class="hero-body"><div class="eyebrow">Start here</div><h2>Learn your first opening</h2><p>An opening is the first few moves of a chess game. We show you every move with an arrow. It takes about 2 minutes.</p><button class="btn primary big shine">${icon('book')}Start the first lesson</button></div>`;
      hero.querySelector('button').onclick = () => startLesson(OPENINGS.find((x) => x.id === 'italian') || OPENINGS[0], 'lesson');
    }
    main.appendChild(hero);
    // how it works: Learn -> Practise -> Play, for the opening in the hero
    const ho = recent ? recent.o : OPENINGS.find((x) => x.id === 'italian') || OPENINGS[0];
    const st = stepState(ho);
    const how = h('section', 'how');
    how.innerHTML = `<div class="how-title"><b>How it works</b><small>${esc(ho.name)}</small></div><div class="how-steps">${[
      ['book', 'Learn', 'Follow the arrows'], ['layers', 'Practise', 'From memory'], ['sword', 'Play', 'Beat the bots'],
    ].map(([ic, t, sub], i) => `<button class="how-step ${st.done[i] ? 'done' : ''} ${st.cur === i ? 'cur' : ''}" data-i="${i}"><span class="how-ic">${st.done[i] ? icon('check') : icon(ic)}</span><b>${i + 1}. ${t}</b><small>${sub}</small></button>`).join('<i class="how-arrow"></i>')}</div>`;
    how.querySelectorAll('.how-step').forEach((b) => { b.onclick = () => { sfx.tap(); const i = +b.dataset.i; if (i === 0) startLesson(ho, 'lesson'); else if (i === 1) startLesson(ho, 'drill'); else show('opening', { id: ho.id, focus: 'path' }); }; });
    main.appendChild(how);
    const grid = h('section', 'tiles');
    const tiles = [
      ['book', 'Openings', `${OPENINGS.length} to master`, 'openings', 'c1'],
      ['knight', 'Play', `${BOTS.length} opponents`, 'play', 'c2'],
      ['search', 'Analyze', 'Review your Chess.com games', 'analyze', 'c3'],
      ['trophy', 'Achievements', `${Object.keys(P.achievements).length} of ${ACHIEVEMENTS.length}`, 'trophies', 'c4'],
    ];
    for (const [ic, t, sub, to, c] of tiles) {
      const b = h('button', 'tile ' + c, `<span class="ti">${icon(ic)}</span><b>${t}</b><small>${sub}</small>`);
      b.onclick = () => { sfx.tap(); show(to); };
      grid.appendChild(b);
    }
    main.appendChild(grid);
    const help = h('button', 'helpcard', `<span class="ti">${icon('bulb')}</span><div><b>New to chess words?</b><small>Opening, variation, Nf3, castle… explained simply.</small></div>${icon('next')}`);
    help.onclick = () => { sfx.tap(); showGlossary(); };
    main.appendChild(help);
    // mastery shelf
    const mastered = OPENINGS.filter((o) => mastery(o.id).title);
    const shelf = h('section', 'card');
    shelf.innerHTML = `<h3>Your openings</h3>` + (mastered.length
      ? mastered.map((o) => `<div class="row-line"><span>${esc(o.name)}</span>${masteryBadge(o.id)}</div>`).join('')
      : '<p class="muted">Win level 3 in any opening to earn your first title: Strong Beginner.</p>');
    main.appendChild(shelf);
    app.append(main, tabbar('home'));
  },

  openings({ filter = 'all', q = '' } = {}) {
    app.appendChild(header());
    const main = h('main', 'openings');
    main.innerHTML = `<h1>Openings</h1>
      <input class="search" placeholder="Search openings…" value="${esc(q)}">
      <div class="chips">${[['all', 'All'], ['w', 'As White'], ['b', 'As Black'], ['Gambits', 'Gambits'], ['progress', 'In progress']].map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="olist"></div>`;
    const list = main.querySelector('.olist');
    const render = () => {
      const query = main.querySelector('.search').value.toLowerCase();
      list.innerHTML = '';
      const items = OPENINGS.filter((o) => {
        if (query && !o.name.toLowerCase().includes(query) && !o.eco.toLowerCase().includes(query)) return false;
        if (filter === 'w' || filter === 'b') return o.side === filter;
        if (filter === 'Gambits') return o.family === 'Gambits';
        if (filter === 'progress') return P.openings[o.id] && (P.openings[o.id].lesson || P.openings[o.id].best);
        return true;
      });
      if (!items.length) list.innerHTML = '<p class="muted center">Nothing here yet.</p>';
      for (const o of items) {
        const p = P.openings[o.id];
        const best = p ? p.best : 0;
        const card = h('button', 'ocard');
        card.innerHTML = `<div class="ocard-top"><b>${esc(o.name)}</b><span class="eco">${o.eco}</span></div>
          <div class="ocard-mid">${sideIcon(o.side)}<span class="fam">${esc(o.family)}</span>${p && p.lesson ? `<span class="learned">${icon('check')}Learned</span>` : ''}</div>
          <div class="levelbar sm">${Array.from({ length: 10 }, (_, i) => `<i class="${i < best ? 'on' : ''}"></i>`).join('')}</div>
          <div class="ocard-bot"><small>Level ${best}/10</small>${masteryBadge(o.id)}</div>`;
        card.onclick = () => { sfx.tap(); show('opening', { id: o.id }); };
        list.appendChild(card);
      }
    };
    main.querySelector('.search').oninput = render;
    main.querySelectorAll('.chips button').forEach((b) => { b.onclick = () => { filter = b.dataset.f; main.querySelectorAll('.chips button').forEach((x) => x.classList.toggle('on', x === b)); render(); }; });
    render();
    app.append(main, tabbar('openings'));
  },

  opening({ id, focus }) {
    const o = OPENINGS.find((x) => x.id === id);
    if (!o) return show('openings');
    const p = openingProgress(id);
    const top = h('header', 'subhead', `<button class="icon-btn" aria-label="Back">${icon('back')}</button><b>${esc(o.name)}</b><button class="icon-btn" id="helpBtn" aria-label="Chess words explained">${icon('bulb')}</button>`);
    top.querySelector('button').onclick = goBack;
    top.querySelector('#helpBtn').onclick = showGlossary;
    const st = stepState(o);
    const nextL = nextLevel(o);
    const main = h('main', 'opening');
    main.innerHTML = `
      <section class="ohero ${o.side}">
        <div class="ohero-top">${sideIcon(o.side)}<span class="eco">${o.eco}</span>${masteryBadge(id)}</div>
        <p>${esc(o.blurb)}</p>
        <div class="core">${coreHtml(o)}</div>
        <button class="linkish" id="readMoves">${icon('bulb')}How do I read these moves?</button>
        <ul class="ideas">${o.ideas.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
      </section>
      <button class="film" id="watch"><canvas width="720" height="405"></canvas><span class="film-play">${PLAY}</span><span class="film-t"><b>Watch it in action</b><small>The moves, a sample win, how good it is · ${filmLength({ opening: o, show: o.show })}</small></span></button>
      <h3 class="path-title">Your 3 steps</h3>
      <div class="steps">
        <div class="step-row ${st.done[0] ? 'done' : ''} ${st.cur === 0 ? 'cur' : ''}"><span class="step-n">${st.done[0] ? icon('check') : 1}</span>
          <div class="step-t"><b>Learn the moves</b><small>We show every move with a green arrow. You just follow it.</small></div>
          <button class="btn ${st.cur === 0 ? 'primary' : 'ghost'} sm" id="learn">${p.lesson ? 'Again' : 'Start'}</button></div>
        <div class="step-row ${st.done[1] ? 'done' : ''} ${st.cur === 1 ? 'cur' : ''}"><span class="step-n">${st.done[1] ? icon('check') : 2}</span>
          <div class="step-t"><b>Practise from memory</b><small>The same moves, without arrows. No lives to lose.</small></div>
          <button class="btn ${st.cur === 1 ? 'primary' : 'ghost'} sm" id="drill">${p.drill ? 'Again' : 'Practise'}</button></div>
        <div class="step-row ${st.done[2] ? 'done' : ''} ${st.cur === 2 ? 'cur' : ''}"><span class="step-n">${p.best >= 10 ? icon('check') : 3}</span>
          <div class="step-t"><b>Play the levels</b><small>${p.best >= 10 ? 'All ten levels won!' : `A real game against a bot. Next: level ${nextL} of 10.`}</small></div>
          <button class="btn ${st.cur === 2 ? 'primary' : 'ghost'} sm" id="playNext">${p.best >= 10 ? 'Replay' : 'Play'}</button></div>
      </div>
      ${o.variations && o.variations.length ? `<details class="more"${p.lesson ? ' open' : ''}><summary><div><b>Variations</b><small>${o.variations.length} other ways this opening can go · for later</small></div>${icon('next')}</summary>
      <p class="muted path-sub">Your opponent does not always answer the same way. Each variation is one of the answers you will meet. Learn them one at a time.</p>
      <div class="vars">${o.variations.map((v, i) => {
        const vp = (p.vars || {})[v.id] || {};
        return `<div class="var-card${vp.lesson ? ' done' : ''}">
          <div class="var-head"><b>${esc(v.name)}</b><button class="var-watch" data-vw="${i}" aria-label="Watch ${esc(v.name)}">${PLAY}Watch</button>${vp.drill ? `<span class="learned">${icon('check')}Mastered</span>` : vp.lesson ? `<span class="learned">${icon('check')}Learned</span>` : ''}</div>
          <div class="core var-moves">${movesHtml(v.moves, o.side, o.coreLen)}</div>
          <p class="var-idea">${esc(v.idea)}</p>
          <div class="row2"><button class="btn primary sm" data-vl="${i}">${icon('book')}${vp.lesson ? 'Review' : 'Learn'}</button><button class="btn ghost sm" data-vd="${i}">${icon('layers')}Drill</button><button class="btn ghost sm" data-vp="${i}">${icon('sword')}Play</button></div>
        </div>`;
      }).join('')}</div></details>` : ''}
      <h3 class="path-title" id="pathTitle">The 10 levels</h3>
      <p class="muted path-sub">Win a level to unlock the next one. Each opponent is a little stronger. You can play any variation.</p>
      <div class="path"></div>`;
    main.querySelector('#learn').onclick = () => startLesson(o, 'lesson');
    main.querySelector('#readMoves').onclick = showGlossary;
    main.querySelector('#watch').onclick = () => { sfx.tap(); show('watch', { id }); };
    main.querySelectorAll('[data-vw]').forEach((b) => { b.onclick = () => { sfx.tap(); show('watch', { id, variation: o.variations[+b.dataset.vw].id }); }; });
    drawPoster(main.querySelector('.film canvas'), { opening: o, show: o.show }).catch(() => {});
    main.querySelector('#playNext').onclick = () => levelSheet(o, nextL);
    main.querySelector('#drill').onclick = () => startLesson(o, 'drill');
    main.querySelectorAll('[data-vl]').forEach((b) => { b.onclick = () => startLesson(o, 'lesson', o.variations[+b.dataset.vl].id); });
    main.querySelectorAll('[data-vp]').forEach((b) => { b.onclick = () => { setLevelVar(o, o.variations[+b.dataset.vp].id); levelSheet(o, nextLevel(o)); }; });
    main.querySelectorAll('[data-vd]').forEach((b) => { b.onclick = () => startLesson(o, 'drill', o.variations[+b.dataset.vd].id); });
    const path = main.querySelector('.path');
    for (let L = 1; L <= 10; L++) {
      const lv = o.levels[L - 1];
      const unlocked = isLevelUnlocked(id, L);
      const done = p.best >= L;
      const stars = (p.levels[L] && p.levels[L].stars) || 0;
      const mile = MILESTONES.find((m) => m.level === L);
      const botP = botById(LEVEL_BOTS[L - 1]);
      const node = h('div', `pnode ${L % 2 ? 'l' : 'r'} ${done ? 'done' : unlocked ? 'open' : 'locked'} ${!done && unlocked ? 'current' : ''} ${mile ? 'has-mile' : ''}`);
      node.innerHTML = `
        <button class="pcircle" aria-label="Level ${L}">${done ? icon('check') : unlocked ? L : icon('lock')}</button>
        <div class="pinfo"><b>Level ${L}</b><small class="pbot"><img src="${botP.img}" alt="">${esc(botP.name)} · ${levelWord(lv.elo)}</small>
          <div class="pstars">${[1, 2, 3].map((i) => `<span class="${i <= stars ? 'on' : ''}">${icon('star')}</span>`).join('')}</div>
          ${done ? `<small class="var">${esc(lv.label)}</small>` : ''}</div>
        ${mile ? `<div class="pmile ${done ? 'got' : ''}">${icon(mile.icon)}${mile.title}</div>` : ''}`;
      node.querySelector('.pcircle').onclick = () => { if (unlocked) levelSheet(o, L); else { sfx.wrong(); toast({ icon: 'lock', name: `Level ${L} is locked`, desc: `Beat level ${L - 1} first.` }); } };
      path.appendChild(node);
    }
    app.append(top, main);
    if (focus === 'path') requestAnimationFrame(() => main.querySelector('#pathTitle').scrollIntoView({ block: 'start' }));
  },

  /** The cinematic video of an opening or of one variation. */
  watch({ id, variation }) {
    const o = OPENINGS.find((x) => x.id === id);
    if (!o) return show('openings');
    const v = variation && (o.variations || []).find((x) => x.id === variation);
    current = openWatch(app, {
      opening: o, variation: v, show: v ? null : o.show, onBack: goBack,
      onLearn: () => { sfx.tap(); stack.pop(); startLesson(o, 'lesson', v ? v.id : undefined); },
    });
  },

  play() {
    app.appendChild(header());
    const main = h('main', 'playsetup');
    let sel = BOTS.find((b) => b.id === (P.settings.lastBot || 'lila')) || BOTS[0];
    let elo = P.settings.lastElo || sel.elo;
    let color = P.settings.lastColor || 'w';
    const sg = P.savedGame;
    const sgBot = sg && BOTS.find((b) => b.id === sg.botId);
    main.innerHTML = `<h1>Play a bot</h1>
      ${sg && sgBot ? `<section class="card resume">
        ${portrait(sgBot)}
        <div><b>Unfinished game vs ${esc(sgBot.name)}</b><small>${eloLabel(sg.elo)} · you play ${sg.userColor === 'w' ? 'White' : 'Black'} · move ${Math.floor(sg.moves.length / 2) + 1}</small></div>
        <div class="resume-btns"><button class="btn primary" id="resume">Continue</button><button class="btn ghost" id="discard">New game</button></div>
      </section>` : ''}
      <div class="bots"></div>
      <section class="card setup">
        <div class="sel-bot"></div>
        <label class="slider"><span>Difficulty <b id="eloVal"></b></span><input type="range" id="elo" min="${MIN_ELO}" max="${MAX_ELO}" step="25"></label>
        <div class="elo-scale"><span>Beginner</span><span>Club</span><span>Expert</span><span>Master</span><span>Stockfish</span></div>
        <button class="btn ghost full-sf" id="fullsf">${icon('bolt')} Full-strength Stockfish</button>
        <div class="seg" id="color">${[['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(([k, l]) => `<button data-c="${k}">${k === 'r' ? icon('dice') : `<span class="side ${k}"><i></i></span>`}${l}</button>`).join('')}</div>
        ${assistControls()}
        <button class="btn primary big" id="go">Play!</button>
      </section>`;
    const botsEl = main.querySelector('.bots');
    const selEl = main.querySelector('.sel-bot');
    const eloIn = main.querySelector('#elo');
    const eloVal = main.querySelector('#eloVal');
    const drawSel = () => {
      const rec = P.bots[sel.id];
      selEl.innerHTML = `${portrait(sel, 'lg')}
        <div><b>${esc(sel.name)}</b><br><span class="tag">${esc(sel.style)} · ${sel.elo}</span><p>${esc(sel.bio)}</p>${rec ? `<small>Record vs you: ${rec.wins}W ${rec.draws}D ${rec.losses}L</small>` : ''}</div>`;
      botsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === sel.id));
    };
    for (const b of BOTS) {
      const btn = h('button', 'botchip', `${portrait(b)}<small>${esc(b.name.split(' ').slice(-1)[0] === 'Pawn' ? 'Pip' : b.name.split(' ')[0])}</small><i>${b.elo}</i>`);
      btn.dataset.id = b.id;
      btn.onclick = () => { sfx.tap(); sel = b; elo = b.elo; eloIn.value = elo; showElo(); drawSel(); };
      botsEl.appendChild(btn);
    }
    const showElo = () => { eloVal.textContent = eloLabel(elo); };
    eloIn.value = elo; showElo();
    eloIn.oninput = () => { elo = +eloIn.value; showElo(); };
    main.querySelector('#fullsf').onclick = () => { sfx.tap(); elo = FULL_STRENGTH; eloIn.value = elo; showElo(); };
    if (sg && sgBot) {
      main.querySelector('#resume').onclick = () => { sfx.tap(); show('game', { kind: 'free', botId: sg.botId, elo: sg.elo, userColor: sg.userColor, assists: sg.assists, resume: sg.moves }); };
      main.querySelector('#discard').onclick = () => { sfx.tap(); P.savedGame = null; save(); show('play', {}, { push: false }); };
    }
    const segs = main.querySelectorAll('#color button');
    const drawColor = () => segs.forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    segs.forEach((b) => { b.onclick = () => { color = b.dataset.c; drawColor(); }; });
    drawColor();
    drawSel();
    wireAssists(main);
    main.querySelector('#go').onclick = () => {
      P.settings.lastBot = sel.id; P.settings.lastElo = elo; P.settings.lastColor = color; save();
      const userColor = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
      startFree(sel, elo, userColor);
    };
    app.append(main, tabbar('play'));
  },

  analyze() {
    app.appendChild(header());
    const main = h('main', 'analyze');
    main.innerHTML = `<h1>Analyze games</h1>
      <section class="card">
        <h3>Import from Chess.com</h3>
        <div class="row2"><input id="user" class="search" placeholder="Chess.com username" value="${esc(P.settings.chesscom || '')}" autocapitalize="off" autocomplete="off"><button class="btn primary" id="fetch">Import</button></div>
        <div id="ccList" class="gamelist"></div>
      </section>
      <section class="card">
        <h3>Paste a PGN</h3>
        <textarea id="pgn" placeholder="[Event &quot;...&quot;]&#10;1. e4 e5 2. Nf3 ..."></textarea>
        <div class="row2"><select id="pgnColor" class="select"><option value="w">I played White</option><option value="b">I played Black</option></select><button class="btn" id="pgnGo">Analyze</button></div>
      </section>
      <section class="card">
        <h3>Your Opening Quest games</h3>
        <div id="myList" class="gamelist"></div>
      </section>`;
    const ccList = main.querySelector('#ccList');
    const fetchBtn = main.querySelector('#fetch');
    fetchBtn.onclick = async () => {
      const user = main.querySelector('#user').value.trim();
      if (!user) return;
      P.settings.chesscom = user; save();
      fetchBtn.disabled = true;
      ccList.innerHTML = '<p class="muted">Loading games…</p>';
      try {
        const games = await fetchRecentGames(user);
        P.stats.imported++;
        save();
        checkAchievements(achCtx()).forEach(toast);
        ccList.innerHTML = games.length ? '' : '<p class="muted">No recent games found.</p>';
        for (const g of games.slice(0, 40)) {
          const b = h('button', 'gitem', `<span class="res ${g.result}">${g.result === 'win' ? 'W' : g.result === 'draw' ? '½' : 'L'}</span>
            <div><b>vs ${esc(g.opponent)} ${g.opponentRating ? `(${g.opponentRating})` : ''}</b><small>${esc(g.opening || '')} · ${g.myColor === 'w' ? 'White' : 'Black'} · ${esc(g.timeClass || '')} · ${g.end ? g.end.toLocaleDateString() : ''}</small></div><span class="go">›</span>`);
          b.onclick = () => {
            try {
              const pg = parsePgn(g.pgn);
              show('review', { game: { moves: pg.moves, startFen: pg.startFen, userColor: g.myColor, title: `vs ${g.opponent}` } });
            } catch (e) { toast({ icon: 'alert', name: 'Could not read game', desc: e.message }); }
          };
          ccList.appendChild(b);
        }
      } catch (e) {
        ccList.innerHTML = `<p class="error">${esc(e.message || 'Could not reach Chess.com. Check your internet connection.')}</p>`;
      } finally { fetchBtn.disabled = false; }
    };
    main.querySelector('#pgnGo').onclick = () => {
      try {
        const pg = parsePgn(main.querySelector('#pgn').value);
        show('review', { game: { moves: pg.moves, startFen: pg.startFen, userColor: main.querySelector('#pgnColor').value, title: `${pg.headers.White || 'White'} vs ${pg.headers.Black || 'Black'}` } });
      } catch (e) { toast({ icon: 'alert', name: 'PGN problem', desc: e.message }); }
    };
    const my = main.querySelector('#myList');
    if (!P.games.length) my.innerHTML = '<p class="muted">Games you play here appear in this list.</p>';
    for (const g of P.games.slice(0, 20)) {
      const b = h('button', 'gitem', `<span class="res ${g.result}">${g.result === 'win' ? 'W' : g.result === 'draw' ? '½' : 'L'}</span>
        <div><b>${esc(g.title)}</b><small>vs ${esc(g.bot)} (${g.elo}) · ${Math.ceil(g.moves.length / 2)} moves · ${new Date(g.date).toLocaleDateString()}</small></div><span class="go">›</span>`);
      b.onclick = () => show('review', { game: g });
      my.appendChild(b);
    }
    app.append(main, tabbar('analyze'));
  },

  review({ game }) {
    current = openReview(app, game, { engines: engines(), exit: goBack, ctx: achCtx, toast });
  },

  trophies() {
    app.appendChild(header());
    const main = h('main', 'trophies');
    const got = ACHIEVEMENTS.filter((a) => P.achievements[a.id]).length;
    main.innerHTML = `<h1>Achievements</h1>
      <section class="card stats">
        <div><b>${got}/${ACHIEVEMENTS.length}</b><small>Achievements</small></div>
        <div><b>${OPENINGS.filter((o) => (P.openings[o.id] || {}).best >= 10).length}</b><small>Mastered</small></div>
        <div><b>${P.stats.levelWins}</b><small>Levels won</small></div>
        <div><b>${P.rating}</b><small>Rating</small></div>
      </section>
      <div class="achgrid">${ACHIEVEMENTS.map((a) => `<div class="ach ${P.achievements[a.id] ? 'got' : ''}"><div class="medal">${icon(P.achievements[a.id] ? a.icon : 'lock')}</div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`).join('')}</div>
      <h3>Opening titles</h3>
      <section class="card">${OPENINGS.filter((o) => mastery(o.id).best > 0).map((o) => `<div class="row-line"><span>${esc(o.name)}</span><span>Lv ${mastery(o.id).best} ${masteryBadge(o.id)}</span></div>`).join('') || '<p class="muted">Win levels to earn titles: Strong Beginner (level 3), Intermediate (5), Advanced (8) and Master (10).</p>'}</section>`;
    app.append(main, tabbar('trophies'));
  },

  settings() {
    const top = h('header', 'subhead', `<button class="icon-btn" aria-label="Back">${icon('back')}</button><b>Profile & settings</b><span></span>`);
    top.querySelector('button').onclick = goBack;
    const main = h('main', 'settings');
    main.innerHTML = `
      <section class="card"><h3>Your name</h3><input id="name" class="search" maxlength="18" value="${esc(P.name)}"></section>
      <section class="card"><h3>Appearance</h3><div class="seg" id="appPick"><button data-m="dark">Dark</button><button data-m="light">Light</button><button data-m="system">Phone</button></div><p class="muted small">Phone follows your phone's light or dark setting.</p></section>
      <section class="card"><h3>Board & pieces</h3><div id="themeSlot"></div></section>
      <section class="card"><h3>Game</h3>
        <label class="switch"><input type="checkbox" id="snd" ${P.settings.sound ? 'checked' : ''}><span>Sound <small>Move, capture, check and game sounds</small></span></label>
        <label class="switch"><input type="checkbox" data-s="liveAnalysis" ${P.settings.liveAnalysis !== false ? 'checked' : ''}><span>Analysis during the game <small>Move grades, advantage bar and better-move arrows after the opening. Off: only at the end, in the review.</small></span></label>
        <label class="switch"><input type="checkbox" data-s="hints" ${P.settings.hints !== false ? 'checked' : ''}><span>Hint button <small>Show the Hint button in games</small></span></label>
        <label class="switch"><input type="checkbox" data-s="confirmMove" ${P.settings.confirmMove ? 'checked' : ''}><span>Confirm moves <small>Tap Play to send each move, or Cancel to take it back</small></span></label>
        <label class="switch"><input type="checkbox" data-s="premove" ${P.settings.premove ? 'checked' : ''}><span>Premoves <small>Queue your next move while the bot is thinking</small></span></label>
        <div class="set-row"><span>Piece animation<small>How pieces glide between squares</small></span><div class="seg" id="animPick">${['off', 'fast', 'normal', 'slow'].map((a) => `<button data-a="${a}">${a[0].toUpperCase() + a.slice(1)}</button>`).join('')}</div></div>
        <div class="set-row"><span>Hold to draw arrows<small>Hold a square, then drag to draw an arrow (let go on the same square for a circle). Tap the board to clear.</small></span><div class="seg" id="holdPick">${[['short', '0.6 s'], ['medium', '1.2 s'], ['long', '2 s']].map(([v, l]) => `<button data-h="${v}">${l}</button>`).join('')}</div></div>
        <label class="switch"><input type="checkbox" id="vib" ${P.settings.vibrate ? 'checked' : ''}><span>Vibration</span></label>
      </section>
      <section class="card"><h3>Default help in games</h3>${assistControls()}</section>
      <section class="card"><h3>Share & feedback</h3>
        <p class="muted small">Enjoying the app? Send it to a friend. You can edit the message first.</p>
        <textarea id="shareMsg" class="share-msg" aria-label="Share message">${esc(DEFAULT_SHARE)}</textarea>
        <div class="btn-col">
          <button class="btn primary" id="shareBtn">${icon('handshake')}Share Opening Quest</button>
          <button class="btn ghost" id="fbBtn">${icon('bulb')}Send feedback or report a bug</button>
          <button class="btn ghost" id="rateBtn">${icon('star')}Rate on Google Play</button>
          <button class="btn ghost" id="tourBtn">${icon('compass')}Show the welcome tour</button>
          <button class="btn ghost" id="glossBtn">${icon('bulb')}Chess words explained</button>
        </div></section>
      <section class="card danger"><h3>Reset</h3><p class="muted">Delete all progress, XP and achievements on this phone.</p><button class="btn ghost" id="reset">Reset progress</button></section>
      <p class="muted center small">Opening Quest is free software (GPL-3.0) · <a href="https://github.com/deon20p-sudo/opening-quest" target="_blank" rel="noopener">Source code</a> · <a href="https://deon20p-sudo.github.io/opening-quest/privacy-policy.html" target="_blank" rel="noopener">Privacy</a><br>Stockfish 17.1 (GPLv3) · chessground (GPLv3) · chess.js (BSD) · piece sets from Lichess · sounds from Kenney (CC0)<br>Chess.com import uses their public API. Not affiliated with Chess.com.</p>`;
    main.querySelector('#name').onchange = (e) => { P.name = e.target.value.trim() || 'Player'; save(); };
    main.querySelector('#themeSlot').appendChild(themePicker());
    const mp = main.querySelectorAll('#appPick button');
    const drawApp = () => mp.forEach((b) => b.classList.toggle('on', b.dataset.m === (P.settings.appearance || 'dark')));
    mp.forEach((b) => { b.onclick = () => { setAppearance(b.dataset.m); drawApp(); sfx.tap(); }; });
    drawApp();
    main.querySelector('#snd').onchange = (e) => { P.settings.sound = e.target.checked; save(); sfx.tap(); };
    main.querySelector('#vib').onchange = (e) => { P.settings.vibrate = e.target.checked; save(); };
    main.querySelectorAll('[data-s]').forEach((x) => { x.onchange = () => { P.settings[x.dataset.s] = x.checked; save(); sfx.tap(); }; });
    const ap = main.querySelectorAll('#animPick button');
    const drawAnim = () => ap.forEach((b) => b.classList.toggle('on', b.dataset.a === (P.settings.animation || 'normal')));
    ap.forEach((b) => { b.onclick = () => { P.settings.animation = b.dataset.a; save(); drawAnim(); sfx.tap(); }; });
    drawAnim();
    const hp = main.querySelectorAll('#holdPick button');
    const drawHold = () => hp.forEach((b) => b.classList.toggle('on', b.dataset.h === (P.settings.arrowHold || 'long')));
    hp.forEach((b) => { b.onclick = () => { P.settings.arrowHold = b.dataset.h; save(); drawHold(); sfx.tap(); }; });
    drawHold();
    wireAssists(main);
    main.querySelector('#shareBtn').onclick = async () => {
      const r = await shareText(main.querySelector('#shareMsg').value.trim() || DEFAULT_SHARE);
      if (r === 'copied') toast({ icon: 'check', name: 'Copied', desc: 'The message and link are copied. Paste them anywhere.' });
      else if (r === 'failed') toast({ icon: 'alert', name: 'Could not share', desc: STORE_URL });
    };
    main.querySelector('#rateBtn').onclick = () => openExternal(STORE_URL);
    main.querySelector('#tourBtn').onclick = () => showOnboarding();
    main.querySelector('#glossBtn').onclick = showGlossary;
    main.querySelector('#fbBtn').onclick = () => {
      let kind = 'idea', text = '';
      modal({
        icon: 'bulb', title: 'Send feedback',
        body: `<p class="muted">Ideas, bugs, a wrong move in a lesson — everything helps. It opens your email app with the message ready to send.</p>
          <div class="seg" id="fbKind"><button data-k="idea" class="on">Suggestion</button><button data-k="bug">Bug</button></div>
          <textarea id="fbText" class="share-msg" placeholder="What happened, or what would you like?" aria-label="Your feedback"></textarea>`,
        buttons: [
          { label: 'Write email', primary: true, run: () => openExternal(feedbackMail(kind, text)) },
          { label: 'Cancel' },
        ],
      });
      const m = document.getElementById('modal');
      m.querySelector('#fbText').oninput = (e) => { text = e.target.value; };
      m.querySelectorAll('#fbKind button').forEach((b) => { b.onclick = () => { kind = b.dataset.k; m.querySelectorAll('#fbKind button').forEach((x) => x.classList.toggle('on', x === b)); }; });
    };
    main.querySelector('#reset').onclick = () => modal({
      icon: 'alert', tone: 'bad', title: 'Delete all progress?', body: '<p>XP, levels, stars, achievements and saved games on this phone will be deleted. This cannot be undone.</p>',
      buttons: [{ label: 'Delete everything', primary: true, run: () => { resetAll(); stack.length = 0; show('home'); } }, { label: 'Cancel' }],
    });
    app.append(top, main);
  },
};

// ---------- assists (help) controls ----------
function assistControls() {
  const s = P.settings;
  const off = !s.assistArrows && !s.assistEval && !s.assistCoach;
  return `<div class="assists">
    <label class="switch master"><input type="checkbox" data-a="none" ${off ? 'checked' : ''}><span><b>No help</b><small>No arrows, eval bar or coach tips until the game ends. Then you can review.</small></span></label>
    <label class="switch"><input type="checkbox" data-a="assistArrows" ${s.assistArrows ? 'checked' : ''}><span>Arrow aid <small>Opening arrows, better-move arrows, hints</small></span></label>
    <label class="switch"><input type="checkbox" data-a="assistEval" ${s.assistEval ? 'checked' : ''}><span>Advantage bar <small>Shows who is ahead after every move</small></span></label>
    <label class="switch"><input type="checkbox" data-a="assistCoach" ${s.assistCoach ? 'checked' : ''}><span>Coach tips <small>Move grades and bot advice</small></span></label>
  </div>`;
}
function wireAssists(root) {
  const boxes = root.querySelectorAll('.assists input');
  const sync = () => {
    const off = !P.settings.assistArrows && !P.settings.assistEval && !P.settings.assistCoach;
    boxes.forEach((b) => { b.checked = b.dataset.a === 'none' ? off : !!P.settings[b.dataset.a]; });
  };
  boxes.forEach((b) => {
    b.onchange = () => {
      if (b.dataset.a === 'none') {
        const on = !b.checked;
        P.settings.assistArrows = P.settings.assistEval = P.settings.assistCoach = on;
      } else P.settings[b.dataset.a] = b.checked;
      save();
      sync();
    };
  });
}
const currentAssists = () => ({ arrows: P.settings.assistArrows, eval: P.settings.assistEval, coach: P.settings.assistCoach });

// ---------- starting games ----------
function coreHtml(o) {
  const mv = o.levels[9].moves.slice(0, o.coreLen);
  return mv.map((m, i) => `${i % 2 === 0 ? `<i>${i / 2 + 1}.</i>` : ''}<span class="${(i % 2 === 0 ? 'w' : 'b') === o.side ? 'you' : ''}">${esc(m)}</span>`).join(' ');
}

function gameEnv(cfgFactory) {
  return {
    engines: engines(),
    exit: goBack,
    toast, modal, confetti, ctx: achCtx,
    review: (game) => { show('review', { game: { ...game, startFen: undefined } }); },
    retry: () => { const top = stack[stack.length - 1]; show(top.name, top.params, { push: false }); },
    next: cfgFactory,
  };
}

function startLesson(o, mode, variation) {
  show('game', { kind: 'lesson', id: o.id, mode, variation });
}

/** A move list with the learner's moves highlighted; the opening's own moves are dimmed. */
function movesHtml(mv, side, skip = 0) {
  return mv.map((m, i) => `${i % 2 === 0 ? `<i>${i / 2 + 1}.</i>` : ''}<span class="${(i % 2 === 0 ? 'w' : 'b') === side ? 'you' : ''}${i < skip ? ' pre' : ''}">${esc(m)}</span>`).join(' ');
}

function startLevel(o, level) {
  show('game', { kind: 'level', id: o.id, level, assists: currentAssists(), variation: levelVarChoice(o) });
}

/** Which line the level bots follow in this opening: 'level' (each level's own), 'random', or a variation id. */
function levelVarChoice(o) {
  // 'any' (the default): the bot follows whichever variation the player's moves lead into
  if (!P.settings.levelVarAny) { // one-time: the old default 'level' becomes 'any'
    const lv = P.settings.levelVar || {};
    for (const k of Object.keys(lv)) if (lv[k] === 'level') delete lv[k];
    P.settings.levelVarAny = true;
  }
  const has = (o.variations || []).length > 0;
  const c = (P.settings.levelVar || {})[o.id] || (has ? 'any' : 'level');
  return c === 'level' || ((c === 'any' || c === 'random') && has) || (o.variations || []).some((v) => v.id === c) ? c : has ? 'any' : 'level';
}
function setLevelVar(o, c) { P.settings.levelVar = { ...(P.settings.levelVar || {}), [o.id]: c }; save(); }

/** The highest level the player can start now. */
function nextLevel(o) { let L = 1; while (L < 10 && isLevelUnlocked(o.id, L + 1)) L++; return L; }

function levelSheet(o, L) {
  const lv = o.levels[L - 1];
  const botP = botById(LEVEL_BOTS[L - 1]);
  const prog = openingProgress(o.id).levels[L];
  const mile = MILESTONES.find((m) => m.level === L);
  modal({
    img: botP.img,
    title: `Level ${L} · ${botP.name}`,
    body: `<p class="lv-diff"><span class="diff">${levelWord(lv.elo)}</span> rating ${lv.elo} · you play ${o.side === 'w' ? 'White' : 'Black'}</p>
      <ol class="lv-how"><li><b>Play the opening.</b> Make the ${esc(o.name)} moves you learned. Any variation is fine.</li><li><b>Win the game.</b> After the opening you are on your own against ${esc(botP.name)}.</li></ol>
      <p class="lv-lives"><span class="g-hearts"><span class="on"></span><span class="on"></span><span class="on"></span></span>You have 3 lives. A move that is not part of the opening costs one.</p>
      ${mile ? `<p class="mile-note">Win to earn the title <b>${mile.title}</b> in this opening.</p>` : ''}
      ${prog ? `<p>Best result: ${prog.stars} of 3 stars</p>` : ''}
      <details class="more sheet-more"><summary><div><b>Options</b><small>Arrows, coach and the bot's opening line</small></div>${icon('next')}</summary>
      ${(o.variations || []).length ? `<label class="sheet-var"><span>Choose bot opening line</span><select id="lvVar">
        <option value="any">Any variation — you choose as you play</option>
        <option value="level">Level ${L}'s own line (${esc(lv.label)})</option>
        ${o.variations.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}
        <option value="random">Random variation</option>
      </select></label>` : ''}
      <div class="sheet-assists">${assistControls()}</div></details>`,
    buttons: [
      { label: 'Start level', primary: true, run: () => { const sel = document.getElementById('lvVar'); if (sel) setLevelVar(o, sel.value); startLevel(o, L); } },
      { label: 'Cancel' },
    ],
  });
  wireAssists(document.getElementById('modal'));
  const sel = document.getElementById('lvVar');
  if (sel) sel.value = levelVarChoice(o);
}

/** "1850" or "Stockfish · full strength" at the top of the slider. */
function eloLabel(elo) { return elo >= FULL_STRENGTH ? 'Stockfish · full strength' : String(elo); }

function startFree(bot, elo, userColor) {
  show('game', { kind: 'free', botId: bot.id, elo, userColor, assists: currentAssists() });
}

SCREENS.game = (params) => {
  let cfg;
  if (params.kind === 'lesson') {
    const o = OPENINGS.find((x) => x.id === params.id);
    // lessons teach the standard main line (curated where the engine's top line is a sideline)
    const variation = params.variation && (o.variations || []).find((v) => v.id === params.variation);
    const mainLine = variation ? variation.moves : o.main || o.levels[9].moves;
    cfg = {
      mode: params.mode, opening: o, variation, line: mainLine, userColor: o.side,
      bot: { name: 'Coach Lila', img: botById('lila').img, color: '#5ad1a4', style: params.mode === 'drill' ? 'Drill' : 'Lesson', lines: botById('lila').lines },
      elo: 1200, assists: { arrows: params.mode === 'lesson', eval: true, coach: true },
      title: o.name, subtitle: `${params.mode === 'drill' ? 'Drill' : 'Lesson'} · ${variation ? variation.name : params.mode === 'drill' ? 'from memory' : 'main line'}`,
    };
  } else if (params.kind === 'level') {
    const o = OPENINGS.find((x) => x.id === params.id);
    const lv = o.levels[params.level - 1];
    const vs = o.variations || [];
    const variation = params.variation === 'random' && vs.length ? vs[Math.floor(Math.random() * vs.length)] : vs.find((v) => v.id === params.variation);
    const any = params.variation === 'any' && vs.length > 0;
    cfg = {
      mode: 'level', opening: o, level: params.level, line: variation ? variation.moves : any ? vs[0].moves : lv.moves, userColor: o.side, variation, anyLine: any,
      // every line the player may follow: the chosen one first, then the variations, then the level and main lines
      alts: [...(variation ? [variation] : []), ...vs.filter((v) => v !== variation),
        { name: '', moves: lv.moves }, ...(o.main ? [{ name: '', moves: o.main }] : []), { name: '', moves: o.levels[9].moves }],
      bot: botById(LEVEL_BOTS[params.level - 1]), elo: lv.elo, assists: params.assists,
      title: o.name, subtitle: `Level ${params.level} of 10${variation ? ` · ${variation.name}` : any ? ' · any variation' : ''}`,
    };
  } else {
    const bot = botById(params.botId);
    cfg = { mode: 'free', line: [], userColor: params.userColor, bot, botId: params.botId, elo: params.elo, assists: params.assists, resume: params.resume, title: `vs ${bot.name}`, subtitle: params.elo >= FULL_STRENGTH ? 'Stockfish · full strength' : `${params.elo} rating` };
  }
  const env = gameEnv((next) => {
    if (next.mode === 'level') {
      const o = cfg.opening;
      const L = Math.min(10, next.level);
      if (!isLevelUnlocked(o.id, L)) return show('opening', { id: o.id });
      // replace the current game screen in history
      stack.pop();
      show('game', { kind: 'level', id: o.id, level: L, assists: currentAssists(), variation: levelVarChoice(o) });
    } else if (next.mode === 'drill') {
      stack.pop();
      show('game', { kind: 'lesson', id: cfg.opening.id, mode: 'drill', variation: cfg.variation && cfg.variation.id });
    }
  });
  env.review = (game) => { stack.pop(); show('review', { game }); };
  current = openGame(app, cfg, env);
};

function applyBoardTheme() { applyTheme(); }

// ---------- boot ----------
async function boot() {
  try {
    const r = await fetch('data/openings.json');
    const data = await r.json();
    OPENINGS = data.openings;
    LEVEL_ELO = data.levelElo;
    try {
      const vars = await (await fetch('data/variations.json')).json();
      for (const o of OPENINGS) o.variations = vars[o.id] || [];
    } catch { for (const o of OPENINGS) o.variations = []; }
    try {
      const films = await (await fetch('data/showcase.json')).json();
      for (const o of OPENINGS) o.show = films[o.id];
    } catch { /* the videos then show the moves only */ }
  } catch (e) {
    app.innerHTML = `<p class="error center">Could not load openings: ${esc(e.message)}</p>`;
    return;
  }
  touchStreak();
  save();
  applyBoardTheme();
  checkAchievements(achCtx());
  show('home');
  maybeShowOnboarding();
  checkForUpdate().then(() => { // the answer can arrive while the home screen is open
    const home = app.querySelector('main.home');
    if (!home || home.querySelector('.updatecard')) return;
    const c = updateCard();
    if (c) home.prepend(c);
  });
  // warm up the engines in the background so the first game starts instantly
  setTimeout(() => engines(), 400);
}
boot();

window.__oq = { P, OPENINGS: () => OPENINGS, show, engines, stack, get current() { return current; } };
void LEVEL_ELO;
