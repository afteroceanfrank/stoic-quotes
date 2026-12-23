// 명언 알림 서버: 정한 시간에 "명언 하나 띄워" 신호만 보냄. 어떤 명언인지는 휴대폰 안에서 고름.
// 기기 하나에 Durable Object 하나. 저장하는 것: 알림 주소, 시간 목록, 시간대.
import { DurableObject } from 'cloudflare:workers';
import { sendPush, PUSH_HOST } from './push.js';
import { nextAt, validTz, validTimes } from './time.js';

const ORIGIN = /^(https:\/\/afteroceanfrank\.github\.io|http:\/\/localhost(:\d+)?)$/;

export class Device extends DurableObject {
  async sync(d) {
    await this.ctx.storage.put('d', { sub: d.sub, tz: d.tz, times: [...new Set(d.times)] });
    await this.ctx.storage.put('fail', 0);
    const at = nextAt(d.times, d.tz, Date.now());
    await this.ctx.storage.put('at', at);
    await this.ctx.storage.setAlarm(at);
    return at;
  }
  async remove() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
  // 지금 하나 받기 (너무 자주 누르면 막음)
  async now() {
    const d = await this.ctx.storage.get('d');
    if (!d) return 404;
    if (Date.now() - (await this.ctx.storage.get('last') || 0) < 3000) return 429;
    await this.ctx.storage.put('last', Date.now());
    return this.push(d);
  }
  async push(d) {
    const r = await sendPush(d.sub, { t: 'quote' }, JSON.parse(this.env.VAPID_JWK));
    if (r.status === 404 || r.status === 410) { await this.remove(); return 404; } // 알림을 끈 기기
    if (!r.ok) console.warn('push', r.status);
    return r.ok ? 200 : 502;
  }
  async alarm() {
    const d = await this.ctx.storage.get('d');
    if (!d) return;
    let code = 502;
    try { code = await this.push(d); } catch (e) { console.warn('push', e.message); }
    if (code === 404) return;
    // 실패하면 1분 뒤 다시, 세 번까지만. 다음 알림이 먼저면 그때 보냄
    // 조금 일찍 깨어나도 같은 시각에 두 번 보내지 않게, 이번 시각보다 뒤의 것을 찾음
    const next = nextAt(d.times, d.tz, Math.max(Date.now(), await this.ctx.storage.get('at') || 0)), fail = code === 200 ? 0 : (await this.ctx.storage.get('fail') || 0) + 1;
    await this.ctx.storage.put('fail', fail > 3 ? 0 : fail);
    const at = fail && fail <= 3 ? Math.min(next, Date.now() + 60e3) : next;
    await this.ctx.storage.put('at', at);
    await this.ctx.storage.setAlarm(at);
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = ORIGIN.test(origin);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : 'null', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    const res = (o, status = 200) => Response.json(o, { status, headers: cors });
    if (!ok) return res({ error: 'origin' }, 403);
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return res({ error: 'method' }, 405);
    if (!(await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') || 'local' })).success) return res({ error: 'busy' }, 429);
    let b;
    try { const t = await req.text(); if (t.length > 4096) throw 0; b = JSON.parse(t); } catch { return res({ error: 'body' }, 400); }
    const path = new URL(req.url).pathname, endpoint = path === '/api/sync' ? b?.sub?.endpoint : b?.endpoint;
    if (typeof endpoint !== 'string' || !PUSH_HOST.test(endpoint)) return res({ error: 'endpoint' }, 400);
    const dev = env.DEVICE.get(env.DEVICE.idFromName(endpoint));
    if (path === '/api/sync') {
      const k = b.sub.keys;
      if (!/^[\w-]{87}=?$/.test(k?.p256dh) || !/^[\w-]{22}(==)?$/.test(k?.auth) || !validTimes(b.times) || !validTz(b.tz)) return res({ error: 'data' }, 400);
      return res({ next: await dev.sync({ sub: { endpoint, keys: { p256dh: k.p256dh, auth: k.auth } }, tz: b.tz, times: b.times }) });
    }
    if (path === '/api/delete') { await dev.remove(); return res({ ok: true }); }
    if (path === '/api/now') { const s = await dev.now(); return res({ ok: s === 200 }, s); }
    return res({ error: 'path' }, 404);
  },
};
