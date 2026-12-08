// Quorum game rules and the room state machine.
// The server runs this as the authority. quorum/index.html carries a copy for offline play:
// when you change this file, rebuild the page so the two stay the same.
export const TIMER = 10000;                       // answer window, ms
export const T = { lobby: 6500, intro: 2600, lead: 1300, reveal: 9500, finalIntro: 3000, duelIntro: 2200, endHold: 8400, overKeep: 120000 };
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const modeFor = (n) => (n >= 4 ? 'normal' : n === 3 ? 'final' : n === 2 ? 'duel' : 'over');
const meanT = (l) => l.reduce((s, x) => s + x.t, 0) / l.length;

/* Decide a round. answers: [{id, choice:'a'|'b'|null, t}] for everyone still in. */
export function resolve(answers, mode) {
  const timedOut = answers.filter(x => !x.choice).map(x => x.id);
  const act = answers.filter(x => x.choice);
  const A = act.filter(x => x.choice === 'a'), B = act.filter(x => x.choice === 'b');
  const base = { counts: { a: A.length, b: B.length }, out: timedOut.slice(), side: null, winner: null };
  if (act.length === 0) return { ...base, kind: 'void', out: [] };                 // nobody answered: ask again
  if (act.length === 1) return { ...base, kind: 'lastStanding', winner: act[0].id };
  if (act.length === 2) {
    if (mode === 'duel') { const [x, y] = act; const w = x.t <= y.t ? x : y, l = w === x ? y : x; return { ...base, kind: 'duel', winner: w.id, out: [...timedOut, l.id] }; }
    return { ...base, kind: 'toDuel' };
  }
  if (act.length === 3) {
    if (mode === 'final') {
      if (A.length === 1 || B.length === 1) {                                       // 2 v 1: the odd one out wins
        const odd = A.length === 1 ? A[0] : B[0];
        return { ...base, kind: 'finalWin', winner: odd.id, side: odd.choice, out: [...timedOut, ...act.filter(x => x.id !== odd.id).map(x => x.id)] };
      }
      return { ...base, kind: 'finalAgain' };
    }
    return { ...base, kind: 'toFinal' };
  }
  if (!A.length || !B.length) return { ...base, kind: 'unanimous', side: A.length ? 'a' : 'b' };
  if (A.length === B.length) {
    if (act.length === 4) return { ...base, kind: 'replay4' };                      // 2 v 2 at four: nobody leaves
    const side = meanT(A) <= meanT(B) ? 'a' : 'b';                                  // dead even: quicker side stays
    return { ...base, kind: 'tieSpeed', side, out: [...timedOut, ...(side === 'a' ? B : A).map(x => x.id)] };
  }
  const side = A.length > B.length ? 'a' : 'b';
  return { ...base, kind: 'majority', side, out: [...timedOut, ...(side === 'a' ? B : A).map(x => x.id)] };
}

/* A hidden player's answer. pA is the share expected to pick option a. */
export function botAnswer(pA, mode) {
  if (mode === 'normal' && Math.random() < 0.005) return { choice: null, t: TIMER };
  const p = mode === 'normal' ? clamp(pA, .08, .92) : .5;
  const t = mode === 'duel' ? rand(900, 4200) : 1000 + Math.pow(Math.random(), 1.5) * 6200;
  return { choice: Math.random() < p ? 'a' : 'b', t };
}
export const roomLean = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.11;

export const blankStats = () => ({ games: 0, wins: 0, finals: 0, finalsWon: 0, rounds: 0, split: 0, inMaj: 0, ansTime: 0, ansCount: 0, points: 0 });
export function applySummary(st, s) {
  st.games++; if (s.won) st.wins++; if (s.final) st.finals++; if (s.won && s.final) st.finalsWon++;
  st.rounds += s.rounds; st.split += s.split; st.inMaj += s.inMaj; st.ansTime += s.ansTime; st.ansCount += s.ansCount; st.points += s.points;
  return st;
}

/* One room. The host (server or page) calls tick(now) a few times a second and reads view(seat). */
export class Room {
  constructor({ id, circle, size, now, pick, hooks = {}, botNames = [] }) {
    Object.assign(this, { id, circle, size, pick, hooks, botNames });
    this.seq = 1; this.phase = 'lobby'; this.created = now; this.phaseEnds = now + T.lobby; this.lastSeen = now;
    this.seats = []; this.round = 0; this.mode = 'normal'; this.used = []; this.div = false; this.q = null; this.result = null;
    this.ans = new Map(); this.locks = []; this.askStart = 0; this.deadline = 0; this.botsDoneAt = 0; this.winner = null;
  }
  get humans() { return this.seats.filter(s => s.human); }
  get alive() { return this.seats.filter(s => s.alive); }
  bump() { this.seq++; }
  addHuman(uid, name, now, extra = {}) {
    if (this.phase !== 'lobby' || this.seats.length >= this.size) return null;
    const seat = { id: this.seats.length, uid, name, human: true, alive: true, left: false, done: false, outRound: 0, outReason: null, st: { rounds: 0, split: 0, inMaj: 0, ansTime: 0, ansCount: 0, final: false }, ...extra };
    this.seats.push(seat); this.lastSeen = now; this.bump();
    return seat;
  }
  leave(seatId, now) {
    const s = this.seats[seatId]; if (!s || !s.human || s.left) return;
    s.left = true;
    if (this.phase === 'lobby') { s.alive = false; s.done = true; }                  // walked out before the door closed: not counted
    else if (s.alive && this.phase !== 'over') { s.alive = false; s.outRound = this.round; s.outReason = 'left'; this.finish(s, false); this.ans.delete(s.id); }
    this.bump();
  }
  answer(seatId, choice, now) {
    const s = this.seats[seatId];
    if (!s || !s.human || !s.alive || this.phase !== 'ask' || this.ans.has(seatId)) return false;
    if (choice !== 'a' && choice !== 'b') return false;
    if (now < this.askStart - 250 || now > this.deadline + 400) return false;
    this.ans.set(seatId, { choice, t: clamp(now - this.askStart, 0, TIMER) });
    this.locks.push([seatId, clamp(now - this.askStart, 0, TIMER)]);
    if (this.humans.filter(h => h.alive).every(h => this.ans.has(h.id))) this.botsDoneAt = Math.min(this.botsDoneAt, now + 1800);
    this.bump();
    return true;
  }
  finish(s, won) {
    if (s.done) return; s.done = true;
    const sum = { won, rounds: s.st.rounds, final: s.st.final, split: s.st.split, inMaj: s.st.inMaj, ansTime: s.st.ansTime, ansCount: s.st.ansCount, outRound: s.outRound || this.round, outReason: s.outReason, size: this.size, humans: this.humans.length, points: s.st.rounds * 10 + (s.st.final ? 40 : 0) + (won ? 120 : 0) };
    s.summary = sum;
    if (this.hooks.done) this.hooks.done(s, sum, this);
  }
  startAsk(now) {
    this.mode = modeFor(this.alive.length);
    this.round++; this.result = null; this.ans = new Map(); this.locks = [];
    this.q = this.pick(this); this.used.push(this.q.id);
    const lean = roomLean(), pA = (this.q.pLive ?? this.q.p) + lean;
    const humansAlive = this.alive.some(s => s.human);
    let last = 0;
    for (const s of this.alive) {
      if (s.human) { if (this.mode === 'final') s.st.final = true; continue; }
      const b = botAnswer(pA, this.mode); if (!humansAlive) b.t *= 0.45;
      this.ans.set(s.id, b);
      if (b.choice) { this.locks.push([s.id, Math.round(b.t)]); last = Math.max(last, b.t); }
    }
    this.askStart = now + T.lead; this.deadline = this.askStart + TIMER;
    this.botsDoneAt = this.ans.size && [...this.ans.values()].some(b => !b.choice) ? this.deadline : this.askStart + last + 300;
    this.phase = 'ask'; this.phaseEnds = this.deadline;
    if (this.hooks.asked) this.hooks.asked(this.alive.filter(s => s.human), this.q, this);
    this.bump();
  }
  reveal(now) {
    const list = this.alive.map(s => { const a = this.ans.get(s.id); return { id: s.id, choice: a ? a.choice : null, t: a ? a.t : TIMER }; });
    const r = resolve(list, this.mode), q = this.q;
    const major = r.counts.a === r.counts.b ? null : (r.counts.a > r.counts.b ? 'a' : 'b');
    for (const s of this.alive) {
      if (!s.human) continue;
      const a = this.ans.get(s.id);
      if (a) { s.st.ansTime += a.t; s.st.ansCount++; if (this.hooks.tally) this.hooks.tally(q, a.choice, this); }
      if (a && this.mode === 'normal' && r.counts.a && r.counts.b && major) { s.st.split++; if (a.choice === major) s.st.inMaj++; }
      if (r.out.includes(s.id)) {
        s.outRound = this.round;
        s.outReason = !a ? 'timeout' : r.kind === 'tieSpeed' ? 'speed' : r.kind === 'finalWin' ? 'finalMajority' : r.kind === 'duel' ? 'duel' : 'minority';
      } else s.st.rounds++;
    }
    r.out.forEach(id => { this.seats[id].alive = false; });
    this.seats.filter(s => s.human && r.out.includes(s.id)).forEach(s => this.finish(s, false));
    if (r.winner !== null) { this.winner = r.winner; const w = this.seats[r.winner]; if (w.human) this.finish(w, true); }
    this.result = { kind: r.kind, counts: r.counts, side: r.side, out: r.out, winner: r.winner, a: list.filter(x => x.choice === 'a').map(x => x.id), b: list.filter(x => x.choice === 'b').map(x => x.id), q: { id: q.id, q: q.q, a: q.a, b: q.b } };
    if (this.hooks.result) this.hooks.result(this.result, this);
    this.div = r.kind === 'unanimous';
    this.phase = 'reveal'; this.phaseEnds = now + (r.winner !== null ? T.endHold : T.reveal);
    this.bump();
  }
  tick(now) {
    switch (this.phase) {
      case 'lobby':
        if (now >= this.phaseEnds) {
          const names = shuffle(this.botNames);
          if (!this.seats.some(s => s.human && !s.left)) { this.phase = 'over'; this.phaseEnds = now; this.bump(); break; }
          // Anyone who walked out before the door closed is replaced by a hidden player in the same seat.
          this.seats.forEach((s, i) => { if (s.left) Object.assign(s, { uid: null, human: false, alive: true, left: false, done: false, name: names[(this.size + i) % Math.max(1, names.length)] || 'Player' }); });
          while (this.seats.length < this.size) this.seats.push({ id: this.seats.length, uid: null, name: names[this.seats.length % names.length] || 'Player', human: false, alive: true });
          this.phase = 'intro'; this.phaseEnds = now + T.intro; this.bump();
        }
        break;
      case 'intro': case 'finalIntro': case 'duelIntro': if (now >= this.phaseEnds) this.startAsk(now); break;
      case 'ask': {
        const humansAlive = this.alive.filter(s => s.human);
        if (now >= this.deadline || (humansAlive.every(h => this.ans.has(h.id)) && now >= this.botsDoneAt)) this.reveal(now);
        break;
      }
      case 'reveal':
        if (now >= this.phaseEnds) {
          if (this.winner !== null || this.alive.length < 2) { if (this.winner === null && this.alive.length === 1) this.winner = this.alive[0].id; this.phase = 'over'; this.phaseEnds = now + T.overKeep; this.bump(); break; }
          const m = modeFor(this.alive.length);
          if (m === 'final' && !this.finalShown) { this.finalShown = true; this.mode = 'final'; this.phase = 'finalIntro'; this.phaseEnds = now + T.finalIntro; this.bump(); }
          else if (m === 'duel' && !this.duelShown) { this.duelShown = true; this.mode = 'duel'; this.phase = 'duelIntro'; this.phaseEnds = now + T.duelIntro; this.bump(); }
          else this.startAsk(now);
        }
        break;
    }
  }
  get dead() { return this.phase === 'over' && this._now > this.phaseEnds; }
  /* What one player may see. Never includes anyone's choice or any count before the reveal. */
  view(seatId, now) {
    this._now = now;
    const s = this.seats[seatId] && this.seats[seatId].human ? this.seats[seatId] : null;
    const v = { seq: this.seq, room: this.id, circle: this.circle, phase: this.phase, round: this.round, mode: this.mode, size: this.size,
      alive: this.phase === 'lobby' ? [] : this.alive.map(x => x.id), now, created: this.created, phaseEnds: this.phaseEnds };
    if (this.phase === 'ask' || this.phase === 'reveal') v.q = { id: this.q.id, q: this.q.q, a: this.q.a, b: this.q.b, topic: this.q.topic, ctx: this.q.ctx || '', kind: this.q.kind || 'take', emoji: this.q.emoji || '' };
    if (this.phase === 'ask') { v.askStart = this.askStart; v.deadline = this.deadline; v.locks = this.locks; }
    if (this.phase === 'reveal' || this.phase === 'over') v.result = this.result;
    if (this.winner !== null) v.winnerName = this.seats[this.winner].name;
    if (s) v.you = { seat: s.id, alive: s.alive, answered: this.ans.has(s.id) && this.phase === 'ask' ? this.ans.get(s.id).choice : null, outRound: s.outRound, outReason: s.outReason, final: s.st.final, summary: s.summary || null };
    return v;
  }
}
