// Plain-language help for people who are new to chess: moves said in words,
// difficulty words for ratings, and a small dictionary of the words the app uses.
import { Chess } from './vendor/chess.mjs';

const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** "Nf3" -> "Move your knight from g1 to f3". Returns '' when the move is not legal in this position. */
export function sayMove(fen, san) {
  let m = null;
  try { m = new Chess(fen).move(san); } catch { m = null; }
  if (!m) return '';
  if (m.san.startsWith('O-O-O')) return 'Castle long: move your king two squares towards the far rook';
  if (m.san.startsWith('O-O')) return 'Castle: move your king two squares towards the near rook';
  const end = m.san.includes('#') ? ' — checkmate!' : m.san.includes('+') ? ' — check!' : '';
  if (m.captured) return `Take the ${PIECE[m.captured]} on ${m.to} with your ${PIECE[m.piece]}${end}`;
  return `Move your ${PIECE[m.piece]} from ${m.from} to ${m.to}${end}`;
}

/** A plain word for how strong an opponent with this rating is. */
export function levelWord(elo) {
  if (elo < 600) return 'very easy';
  if (elo < 900) return 'easy';
  if (elo < 1300) return 'medium';
  if (elo < 1700) return 'hard';
  if (elo < 2100) return 'very hard';
  return 'expert';
}

export const GLOSSARY = [
  ['Opening', 'The first few moves of a chess game. Good openings get your pieces out fast and keep your king safe.'],
  ['Variation', 'One of the different ways an opening can continue. Same start, different follow-up moves.'],
  ['Line', 'A fixed series of moves. "The bot plays this line" means it plays those exact moves.'],
  ['Lesson', 'The app shows you each move of the opening with a green arrow. You just follow it.'],
  ['Drill', 'The same moves as the lesson, but without arrows. You play them from memory.'],
  ['Level', 'A real game against an opponent. First play the opening moves, then try to win.'],
  ['Lives', 'In a level you have 3 lives. A move that is not part of the opening costs one life.'],
  ['Rating', 'A number that shows how strong a player is. 400 is a beginner, 1200 is a club player, 2000+ is an expert.'],
  ['Check', 'The king is attacked and must get out of danger right away.'],
  ['Checkmate', 'The king is attacked and cannot escape. The game is over.'],
  ['Castle', 'A special move: the king moves two squares towards a rook and the rook jumps over it. It keeps your king safe.'],
  ['Gambit', 'An opening where you give up a pawn on purpose to attack faster.'],
  ['Centre', 'The four squares in the middle of the board: d4, e4, d5 and e5. Pieces are strongest there.'],
  ['Develop', 'To move a piece off its starting square to a square where it does something.'],
];

export const NOTATION = [
  ['e4', 'A pawn moves to the square e4. Pawn moves have no letter in front.'],
  ['Nf3', 'N = knight. The knight moves to f3.'],
  ['Bc4', 'B = bishop. R = rook, Q = queen, K = king.'],
  ['exd5', 'x = takes. The pawn from the e-file takes on d5.'],
  ['O-O', 'Castle on the short side. O-O-O is castling on the long side.'],
  ['Qh5+', '+ = check. # = checkmate.'],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The body of the "Chess words explained" sheet. */
export function glossaryHtml() {
  return `<div class="gloss">
    <h4>How to find a square</h4>
    <p>Every square has a name: a letter (a–h, left to right) and a number (1–8, bottom to top). The letters and numbers are printed on the edge of the board.</p>
    <h4>How moves are written</h4>
    ${NOTATION.map(([k, v]) => `<div class="gl"><b class="mono">${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}
    <h4>Words in this app</h4>
    ${GLOSSARY.map(([k, v]) => `<div class="gl"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}
  </div>`;
}
