'use strict';
/* =============================================================================
 * 鲜到 · 前端数据层（对接 server/ 的 REST API）
 * DB 是服务端快照，只读；所有写操作走 api()，由服务端校验并落库。
 * 本地只保留两样：登录 token、购物车（提交前属于本机）。
 * ========================================================================== */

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

/* ===== 2. 会话与 API ===== */
var TOKEN_KEY = 'xiandao.token';
var API_KEY = 'xiandao.api';
var TOKEN = '';
try { TOKEN = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { TOKEN = ''; }

/* 后端地址：默认同源（node server/index.js 直接托管本页）；
 * 静态托管（GitHub Pages / doubao.link）时用 ?api=https://你的后端 指向远程服务，
 * 也可以提前写 window.XIANDAO_API = '...'。参数会记住，下次直接打开即可。 */
var API_BASE = (function () {
  var base = '';
  try {
    var q = new URLSearchParams(location.search).get('api');
    if (q !== null) {
      q = q.trim();
      if (q) { localStorage.setItem(API_KEY, q); base = q; }
      else { localStorage.removeItem(API_KEY); base = ''; }
    } else if (window.XIANDAO_API) {
      base = String(window.XIANDAO_API);
    } else {
      base = localStorage.getItem(API_KEY) || '';
    }
  } catch (e) { base = ''; }
  return String(base || '').replace(/\/+$/, '');
})();

/* 兼容垫片：页面内任何相对路径的 /api/ 请求（如导出 CSV）自动改写到 API_BASE，
 * 这样静态托管时无需逐个改调用点。 */
if (API_BASE) {
  var rawFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (typeof input === 'string' && input.indexOf('/api/') === 0) input = API_BASE + input;
    return rawFetch(input, init);
  };
}

var DB = {
  v: 4, session: '', me: null, users: [], batches: [], products: [], orders: [],
  messages: [], logs: [], metrics: { visits: 0 }
};
var ui = {
  orderTab: 'all', asType: '坏果', modal: null, qty: 1, form: null, ledger: null, pdraft: null,
  q: '', expanded: {}, lf: 'all', verifyCode: '', verifyMsg: '', verifyOk: false,
  cancelReason: '', cancelNote: '', asDesc: '', route: null, authErr: ''
};

function apiError(message, code) {
  var e = new Error(message || '网络异常，请稍后重试');
  e.code = code || 'network';
  return e;
}

async function api(path, options) {
  var opt = options || {};
  var headers = { 'content-type': 'application/json' };
  if (TOKEN) headers.authorization = 'Bearer ' + TOKEN;
  var res;
  try {
    res = await fetch(API_BASE + path, {
      method: opt.method || 'GET',
      headers: headers,
      body: opt.body ? JSON.stringify(opt.body) : undefined
    });
  } catch (e) {
    throw apiError(API_BASE
      ? '连不上后端 ' + API_BASE + '，请确认服务在运行、且允许跨域访问'
      : '本页未配置后端：本地请先 node server/index.js，或给链接加上 ?api=后端地址');
  }
  var payload = null;
  try { payload = await res.json(); } catch (e) { payload = null; }
  if (!payload || payload.ok !== true) {
    var err = (payload && payload.error) || {};
    if (res.status === 401) clearToken();
    throw apiError(err.message || ('请求失败（' + res.status + '）'), err.code || ('http_' + res.status));
  }
  if (payload.data && payload.data.state) applyState(payload.data.state);
  return payload.data;
}

function applyState(st) { if (st) DB = st; }
function hasToken() { return !!TOKEN; }
function setToken(t) {
  TOKEN = t || '';
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) { /* 忽略 */ }
}
function clearToken() { setToken(''); }

async function login(phone, name) {
  var data = await api('/api/login', { method: 'POST', body: { phone: phone, name: name } });
  setToken(data.token);
  applyState(data.state);
  return data.user;
}
async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) { /* 忽略 */ }
  clearToken();
  DB = { v: 4, session: '', me: null, users: [], batches: [], products: [], orders: [], messages: [], logs: [], metrics: { visits: 0 } };
}
async function refresh() {
  var data = await api('/api/state');
  return data.state;
}

/* ===== 3. 本地购物车（提交前属于本机） ===== */
function cartKey() { return 'xiandao.cart.' + (DB.session || 'anon'); }
function cartOf() {
  try { return JSON.parse(localStorage.getItem(cartKey()) || '{}') || {}; } catch (e) { return {}; }
}
function saveCart(c) {
  try { localStorage.setItem(cartKey(), JSON.stringify(c)); } catch (e) { /* 忽略 */ }
}
function cartQty() {
  var c = cartOf(), n = 0;
  Object.keys(c).forEach(function (k) { n += c[k]; });
  return n;
}
function cartItems() {
  var c = cartOf(), out = [];
  Object.keys(c).forEach(function (pid) {
    var p = product(pid);
    if (p && c[pid] > 0) out.push({ p: p, qty: c[pid] });
  });
  return out;
}
function cartTotal() {
  return cartItems().reduce(function (a, it) { return a + it.p.price * it.qty; }, 0);
}
function clearCart() { saveCart({}); }

/* ===== 4. 只读访问器（基于服务端快照） ===== */
function me() {
  return DB.me || DB.users.filter(function (u) { return u.id === DB.session; })[0] ||
    { id: '', name: '', role: 'student', phone: '', cancelUsed: 0 };
}
function user(id) { return DB.users.filter(function (u) { return u.id === id; })[0]; }
function batch(id) { return DB.batches.filter(function (b) { return b.id === id; })[0]; }
function product(id) { return DB.products.filter(function (p) { return p.id === id; })[0]; }
function order(id) { return DB.orders.filter(function (o) { return o.id === id; })[0]; }
function productsOf(bid) { return DB.products.filter(function (p) { return p.batchId === bid; }); }
function ordersOf(bid) { return DB.orders.filter(function (o) { return o.batchId === bid; }); }
function currentBatch() {
  var open = DB.batches.filter(function (b) { return b.status === 'open'; })
    .sort(function (a, b) { return a.cutoffAt - b.cutoffAt; })[0];
  if (open) return open;
  var closed = DB.batches.filter(function (b) { return b.status === 'closed'; })
    .sort(function (a, b) { return b.cutoffAt - a.cutoffAt; })[0];
  return closed || DB.batches[0] || {
    id: '', title: '', points: [], threshold: 88, status: 'open',
    cutoffAt: Date.now() + D, arriveAt: Date.now() + 2 * D, leaderId: ''
  };
}
function leaderBatch() { return batch(ui.ledger) || currentBatch(); }
function usedQty(userId, pid) {
  return DB.orders.filter(function (o) {
    return o.userId === userId && (o.status === 'pending' || o.status === 'picked');
  }).reduce(function (a, o) {
    return a + o.items.filter(function (i) { return i.pid === pid; })
      .reduce(function (x, i) { return x + i.qty; }, 0);
  }, 0);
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
  var base = o.pickedAt || (b && b.arriveAt) || Date.now();
  return base + 24 * H;
}
function asOpen(o) { return Date.now() <= asDeadline(o); }
function statusMeta(o) {
  if (o.afterSale && o.afterSale.status === 'pending') return { k: 'as', t: '售后处理中', c: 'purple' };
  if (o.status === 'pending') return { k: 'pending', t: '待取货', c: 'amber' };
  if (o.status === 'picked') return { k: 'picked', t: '已完成', c: 'green' };
  if (o.status === 'cancelled') return { k: 'cancelled', t: '已取消', c: 'gray' };
  if (o.status === 'refunded') return { k: 'refunded', t: '已退款', c: 'gray' };
  return { k: 'other', t: '未知', c: 'gray' };
}
