// First-launch walkthrough: a few swipeable cards with Skip. Shown once; can be replayed from Settings.
import { P, save } from './progress.js';
import { icon } from './icons.js';

const SLIDES = [
  { icon: 'knight', title: 'Welcome to Opening Quest', text: 'Learn 46 chess openings and their main variations, one move at a time, then prove them against bots.' },
  { icon: 'book', title: 'Learn, then drill', text: 'Open any opening and tap <b>Learn</b>: the green arrow shows each move and Coach Lila explains it. <b>Drill</b> tests you from memory. Every variation has its own lesson and drill.' },
  { icon: 'trophy', title: '10 levels per opening', text: 'Tap a level and <b>choose the bot\'s opening line</b>. Play your side of the book moves (three lives for mistakes), then beat the bot. Stars and titles unlock as you climb.' },
  { icon: 'sword', title: 'Play any bot', text: 'The <b>Play</b> tab has 9 bots from 400 up to full-strength Stockfish. Leave mid-game and it\'s saved for later.' },
  { icon: 'chart', title: 'Analyse your games', text: 'In <b>Analyze</b>, import your Chess.com games or paste a PGN. Stockfish finds your mistakes and the better move.' },
  { icon: 'palette', title: 'Make it yours', text: 'Boards, piece sets, light mode, sounds, hints and analysis can all be changed in <b>Settings</b> (your avatar at the top).' },
];

export function maybeShowOnboarding() { if (!P.settings.onboarded) showOnboarding(); }

export function showOnboarding() {
  let i = 0;
  const el = document.createElement('div');
  el.className = 'onb';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Welcome tour');
  const finish = () => { P.settings.onboarded = true; save(); el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  const draw = () => {
    const s = SLIDES[i], last = i === SLIDES.length - 1;
    el.innerHTML = `<div class="onb-card">
      <button class="onb-skip" ${last ? 'hidden' : ''}>Skip</button>
      <div class="onb-icon">${icon(s.icon)}</div>
      <h2>${s.title}</h2>
      <p aria-live="polite">${s.text}</p>
      <div class="onb-dots">${SLIDES.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="onb-btns">
        ${i ? '<button class="btn ghost onb-back">Back</button>' : ''}
        <button class="btn primary onb-next">${last ? 'Let\'s play!' : 'Next'}</button>
      </div></div>`;
    el.querySelector('.onb-skip').onclick = finish;
    el.querySelector('.onb-next').onclick = () => { if (last) finish(); else { i++; draw(); } };
    const back = el.querySelector('.onb-back');
    if (back) back.onclick = () => { i--; draw(); };
  };
  // swipe left / right
  let x0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (dx < -50 && i < SLIDES.length - 1) { i++; draw(); } else if (dx > 50 && i > 0) { i--; draw(); }
  });
  draw();
  document.body.appendChild(el);
}
