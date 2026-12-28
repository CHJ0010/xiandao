'use strict';
/**
 * 鲜到 · 数据层（Node 22 内置 node:sqlite，零外部依赖）
 * 表：users / sessions / batches / products / orders / order_items / aftersales / messages / logs / meta
 * 一次下单 = 一个事务：校验截单 → 原子扣库存 → 校验限购 → 写订单与明细 → 写消息与日志
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE,
      title TEXT DEFAULT '', cancel_used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, leader_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL, cutoff_at INTEGER NOT NULL, arrive_at INTEGER NOT NULL,
      threshold REAL NOT NULL DEFAULT 88, delivery_fee REAL NOT NULL DEFAULT 0,
      note TEXT DEFAULT '', points TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES batches(id), name TEXT NOT NULL,
      spec TEXT DEFAULT '', price REAL NOT NULL, stock INTEGER NOT NULL DEFAULT 0,
      limit_qty INTEGER NOT NULL DEFAULT 1, unit TEXT DEFAULT '份', emoji TEXT DEFAULT '🍎',
      c1 TEXT DEFAULT '#fff2dd', c2 TEXT DEFAULT '#ffd9a4', origin TEXT DEFAULT '',
      tag TEXT DEFAULT '', descr TEXT DEFAULT '', created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, code TEXT NOT NULL, batch_id TEXT NOT NULL REFERENCES batches(id),
      user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, phone TEXT NOT NULL,
      amount REAL NOT NULL, mode TEXT NOT NULL, point_id TEXT DEFAULT '', address TEXT DEFAULT '',
      note TEXT DEFAULT '', status TEXT NOT NULL, created_at INTEGER NOT NULL,
      paid_at INTEGER, picked_at INTEGER, cancel_reason TEXT DEFAULT '', cancel_at INTEGER, refunded_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS order_items (
      order_id TEXT NOT NULL REFERENCES orders(id), pid TEXT NOT NULL, name TEXT NOT NULL,
      spec TEXT DEFAULT '', price REAL NOT NULL, qty INTEGER NOT NULL, emoji TEXT DEFAULT '🍎'
    );
    CREATE TABLE IF NOT EXISTS aftersales (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
      type TEXT NOT NULL, descr TEXT DEFAULT '', status TEXT NOT NULL, reply TEXT DEFAULT '',
      created_at INTEGER NOT NULL, resolved_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL,
      title TEXT NOT NULL, body TEXT DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS logs (
      id TEXT PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_code_batch ON orders(code, batch_id);
    CREATE INDEX IF NOT EXISTS ix_orders_batch ON orders(batch_id, status);
    CREATE INDEX IF NOT EXISTS ix_orders_user ON orders(user_id);
  `);
  return db;
}

const uid = (p) => p + Math.random().toString(36).slice(2, 8);

/** 演示种子：首次启动写入；之后数据只由 API 写入 */
function seed(db) {
  const now = Date.now();
  const cutoff = new Date(); cutoff.setHours(20, 0, 0, 0);
  if (cutoff.getTime() < now + 2 * HOUR) cutoff.setTime(cutoff.getTime() + DAY);
  const arrive = cutoff.getTime() + 2 * DAY;
  const prevCut = cutoff.getTime() - 7 * DAY;
  const prevArr = arrive - 7 * DAY;

  const insU = db.prepare('INSERT INTO users (id,role,name,phone,title,cancel_used,created_at) VALUES (?,?,?,?,?,?,?)');
  insU.run('u_lead', 'leader', '苏晴', '13800000001', '团长 · 商学院 2024 级', 0, now);
  insU.run('u_stu', 'student', '林小满', '13800000002', '学生 · 梅园 7 栋', 0, now);
  insU.run('u_s2', 'student', '张一诺', '13800000003', '', 1, now);
  insU.run('u_s3', 'student', '陈嘉禾', '13800000004', '', 0, now);
  insU.run('u_s4', 'student', '周雨桐', '13800000005', '', 0, now);

  const insB = db.prepare('INSERT INTO batches (id,title,leader_id,status,cutoff_at,arrive_at,threshold,delivery_fee,note,points,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  insB.run('b_12', '周五鲜果团 · 第 12 期', 'u_lead', 'open', cutoff.getTime(), arrive, 88, 0,
    '本周主推赣南脐橙与丹东草莓，产地直发，到货当日分拣。',
    JSON.stringify([
      { id: 'pt_1', name: '梅园 7 栋架空层', desc: '快递柜旁 · 16:00-21:00' },
      { id: 'pt_2', name: '松园 3 栋便利店门口', desc: '便利店左侧 · 16:00-21:00' },
      { id: 'pt_3', name: '教师公寓东门', desc: '门卫室 · 17:00-20:00' }
    ]), now - 2 * DAY);
  insB.run('b_11', '周五鲜果团 · 第 11 期', 'u_lead', 'archived', prevCut, prevArr, 88, 0,
    '已完成，历史订单保留用于对账复盘。',
    JSON.stringify([
      { id: 'pt_1', name: '梅园 7 栋架空层', desc: '快递柜旁 · 16:00-21:00' },
      { id: 'pt_2', name: '松园 3 栋便利店门口', desc: '便利店左侧 · 16:00-21:00' }
    ]), now - 9 * DAY);

  const insP = db.prepare('INSERT INTO products (id,batch_id,name,spec,price,stock,limit_qty,unit,emoji,c1,c2,origin,tag,descr,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const P = (id, bid, name, spec, price, stock, limit, unit, emoji, c1, c2, origin, tag, descr) =>
    insP.run(id, bid, name, spec, price, stock, limit, unit, emoji, c1, c2, origin, tag, descr, now);
  P('p_cheng', 'b_12', '赣南脐橙', '5 斤装 · 单果 200g+', 29.9, 26, 3, '箱', '🍊', '#fff2dd', '#ffd9a4', '江西赣州', '本周主推', '树上自然成熟，皮薄汁多，酸甜比约 1:8。产地直发，到货后按订单分装。');
  P('p_caomei', 'b_12', '丹东九九草莓', '1 盒 · 约 250g', 25.9, 16, 2, '盒', '🍓', '#ffe9ee', '#ffc4d1', '辽宁丹东', '限量', '奶油香型，果肉细软。生鲜易损，到货 24 小时内可申请坏果售后。');
  P('p_mang', 'b_12', '海南小台芒', '3 斤装 · 约 6-8 个', 22.9, 21, 2, '份', '🥭', '#fff7d9', '#ffe08a', '海南三亚', '', '果核薄、纤维少，常温放 1-2 天转软更甜。');
  P('p_cherry', 'b_12', '智利车厘子', '2 斤装 · JJ 级', 59.9, 9, 1, '盒', '🍒', '#ffe8e8', '#ffb9b9', '智利', '尝鲜价', '空运到港，果径 28-30mm，冷链配送。每人限购 1 盒。');
  P('p_apple', 'b_12', '陕西红富士', '5 斤装 · 约 10 个', 19.9, 34, 3, '箱', '🍎', '#fff0ea', '#ffcdb8', '陕西洛川', '', '脆甜多汁，耐储存，宿舍常备款。');
  P('p_grape', 'b_12', '阳光玫瑰葡萄', '1 串 · 约 1.5 斤', 26.9, 18, 2, '串', '🍇', '#eff7e6', '#cfe8b6', '云南宾川', '', '带果霜发货，甜度 18° 以上，冷藏后风味更佳。');
  P('p_wogan', 'b_12', '广西沃柑', '5 斤装 · 单果 80g+', 24.9, 30, 3, '箱', '🍊', '#fff5e0', '#ffd79b', '广西南宁', '本地直采', '本地果园直采，运输半径短，新鲜度更高。');
  P('p_watermelon', 'b_12', '麒麟西瓜', '1 个 · 约 8 斤', 28.9, 12, 1, '个', '🍉', '#eaf7ec', '#bfe4c6', '海南乐东', '', '沙瓤爆汁，整颗发货。自提请自备袋子，配送可代切（备注说明）。');
  P('p_prev1', 'b_11', '砂糖橘', '5 斤装', 23.9, 0, 3, '箱', '🍊', '#fff2dd', '#ffd9a4', '广西桂林', '', '上一期商品，已结束。');
  P('p_prev2', 'b_11', '红心火龙果', '4 个装', 21.9, 0, 2, '份', '🐉', '#ffe9f0', '#ffc2d8', '广西南宁', '', '上一期商品，已结束。');

  const insO = db.prepare('INSERT INTO orders (id,code,batch_id,user_id,name,phone,amount,mode,point_id,address,note,status,created_at,paid_at,picked_at,cancel_reason,cancel_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const insI = db.prepare('INSERT INTO order_items (order_id,pid,name,spec,price,qty,emoji) VALUES (?,?,?,?,?,?,?)');
  const order = (o, items) => {
    insO.run(o.id, o.code, o.batchId, o.userId, o.name, o.phone, o.amount, o.mode, o.pointId || '',
      o.address || '', o.note || '', o.status, o.createdAt, o.paidAt, o.pickedAt || null,
      o.cancelReason || '', o.cancelAt || null);
    items.forEach((i) => insI.run(o.id, i.pid, i.name, i.spec, i.price, i.qty, i.emoji));
  };
  order({ id: 'o_1001', code: '482913', batchId: 'b_12', userId: 'u_s2', name: '张一诺', phone: '13800000003', amount: 59.8, mode: 'pickup', pointId: 'pt_1', note: '尽量挑大果，谢谢团长', status: 'pending', createdAt: now - 3 * HOUR, paidAt: now - 3 * HOUR },
    [{ pid: 'p_cheng', name: '赣南脐橙', spec: '5 斤装 · 单果 200g+', price: 29.9, qty: 2, emoji: '🍊' }]);
  order({ id: 'o_1002', code: '517240', batchId: 'b_12', userId: 'u_s3', name: '陈嘉禾', phone: '13800000004', amount: 105.7, mode: 'delivery', address: '桃李苑 5 栋 302 室', note: '晚上 7 点后在宿舍', status: 'pending', createdAt: now - 5 * HOUR, paidAt: now - 5 * HOUR },
    [
      { pid: 'p_cherry', name: '智利车厘子', spec: '2 斤装 · JJ 级', price: 59.9, qty: 1, emoji: '🍒' },
      { pid: 'p_caomei', name: '丹东九九草莓', spec: '1 盒 · 约 250g', price: 25.9, qty: 1, emoji: '🍓' },
      { pid: 'p_apple', name: '陕西红富士', spec: '5 斤装 · 约 10 个', price: 19.9, qty: 1, emoji: '🍎' }
    ]);
  order({ id: 'o_1003', code: '603175', batchId: 'b_12', userId: 'u_s4', name: '周雨桐', phone: '13800000005', amount: 19.9, mode: 'pickup', pointId: 'pt_2', status: 'picked', createdAt: now - 26 * HOUR, paidAt: now - 26 * HOUR, pickedAt: now - 90 * 60 * 1000 },
    [{ pid: 'p_apple', name: '陕西红富士', spec: '5 斤装 · 约 10 个', price: 19.9, qty: 1, emoji: '🍎' }]);
  order({ id: 'o_1004', code: '298461', batchId: 'b_12', userId: 'u_s2', name: '张一诺', phone: '13800000003', amount: 24.9, mode: 'pickup', pointId: 'pt_1', status: 'cancelled', createdAt: now - 30 * HOUR, paidAt: now - 30 * HOUR, cancelReason: '行程变动，周末不在学校', cancelAt: now - 28 * HOUR },
    [{ pid: 'p_wogan', name: '广西沃柑', spec: '5 斤装 · 单果 80g+', price: 24.9, qty: 1, emoji: '🍊' }]);
  order({ id: 'o_1005', code: '731205', batchId: 'b_12', userId: 'u_stu', name: '林小满', phone: '13800000002', amount: 55.8, mode: 'pickup', pointId: 'pt_1', status: 'picked', createdAt: now - 4 * HOUR, paidAt: now - 4 * HOUR, pickedAt: now - 2 * HOUR },
    [
      { pid: 'p_cheng', name: '赣南脐橙', spec: '5 斤装 · 单果 200g+', price: 29.9, qty: 1, emoji: '🍊' },
      { pid: 'p_caomei', name: '丹东九九草莓', spec: '1 盒 · 约 250g', price: 25.9, qty: 1, emoji: '🍓' }
    ]);
  order({ id: 'o_0901', code: '860142', batchId: 'b_11', userId: 'u_stu', name: '林小满', phone: '13800000002', amount: 47.8, mode: 'pickup', pointId: 'pt_1', status: 'picked', createdAt: prevCut - 6 * HOUR, paidAt: prevCut - 6 * HOUR, pickedAt: prevArr + 2 * HOUR },
    [{ pid: 'p_prev1', name: '砂糖橘', spec: '5 斤装', price: 23.9, qty: 2, emoji: '🍊' }]);
  order({ id: 'o_0902', code: '444027', batchId: 'b_11', userId: 'u_s3', name: '陈嘉禾', phone: '13800000004', amount: 21.9, mode: 'pickup', pointId: 'pt_2', status: 'picked', createdAt: prevCut - 8 * HOUR, paidAt: prevCut - 8 * HOUR, pickedAt: prevArr + 3 * HOUR },
    [{ pid: 'p_prev2', name: '红心火龙果', spec: '4 个装', price: 21.9, qty: 1, emoji: '🐉' }]);

  const insM = db.prepare('INSERT INTO messages (id,user_id,type,title,body,at,read) VALUES (?,?,?,?,?,?,?)');
  insM.run(uid('m_'), 'u_stu', 'arrive', '水果已到自提点', '订单 731205 已到「梅园 7 栋架空层」，请出示取货码领取。', now - 2 * HOUR, 0);
  insM.run(uid('m_'), 'u_stu', 'order', '下单成功', '支付 ¥55.80，取货码 731205。截单后统一采购，到货会再提醒你。', now - 4 * HOUR, 1);
  insM.run(uid('m_'), 'u_lead', 'cutoff', '本期团购今晚截单', '第 12 期将于 20:00 自动截单，截单后无法再下单，请确认库存与自提点安排。', now - 6 * HOUR, 0);

  const insL = db.prepare('INSERT INTO logs (id,at,actor,action,detail) VALUES (?,?,?,?,?)');
  insL.run(uid('l_'), now - 5 * HOUR, '陈嘉禾', '创建订单', 'o_1002 · ¥105.70 · 配送');
  insL.run(uid('l_'), now - 90 * 60 * 1000, '苏晴', '核销取货码', '603175 · 周雨桐');
  insL.run(uid('l_'), now - 28 * HOUR, '张一诺', '取消订单', '298461 · 原路退回 ¥24.90');

  db.prepare('INSERT INTO meta (key,value) VALUES (?,?)').run('visits', '168');
  db.prepare('INSERT INTO meta (key,value) VALUES (?,?)').run('seeded_at', String(now));
}

function migrate(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (!row || row.n === 0) seed(db);
}

/** 到点自动截单（服务端权威，前端倒计时只是展示） */
function autoCutoff(db) {
  const now = Date.now();
  const due = db.prepare("SELECT * FROM batches WHERE status = 'open' AND cutoff_at <= ?").all(now);
  if (!due.length) return false;
  due.forEach((b) => {
    db.prepare("UPDATE batches SET status = 'closed' WHERE id = ?").run(b.id);
    const n = db.prepare('SELECT COUNT(*) AS n FROM orders WHERE batch_id = ?').get(b.id).n;
    pushMsg(db, b.leader_id, 'cutoff', '团购已自动截单',
      `${b.title} 已到截单时间，系统已关闭下单入口，共 ${n} 笔订单。`);
    writeLog(db, '系统', '自动截单', b.title);
  });
  return true;
}

function pushMsg(db, userId, type, title, body) {
  db.prepare('INSERT INTO messages (id,user_id,type,title,body,at,read) VALUES (?,?,?,?,?,?,0)')
    .run(uid('m_'), userId, type, title, body, Date.now());
}

function writeLog(db, actor, action, detail) {
  db.prepare('INSERT INTO logs (id,at,actor,action,detail) VALUES (?,?,?,?,?)')
    .run(uid('l_'), Date.now(), actor, action, detail || '');
  db.exec('DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY at DESC LIMIT 200)');
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { open, migrate, seed, autoCutoff, pushMsg, writeLog, tx, uid };
