'use strict';
/* What counts as good. Published ranges where they exist, otherwise your own usual level. */
const SRC = {
  hours: ['National Sleep Foundation, sleep duration', 'https://pubmed.ncbi.nlm.nih.gov/29073412/'],
  quality: ['National Sleep Foundation, sleep quality', 'https://pubmed.ncbi.nlm.nih.gov/28346153/'],
  steps: ['Paluch and others, daily steps', 'https://pubmed.ncbi.nlm.nih.gov/35247352/'],
  vitals: ['Cleveland Clinic, vital signs', 'https://my.clevelandclinic.org/health/articles/vital-signs'],
  oxygen: ['Kaiser Permanente, vital signs', 'https://healthy.kaiserpermanente.org/health-wellness/health-encyclopedia/he.normal-vital-signs-for-adults.acp1895'],
  vo2: ['Cooper Institute table, from Garmin', 'https://www8.garmin.com/manuals/webhelp/fenix6-6ssport/EN-GB/GUID-1FBCCD9E-19E1-4E4C-BD60-1793B5B97EB3.html'],
  hrv: ['Oura, average HRV', 'https://ouraring.com/blog/average-hrv/'],
};
// VO2 max for the 40th, 60th, 80th and 95th percentile, by decade from 20 to 79
const VO2 = {male: [[41.7, 45.4, 51.1, 55.4], [40.5, 44, 48.3, 54], [38.5, 42.4, 46.4, 52.5], [35.6, 39.2, 43.4, 48.9], [32.3, 35.5, 39.5, 45.7], [29.4, 32.3, 36.7, 42.1]],
  female: [[36.1, 39.5, 43.9, 49.6], [34.4, 37.8, 42.4, 47.4], [33, 36.3, 39.7, 45.3], [30.1, 33, 36.7, 41.1], [27.5, 30, 33, 37.8], [25.9, 28.1, 30.9, 36.7]]};
// 1: higher is usually better. -1: lower is usually better. 0: neither on its own.
const DIR = {sleep_score: 1, readiness_score: 1, activity_score: 1, hrv: 1, rhr: -1, sleep_hr: -1, total_sleep: 1, deep: 1, rem: 1, light: 0, awake: -1, efficiency: 1, latency: -1, breath: 0, temp: 0, steps: 1, active_cal: 0, total_cal: 0, sedentary: -1, stress: -1, recovery: 1, spo2: 1, breathing: -1, heart_age: -1, pwv: -1, vo2: 1};
// The smallest change worth calling a change
const STEP = {sleep_score: 2, readiness_score: 2, activity_score: 2, hrv: 2, rhr: 1, sleep_hr: 1, total_sleep: 900, deep: 420, rem: 420, light: 600, awake: 300, efficiency: 1, latency: 180, breath: .3, temp: .1, steps: 600, active_cal: 40, total_cal: 60, sedentary: 1200, stress: 900, recovery: 900, spo2: .3, breathing: 1, heart_age: 1, pwv: .1, vo2: 1};

function profile() {
  const age = +(store.get('age') || status.age) || null, sex = store.get('sex') || status.sex || '';
  return {age, sex: ['male', 'female'].includes(sex) ? sex : ''};
}
/* Ideal range per metric: lo and hi in stored units */
function ideals(at) {
  const {sex} = profile(), age = at || profile().age, H = 3600, g = {};
  if (age && age < 18) return g; // these are adult ranges
  g.total_sleep = age >= 65 ? {lo: 7 * H, hi: 8 * H, text: '7 to 8 hours', src: 'hours'} : {lo: 7 * H, hi: 9 * H, text: '7 to 9 hours', src: 'hours'};
  g.efficiency = {lo: 85, text: '85% or more', src: 'quality'};
  g.latency = {hi: 900, text: '15 minutes or less', src: 'quality'};
  g.steps = age >= 60 ? {lo: 6000, text: '6,000 to 8,000 or more', src: 'steps'} : {lo: 8000, text: '8,000 to 10,000 or more', src: 'steps'};
  g.breath = {lo: 12, hi: 20, text: '12 to 20 per min', src: 'oxygen', normal: true};
  g.spo2 = {lo: 96, text: '96% to 100%', src: 'oxygen', normal: true};
  if (age) g.heart_age = {hi: age, text: `${age} or younger`, note: 'Your real age'};
  if (sex) { const row = VO2[sex][Math.max(0, Math.min(5, Math.floor(((age || 20) - 20) / 10)))]; g.vo2 = {lo: row[1], text: `${Math.ceil(row[1])} or more`, src: 'vo2', levels: row, note: age && age < 20 ? 'Table starts at age 20' : ''}; }
  return g;
}
const median = l => { const s = [...l].sort((a, b) => a - b), h = s.length >> 1; return s.length ? s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2 : null; };
/* How a number compares with your own median: -1 clearly worse, 0 the same, 1 clearly better */
const versus = (k, v, base) => v == null || !base || !DIR[k] ? 0 : Math.max(-1, Math.min(1, (v - base.m) / base.sd * DIR[k] / 2.4));
const mean = l => l.reduce((s, v) => s + v, 0) / l.length;
function usual(rows, k) {
  const v = rows.map(r => r[k]).filter(x => x != null); if (v.length < 10) return null;
  // Median and median distance, so one odd day does not move what counts as normal for you.
  const m = median(v); return {m, sd: Math.max(1.4826 * median(v.map(x => Math.abs(x - m))), k.endsWith('_score') ? 5 : (STEP[k] || .001) * 1.8), n: v.length};
}
/* One value for one day: {tone: good | watch | plain, text} */
function judge(k, v, base) {
  if (v == null || !(k in DIR)) return null;
  const g = ideals()[k], z = base ? (v - base.m) / base.sd : 0;
  if (k === 'vo2' && g) { const i = g.levels.filter(x => v >= x).length; return [{tone: 'watch', text: 'Below average'}, {tone: 'plain', text: 'Around average'}, {tone: 'good', text: 'Good for your age'}, {tone: 'good', text: 'Excellent for your age'}, {tone: 'good', text: 'Superior for your age'}][i]; }
  if (g) {
    if (k === 'spo2' && v >= 95 && v < 96) return {tone: 'plain', text: 'Just under the usual range'};
    if (g.lo != null && v < g.lo) return {tone: 'watch', text: g.normal ? 'Below normal range' : k === 'total_sleep' ? 'Shorter than ideal' : 'Below ideal'};
    if (g.hi != null && v > g.hi) return k === 'total_sleep' ? {tone: 'plain', text: 'Longer than usual advice'} : {tone: 'watch', text: k === 'heart_age' ? 'Older than your age' : k === 'latency' ? 'Slower than ideal' : 'Above normal range'};
    return {tone: 'good', text: k === 'heart_age' ? 'At or below your age' : g.normal ? 'Normal' : 'Ideal'};
  }
  if (!base) return null;
  if (Math.abs(z) < 1) return {tone: 'plain', text: 'Your usual'};
  const side = `${z > 0 ? 'Above' : 'Below'} your usual`;
  return DIR[k] ? {tone: z * DIR[k] > 0 ? 'good' : 'watch', text: side} : {tone: 'plain', text: side};
}
/* A change over time, with whether that direction is a good sign */
function change(k, now, before, spread = 0) {
  const d = now - before, up = d > 0, dir = DIR[k], g = ideals()[k];
  if (Math.abs(d) < Math.max(STEP[k] || 0, spread * .25)) return {tone: 'plain', way: 'flat', text: 'Steady'};
  const inside = v => g && (g.lo == null || v >= g.lo) && (g.hi == null || v <= g.hi);
  if (k === 'total_sleep' && inside(now)) return {tone: 'good', way: up ? 'up' : 'down', text: `${up ? 'Up' : 'Down'}, still in the ideal range`};
  if (k === 'total_sleep' && g && now > g.hi) return {tone: 'plain', way: up ? 'up' : 'down', text: up ? 'Up, past the usual advice' : 'Down, towards the ideal range'};
  if (!dir) return {tone: 'plain', way: up ? 'up' : 'down', text: `${up ? 'Up' : 'Down'}, not good or bad by itself`};
  const good = d * dir > 0; if (!good && !k.endsWith('_score') && inside(now)) return {tone: 'plain', way: up ? 'up' : 'down', text: `${up ? 'Up' : 'Down'}, still in the ${g.normal ? 'normal' : 'ideal'} range`};
  return {tone: good ? 'good' : 'watch', way: up ? 'up' : 'down', text: `${up ? 'Up' : 'Down'}, ${good ? 'a good sign' : 'worth watching'}`};
}
const WHY = {hrv: 'Higher usually means better recovery. It is very personal, so compare it with your own usual, not with other people.', rhr: 'Lower during sleep usually means better fitness and recovery. Late meals, alcohol, stress or illness can raise it.', sleep_hr: 'Lower during sleep usually means better recovery.', total_sleep: 'More is better up to the ideal range, then it levels off.', deep: 'More is usually good. Experts have not agreed on an ideal amount.', rem: 'More is usually good. Experts have not agreed on one ideal amount for everyone.', light: 'Neither high nor low is good or bad by itself.', awake: 'Less is better. A few short wake-ups are normal.', efficiency: 'The share of time in bed that you were asleep. Higher is better.', latency: 'Shorter is better, but falling asleep almost instantly can mean you are short on sleep.', breath: 'Steady is what matters. A clear jump from your usual can come with illness.', temp: 'Close to 0 is normal for you. A clear rise can come with illness, alcohol or a hot room.', steps: 'More is better, with the benefit levelling off around 8,000 to 10,000 a day for adults under 60.', active_cal: 'Depends on your goals, so it is not judged here.', total_cal: 'Depends on your body and goals, so it is not judged here.', sedentary: 'Less is better.', stress: 'Less is usually better. Workouts and busy days raise it, which is fine when recovery follows.', recovery: 'More is better.', spo2: 'Higher is better. Ring readings are estimates, and one low night is often a loose fit.', breathing: 'Lower is better.', heart_age: 'Lower than your real age is good.', pwv: 'Lower is better. It reflects how flexible your arteries are.', vo2: 'Higher means better endurance fitness.', sleep_score: 'Higher is better.', readiness_score: 'Higher is better.', activity_score: 'Higher is better.'};
