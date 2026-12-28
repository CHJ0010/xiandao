/**
 * 鲜到 · 后端接口回归测试（零依赖，Node 22 内置 fetch）
 * 运行：node tests/api.test.mjs
 * 做法：临时数据目录起一个独立实例，跑完即删，不污染真实数据。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 8848 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'xiandao-test-'));

let pass = 0;
const fails = [];
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ✓', label); }
  else { fails.push(label + (extra ? ' → ' + JSON.stringify(extra) : '')); console.log('  ✗', label, extra || ''); }
}
function eq(a, b, label) { ok(JSON.stringify(a) === JSON.stringify(b), label, { got: a, want: b }); }

async function call(pathname, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + pathname, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch { /* CSV 等非 JSON 响应 */ }
  return { status: res.status, json, res };
}
const state = async (token) => (await call('/api/state', { token })).json.data.state;
const login = async (phone, name) => (await call('/api/login', { method: 'POST', body: { phone, name } })).json.data;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const srv = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR, ALLOW_RESET: 'true' },
    stdio: 'ignore'
  });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ready = true; break; } } catch { /* 再等 */ }
    await sleep(150);
  }
  if (!ready) throw new Error('服务未能启动');

  try {
    console.log('\n[1] 健康检查与鉴权');
    const health = await call('/api/health');
    ok(health.status === 200 && health.json.ok, 'GET /api/health 返回 ok');
    const anon = await call('/api/state');
    eq(anon.status, 401, '未登录访问 /api/state 返回 401');

    console.log('\n[2] 登录');
    const leader = await login('13800000001', '苏晴');
    ok(leader.token && leader.user.role === 'leader', '团长手机号登录，角色 leader');
    const s1 = await login('13800000002', '林小满');
    const s2 = await login('13800000003', '张一诺');
    eq(s1.user.role, 'student', '学生手机号登录，角色 student');
    const fresh = await login('13900000001', '测试同学');
    ok(fresh.user.id && fresh.user.role === 'student', '新手机号自动注册为学生');

    console.log('\n[3] 两个用户分别下单：库存与订单数必须变');
    let st = await state(s1.token);
    const open = st.batches.find((b) => b.status === 'open');
    const orange = st.products.find((p) => p.id === 'p_cheng');
    const stock0 = orange.stock, orders0 = st.orders.filter((o) => o.batchId === open.id).length;

    const r1 = await call('/api/orders', {
      method: 'POST', token: s1.token,
      body: { items: [{ pid: 'p_cheng', qty: 2 }], mode: 'pickup', pointId: open.points[0].id, name: '林小满' }
    });
    ok(r1.status === 200 && /^\d{6}$/.test(r1.json.data.code), '学生 A 下单成功并拿到 6 位取货码');
    const codeA = r1.json.data.code;

    const r2 = await call('/api/orders', {
      method: 'POST', token: s2.token,
      body: { items: [{ pid: 'p_cheng', qty: 1 }], mode: 'pickup', pointId: open.points[1].id, name: '张一诺' }
    });
    ok(r2.status === 200, '学生 B 下单成功');

    st = await state(leader.token);
    const orangeAfter = st.products.find((p) => p.id === 'p_cheng');
    const ordersAfter = st.orders.filter((o) => o.batchId === open.id).length;
    eq(orangeAfter.stock, stock0 - 3, `库存 ${stock0} → ${orangeAfter.stock}（两单共 3 箱）`);
    eq(ordersAfter, orders0 + 2, `批次订单 ${orders0} → ${ordersAfter}`);
    ok(st.orders.some((o) => o.code === codeA), '团长端能看到 A 的订单');

    console.log('\n[4] 服务端校验：限购');
    const limit = await call('/api/orders', {
      method: 'POST', token: s1.token,
      body: { items: [{ pid: 'p_cheng', qty: 3 }], mode: 'pickup', pointId: open.points[0].id }
    });
    eq(limit.status, 400, '超过每人限购被拒（A 已买 2，再买 3 超限）');
    ok(limit.json.error.code === 'limit', '错误码为 limit');

    console.log('\n[5] 并发防超卖：9 件库存，10 个人同时抢');
    st = await state(leader.token);
    const cherry = st.products.find((p) => p.id === 'p_cherry');
    eq(cherry.stock, 9, '车厘子初始库存 9');
    const racers = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const u = await login('137000000' + String(10 + i), '并发' + i);
        const r = await call('/api/orders', {
          method: 'POST', token: u.token,
          body: { items: [{ pid: 'p_cherry', qty: 1 }], mode: 'pickup', pointId: open.points[0].id }
        });
        return r.status;
      })
    );
    const win = racers.filter((s) => s === 200).length;
    const lose = racers.filter((s) => s !== 200).length;
    eq([win, lose], [9, 1], '9 人成功、1 人被拒');
    st = await state(leader.token);
    eq(st.products.find((p) => p.id === 'p_cherry').stock, 0, '库存精确归零，无超卖');

    console.log('\n[6] 取消订单：回补库存 + 计次');
    const stockB = st.products.find((p) => p.id === 'p_cheng').stock;
    const orderA = st.orders.find((o) => o.code === codeA);
    const cancel = await call(`/api/orders/${orderA.id}/cancel`, { method: 'POST', token: s1.token, body: { reason: '行程变动' } });
    ok(cancel.status === 200, '学生取消自己的待取货订单');
    eq(cancel.json.data.left, 2, '剩余取消机会 3 → 2');
    st = await state(leader.token);
    eq(st.products.find((p) => p.id === 'p_cheng').stock, stockB + 2, '取消后库存回补 2 箱');
    eq(st.orders.find((o) => o.id === orderA.id).status, 'cancelled', '订单状态 cancelled');
    const again = await call(`/api/orders/${orderA.id}/cancel`, { method: 'POST', token: s1.token });
    eq(again.status, 400, '已取消订单不能重复取消');

    console.log('\n[7] 取货码核销');
    const orderB = st.orders.find((o) => o.userId === s2.user.id && o.status === 'pending');
    const wrongRole = await call('/api/verify-by-code', { method: 'POST', token: s2.token, body: { code: orderB.code } });
    eq(wrongRole.status, 403, '学生调核销接口被拒（403）');
    const verify = await call('/api/verify-by-code', { method: 'POST', token: leader.token, body: { code: orderB.code } });
    ok(verify.status === 200, '团长用取货码核销成功');
    st = await state(leader.token);
    ok(st.orders.find((o) => o.id === orderB.id).status === 'picked', '订单变为已取货');
    const dup = await call('/api/verify-by-code', { method: 'POST', token: leader.token, body: { code: orderB.code } });
    eq(dup.status, 400, '重复核销被拒');

    console.log('\n[8] 售后：提交 → 团长同意 → 退款');
    const asRes = await call(`/api/orders/${orderB.id}/aftersale`, {
      method: 'POST', token: s2.token, body: { type: '坏果', desc: '有 3 颗压坏' }
    });
    ok(asRes.status === 200, '学生提交售后');
    st = await state(s2.token);
    const withAS = st.orders.find((o) => o.id === orderB.id).afterSale;
    ok(withAS && withAS.id && withAS.status === 'pending', '快照里带售后单 id 与 pending 状态');
    const decide = await call(`/api/aftersales/${withAS.id}/decision`, {
      method: 'POST', token: leader.token, body: { approve: true }
    });
    ok(decide.status === 200, '团长同意退款');
    st = await state(leader.token);
    const done = st.orders.find((o) => o.id === orderB.id);
    eq([done.status, done.afterSale.status], ['refunded', 'approved'], '订单 refunded、售后 approved');
    const byStudent = await call(`/api/aftersales/${withAS.id}/decision`, { method: 'POST', token: s2.token, body: { approve: true } });
    eq(byStudent.status, 403, '学生无权处理售后（403）');

    console.log('\n[9] 订单导出');
    const csv = await fetch(BASE + '/api/export?batch=' + open.id, { headers: { authorization: 'Bearer ' + leader.token } });
    const text = await csv.text();
    ok(csv.status === 200 && text.includes('取货码'), '导出 CSV 含表头');
    ok(text.split('\n').length > 3, 'CSV 含多行订单数据');
    const csvNoAuth = await fetch(BASE + '/api/export?batch=' + open.id);
    eq(csvNoAuth.status, 401, '未登录导出被拒');

    console.log('\n[10] 团长开团与商品管理');
    const nb = await call('/api/batches', { method: 'POST', token: leader.token, body: { from: open.id } });
    ok(nb.status === 200 && nb.json.data.batchId, '复制开新团成功');
    const pid = (await state(leader.token)).products.filter((p) => p.batchId === nb.json.data.batchId)[0].id;
    const patch = await call(`/api/products/${pid}`, { method: 'PATCH', token: leader.token, body: { price: 12.5 } });
    ok(patch.status === 200, '团长改价成功');
    const stuPatch = await call(`/api/products/${pid}`, { method: 'PATCH', token: s1.token, body: { price: 1 } });
    eq(stuPatch.status, 403, '学生改价被拒（403）');
  } finally {
    srv.kill('SIGTERM');
    await sleep(300);
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(`\n结果：${pass} 项通过，${fails.length} 项失败`);
  if (fails.length) {
    fails.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
