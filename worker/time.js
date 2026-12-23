// 다음에 보낼 시각 계산 (시간대 이름을 써서 서머타임도 맞음)
const parts = (ms, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  .formatToParts(ms).filter(p => p.type !== 'literal').map(p => [p.type, +p.value]));
const offset = (ms, tz) => { const p = parts(ms, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };

export function nextAt(times, tz, now) {
  const p = parts(now, tz);
  let best = Infinity;
  for (let d = 0; d <= 2; d++) for (const t of times) {
    const [h, m] = t.split(':').map(Number), local = Date.UTC(p.year, p.month - 1, p.day + d, h, m);
    let at = local - offset(local, tz);
    at = local - offset(at, tz);
    if (at > now && at < best) best = at;
  }
  return best;
}
export const validTz = tz => { try { return typeof tz === 'string' && tz.length < 64 && !!new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { return false; } };
export const validTimes = a => Array.isArray(a) && a.length > 0 && a.length <= 10 && a.every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t));
