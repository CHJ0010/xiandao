/* =============================================================================
 * 鲜到 · 校园水果团购（前端原型）
 * -----------------------------------------------------------------------------
 * 一个可离线运行的单页演示应用：数据保存在浏览器 localStorage，
 * 用于验证「团长开团 → 学生预订 → 支付锁库存 → 到货核销 → 取消/售后」的完整闭环。
 * 生产环境需把 store 层替换为服务端接口（见 docs/PRD.md 技术方案）。
 *
 * 分层：
 *   data.js   工具函数 / 演示数据种子 / 状态与持久化 / 业务规则
 *   views.js  通用片段 / 学生端视图 / 团长端视图
 *   app.js    弹层 / 路由渲染 / 事件与启动
 * ========================================================================== */
'use strict';

/* ===== 1. 工具函数 ===== */
var H = 3600 * 1000, D = 24 * H, MIN = 60 * 1000;
var $ = function (s, r) { return (r || document).querySelector(s); };
var pad = function (n) { return String(n).padStart(2, '0'); };
var money = function (n) {
  var v = Math.round((Number(n) || 0) * 100) / 100;
  return '¥' + String(v);
};
var money2 = function (n) { return '¥' + (Number(n) || 0).toFixed(2); };
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function uid(p) { return p + Math.random().toString(36).slice(2, 8); }
function dt(ts) {
  var d = new Date(ts);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function dtShort(ts) {
  var d = new Date(ts);
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function dtFull(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function toLocalInput(ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function cdText(ts) {
  var left = ts - Date.now();
  if (left <= 0) return '00:00:00';
  var dd = Math.floor(left / D), hh = Math.floor((left % D) / H), mm = Math.floor((left % H) / MIN), ss = Math.floor((left % MIN) / 1000);
  return (dd > 0 ? dd + '天 ' : '') + pad(hh) + ':' + pad(mm) + ':' + pad(ss);
}
function maskPhone(p) { return String(p || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'); }
function round2(n) { return Math.round(n * 100) / 100; }
function isValidPhone(p) { return /^1[3-9]\d{9}$/.test(String(p || '').trim()); }

/* ===== 2. 演示数据种子 ===== */
function seed() {
  var now = Date.now();
  var cutoff = new Date(); cutoff.setHours(20, 0, 0, 0);
  if (cutoff.getTime() < now + 2 * H) cutoff = new Date(cutoff.getTime() + D);
  var arrive = new Date(cutoff.getTime() + 2 * D); arrive.setHours(16, 0, 0, 0);
  var prevCut = cutoff.getTime() - 7 * D;
  var prevArr = arrive.getTime() - 7 * D;

  var batches = [
    {
      id: 'b_12', title: '周五鲜果团 · 第 12 期', leaderId: 'u_lead',
      status: 'open', createdAt: now - 2 * D,
      cutoffAt: cutoff.getTime(), arriveAt: arrive.getTime(),
      threshold: 88, deliveryFee: 0, note: '本周主推赣南脐橙与丹东草莓，产地直发，到货当日分拣。',
      points: [
        { id: 'pt_1', name: '梅园 7 栋架空层', desc: '快递柜旁 · 16:00-21:00' },
        { id: 'pt_2', name: '松园 3 栋便利店门口', desc: '便利店左侧 · 16:00-21:00' },
        { id: 'pt_3', name: '教师公寓东门', desc: '门卫室 · 17:00-20:00' }
      ]
    },
    {
      id: 'b_11', title: '周五鲜果团 · 第 11 期', leaderId: 'u_lead',
      status: 'archived', createdAt: now - 9 * D,
      cutoffAt: prevCut, arriveAt: prevArr,
      threshold: 88, deliveryFee: 0, note: '已完成，历史订单保留用于对账复盘。',
      points: [
        { id: 'pt_1', name: '梅园 7 栋架空层', desc: '快递柜旁 · 16:00-21:00' },
        { id: 'pt_2', name: '松园 3 栋便利店门口', desc: '便利店左侧 · 16:00-21:00' }
      ]
    }
  ];

  var P = function (o) { return o; };
  var products = [
    P({ id: 'p_cheng', batchId: 'b_12', name: '赣南脐橙', spec: '5 斤装 · 单果 200g+', price: 29.9, stock: 26, limit: 3, unit: '箱', emoji: '🍊', c1: '#fff2dd', c2: '#ffd9a4', origin: '江西赣州', tag: '本周主推', desc: '树上自然成熟，皮薄汁多，酸甜比约 1:8。产地直发，到货后按订单分装。' }),
    P({ id: 'p_caomei', batchId: 'b_12', name: '丹东九九草莓', spec: '1 盒 · 约 250g', price: 25.9, stock: 16, limit: 2, unit: '盒', emoji: '🍓', c1: '#ffe9ee', c2: '#ffc4d1', origin: '辽宁丹东', tag: '限量', desc: '奶油香型，果肉细软。生鲜易损，到货 24 小时内可申请坏果售后。' }),
    P({ id: 'p_mang', batchId: 'b_12', name: '海南小台芒', spec: '3 斤装 · 约 6-8 个', price: 22.9, stock: 21, limit: 2, unit: '份', emoji: '🥭', c1: '#fff7d9', c2: '#ffe08a', origin: '海南三亚', tag: '', desc: '果核薄、纤维少，常温放 1-2 天转软更甜。' }),
    P({ id: 'p_cherry', batchId: 'b_12', name: '智利车厘子', spec: '2 斤装 · JJ 级', price: 59.9, stock: 9, limit: 1, unit: '盒', emoji: '🍒', c1: '#ffe8e8', c2: '#ffb9b9', origin: '智利', tag: '尝鲜价', desc: '空运到港，果径 28-30mm，冷链配送。每人限购 1 盒。' }),
    P({ id: 'p_apple', batchId: 'b_12', name: '陕西红富士', spec: '5 斤装 · 约 10 个', price: 19.9, stock: 34, limit: 3, unit: '箱', emoji: '🍎', c1: '#fff0ea', c2: '#ffcdb8', origin: '陕西洛川', tag: '', desc: '脆甜多汁，耐储存，宿舍常备款。' }),
    P({ id: 'p_grape', batchId: 'b_12', name: '阳光玫瑰葡萄', spec: '1 串 · 约 1.5 斤', price: 26.9, stock: 18, limit: 2, unit: '串', emoji: '🍇', c1: '#eff7e6', c2: '#cfe8b6', origin: '云南宾川', tag: '', desc: '带果霜发货，甜度 18° 以上，冷藏后风味更佳。' }),
    P({ id: 'p_wogan', batchId: 'b_12', name: '广西沃柑', spec: '5 斤装 · 单果 80g+', price: 24.9, stock: 30, limit: 3, unit: '箱', emoji: '🍊', c1: '#fff5e0', c2: '#ffd79b', origin: '广西南宁', tag: '本地直采', desc: '本地果园直采，运输半径短，新鲜度更高。' }),
    P({ id: 'p_watermelon', batchId: 'b_12', name: '麒麟西瓜', spec: '1 个 · 约 8 斤', price: 28.9, stock: 12, limit: 1, unit: '个', emoji: '🍉', c1: '#eaf7ec', c2: '#bfe4c6', origin: '海南乐东', tag: '', desc: '沙瓤爆汁，整颗发货。自提请自备袋子，配送可代切（备注说明）。' }),
    P({ id: 'p_prev1', batchId: 'b_11', name: '砂糖橘', spec: '5 斤装', price: 23.9, stock: 0, limit: 3, unit: '箱', emoji: '🍊', c1: '#fff2dd', c2: '#ffd9a4', origin: '广西桂林', tag: '', desc: '上一期商品，已结束。' }),
    P({ id: 'p_prev2', batchId: 'b_11', name: '红心火龙果', spec: '4 个装', price: 21.9, stock: 0, limit: 2, unit: '份', emoji: '🐉', c1: '#ffe9f0', c2: '#ffc2d8', origin: '广西南宁', tag: '', desc: '上一期商品，已结束。' })
  ];

  var O = function (o) { return o; };
  var orders = [
    O({ id: 'o_1001', code: '482913', batchId: 'b_12', userId: 'u_s2', name: '张一诺', phone: '13800000003',
      items: [{ pid: 'p_cheng', name: '赣南脐橙', spec: '5 斤装 · 单果 200g+', price: 29.9, qty: 2, emoji: '🍊' }],
      amount: 59.8, mode: 'pickup', pointId: 'pt_1', address: '', note: '尽量挑大果，谢谢团长',
      status: 'pending', createdAt: now - 3 * H, paidAt: now - 3 * H, pickedAt: null, cancelReason: '', afterSale: null }),
    O({ id: 'o_1002', code: '517240', batchId: 'b_12', userId: 'u_s3', name: '陈嘉禾', phone: '13800000004',
      items: [
        { pid: 'p_cherry', name: '智利车厘子', spec: '2 斤装 · JJ 级', price: 59.9, qty: 1, emoji: '🍒' },
        { pid: 'p_caomei', name: '丹东九九草莓', spec: '1 盒 · 约 250g', price: 25.9, qty: 1, emoji: '🍓' },
        { pid: 'p_apple', name: '陕西红富士', spec: '5 斤装 · 约 10 个', price: 19.9, qty: 1, emoji: '🍎' }
      ],
      amount: 105.7, mode: 'delivery', pointId: '', address: '桃李苑 5 栋 302 室', note: '晚上 7 点后在宿舍',
      status: 'pending', createdAt: now - 5 * H, paidAt: now - 5 * H, pickedAt: null, cancelReason: '', afterSale: null }),
    O({ id: 'o_1003', code: '603175', batchId: 'b_12', userId: 'u_s4', name: '周雨桐', phone: '13800000005',
      items: [{ pid: 'p_apple', name: '陕西红富士', spec: '5 斤装 · 约 10 个', price: 19.9, qty: 1, emoji: '🍎' }],
      amount: 19.9, mode: 'pickup', pointId: 'pt_2', address: '', note: '',
      status: 'picked', createdAt: now - 26 * H, paidAt: now - 26 * H, pickedAt: now - 90 * MIN, cancelReason: '', afterSale: null }),
    O({ id: 'o_1004', code: '298461', batchId: 'b_12', userId: 'u_s2', name: '张一诺', phone: '13800000003',
      items: [{ pid: 'p_wogan', name: '广西沃柑', spec: '5 斤装 · 单果 80g+', price: 24.9, qty: 1, emoji: '🍊' }],
      amount: 24.9, mode: 'pickup', pointId: 'pt_1', address: '', note: '',
      status: 'cancelled', createdAt: now - 30 * H, paidAt: now - 30 * H, pickedAt: null,
      cancelReason: '行程变动，周末不在学校', cancelAt: now - 28 * H, afterSale: null }),
    O({ id: 'o_1005', code: '731205', batchId: 'b_12', userId: 'u_stu', name: '林小满', phone: '13800000002',
      items: [
        { pid: 'p_cheng', name: '赣南脐橙', spec: '5 斤装 · 单果 200g+', price: 29.9, qty: 1, emoji: '🍊' },
        { pid: 'p_caomei', name: '丹东九九草莓', spec: '1 盒 · 约 250g', price: 25.9, qty: 1, emoji: '🍓' }
      ],
      amount: 55.8, mode: 'pickup', pointId: 'pt_1', address: '', note: '',
      status: 'picked', createdAt: now - 4 * H, paidAt: now - 4 * H, pickedAt: now - 2 * H, cancelReason: '', afterSale: null }),
    O({ id: 'o_0901', code: '860142', batchId: 'b_11', userId: 'u_stu', name: '林小满', phone: '13800000002',
      items: [{ pid: 'p_prev1', name: '砂糖橘', spec: '5 斤装', price: 23.9, qty: 2, emoji: '🍊' }],
      amount: 47.8, mode: 'pickup', pointId: 'pt_1', address: '', note: '',
      status: 'picked', createdAt: prevCut - 6 * H, paidAt: prevCut - 6 * H, pickedAt: prevArr + 2 * H, cancelReason: '', afterSale: null }),
    O({ id: 'o_0902', code: '444027', batchId: 'b_11', userId: 'u_s3', name: '陈嘉禾', phone: '13800000004',
      items: [{ pid: 'p_prev2', name: '红心火龙果', spec: '4 个装', price: 21.9, qty: 1, emoji: '🐉' }],
      amount: 21.9, mode: 'pickup', pointId: 'pt_2', address: '', note: '',
      status: 'picked', createdAt: prevCut - 8 * H, paidAt: prevCut - 8 * H, pickedAt: prevArr + 3 * H, cancelReason: '', afterSale: null })
  ];

  var messages = [
    { id: uid('m_'), userId: 'u_stu', type: 'arrive', title: '水果已到自提点', body: '订单 731205 已到「梅园 7 栋架空层」，请出示取货码领取。', at: now - 2 * H, read: false },
    { id: uid('m_'), userId: 'u_stu', type: 'order', title: '下单成功', body: '支付 ¥55.80，取货码 731205。截单后统一采购，到货会再提醒你。', at: now - 4 * H, read: true },
    { id: uid('m_'), userId: 'u_lead', type: 'cutoff', title: '本期团购今晚截单', body: '第 12 期将于 20:00 自动截单，截单后无法再下单，请确认库存与自提点安排。', at: now - 6 * H, read: false }
  ];

  var logs = [
    { id: uid('l_'), at: now - 5 * H, actor: '陈嘉禾', action: '创建订单', detail: 'o_1002 · ¥105.70 · 配送' },
    { id: uid('l_'), at: now - 90 * MIN, actor: '苏晴', action: '核销取货码', detail: '603175 · 周雨桐' },
    { id: uid('l_'), at: now - 28 * H, actor: '张一诺', action: '取消订单', detail: '298461 · 原路退回 ¥24.90' }
  ];

  return {
    v: 3, createdAt: now, updatedAt: now,
    session: 'u_stu',
    users: [
      { id: 'u_lead', role: 'leader', name: '苏晴', phone: '13800000001', cancelUsed: 0, title: '团长 · 商学院 2024 级' },
      { id: 'u_stu', role: 'student', name: '林小满', phone: '13800000002', cancelUsed: 0, title: '学生 · 梅园 7 栋' },
      { id: 'u_s2', role: 'student', name: '张一诺', phone: '13800000003', cancelUsed: 1, title: '' },
      { id: 'u_s3', role: 'student', name: '陈嘉禾', phone: '13800000004', cancelUsed: 0, title: '' },
      { id: 'u_s4', role: 'student', name: '周雨桐', phone: '13800000005', cancelUsed: 0, title: '' }
    ],
    batches: batches, products: products, orders: orders,
    messages: messages, logs: logs, carts: {},
    metrics: { visits: 168 }
  };
}

/* ===== 3. 状态与持久化 ===== */
var DB_KEY = 'xiandao.db.v3';
var DB = null;
try { DB = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { DB = null; }
if (!DB || DB.v !== 3) DB = seed();
var ui = { orderTab: 'all', asType: '坏果', modal: null, qty: 1, form: null, ledger: null, pdraft: null, q: '', expanded: {}, role: null };

function save() {
  DB.updatedAt = Date.now();
  try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); } catch (e) { /* 隐私模式忽略 */ }
}
function resetDemo() {
  DB = seed();
  ui = { orderTab: 'all', asType: '坏果', modal: null, qty: 1, form: null, ledger: null, pdraft: null, q: '', expanded: {}, role: null };
  save(); location.hash = '#/home'; render();
}

/* ===== 4. 业务规则 ===== */
function me() { return DB.users.filter(function (u) { return u.id === DB.session; })[0] || DB.users[1]; }
function user(id) { return DB.users.filter(function (u) { return u.id === id; })[0]; }
function batch(id) { return DB.batches.filter(function (b) { return b.id === id; })[0]; }
function product(id) { return DB.products.filter(function (p) { return p.id === id; })[0]; }
function order(id) { return DB.orders.filter(function (o) { return o.id === id; })[0]; }
function productsOf(bid) { return DB.products.filter(function (p) { return p.batchId === bid; }); }
function ordersOf(bid) { return DB.orders.filter(function (o) { return o.batchId === bid; }); }
function currentBatch() {
  var open = DB.batches.filter(function (b) { return b.status === 'open'; })[0];
  if (open) return open;
  var closed = DB.batches.filter(function (b) { return b.status === 'closed'; })
    .sort(function (a, b) { return b.cutoffAt - a.cutoffAt; })[0];
  return closed || DB.batches[0];
}
function cartOf(id) { if (!DB.carts[id]) DB.carts[id] = {}; return DB.carts[id]; }
function cartQty() {
  var c = cartOf(me().id), n = 0;
  Object.keys(c).forEach(function (k) { n += c[k]; });
  return n;
}
function cartItems() {
  var c = cartOf(me().id), out = [];
  Object.keys(c).forEach(function (pid) {
    var p = product(pid);
    if (p && c[pid] > 0) out.push({ p: p, qty: c[pid] });
  });
  return out;
}
function cartTotal() {
  return cartItems().reduce(function (a, it) { return a + it.p.price * it.qty; }, 0);
}
// 已占用（未取消/未退款）的购买数量，用于限购校验
function usedQty(userId, pid) {
  return DB.orders.filter(function (o) {
    return o.userId === userId && (o.status === 'pending' || o.status === 'picked');
  }).reduce(function (a, o) {
    return a + o.items.filter(function (i) { return i.pid === pid; })
      .reduce(function (x, i) { return x + i.qty; }, 0);
  }, 0);
}
function newCode(bid) {
  var c;
  do { c = String(Math.floor(100000 + Math.random() * 900000)); }
  while (DB.orders.some(function (o) { return o.code === c && o.batchId === bid; }));
  return c;
}
function pushMsg(userId, type, title, body) {
  DB.messages.unshift({ id: uid('m_'), userId: userId, type: type, title: title, body: body, at: Date.now(), read: false });
}
function log(action, detail) {
  DB.logs.unshift({ id: uid('l_'), at: Date.now(), actor: me().name, action: action, detail: detail });
  DB.logs = DB.logs.slice(0, 60);
}
function unreadCount() {
  return DB.messages.filter(function (m) { return m.userId === me().id && !m.read; }).length;
}
function stats(bid) {
  var os = ordersOf(bid);
  var valid = os.filter(function (o) { return o.status === 'pending' || o.status === 'picked'; });
  var pending = os.filter(function (o) { return o.status === 'pending'; });
  var picked = os.filter(function (o) { return o.status === 'picked'; });
  var cancelled = os.filter(function (o) { return o.status === 'cancelled'; });
  var refunded = os.filter(function (o) { return o.status === 'refunded'; });
  var revenue = valid.reduce(function (a, o) { return a + o.amount; }, 0);
  var count = valid.length;
  var delivery = valid.filter(function (o) { return o.mode === 'delivery'; }).length;
  var buyers = {}; valid.forEach(function (o) { buyers[o.userId] = 1; });
  var items = valid.reduce(function (a, o) { return a + o.items.reduce(function (x, i) { return x + i.qty; }, 0); }, 0);
  return {
    orders: os.length, count: count, pending: pending.length, picked: picked.length,
    cancelled: cancelled.length, refunded: refunded.length,
    revenue: revenue, aov: count ? revenue / count : 0,
    pickupRate: count ? picked.length / count : 0,
    cancelRate: os.length ? cancelled.length / os.length : 0,
    asCount: os.filter(function (o) { return o.afterSale; }).length,
    asRate: picked.length ? os.filter(function (o) { return o.afterSale; }).length / picked.length : 0,
    deliveryRate: count ? delivery / count : 0,
    buyers: Object.keys(buyers).length, items: items
  };
}
function asDeadline(o) {
  var b = batch(o.batchId);
  var base = o.pickedAt || b.arriveAt;
  return base + 24 * H;
}
function asOpen(o) { return Date.now() <= asDeadline(o); }
function checkCutoff() {
  var changed = false;
  DB.batches.forEach(function (b) {
    if (b.status === 'open' && Date.now() >= b.cutoffAt) {
      b.status = 'closed'; b.closedAt = Date.now(); changed = true;
      pushMsg(b.leaderId, 'cutoff', '团购已自动截单', b.title + ' 已到截单时间，系统已关闭下单入口，共 ' + ordersOf(b.id).length + ' 笔订单。');
      DB.logs.unshift({ id: uid('l_'), at: Date.now(), actor: '系统', action: '自动截单', detail: b.title });
    }
  });
  if (changed) save();
  return changed;
}

function statusMeta(o) {
  if (o.afterSale && o.afterSale.status === 'pending') return { k: 'as', t: '售后处理中', c: 'purple' };
  if (o.status === 'pending') return { k: 'pending', t: '待取货', c: 'amber' };
  if (o.status === 'picked') return { k: 'picked', t: '已完成', c: 'green' };
  if (o.status === 'cancelled') return { k: 'cancelled', t: '已取消', c: 'gray' };
  if (o.status === 'refunded') return { k: 'refunded', t: '已退款', c: 'gray' };
  return { k: 'other', t: '未知', c: 'gray' };
}
