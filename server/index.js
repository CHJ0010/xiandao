'use strict';
/**
 * 鲜到 · 后端服务（零依赖：node:http + node:sqlite）
 * 启动： node server/index.js            # 默认 http://localhost:8787
 * 环境变量：PORT / DATA_DIR / ALLOW_RESET
 *
 * 同时提供静态页面（index.html + assets/），所以一个进程 = 站点 + API。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { open, migrate, seed, autoCutoff, pushMsg, writeLog, tx, uid } = require('./db');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ALLOW_RESET = process.env.ALLOW_RESET !== 'false';

const db = open(path.join(DATA_DIR, 'xiandao.db'));
migrate(db);

/* ---------------- 通用 ---------------- */
class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bad = (msg, code = 'invalid') => { throw new HttpError(400, code, msg); };

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}
const ok = (res, data) => json(res, 200, { ok: true, data });
const fail = (res, e) => {
  const status = e instanceof HttpError ? e.status : 500;
  const code = e instanceof HttpError ? e.code : 'internal';
  if (status >= 500) console.error('[err]', e);
  json(res, status, { ok: false, error: { code, message: e.message || '服务器错误' } });
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'too_large', '请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'bad_json', '请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}
const MAX_BODY = 1 << 20;

/* ---------------- 快照 ---------------- */
const toProduct = (p) => ({
  id: p.id, batchId: p.batch_id, name: p.name, spec: p.spec, price: p.price, stock: p.stock,
  limit: p.limit_qty, unit: p.unit, emoji: p.emoji, c1: p.c1, c2: p.c2,
  origin: p.origin, tag: p.tag, desc: p.descr
});
const toBatch = (b) => ({
  id: b.id, title: b.title, leaderId: b.leader_id, status: b.status,
  cutoffAt: b.cutoff_at, arriveAt: b.arrive_at, threshold: b.threshold, deliveryFee: b.delivery_fee,
  note: b.note, points: JSON.parse(b.points || '[]'), createdAt: b.created_at
});
const toUser = (u) => ({
  id: u.id, role: u.role, name: u.name, phone: u.phone, title: u.title, cancelUsed: u.cancel_used
});

function snapshot(me) {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at').all().map(toUser);
  const batches = db.prepare('SELECT * FROM batches ORDER BY cutoff_at DESC').all().map(toBatch);
  const products = db.prepare('SELECT * FROM products').all().map(toProduct);

  const items = {};
  db.prepare('SELECT * FROM order_items').all().forEach((i) => {
    (items[i.order_id] || (items[i.order_id] = [])).push({
      pid: i.pid, name: i.name, spec: i.spec, price: i.price, qty: i.qty, emoji: i.emoji
    });
  });
  const as = {};
  db.prepare('SELECT * FROM aftersales').all().forEach((a) => {
    as[a.order_id] = { id: a.id, type: a.type, desc: a.descr, status: a.status, reply: a.reply, at: a.created_at, resolvedAt: a.resolved_at };
  });

  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map((o) => ({
    id: o.id, code: o.code, batchId: o.batch_id, userId: o.user_id, name: o.name, phone: o.phone,
    items: items[o.id] || [], amount: o.amount, mode: o.mode, pointId: o.point_id, address: o.address,
    note: o.note, status: o.status, createdAt: o.created_at, paidAt: o.paid_at, pickedAt: o.picked_at,
    cancelReason: o.cancel_reason, cancelAt: o.cancel_at, refundedAt: o.refunded_at,
    afterSale: as[o.id] || null
  }));

  const messages = db.prepare('SELECT * FROM messages ORDER BY at DESC LIMIT 200').all()
    .map((m) => ({ id: m.id, userId: m.user_id, type: m.type, title: m.title, body: m.body, at: m.at, read: !!m.read }));
  const logs = db.prepare('SELECT * FROM logs ORDER BY at DESC LIMIT 60').all()
    .map((l) => ({ id: l.id, at: l.at, actor: l.actor, action: l.action, detail: l.detail }));
  const visits = Number((db.prepare("SELECT value FROM meta WHERE key = 'visits'").get() || {}).value || 0);

  return {
    v: 4, serverTime: Date.now(), session: me ? me.id : '',
    me: me ? toUser(me) : null, users, batches, products, orders, messages, logs,
    carts: {}, metrics: { visits }
  };
}

/* ---------------- 鉴权 ---------------- */
function currentUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) return null;
  const row = db.prepare('SELECT user_id FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) || null;
}
function requireUser(req) {
  const u = currentUser(req);
  if (!u) throw new HttpError(401, 'unauthorized', '请先登录');
  return u;
}
function requireLeader(req) {
  const u = requireUser(req);
  if (u.role !== 'leader') throw new HttpError(403, 'forbidden', '仅团长可操作');
  return u;
}

const iso = (ts) => new Date(ts == null ? Date.now() : ts).toISOString();
const isPhone = (p) => /^1[3-9]\d{9}$/.test(String(p || '').trim());
const round2 = (n) => Math.round(n * 100) / 100;

function newCode(batchId) {
  for (let i = 0; i < 60; i++) {
    const c = String(Math.floor(100000 + Math.random() * 900000));
    const hit = db.prepare('SELECT 1 FROM orders WHERE code = ? AND batch_id = ?').get(c, batchId);
    if (!hit) return c;
  }
  throw new HttpError(500, 'code_exhausted', '取货码生成失败，请重试');
}

/* ---------------- 业务：下单 ---------------- */
function createOrder(user, body) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) bad('购物车是空的');
  const batchId = body.batchId || (db.prepare("SELECT id FROM batches WHERE status = 'open' ORDER BY cutoff_at LIMIT 1").get() || {}).id;
  if (!batchId) bad('当前没有进行中的团购');

  return tx(db, () => {
    const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId);
    if (!b) bad('团购批次不存在');
    if (b.status !== 'open') bad('本期已截单，无法下单', 'closed');
    if (Date.now() >= b.cutoff_at) bad('已过截单时间，无法下单', 'closed');

    const mode = body.mode === 'delivery' ? 'delivery' : 'pickup';
    const points = JSON.parse(b.points || '[]');
    const pointId = mode === 'pickup' ? String(body.pointId || '') : '';
    if (mode === 'pickup' && !points.some((p) => p.id === pointId)) bad('请选择有效的自提点');
    const address = mode === 'delivery' ? String(body.address || '').trim() : '';
    if (mode === 'delivery' && address.length < 5) bad('请填写楼栋与房间号');

    let subtotal = 0;
    const lines = [];
    for (const it of items) {
      const pid = String(it.pid || '');
      const qty = Math.floor(Number(it.qty) || 0);
      if (qty <= 0) bad('商品数量不正确');
      const p = db.prepare('SELECT * FROM products WHERE id = ?').get(pid);
      if (!p || p.batch_id !== b.id) bad('商品不在本期团购中');
      // 限购：已支付（待取货/已完成）数量 + 本次数量
      const used = db.prepare(`
        SELECT COALESCE(SUM(i.qty), 0) AS n FROM order_items i
        JOIN orders o ON o.id = i.order_id
        WHERE o.user_id = ? AND i.pid = ? AND o.status IN ('pending', 'picked')
      `).get(user.id, pid).n;
      if (used + qty > p.limit_qty) bad(`${p.name} 每人限购 ${p.limit_qty} ${p.unit}`, 'limit');
      // 原子扣库存，避免并发超卖
      const r = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?').run(qty, pid, qty);
      if (r.changes !== 1) bad(`${p.name} 库存不足，仅剩 ${p.stock} ${p.unit}`, 'stock');
      subtotal += p.price * qty;
      lines.push({ pid, name: p.name, spec: p.spec, price: p.price, qty, emoji: p.emoji });
    }

    if (mode === 'delivery' && subtotal < b.threshold) bad(`未满 ¥${b.threshold}，请选择自提`, 'threshold');
    const amount = round2(subtotal + (mode === 'delivery' ? b.delivery_fee : 0));
    const now = Date.now();
    const id = uid('o_');
    const code = newCode(b.id);
    db.prepare(`INSERT INTO orders (id,code,batch_id,user_id,name,phone,amount,mode,point_id,address,note,status,created_at,paid_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, code, b.id, user.id, String(body.name || user.name).trim() || user.name, user.phone,
        amount, mode, pointId, address, String(body.note || '').trim(), 'pending', now, now);
    const insI = db.prepare('INSERT INTO order_items (order_id,pid,name,spec,price,qty,emoji) VALUES (?,?,?,?,?,?,?)');
    lines.forEach((l) => insI.run(id, l.pid, l.name, l.spec, l.price, l.qty, l.emoji));

    pushMsg(db, user.id, 'order', '下单成功',
      `支付 ¥${amount.toFixed(2)}，取货码 ${code}。${iso(b.arrive_at).slice(5, 16).replace('T', ' ')} 到货后会再提醒你。`);
    writeLog(db, user.name, '创建订单', `${code} · ¥${amount.toFixed(2)} · ${mode === 'delivery' ? '配送' : '自提'}`);
    return { orderId: id, code, amount };
  });
}

function cancelOrder(user, orderId, body) {
  return tx(db, () => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!o) bad('订单不存在');
    if (o.user_id !== user.id && user.role !== 'leader') throw new HttpError(403, 'forbidden', '无权操作该订单');
    if (o.status !== 'pending') bad('该订单不可取消');
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(o.user_id);
    if (u.cancel_used >= 3) bad('3 次取消机会已用完', 'limit');
    const reason = String(body.reason || '').trim() || '行程变动，无法按时取货';
    db.prepare("UPDATE orders SET status = 'cancelled', cancel_at = ?, cancel_reason = ?, refunded_at = ? WHERE id = ?")
      .run(Date.now(), reason, Date.now(), orderId);
    db.prepare('SELECT pid, qty FROM order_items WHERE order_id = ?').all(orderId).forEach((i) => {
      db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(i.qty, i.pid);
    });
    db.prepare('UPDATE users SET cancel_used = cancel_used + 1 WHERE id = ?').run(o.user_id);
    const left = Math.max(0, 3 - (u.cancel_used + 1));
    pushMsg(db, o.user_id, 'cancel', '订单已取消，款项原路退回',
      `订单 ${o.code} 已取消，¥${o.amount.toFixed(2)} 将原路退回，剩余取消机会 ${left} 次。`);
    writeLog(db, user.name, '取消订单', `${o.code} · 原路退回 ¥${o.amount.toFixed(2)}`);
    return { left };
  });
}

function applyAfterSale(user, orderId, body) {
  return tx(db, () => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!o) bad('订单不存在');
    if (o.user_id !== user.id) throw new HttpError(403, 'forbidden', '无权操作该订单');
    if (!['pending', 'picked'].includes(o.status)) bad('该订单不支持售后');
    if (db.prepare('SELECT 1 FROM aftersales WHERE order_id = ?').get(orderId)) bad('该订单已提交过售后');
    const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(o.batch_id);
    const base = o.picked_at || b.arrive_at;
    if (Date.now() > base + 24 * 3600 * 1000) bad('已超过取货后 24 小时，售后通道已关闭', 'expired');
    const type = String(body.type || '坏果');
    const desc = String(body.desc || '').trim();
    if (desc.length < 4) bad('请补充问题描述（至少 4 个字）');
    db.prepare('INSERT INTO aftersales (id,order_id,type,descr,status,reply,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(uid('as_'), orderId, type, desc, 'pending', '', Date.now());
    pushMsg(db, o.user_id, 'aftersale', '售后已提交', `订单 ${o.code} 的「${type}」售后已提交，团长会在 24 小时内处理。`);
    pushMsg(db, b.leader_id, 'aftersale', '收到新的售后申请', `${o.name} 对订单 ${o.code} 提交了「${type}」售后。`);
    writeLog(db, user.name, '提交售后', `${o.code} · ${type}`);
    return { ok: true };
  });
}

function verifyOrder(user, orderId) {
  return tx(db, () => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!o) bad('没有找到这个取货码');
    if (o.status === 'picked') bad(`该订单已于 ${iso(o.picked_at).slice(5, 16).replace('T', ' ')} 核销`, 'verified');
    if (o.status === 'cancelled') bad('该订单已取消，不能核销', 'cancelled');
    if (o.status === 'refunded') bad('该订单已退款，不能核销', 'refunded');
    if (o.status !== 'pending') bad('订单状态异常，无法核销');
    db.prepare("UPDATE orders SET status = 'picked', picked_at = ? WHERE id = ?").run(Date.now(), orderId);
    pushMsg(db, o.user_id, 'order', '取货成功', `订单 ${o.code} 已核销，感谢参与本期团购。`);
    writeLog(db, user.name, '核销取货码', `${o.code} · ${o.name}`);
    return { order: o };
  });
}

function decideAfterSale(user, asId, body) {
  return tx(db, () => {
    const a = db.prepare('SELECT * FROM aftersales WHERE id = ?').get(asId);
    if (!a) bad('售后单不存在');
    if (a.status !== 'pending') bad('该售后已处理');
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(a.order_id);
    const approve = body.approve === true;
    db.prepare('UPDATE aftersales SET status = ?, reply = ?, resolved_at = ? WHERE id = ?')
      .run(approve ? 'approved' : 'rejected',
        approve ? `团长已核实，¥${o.amount.toFixed(2)} 原路退回` : String(body.reply || '不符合售后条件，已与同学沟通'),
        Date.now(), asId);
    if (approve) db.prepare("UPDATE orders SET status = 'refunded', refunded_at = ? WHERE id = ?").run(Date.now(), o.id);
    pushMsg(db, o.user_id, 'aftersale', approve ? '售后已通过' : '售后未通过',
      approve ? `订单 ${o.code} 的售后已通过，¥${o.amount.toFixed(2)} 将原路退回。`
        : `订单 ${o.code} 的售后未通过，如有疑问请联系团长。`);
    writeLog(db, user.name, approve ? '售后同意退款' : '售后驳回', `${o.code}${approve ? ' · ¥' + o.amount.toFixed(2) : ''}`);
    return { ok: true };
  });
}

/* ---------------- 路由 ---------------- */
async function route(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/health') return ok(res, { ok: true, at: Date.now() });

  if (p === '/api/login' && m === 'POST') {
    const body = await readBody(req);
    const phone = String(body.phone || '').trim();
    if (!isPhone(phone)) bad('请输入正确的 11 位手机号');
    let u = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
    const name = String(body.name || '').trim();
    if (!u) {
      if (!name) bad('首次进入请填写姓名');
      const id = uid('u_');
      db.prepare('INSERT INTO users (id,role,name,phone,title,cancel_used,created_at) VALUES (?,?,?,?,?,0,?)')
        .run(id, 'student', name, phone, '', Date.now());
      u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      db.prepare("UPDATE meta SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'visits'").run();
    }
    const token = crypto.randomUUID();
    db.prepare('INSERT INTO sessions (token,user_id,created_at) VALUES (?,?,?)').run(token, u.id, Date.now());
    return ok(res, { token, user: toUser(u), state: snapshot(u) });
  }

  if (p === '/api/state' && m === 'GET') {
    const u = requireUser(req);
    autoCutoff(db);
    return ok(res, { state: snapshot(u) });
  }

  if (p === '/api/logout' && m === 'POST') {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) db.prepare('DELETE FROM sessions WHERE token = ?').run(h.slice(7).trim());
    return ok(res, {});
  }

  if (p === '/api/orders' && m === 'POST') {
    const u = requireUser(req);
    const out = createOrder(u, await readBody(req));
    return ok(res, { ...out, state: snapshot(u) });
  }

  let mm = p.match(/^\/api\/orders\/([\w-]+)\/cancel$/);
  if (mm && m === 'POST') {
    const u = requireUser(req);
    const out = cancelOrder(u, mm[1], await readBody(req));
    return ok(res, { ...out, state: snapshot(u) });
  }

  mm = p.match(/^\/api\/orders\/([\w-]+)\/aftersale$/);
  if (mm && m === 'POST') {
    const u = requireUser(req);
    const out = applyAfterSale(u, mm[1], await readBody(req));
    return ok(res, { ...out, state: snapshot(u) });
  }

  mm = p.match(/^\/api\/orders\/([\w-]+)\/verify$/);
  if (mm && m === 'POST') {
    const u = requireLeader(req);
    const out = verifyOrder(u, mm[1]);
    return ok(res, { ...out, state: snapshot(u) });
  }

  if (p === '/api/verify-by-code' && m === 'POST') {
    const u = requireLeader(req);
    const body = await readBody(req);
    const code = String(body.code || '').trim();
    if (!/^\d{6}$/.test(code)) bad('请输入 6 位数字取货码');
    const o = db.prepare('SELECT * FROM orders WHERE code = ? ORDER BY created_at DESC LIMIT 1').get(code);
    if (!o) bad(`本期没有找到取货码 ${code}`, 'notfound');
    verifyOrder(u, o.id);
    return ok(res, { state: snapshot(u) });
  }

  mm = p.match(/^\/api\/aftersales\/([\w-]+)\/decision$/);
  if (mm && m === 'POST') {
    const u = requireLeader(req);
    const out = decideAfterSale(u, mm[1], await readBody(req));
    return ok(res, { ...out, state: snapshot(u) });
  }

  mm = p.match(/^\/api\/batches\/([\w-]+)$/);
  if (mm && m === 'PATCH') {
    const u = requireLeader(req);
    const body = await readBody(req);
    const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(mm[1]);
    if (!b) bad('批次不存在');
    const title = String(body.title || b.title).trim();
    const cutoffAt = Number(body.cutoffAt || b.cutoff_at);
    const arriveAt = Number(body.arriveAt || b.arrive_at);
    if (!(arriveAt > cutoffAt)) bad('到货时间需要晚于截单时间');
    const threshold = Math.max(0, Number(body.threshold != null ? body.threshold : b.threshold) || 0);
    const deliveryFee = Math.max(0, Number(body.deliveryFee != null ? body.deliveryFee : b.delivery_fee) || 0);
    const points = Array.isArray(body.points) ? body.points.filter((x) => x && x.id).map((x) => ({
      id: String(x.id), name: String(x.name || '自提点'), desc: String(x.desc || '')
    })) : JSON.parse(b.points || '[]');
    if (!points.length) bad('至少保留一个自提点');
    db.prepare('UPDATE batches SET title = ?, cutoff_at = ?, arrive_at = ?, threshold = ?, delivery_fee = ?, points = ?, note = ? WHERE id = ?')
      .run(title, cutoffAt, arriveAt, threshold, deliveryFee, JSON.stringify(points), String(body.note != null ? body.note : b.note), b.id);
    writeLog(db, u.name, '更新批次设置', title);
    return ok(res, { state: snapshot(u) });
  }

  mm = p.match(/^\/api\/batches\/([\w-]+)\/close$/);
  if (mm && m === 'POST') {
    const u = requireLeader(req);
    const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(mm[1]);
    if (!b) bad('批次不存在');
    if (b.status !== 'open') bad('该批次已截单');
    db.prepare("UPDATE batches SET status = 'closed' WHERE id = ?").run(b.id);
    pushMsg(db, b.leader_id, 'cutoff', '已手动截单', `${b.title} 已关闭下单入口。`);
    writeLog(db, u.name, '手动截单', b.title);
    return ok(res, { state: snapshot(u) });
  }

  if (p === '/api/batches' && m === 'POST') {
    const u = requireLeader(req);
    const body = await readBody(req);
    const src = db.prepare('SELECT * FROM batches WHERE id = ?').get(String(body.from || ''));
    const nth = db.prepare('SELECT COUNT(*) AS n FROM batches').get().n + 1;
    const id = uid('b_');
    const now = Date.now();
    db.prepare(`INSERT INTO batches (id,title,leader_id,status,cutoff_at,arrive_at,threshold,delivery_fee,note,points,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, `周五鲜果团 · 第 ${nth} 期`, u.id, 'open', now + 3 * 86400000, now + 5 * 86400000,
        src ? src.threshold : 88, src ? src.delivery_fee : 0, src ? src.note : '', src ? src.points : '[]', now);
    if (src) {
      db.prepare('SELECT * FROM products WHERE batch_id = ? LIMIT 4').all(src.id).forEach((pr) => {
        db.prepare(`INSERT INTO products (id,batch_id,name,spec,price,stock,limit_qty,unit,emoji,c1,c2,origin,tag,descr,created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(uid('p_'), id, pr.name, pr.spec, pr.price, Math.max(10, pr.stock), pr.limit_qty,
            pr.unit, pr.emoji, pr.c1, pr.c2, pr.origin, '', pr.descr, now);
      });
    }
    writeLog(db, u.name, '复制开新团', `第 ${nth} 期`);
    return ok(res, { batchId: id, state: snapshot(u) });
  }

  if (p === '/api/products' && m === 'POST') {
    const u = requireLeader(req);
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    if (!name) bad('请填写商品名称');
    const price = Number(body.price);
    if (!(price > 0)) bad('请填写正确的单价');
    const batchId = String(body.batchId || '');
    if (!db.prepare('SELECT 1 FROM batches WHERE id = ?').get(batchId)) bad('批次不存在');
    const id = uid('p_');
    db.prepare(`INSERT INTO products (id,batch_id,name,spec,price,stock,limit_qty,unit,emoji,c1,c2,origin,tag,descr,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, batchId, name, String(body.spec || ''), price,
        Math.max(0, Math.floor(Number(body.stock) || 0)), Math.max(1, Math.floor(Number(body.limit) || 1)),
        String(body.unit || '份'), String(body.emoji || '🍎'), '#fff2dd', '#ffd9a4',
        String(body.origin || ''), '', String(body.desc || ''), Date.now());
    writeLog(db, u.name, '新增商品', name);
    return ok(res, { id, state: snapshot(u) });
  }

  mm = p.match(/^\/api\/products\/([\w-]+)$/);
  if (mm && m === 'PATCH') {
    const u = requireLeader(req);
    const body = await readBody(req);
    const pr = db.prepare('SELECT * FROM products WHERE id = ?').get(mm[1]);
    if (!pr) bad('商品不存在');
    const name = String(body.name != null ? body.name : pr.name).trim();
    if (!name) bad('请填写商品名称');
    const price = Number(body.price != null ? body.price : pr.price);
    if (!(price > 0)) bad('请填写正确的单价');
    db.prepare('UPDATE products SET name=?, spec=?, price=?, stock=?, limit_qty=?, origin=?, descr=?, emoji=? WHERE id=?')
      .run(name, String(body.spec != null ? body.spec : pr.spec), price,
        Math.max(0, Math.floor(Number(body.stock != null ? body.stock : pr.stock) || 0)),
        Math.max(1, Math.floor(Number(body.limit != null ? body.limit : pr.limit_qty) || 1)),
        String(body.origin != null ? body.origin : pr.origin),
        String(body.desc != null ? body.desc : pr.descr),
        String(body.emoji || pr.emoji), pr.id);
    writeLog(db, u.name, '编辑商品', `${name} · ¥${price}`);
    return ok(res, { state: snapshot(u) });
  }
  if (mm && m === 'DELETE') {
    const u = requireLeader(req);
    const pr = db.prepare('SELECT * FROM products WHERE id = ?').get(mm[1]);
    if (!pr) bad('商品不存在');
    db.prepare('DELETE FROM products WHERE id = ?').run(pr.id);
    writeLog(db, u.name, '删除商品', pr.name);
    return ok(res, { state: snapshot(u) });
  }

  if (p === '/api/messages/read' && m === 'POST') {
    const u = requireUser(req);
    db.prepare('UPDATE messages SET read = 1 WHERE user_id = ? AND read = 0').run(u.id);
    return ok(res, { state: snapshot(u) });
  }

  if (p === '/api/export' && m === 'GET') {
    requireLeader(req);
    const bid = url.searchParams.get('batch') || '';
    const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(bid);
    if (!b) bad('批次不存在');
    const rows = [['订单号', '取货码', '姓名', '手机号', '商品明细', '件数', '金额', '取货方式', '自提点/地址', '状态', '下单时间', '核销时间', '取消原因']];
    db.prepare('SELECT * FROM orders WHERE batch_id = ? ORDER BY created_at').all(bid).forEach((o) => {
      const its = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id);
      rows.push([o.id, o.code, o.name, o.phone, its.map((i) => `${i.name}×${i.qty}`).join(' / '),
        its.reduce((a, i) => a + i.qty, 0), o.amount.toFixed(2), o.mode === 'delivery' ? '配送' : '自提',
        o.mode === 'delivery' ? o.address : (JSON.parse(b.points).find((p) => p.id === o.point_id) || {}).name || '',
        ({ pending: '待取货', picked: '已完成', cancelled: '已取消', refunded: '已退款' })[o.status] || o.status,
        iso(o.created_at).slice(0, 16).replace('T', ' '), o.picked_at ? iso(o.picked_at).slice(0, 16).replace('T', ' ') : '',
        o.cancel_reason || '']);
    });
    const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    res.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="xiandao-${bid}.csv"`
    });
    return res.end(csv);
  }

  if (p === '/api/demo-reset' && m === 'POST') {
    const u = requireLeader(req);
    if (!ALLOW_RESET) throw new HttpError(403, 'forbidden', '演示重置已关闭');
    ['order_items', 'aftersales', 'orders', 'products', 'batches', 'messages', 'logs', 'sessions', 'users', 'meta'].forEach((t) => {
      db.exec(`DELETE FROM ${t}`);
    });
    seed(db);
    writeLog(db, u.name, '重置演示数据', '全部批次与订单已恢复初始状态');
    return ok(res, { state: snapshot(null) });
  }

  // 未匹配的 API
  if (p.startsWith('/api/')) throw new HttpError(404, 'not_found', '接口不存在');
  return null;
}

/* ---------------- 静态文件 ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  if (rel.startsWith('/server') || rel.startsWith('/.git') || rel.startsWith('/docs')) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': file.endsWith('.html') ? 'no-store' : 'public, max-age=60'
    });
    res.end(buf);
  });
}

/* 允许静态托管（GitHub Pages / doubao.link）跨域调用本服务 */
function setCors(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type,authorization');
  res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('access-control-max-age', '86400');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  setCors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    const handled = await route(req, res, url);
    if (handled !== null) return;
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, url);
    res.writeHead(405); res.end('method not allowed');
  } catch (e) {
    fail(res, e);
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`鲜到 server → http://localhost:${PORT}  (data: ${DATA_DIR})`);
  });
}
module.exports = { server, db, snapshot };
