// BotArena UI: arena playback, replay, league, version compare, developer tools.
import { playDuel, playLeague, compareVersions, canonicalLog, hashString, validateDuelLog, START_CAPACITY } from './engine.js';
import { BUILT_IN_BOTS, VERSIONED_BOTS, makeCustomBot } from './bots.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bots = [...BUILT_IN_BOTS];
let customBot = null;
const botById = (id) => {
  const found = bots.find((b) => b.id === id) || VERSIONED_BOTS.find((b) => b.id === id);
  if (found) return found;
  const m = /^custom-a(\d+)-r(\d+)-m(\d+)$/.exec(id || '');
  if (m) return makeCustomBot({ aggression: +m[1], reserve: +m[2], minMargin: +m[3] });
  return { id, name: id || 'Unknown bot', tagline: '', color: '#93a3ba', icon: '?', bid: () => null };
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Unique SVG robot medallion per bot: gloss head, emissive eyes, fresnel rim,
// crest glyph per strategy. Pure inline SVG, no assets, cheap on low-end phones.
const CRESTS = {
  sprint: '<path d="M52 6 L40 26 h9 L44 40 L62 18 h-10 L58 6 Z" fill="#ffe1ae"/>',
  marge: '<path d="M50 8 L64 24 L50 40 L36 24 Z" fill="none" stroke="#d9fff6" stroke-width="4"/><path d="M36 24 h28 M50 8 L43 24 L50 40 L57 24" stroke="#d9fff6" stroke-width="2.4" fill="none"/>',
  'taktik-v1': '<path d="M38 38 V20 q0-8 10-9 l12-3 q4 8-3 12 l7 4 q-8 4-14 1 v13 Z" fill="#dbe8ff"/>',
  'taktik-v2': '<path d="M38 38 V20 q0-8 10-9 l12-3 q4 8-3 12 l7 4 q-8 4-14 1 v13 Z" fill="#dbe8ff"/><circle cx="52" cy="17" r="2.6" fill="#16203a"/>',
  'zufall-fix': '<rect x="37" y="10" width="26" height="26" rx="6" fill="#ffe0ef"/><circle cx="44" cy="17" r="3" fill="#7a1c4d"/><circle cx="56" cy="23" r="3" fill="#7a1c4d"/><circle cx="44" cy="29" r="3" fill="#7a1c4d"/>',
  guardian: '<path d="M50 6 L66 12 v12 q0 14-16 20 q-16-6-16-20 V12 Z" fill="#e9ffd0"/><path d="M42 24 l6 6 l11-12" stroke="#3d5a14" stroke-width="4" fill="none" stroke-linecap="round"/>',
  sniper: '<circle cx="50" cy="23" r="13" fill="none" stroke="#ecd9ff" stroke-width="4"/><circle cx="50" cy="23" r="3.4" fill="#ecd9ff"/><path d="M50 4 v9 M50 33 v9 M31 23 h9 M60 23 h9" stroke="#ecd9ff" stroke-width="4" stroke-linecap="round"/>',
};
let medallionSeq = 0; // every medallion gets its own gradient id (no duplicates)
function medallionSVG(bot) {
  const c = bot.color;
  const gid = `hg-${bot.id}-${++medallionSeq}`;
  const crest = CRESTS[bot.id] || '<path d="M50 8 l4.5 10 11 1.2 -8.2 7.4 2.4 10.8 L50 31.6 l-9.7 5.8 2.4-10.8 -8.2-7.4 11-1.2 Z" fill="#fff3cf"/>';
  return `<svg class="medallion" viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b3a57"/><stop offset=".55" stop-color="#172136"/><stop offset="1" stop-color="#0d1424"/>
    </linearGradient></defs>
    <circle cx="50" cy="52" r="46" fill="none" stroke="${c}" stroke-width="2.4" opacity=".85"/>
    <circle cx="50" cy="52" r="42.5" fill="none" stroke="${c}" stroke-width="1" opacity=".3"/>
    ${crest}
    <rect x="17" y="52" width="9" height="18" rx="4" fill="${c}" opacity=".8"/>
    <rect x="74" y="52" width="9" height="18" rx="4" fill="${c}" opacity=".8"/>
    <rect x="24" y="44" width="52" height="42" rx="14" fill="url(#${gid})" stroke="${c}" stroke-width="2.6"/>
    <ellipse cx="40" cy="52" rx="13" ry="5" fill="#fff" opacity=".14"/>
    <circle cx="39" cy="63" r="5.2" fill="${c}"/><circle cx="61" cy="63" r="5.2" fill="${c}"/>
    <circle cx="39" cy="63" r="9" fill="${c}" opacity=".18"/><circle cx="61" cy="63" r="9" fill="${c}" opacity=".18"/>
    <path d="M40 77 h20 M45 74 v6 M50 74 v6 M55 74 v6" stroke="${c}" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>
  </svg>`;
}
function medallionHTML(bot) {
  // Two separate renders so the reflection never duplicates a gradient id.
  return `<div class="medallion-wrap">${medallionSVG(bot)}<div class="medallion-reflect" aria-hidden="true">${medallionSVG(bot)}</div><div class="floor-shadow"></div></div>`;
}

// Price scale: where cost, ceiling and both sealed bids sit for this order.
function scaleHTML(round, bots2, bids, revealed) {
  const max = Math.max(round.ceiling, ...(bids || []).filter((b) => b !== null), 1) * 1.08;
  const pct = (v) => Math.min(97, Math.max(3, (v / max) * 100));
  const pin = (bot, bid, cls) => revealed && bid !== null
    ? `<span class="scale-pin ${cls}" style="left:${pct(bid)}%;background:${bot.color};color:#14100a">${esc(bot.name)} ${bid}</span>` : '';
  const label = revealed
    ? `Price scale: cost ${round.cost}, ceiling ${round.ceiling}, ${bots2[0].name} bid ${bids[0] ?? 'pass'}, ${bots2[1].name} bid ${bids[1] ?? 'pass'}`
    : `Price scale: cost ${round.cost}, ceiling ${round.ceiling}, bids sealed`;
  return `<div class="scale-track" role="img" aria-label="${esc(label)}">
    <div class="scale-zone" style="left:${pct(round.cost)}%;width:${pct(round.ceiling) - pct(round.cost)}%"></div>
    <div class="scale-tick" style="left:${pct(round.cost)}%"><span>cost ${round.cost}</span></div>
    <div class="scale-tick" style="left:${pct(round.ceiling)}%"><span>ceiling ${round.ceiling}</span></div>
    ${pin(bots2[0], bids?.[0], 'a')}${pin(bots2[1], bids?.[1], 'b')}
  </div>`;
}

// ---------- sound (tiny WebAudio blips, mutable) ----------
let muted = false, audioCtx = null;
function blip(freq, dur = 0.07, delay = 0) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.frequency.value = freq; osc.type = 'sine';
    const t = audioCtx.currentTime + delay;
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur);
  } catch { /* sound is optional */ }
}
$('muteBtn').addEventListener('click', () => {
  muted = !muted;
  $('muteBtn').textContent = muted ? '✕' : '♪';
  $('muteBtn').setAttribute('aria-pressed', muted);
});

// ---------- tabs ----------
const tabEls = [...document.querySelectorAll('.tab')];
tabEls.forEach((tab, i) => {
  tab.addEventListener('click', () => showScreen(tab.dataset.screen));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    e.stopPropagation();
    const next = tabEls[(i + (e.key === 'ArrowRight' ? 1 : tabEls.length - 1)) % tabEls.length];
    next.focus();
    showScreen(next.dataset.screen);
  });
});
function showScreen(name) {
  document.querySelectorAll('.tab').forEach((t) => { t.classList.toggle('is-active', t.dataset.screen === name); t.setAttribute('aria-selected', t.dataset.screen === name); t.tabIndex = t.dataset.screen === name ? 0 : -1; });
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('is-active', s.id === `screen-${name}`));
}

// ---------- bot pickers ----------
function fillPicker(select, list, selectedId) {
  select.innerHTML = list.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
  if (selectedId) select.value = selectedId;
}
function keepSelection(select, fallback) {
  const value = select.value;
  if (value && value.startsWith('custom-') && customBot) return customBot.id;
  return value || fallback;
}
function refreshPickers() {
  fillPicker($('botA'), bots, keepSelection($('botA'), 'sprint'));
  fillPicker($('botB'), bots, keepSelection($('botB'), 'taktik-v2'));
  fillPicker($('replayBotA'), bots, keepSelection($('replayBotA'), 'sprint'));
  fillPicker($('replayBotB'), bots, keepSelection($('replayBotB'), 'taktik-v2'));
}
function refreshComparePickers() {
  const all = [...VERSIONED_BOTS, ...bots.filter((b) => !VERSIONED_BOTS.some((v) => v.id === b.id))];
  fillPicker($('versionX'), all, keepSelection($('versionX'), 'taktik-v1'));
  fillPicker($('versionY'), all, keepSelection($('versionY'), 'taktik-v2'));
  // Opponent chips: keep the user's ticks across refreshes (e.g. adding a
  // Custom bot); first render defaults to Sprint / Marge / Guardian.
  const checked = new Set([...document.querySelectorAll('#compareOpponents input:checked')].map((i) => i.value));
  const firstRender = !$('compareOpponents').children.length;
  $('compareOpponents').innerHTML = all.map((b) => `
    <label class="opp-chip" style="color:${b.color}">
      <input type="checkbox" value="${b.id}" ${(firstRender ? ['sprint', 'marge', 'guardian'].includes(b.id) : checked.has(b.id)) ? 'checked' : ''}>
      <span class="dot" style="background:${b.color};color:${b.color};margin:0"></span>${esc(b.name)}
    </label>`).join('');
  document.querySelectorAll('#compareOpponents input').forEach((i) =>
    i.addEventListener('change', runCompare));
}
refreshComparePickers();
refreshPickers();

// ---------- arena ----------
let duel = null;      // current duel log
let cursor = 0;       // rounds revealed, 0..60
let timer = null;
let prevScores = [0, 0];
let animateReveal = false; // true only for a fresh step/play reveal, not scrubbing

function ensureDifferent(selectA, selectB) {
  if (selectA.value !== selectB.value) return;
  const other = bots.find((b) => b.id !== selectA.value);
  if (other) selectB.value = other.id;
}
function newDuel() {
  stopPlayback();
  importedLog = null;
  ensureDifferent($('botA'), $('botB'));
  const seed = (parseInt($('seedInput').value, 10) || 0) >>> 0;
  $('seedInput').value = seed;
  duel = playDuel(botById($('botA').value), botById($('botB').value), seed);
  cursor = 0; prevScores = [0, 0]; animateReveal = false;
  $('arenaSeed').textContent = duel.seed;
  $('arenaHash').textContent = duel.hash;
  buildStrip($('orderStrip'), (k) => { cursor = k + 1; renderArena(); });
  renderArena();
}

function botPanelHTML(bot, score, capacity, won, isWinner, fromScore) {
  const pips = Array.from({ length: START_CAPACITY }, (_, i) =>
    `<i class="${i < capacity ? 'on' : ''}"></i>`).join('');
  return `
    <span class="crown" aria-hidden="true">👑</span>
    ${medallionHTML(bot)}
    <div class="bot-name" style="color:${bot.color}">${esc(bot.name)}</div>
    <div class="bot-tag">${esc(bot.tagline)}</div>
    <div class="bot-score" data-from="${fromScore}" data-to="${score}">${score}<small> pts</small></div>
    <div class="pips" role="img" aria-label="Capacity ${capacity} of ${START_CAPACITY}">${pips}</div>
    <div class="meter-label"><span>Capacity</span><span>${capacity} / ${START_CAPACITY}</span></div>
    <div class="bot-won">Orders won: ${won}${isWinner ? ' · 🏆 duel winner' : ''}</div>`;
}
function countUpScores() {
  document.querySelectorAll('.bot-score').forEach((el) => {
    const from = +el.dataset.from, to = +el.dataset.to;
    if (reducedMotion || !animateReveal || from === to) return;
    el.classList.add('pop');
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / 380);
      el.innerHTML = `${Math.round(from + (to - from) * (1 - (1 - k) ** 3))}<small> pts</small>`;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
function burst(chip, profit, color) {
  if (reducedMotion || !chip) return;
  const tag = document.createElement('span');
  tag.className = 'profit-burst'; tag.textContent = `+${profit}`;
  chip.appendChild(tag); setTimeout(() => tag.remove(), 1200);
  for (let i = 0; i < 10; i++) {
    const sp = document.createElement('span');
    sp.className = 'spark';
    const ang = (i / 10) * Math.PI * 2;
    sp.style.cssText = `left:50%;top:8px;background:${i % 2 ? color : '#b6e36b'};--dx:${Math.cos(ang) * 64}px;--dy:${Math.sin(ang) * 40 - 22}px`;
    chip.appendChild(sp); setTimeout(() => sp.remove(), 850);
  }
}
function confetti() {
  if (reducedMotion) return;
  const colors = ['#ffb454', '#4dd8c3', '#b6e36b', '#ff7ab6', '#7aa8ff'];
  for (let i = 0; i < 46; i++) {
    const c = document.createElement('span');
    c.className = 'confetti';
    c.style.cssText = `left:${Math.random() * 100}vw;background:${colors[i % colors.length]};animation-duration:${1.7 + Math.random() * 1.4}s;animation-delay:${Math.random() * .35}s`;
    document.body.appendChild(c); setTimeout(() => c.remove(), 3800);
  }
}

function orderCardHTML(round) {
  return `
    <div><svg class="order-emoji" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M8 22 L32 12 L56 22 V46 L32 56 L8 46 Z" fill="#8a5a24"/>
      <path d="M8 22 L32 32 L56 22 L32 12 Z" fill="#c98a3d"/>
      <path d="M8 22 L32 32 V56 L8 46 Z" fill="#a56c2c"/>
      <path d="M56 22 L32 32 V56 L56 46 Z" fill="#7c4f1e"/>
      <path d="M26 15 L38 15 L32 32 Z" fill="#e8dcc0" opacity=".85"/>
      <path d="M29 33 h6 v20 h-6 Z" fill="#e8dcc0" opacity=".55"/>
      <path d="M14 38 l10 4 v8 l-10-4 Z" fill="#f2eee3" opacity=".9"/>
    </svg><div class="unit-pips" aria-hidden="true">${'<i></i>'.repeat(round.size)}</div></div>
    <div class="order-facts">
      <div class="fact"><b>${round.size}</b><span>units</span></div>
      <div class="fact"><b>${round.ceiling}</b><span>ceiling</span></div>
      <div class="fact"><b>${round.cost}</b><span>cost</span></div>
      <div class="fact"><b>+${round.ceiling - round.cost}</b><span>max margin</span></div>
    </div>`;
}

function bidChipHTML(bot, bid, valid, won) {
  if (bid === null) return `<small>${esc(bot.name)} bid</small>PASS`;
  const mark = won ? ' ✓ won' : valid ? '' : ' ✕ invalid';
  return `<small>${esc(bot.name)} bid${mark}</small>${bid}`;
}

function renderArena() {
  if (!duel) return;
  const [botA, botB] = [botById(duel.bots[0]), botById(duel.bots[1])];
  const shown = Math.min(cursor, duel.rounds.length);
  const current = duel.rounds[Math.max(0, shown - 1)];
  const next = duel.rounds[shown];
  const focus = shown === 0 ? next : current;

  // Running totals: leg scores reset capacity each leg, points accumulate.
  let score = [0, 0], capacity = [START_CAPACITY, START_CAPACITY], won = [0, 0];
  for (let k = 0; k < shown; k++) {
    const r = duel.rounds[k];
    if (r.leg === 2 && duel.rounds[k - 1]?.leg === 1) capacity = [START_CAPACITY, START_CAPACITY];
    if (r.winnerBot >= 0) { score[r.winnerBot] += r.profit; won[r.winnerBot]++; }
    capacity = [...r.capacityByBot];
  }
  const finished = shown >= duel.rounds.length;
  $('panelA').style.setProperty('--bot', botA.color);
  $('panelB').style.setProperty('--bot', botB.color);
  $('panelA').innerHTML = botPanelHTML(botA, score[0], capacity[0], won[0], finished && duel.result === 0, prevScores[0]);
  $('panelB').innerHTML = botPanelHTML(botB, score[1], capacity[1], won[1], finished && duel.result === 1, prevScores[1]);
  $('panelA').classList.toggle('winner', finished && duel.result === 0);
  $('panelB').classList.toggle('winner', finished && duel.result === 1);
  $('panelA').classList.toggle('leading', shown > 0 && score[0] > score[1]);
  $('panelB').classList.toggle('leading', shown > 0 && score[1] > score[0]);
  countUpScores();
  $('duelProgress').style.width = `${(shown / 60) * 100}%`;
  $('miniScore').innerHTML = `<b style="color:${botA.color}">${esc(botA.name)} ${score[0]}</b> — <b style="color:${botB.color}">${score[1]} ${esc(botB.name)}</b>`;
  let streak = 0;
  for (let k = shown - 1; k >= 0 && duel.rounds[k].winnerBot >= 0
    && duel.rounds[k].winnerBot === duel.rounds[shown - 1].winnerBot; k--) streak++;
  $('streakLabel').textContent = streak >= 3
    ? `🔥 ${duel.botNames[duel.rounds[shown - 1].winnerBot]} streak ×${streak}` : '';

  $('legLabel').textContent = `Leg ${focus.leg} of 2${focus.leg === 2 ? ' · seats swapped' : ''}`;
  $('orderLabel').textContent = `Order ${focus.index + 1} / 30`;
  $('orderCard').innerHTML = orderCardHTML(focus);
  if (shown === 0) {
    $('arenaScale').innerHTML = scaleHTML(focus, [botA, botB], null, false);
    $('bidA').className = 'bid-chip sealed'; $('bidA').innerHTML = `<small>${esc(botA.name)} bid</small>🔒 sealed`;
    $('bidB').className = 'bid-chip sealed'; $('bidB').innerHTML = `<small>${esc(botB.name)} bid</small>🔒 sealed`;
    $('verdict').textContent = 'Press Play — both bots bid sealed on every order.';
  } else {
    const r = current;
    const validByBot = r.leg === 1 ? r.valid : [r.valid[1], r.valid[0]];
    const chipCls = (i) => `bid-chip${animateReveal ? ' reveal' : ''} ${r.winnerBot === i ? 'won'
      : r.winnerBot >= 0 ? 'lost' : ''} ${validByBot[i] || r.bidsByBot[i] === null ? '' : 'invalid'}`;
    $('arenaScale').innerHTML = scaleHTML(r, [botA, botB], r.bidsByBot, true);
    $('bidA').className = chipCls(0);
    $('bidB').className = chipCls(1);
    $('bidA').innerHTML = bidChipHTML(botA, r.bidsByBot[0], validByBot[0], r.winnerBot === 0);
    $('bidB').innerHTML = bidChipHTML(botB, r.bidsByBot[1], validByBot[1], r.winnerBot === 1);
    $('verdict').textContent = r.reason;
    if (animateReveal && r.winnerBot >= 0) {
      burst(r.winnerBot === 0 ? $('bidA') : $('bidB'), r.profit,
        r.winnerBot === 0 ? botA.color : botB.color);
    }
  }
  prevScores = score;
  $('scrub').value = shown;
  paintStrip($('orderStrip'), duel, shown);
  drawScoreChart();
  $('finalBanner').textContent = finished
    ? (duel.result < 0 ? `Draw ${duel.totals[0]}–${duel.totals[1]}` : `🏆 ${duel.botNames[duel.result]} wins ${duel.totals[duel.result]}–${duel.totals[1 - duel.result]}`)
    : '';
  const summary = $('duelSummary');
  summary.hidden = !finished;
  if (finished) {
    const stats = [0, 1].map((i) => {
      const wins = duel.rounds.filter((r) => r.winnerBot === i);
      const avg = wins.length ? (duel.totals[i] / wins.length).toFixed(1) : '–';
      const best = wins.length ? Math.max(...wins.map((r) => r.profit)) : 0;
      return `<div class="stat"><b style="color:${[botA, botB][i].color}">${esc(duel.botNames[i])} ${duel.totals[i]}</b>
        <span>${wins.length} orders · avg margin ${avg} · best +${best}</span></div>`;
    });
    const undelivered = duel.rounds.filter((r) => r.winnerBot < 0).length;
    summary.innerHTML = stats.join('') +
      `<div class="stat"><b>${undelivered}</b><span>undelivered of 60</span></div>`;
  }
  animateReveal = false;
}

function buildStrip(el, onPick) {
  el.innerHTML = '';
  for (let k = 0; k < 60; k++) {
    const cell = document.createElement('button');
    cell.className = 'strip-cell' + (k >= 30 ? ' leg2' : '');
    cell.tabIndex = k === 0 ? 0 : -1;
    cell.title = `Leg ${k < 30 ? 1 : 2}, order ${(k % 30) + 1}`;
    cell.addEventListener('click', () => onPick(k));
    cell.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      e.stopPropagation();
      const next = el.children[Math.min(59, Math.max(0, k + (e.key === 'ArrowRight' ? 1 : -1)))];
      [...el.children].forEach((c) => { c.tabIndex = -1; });
      next.tabIndex = 0;
      next.focus();
    });
    el.appendChild(cell);
  }
}
function paintStrip(el, log, shown) {
  const colors = [botById(log.bots[0]).color, botById(log.bots[1]).color];
  [...el.children].forEach((cell, k) => {
    const r = log.rounds[k];
    cell.style.background = k < shown && r.winnerBot >= 0 ? colors[r.winnerBot] : '';
    cell.classList.toggle('none', k < shown && r.winnerBot < 0);
    cell.classList.toggle('current', k === shown - 1);
    cell.setAttribute('aria-label', `Leg ${r.leg} order ${r.index + 1}${k < shown ? (r.winnerBot >= 0 ? `, won by ${log.botNames[r.winnerBot]}` : ', undelivered') : ''}`);
  });
}

function drawScoreChart() {
  const canvas = $('scoreChart'), ctx = canvas.getContext('2d');
  if (duel) {
    const shownNow = Math.min(cursor, 60);
    let sNow = [0, 0];
    duel.rounds.slice(0, shownNow).forEach((r) => { if (r.winnerBot >= 0) sNow[r.winnerBot] += r.profit; });
    canvas.setAttribute('aria-label',
      `Score race chart after ${shownNow} of 60 orders: ${duel.botNames[0]} ${sNow[0]} points, ${duel.botNames[1]} ${sNow[1]} points`);
  }
  const W = canvas.width, H = canvas.height, pad = 26;
  ctx.clearRect(0, 0, W, H);
  if (!duel) return;
  const series = [[0], [0]];
  let s = [0, 0];
  duel.rounds.forEach((r) => {
    if (r.winnerBot >= 0) s[r.winnerBot] += r.profit;
    series[0].push(s[0]); series[1].push(s[1]);
  });
  const maxY = Math.max(20, ...series[0], ...series[1]) * 1.15;
  const x = (k) => pad + (k / 60) * (W - pad * 2);
  const y = (v) => H - 18 - (v / maxY) * (H - 40);
  ctx.strokeStyle = '#2a3446'; ctx.lineWidth = 1;
  for (let g = 0; g <= 3; g++) {
    const gy = y((maxY / 3) * g);
    ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(W - pad, gy); ctx.stroke();
  }
  ctx.strokeStyle = '#39445a'; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(x(30), 8); ctx.lineTo(x(30), H - 18); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#93a3ba'; ctx.font = '12px sans-serif';
  ctx.fillText('leg 1', x(2), 16); ctx.fillText('leg 2 · seats swapped', x(32), 16);
  const colors = [botById(duel.bots[0]).color, botById(duel.bots[1]).color];
  const shown = Math.min(cursor, 60);
  series.forEach((line, i) => {
    const pts = line.slice(0, shown + 1);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, colors[i] + '55'); grad.addColorStop(1, colors[i] + '00');
    ctx.fillStyle = grad; ctx.beginPath();
    pts.forEach((v, k) => (k === 0 ? ctx.moveTo(x(k), y(v)) : ctx.lineTo(x(k), y(v))));
    ctx.lineTo(x(shown), H - 18); ctx.lineTo(x(0), H - 18); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = colors[i]; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.shadowColor = colors[i]; ctx.shadowBlur = 9;
    ctx.beginPath();
    pts.forEach((v, k) => (k === 0 ? ctx.moveTo(x(k), y(v)) : ctx.lineTo(x(k), y(v))));
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = colors[i];
    duel.rounds.slice(0, shown).forEach((r, k) => {
      if (r.winnerBot === i) { ctx.beginPath(); ctx.arc(x(k + 1), y(line[k + 1]), 3, 0, Math.PI * 2); ctx.fill(); }
    });
    ctx.beginPath(); ctx.arc(x(shown), y(line[shown]), 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0a0e16'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = colors[i]; ctx.font = 'bold 15px sans-serif';
    const otherY = y(series[1 - i][shown]);
    const labelY = i === 1 && Math.abs(y(line[shown]) - otherY) < 18
      ? y(line[shown]) + 20 : y(line[shown]) - 8;
    ctx.fillText(`${duel.botNames[i]} ${line[shown]}`, Math.min(x(shown) + 10, W - 150), labelY);
  });
}

function stopPlayback() {
  if (timer) { clearTimeout(timer); timer = null; }
  $('playPause').textContent = '▶ Play';
}
function scheduleNext() {
  if (!duel || cursor >= duel.rounds.length) { stopPlayback(); return; }
  const nextRound = duel.rounds[cursor];
  const base = parseInt($('speedSel').value, 10);
  timer = setTimeout(() => { stepForward(); if (timer !== null) scheduleNext(); },
    nextRound.winnerBot < 0 ? Math.min(180, base / 4) : base);
}
function stepForward() {
  if (!duel || cursor >= duel.rounds.length) { stopPlayback(); return; }
  cursor++;
  const r = duel.rounds[cursor - 1];
  animateReveal = true;
  if (r.winnerBot >= 0) { blip(r.winnerBot === 0 ? 660 : 440); blip(r.winnerBot === 0 ? 880 : 587, 0.09, 0.07); }
  else blip(220);
  renderArena();
  if (cursor >= duel.rounds.length) {
    stopPlayback();
    if (duel.result >= 0) { confetti(); [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.16, i * 0.11)); }
  }
}
$('playPause').addEventListener('click', () => {
  if (timer) { stopPlayback(); return; }
  if (cursor >= duel.rounds.length) cursor = 0;
  $('playPause').textContent = '⏸ Pause';
  timer = 0;
  stepForward();
  if (timer !== null) scheduleNext();
});
$('speedSel').addEventListener('change', () => {
  if (timer === null) return;
  clearTimeout(timer);
  scheduleNext();
});
$('stepFwd').addEventListener('click', () => { stopPlayback(); stepForward(); });
$('stepBack').addEventListener('click', () => { stopPlayback(); cursor = Math.max(0, cursor - 1); renderArena(); });
$('scrub').addEventListener('input', (e) => { stopPlayback(); cursor = parseInt(e.target.value, 10); renderArena(); });
$('newDuel').addEventListener('click', newDuel);
for (const id of ['botA', 'botB', 'seedInput']) $(id).addEventListener('change', newDuel);
for (const id of ['replayBotA', 'replayBotB', 'replaySeed']) $(id).addEventListener('change', () => loadReplay());
for (const id of ['versionX', 'versionY', 'compareSeed']) $(id).addEventListener('change', runCompare);
$('leagueSeed').addEventListener('change', runLeague);
$('randomSeed').addEventListener('click', () => { $('seedInput').value = Math.floor(Math.random() * 1e9); newDuel(); });
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea, .tab, .strip-cell')) return;
  if (!$('screen-arena').classList.contains('is-active')) return; // arena keys only on Arena
  if (e.code === 'Space' && !e.target.matches('button, a')) { e.preventDefault(); $('playPause').click(); }
  if (e.code === 'ArrowRight') { stopPlayback(); stepForward(); }
  if (e.code === 'ArrowLeft') { stopPlayback(); cursor = Math.max(0, cursor - 1); renderArena(); }
});

// ---------- replay ----------
let replay = null, replayCursor = 0;
function loadReplay(log) {
  if (!log) {
    ensureDifferent($('replayBotA'), $('replayBotB'));
    const seed = (parseInt($('replaySeed').value, 10) || 0) >>> 0;
    $('replaySeed').value = seed;
    log = playDuel(botById($('replayBotA').value), botById($('replayBotB').value), seed);
  }
  replay = log;
  replayCursor = 0;
  $('replaySeedOut').textContent = replay.seed;
  $('replayHash').textContent = replay.hash;
  buildStrip($('replayStrip'), (k) => { replayCursor = k; renderReplay(); });
  renderReplay();
}
function renderReplay() {
  if (!replay) return;
  const r = replay.rounds[replayCursor];
  const [botA, botB] = [botById(replay.bots[0]), botById(replay.bots[1])];
  let score = [0, 0];
  for (let k = 0; k <= replayCursor; k++) {
    const rr = replay.rounds[k];
    if (rr.winnerBot >= 0) score[rr.winnerBot] += rr.profit;
  }
  $('replayLeg').textContent = `Leg ${r.leg} of 2${r.leg === 2 ? ' · seats swapped' : ''}`;
  $('replayOrder').textContent = `Order ${r.index + 1} / 30`;
  $('replayScore').textContent = `${replay.botNames[0]} ${score[0]} — ${score[1]} ${replay.botNames[1]}`;
  const bidText = (bot, bid, won) => `<div class="fact"><b style="color:${won ? '#b6e36b' : bot.color}">${bid === null ? 'PASS' : bid}</b><span>${esc(bot.name)} bid${won ? ' · won' : ''}</span></div>`;
  const capText = (bot, left) => `<div class="fact"><b style="color:${left === 0 ? '#ff7a7a' : bot.color}">${left}<small style="font-size:15px"> / ${START_CAPACITY}</small></b><span>${esc(bot.name)} capacity left</span></div>`;
  $('replayCard').innerHTML = orderCardHTML(r) +
    bidText(botA, r.bidsByBot[0], r.winnerBot === 0) +
    bidText(botB, r.bidsByBot[1], r.winnerBot === 1) +
    `<div class="fact"><b>${r.winnerBot < 0 ? '—' : '+' + r.profit}</b><span>profit</span></div>` +
    capText(botA, r.capacityByBot[0]) +
    capText(botB, r.capacityByBot[1]);
  $('replayScale').innerHTML = scaleHTML(r, [botA, botB], r.bidsByBot, true);
  $('replayWhy').textContent = r.reason;
  $('replayScrub').value = replayCursor;
  paintStrip($('replayStrip'), replay, replayCursor + 1);
}
$('loadReplay').addEventListener('click', () => loadReplay());
let replayTimer = null;
function stopReplayPlay() {
  if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
  $('replayPlay').textContent = '▶ Play replay';
}
$('replayPlay').addEventListener('click', () => {
  if (replayTimer) { stopReplayPlay(); return; }
  if (replayCursor >= 59) replayCursor = 0;
  $('replayPlay').textContent = '⏸ Pause replay';
  replayTimer = setInterval(() => {
    replayCursor = Math.min(59, replayCursor + 1);
    renderReplay();
    if (replayCursor >= 59) stopReplayPlay();
  }, 650);
});
$('replayBack').addEventListener('click', () => { stopReplayPlay(); replayCursor = Math.max(0, replayCursor - 1); renderReplay(); });
$('replayFwd').addEventListener('click', () => { stopReplayPlay(); replayCursor = Math.min(59, replayCursor + 1); renderReplay(); });
$('replayScrub').addEventListener('input', (e) => { stopReplayPlay(); replayCursor = parseInt(e.target.value, 10); renderReplay(); });

// ---------- leaderboard ----------
let leagueDuels = [];
function runLeague() {
  const seed = parseInt($('leagueSeed').value, 10) || 0;
  const { rows, duels } = playLeague(bots, seed);
  leagueDuels = duels;
  $('leagueDuel').innerHTML = duels.map((d, i) =>
    `<option value="${i}">${esc(d.botNames[0])} ${d.totals[0]}–${d.totals[1]} ${esc(d.botNames[1])} · seed ${d.seed}</option>`).join('');
  $('leagueMeta').textContent = `${bots.length} bots · ${duels.length} duels · ranked by league points (wins), avg score breaks ties`;
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const ranks = [2, 1, 3];
  $('podium').innerHTML = order.map((row, i) => `
    <div class="podium-step" style="--bot:${row.bot.color}">
      ${medallionHTML(row.bot)}
      <div class="podium-name" style="color:${row.bot.color}">${ranks[i] === 1 ? '👑 ' : ''}${esc(row.bot.name)}</div>
      <div class="podium-pts">${row.points} league pts · ${row.wins}W ${row.draws}D ${row.losses}L</div>
      <div class="podium-block p${ranks[i]}">${ranks[i]}</div>
    </div>`).join('');
  const maxPtsTable = Math.max(...rows.map((r) => r.points), 1);
  $('leagueTable').innerHTML = `
    <tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th><th>Orders won</th></tr>` +
    rows.map((row, i) => `
      <tr class="${i === 0 ? 'champion' : ''}">
        <td>${i + 1}${i === 0 ? ' 🏆' : ''}</td>
        <td><span class="dot" style="background:${row.bot.color}"></span><b>${esc(row.bot.name)}</b></td>
        <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
        <td><b>${row.points}</b><span class="pts-bar" style="width:${Math.round((row.points / maxPtsTable) * 64)}px;background:${row.bot.color};color:${row.bot.color}"></span></td><td>${(row.scoreSum / row.played).toFixed(1)}</td><td>${row.ordersWon}</td>
      </tr>`).join('');
  const canvas = $('leagueChart'), ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  canvas.setAttribute('aria-label', 'League points chart: '
    + rows.map((r) => `${r.bot.name} ${r.points}`).join(', '));
  const maxPts = Math.max(...rows.map((r) => r.points), 1);
  const barW = (W - 80) / rows.length;
  rows.forEach((row, i) => {
    const h = (row.points / maxPts) * (H - 70);
    const bx = 50 + i * barW + 12;
    const grad = ctx.createLinearGradient(0, H - 42 - h, 0, H - 42);
    grad.addColorStop(0, row.bot.color); grad.addColorStop(1, row.bot.color + '44');
    ctx.fillStyle = grad; ctx.shadowColor = row.bot.color; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.roundRect(bx, H - 42 - h, barW - 24, h, 8); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#eef2f8'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(row.points, bx + (barW - 24) / 2, H - 52 - h);
    ctx.font = '14px sans-serif'; ctx.fillStyle = '#93a3ba';
    ctx.fillText(row.bot.name, bx + (barW - 24) / 2, H - 18);
  });
  ctx.textAlign = 'left';
}
$('runLeague').addEventListener('click', runLeague);
$('leagueReplay').addEventListener('click', () => {
  const log = leagueDuels[parseInt($('leagueDuel').value, 10)];
  if (!log) return;
  loadReplay(log);
  showScreen('replay');
});

// ---------- compare ----------
function runCompare() {
  const botX = botById($('versionX').value);
  const botY = botById($('versionY').value);
  const seed = (parseInt($('compareSeed').value, 10) || 0) >>> 0;
  const ticked = [...document.querySelectorAll('#compareOpponents input:checked')]
    .map((i) => botById(i.value));
  const opponents = ticked.filter((b) => b.id !== botX.id && b.id !== botY.id);
  const excluded = ticked.filter((b) => b.id === botX.id || b.id === botY.id);
  const clearCompare = (msg) => {
    $('compareDiff').className = 'hash-chip diff-hero';
    $('compareDiff').textContent = msg;
    $('compareTable').innerHTML = '';
    $('changedMeta').textContent = '';
    $('changedList').innerHTML = '';
  };
  if (botX.id === botY.id) { clearCompare('X and Y are the same bot — pick two different versions.'); return; }
  if (!opponents.length) { clearCompare('Pick at least one opponent (not X or Y themselves).'); return; }
  // Seed per opponent identity, so a given opponent faces X and Y on the
  // same task regardless of which other opponents are ticked.
  const oppSeed = (b) => (seed + parseInt(hashString(b.id).slice(0, 6), 16) % 100000) >>> 0;
  // Five seeds per opponent: the diff is an average, not one lucky duel.
  const { matches, changedOrders, totalX, totalY, diff } = compareVersions(
    botX, botY, opponents,
    opponents.map((b) => Array.from({ length: 5 }, (_, i) => (oppSeed(b) + i * 7919) >>> 0)));
  $('compareDiff').className = 'hash-chip diff-hero';
  $('compareDiff').innerHTML = `${esc(botX.name)} <b>${totalX}</b> → ${esc(botY.name)} <b>${totalY}</b> · diff <b style="color:${diff >= 0 ? '#b6e36b' : '#ff7a7a'}">${diff >= 0 ? '▲ +' : '▼ '}${diff}</b>`;
  $('compareTable').innerHTML = `
    <tr><th>Opponent</th><th>Seeds</th><th>${esc(botX.name)}</th><th>${esc(botY.name)}</th><th>Opponent vs X</th><th>Opponent vs Y</th><th>Change</th></tr>` +
    matches.map((m) => `
      <tr><td><span class="dot" style="background:${m.opponent.color}"></span><b>${esc(m.opponent.name)}</b></td>
      <td>${m.seeds.length} duels</td><td>${m.xScore} (${m.xWins}W)</td><td><b>${m.yScore} (${m.yWins}W)</b></td>
      <td>${m.oppVsX}</td><td>${m.oppVsY}</td>
      <td style="color:${m.yScore - m.xScore >= 0 ? '#b6e36b' : '#ff7a7a'}"><b>${m.yScore - m.xScore >= 0 ? '+' : ''}${m.yScore - m.xScore}</b></td></tr>`).join('');
  $('changedMeta').textContent = `${changedOrders.length} orders changed across ${matches.reduce((n, m) => n + m.seeds.length, 0)} duels`
    + (excluded.length ? ` · ${excluded.map((b) => b.name).join(', ')} excluded (is X/Y)` : '');
  $('changedList').innerHTML = changedOrders.map((c) => `
    <div class="changed-item">vs <b>${esc(c.opponent)}</b> · leg ${c.leg} order ${c.index + 1} · ${c.size}u ceiling ${c.ceiling}<br>
    X bid ${c.xBid ?? 'PASS'} → profit ${c.xProfit} · Y bid ${c.yBid ?? 'PASS'} → profit <b>${c.yProfit}</b>
    <span class="${c.yProfit - c.xProfit >= 0 ? 'up' : 'down'}">${c.yProfit - c.xProfit >= 0 ? '▲ +' : '▼ '}${c.yProfit - c.xProfit}</span>
    <br>rival vs X ${c.oppBidX ?? 'PASS'} · rival vs Y ${c.oppBidY ?? 'PASS'}</div>`).join('')
    || '<div class="changed-item">No order changed — the versions played identically on these seeds.</div>';
}
$('runCompare').addEventListener('click', runCompare);

// ---------- developer ----------
for (const [slider, out] of [['customAggro', 'customAggroOut'], ['customReserve', 'customReserveOut'], ['customMargin', 'customMarginOut']]) {
  $(slider).addEventListener('input', (e) => { $(out).textContent = e.target.value; });
}
$('addCustom').addEventListener('click', () => {
  customBot = makeCustomBot({
    aggression: parseInt($('customAggro').value, 10),
    reserve: parseInt($('customReserve').value, 10),
    minMargin: parseInt($('customMargin').value, 10),
  });
  const existing = bots.findIndex((b) => b.id.startsWith('custom-'));
  if (existing >= 0) bots[existing] = customBot; else bots.push(customBot);
  refreshPickers(); refreshComparePickers();
  $('botB').value = customBot.id;
  $('customNote').textContent = 'Custom is in the arena and league now.';
  newDuel(); runLeague();
});
let importedLog = null;
$('exportLog').addEventListener('click', () => {
  const log = importedLog || duel;
  $('logText').value = JSON.stringify(log, null, 2);
  $('importNote').textContent = `Exported ${importedLog ? 'imported' : 'arena'} duel, seed ${log.seed}, hash ${log.hash}.`;
});
$('downloadLog').addEventListener('click', () => {
  const log = importedLog || duel;
  const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `botarena-duel-${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('importLog').addEventListener('click', () => {
  try {
    if ($('logText').value.length > 512 * 1024) throw new Error('log is too large (512 KB max)');
    const log = JSON.parse($('logText').value);
    const invalid = validateDuelLog(log);
    if (invalid) throw new Error(invalid);
    const recomputed = hashString(canonicalLog(log));
    if (recomputed !== log.hash) throw new Error(`hash mismatch: log says ${log.hash}, contents hash to ${recomputed}`);
    // Provenance: if both bot ids are known here, the named bots must
    // actually reproduce this exact duel on this seed.
    const known = (id) => bots.some((b) => b.id === id)
      || VERSIONED_BOTS.some((b) => b.id === id) || /^custom-a\d+-r\d+-m\d+$/.test(id);
    let provenance = 'bot provenance unverified (unknown bot id)';
    if (log.bots.every(known)) {
      const replayed = playDuel(botById(log.bots[0]), botById(log.bots[1]), log.seed);
      if (replayed.hash !== log.hash) {
        throw new Error(`bids do not match the named bots (${log.botNames.join(' vs ')}) on seed ${log.seed}`);
      }
      provenance = 'named bots reproduce this duel exactly';
    }
    importedLog = log;
    $('importNote').textContent = `✓ Hash verified (${log.hash}); ${provenance}. Loaded into Replay.`;
    loadReplay(log);
    showScreen('replay');
  } catch (err) {
    $('importNote').textContent = `Import failed: ${err.message}`;
  }
});

$('shareDuel').addEventListener('click', async () => {
  // Build from the full href, not origin+pathname: origin is "null" on
  // file:// and a directory path needs index.html named explicitly.
  let base = location.href.split(/[?#]/)[0];
  if (base.endsWith('/')) base += 'index.html';
  const url = `${base}?a=${encodeURIComponent(duel.bots[0])}&b=${encodeURIComponent(duel.bots[1])}&seed=${duel.seed}`;
  try { await navigator.clipboard.writeText(url); $('shareDuel').textContent = '✓ Copied'; }
  catch { $('shareDuel').textContent = '🔗 Share'; $('verdict').textContent = url; }
  setTimeout(() => { $('shareDuel').textContent = '🔗 Share'; }, 1800);
});

// ---------- boot + screenshot poses (?shot=arena|replay|league|compare) ----------
const params = new URLSearchParams(location.search);
// A shared link may name Taktik v1 or a tuned Custom bot, which are not in
// the default picker list: register them so the link opens the exact duel.
for (const key of ['a', 'b']) {
  const id = params.get(key);
  if (!id || bots.some((b) => b.id === id)) continue;
  if (VERSIONED_BOTS.some((b) => b.id === id) || /^custom-a\d+-r\d+-m\d+$/.test(id)) {
    const shared = botById(id);
    if (shared.id.startsWith('custom-')) customBot = shared;
    bots.push(shared);
  }
}
refreshPickers();
if (bots.some((b) => b.id === params.get('a'))) $('botA').value = params.get('a');
if (bots.some((b) => b.id === params.get('b'))) $('botB').value = params.get('b');
if (/^-?\d+$/.test(params.get('seed') || '')) $('seedInput').value = params.get('seed');
newDuel();
loadReplay();
runLeague();
runCompare();
const shot = params.get('shot');
if (shot) document.body.classList.add('shot');
if (shot === 'arena') { cursor = 38; renderArena(); }
if (shot === 'replay') { showScreen('replay'); replayCursor = 17; renderReplay(); }
if (shot === 'league') showScreen('league');
if (shot === 'compare') showScreen('compare');
