'use strict';
/* =============================================================================
 * 鲜到 · 交互层（弹层 / 路由 / 事件 / 启动）
 * 所有写操作都调用 server/ 的 REST 接口，成功后用返回的 state 重渲染。
 * ========================================================================== */

/* ===== 1. 弹层 ===== */
function sheetWrap(inner, center) {
  return '<div class="sheet' + (center ? ' center' : '') + '">' + inner + '</div>';
}

function modalProduct() {
  var p = product(ui.modal.id);
  if (!p) return '';
  var b = batch(p.batchId);
  var q = ui.qty || 1;
  var max = Math.min(p.stock, Math.max(0, p.limit - usedQty(me().id, p.id)));
  if (q > max) q = Math.max(1, max);
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<div class="pd-hero" style="--c1:' + p.c1 + ';--c2:' + p.c2 + '"><div class="big">' + p.emoji + '</div></div>' +
    '<div class="pd-title"><div><h2>' + esc(p.name) + '</h2><p class="muted" style="margin-top:2px">' + esc(p.spec) + '</p></div><div class="price">' + money(p.price) + '<small>/' + p.unit + '</small></div></div>' +
    '<div class="pd-attrs"><span>剩余 ' + p.stock + ' ' + p.unit + '</span><span>每人限购 ' + p.limit + ' ' + p.unit + '</span><span>' + esc(p.origin) + '</span></div>' +
    '<p class="pd-desc">' + esc(p.desc) + '</p>' +
    '<div class="card pad" style="margin-top:14px;background:var(--line-2);border:0;box-shadow:none"><div class="row between"><span class="tiny">到货时间</span><b style="font-size:13px">' + dt(b.arriveAt) + '</b></div><div class="row between" style="margin-top:4px"><span class="tiny">自提点</span><b style="font-size:13px">' + esc((b.points[0] || {}).name || '') + ' 等 ' + b.points.length + ' 个</b></div></div>' +
    '<div class="row between" style="margin-top:16px">' +
      '<div class="stepper"><button data-act="q-minus" ' + (q <= 1 ? 'disabled' : '') + '>−</button><span>' + q + '</span><button data-act="q-plus" ' + (q >= max ? 'disabled' : '') + '>+</button></div>' +
      '<button class="btn primary" data-act="add-cart" data-id="' + p.id + '">加入购物车 · ' + money2(p.price * q) + '</button>' +
    '</div>' +
    '<p class="tiny" style="text-align:center;margin-top:10px">' + (b.status === 'open' ? '截单 ' + dt(b.cutoffAt) + '，售完即止' : '本期已截单') + '</p>'
  );
}

function modalCart() {
  var items = cartItems(), sub = cartTotal(), b = currentBatch();
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<div class="row between"><h2>购物车</h2><span class="tiny">共 ' + items.reduce(function (a, i) { return a + i.qty; }, 0) + ' 件</span></div>' +
    (items.length ? items.map(function (it) {
      return '<div class="citem">' + thumb(it.p) +
        '<div class="grow"><div class="nm">' + esc(it.p.name) + '</div><div class="sp">' + esc(it.p.spec) + '</div><div class="pr price">' + money2(it.p.price * it.qty) + '</div></div>' +
        '<div class="col" style="align-items:flex-end;gap:6px"><div class="step-mini"><button data-act="cart-minus" data-id="' + it.p.id + '">−</button><span>' + it.qty + '</span><button data-act="cart-plus" data-id="' + it.p.id + '">+</button></div><button class="tiny" data-act="cart-del" data-id="' + it.p.id + '" style="color:var(--muted)">删除</button></div>' +
      '</div>';
    }).join('') : emptyState('🛒', '购物车还是空的')) +
    (items.length ? '<div class="hr"></div><div class="sumline total"><span>合计</span><em>' + money2(sub) + '</em></div>' +
      '<p class="tiny" style="margin-top:6px">' + (sub >= b.threshold ? '已达 ' + money(b.threshold) + '，可选送货上门' : '再买 ' + money(b.threshold - sub) + ' 可选送货上门，否则到自提点自取') + '</p>' +
      '<button class="btn primary block" style="margin-top:14px" data-act="go-checkout">去结算</button>' : '')
  );
}

function modalAccount() {
  var u = me();
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<h2>账号</h2><p class="sub">当前：' + esc(u.name) + ' · ' + maskPhone(u.phone) + ' · ' + (u.role === 'leader' ? '团长' : '学生') + '</p>' +
    '<div class="radios" style="margin-top:16px">' +
      (u.role === 'leader'
        ? '<button class="radio" data-act="quick-login" data-id="13800000002|林小满"><span class="rk"></span><div><b>切到学生 · 林小满</b><span>看学生端下单、取货码、取消与售后</span></div></button>'
        : '<button class="radio" data-act="quick-login" data-id="13800000001|苏晴"><span class="rk"></span><div><b>切到团长 · 苏晴</b><span>开团配置、订单核销、售后台与数据看板</span></div></button>') +
    '</div>' +
    '<div class="sheet-actions"><button class="btn line" data-act="logout">退出登录</button><button class="btn primary" data-act="close-modal">继续逛逛</button></div>' +
    '<p class="tiny" style="margin-top:10px">演示环境提供两个一键切换的账号；正式环境用手机号登录，账号角色由后台分配。</p>'
  );
}

function modalPay() {
  var f = ui.form, items = cartItems(), sub = cartTotal();
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<div class="row" style="gap:12px"><div class="pay-ico">微</div><div><b style="font-size:15px">微信支付</b><div class="muted">鲜到 · 水果团购</div></div></div>' +
    '<div style="text-align:center;margin:22px 0 6px"><div class="tiny">支付金额</div><div style="font-size:34px;font-weight:700;letter-spacing:-1px">' + money2(sub) + '</div></div>' +
    '<div class="hr"></div>' +
    '<div class="sumline"><span>收货人</span><span>' + esc(f.name) + ' · ' + maskPhone(f.phone) + '</span></div>' +
    '<div class="sumline"><span>取货方式</span><span>' + (f.mode === 'delivery' ? '送货上门 · ' + esc(f.address) : '自提 · ' + esc((batch(currentBatch().id).points.filter(function (p) { return p.id === f.pointId; })[0] || {}).name || '')) + '</span></div>' +
    '<div class="sumline"><span>商品</span><span>' + items.reduce(function (a, i) { return a + i.qty; }, 0) + ' 件</span></div>' +
    '<button class="btn primary block" style="margin-top:18px;height:50px" data-act="pay-confirm">确认支付 ' + money2(sub) + '</button>' +
    '<p class="tiny" style="text-align:center;margin-top:10px">演示环境不会产生真实扣款</p>'
  );
}

function modalSuccess() {
  var o = order(ui.modal.id);
  if (!o) return '';
  var b = batch(o.batchId);
  return sheetWrap('' +
    '<div style="text-align:center;padding-top:6px">' +
      '<div class="done-ico">✓</div>' +
      '<h2>支付成功</h2>' +
      '<p class="sub">已锁定库存，' + dt(b.arriveAt) + ' 到货后会提醒你</p>' +
      '<div class="codebox" style="margin-top:18px;text-align:left"><div><div class="lb">取货码</div><div class="cd-num">' + o.code + '</div></div><div style="text-align:right"><div class="tiny">' + (o.mode === 'delivery' ? '配送时出示' : '自提时出示') + '</div><div class="tiny">' + esc((b.points.filter(function (p) { return p.id === o.pointId; })[0] || {}).name || o.address) + '</div></div></div>' +
      '<button class="btn primary block" style="margin-top:18px" data-act="go-order" data-id="' + o.id + '">查看订单</button>' +
      '<button class="btn ghost block" style="margin-top:8px" data-act="close-modal">继续逛逛</button>' +
    '</div>'
  );
}

function modalCancel() {
  var o = order(ui.modal.id);
  var left = Math.max(0, 3 - (me().cancelUsed || 0));
  var reasons = ['行程变动，无法按时取货', '临时有事，改天再买', '拍错了 / 想换其他商品', '其他原因'];
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<h2>申请取消订单</h2><p class="sub">取消后款项原路退回，库存自动释放</p>' +
    '<div class="radios" style="margin-top:14px">' +
      reasons.map(function (r, i) {
        return '<button class="radio' + (ui.cancelReason === r ? ' on' : '') + '" data-act="pick-reason" data-id="' + i + '"><span class="rk"></span><div><b>' + r + '</b></div></button>';
      }).join('') +
    '</div>' +
    '<div class="field" style="margin-top:12px"><label>补充说明<span class="hint">选填</span></label><input class="input" data-bind="cancelNote" placeholder="例如：周六回家，周一才返校" value="' + esc(ui.cancelNote || '') + '"></div>' +
    '<div class="tip"><span class="i">⚠️</span><div>本次取消后将剩余 <b>' + Math.max(0, left - 1) + '</b> 次取消机会（每人共 3 次）。取消会影响团长备货，请确认后再提交。</div></div>' +
    '<div class="sheet-actions"><button class="btn line" data-act="close-modal">再想想</button><button class="btn primary" data-act="do-cancel" data-id="' + o.id + '"' + (left <= 0 ? ' disabled' : '') + '>确认取消</button></div>'
  );
}

function modalAfterSale() {
  var o = order(ui.modal.id);
  var types = ['坏果', '缺件', '重量不足', '其他'];
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<h2>申请售后</h2><p class="sub">订单 ' + o.code + ' · 取货后 24 小时内有效</p>' +
    '<div class="pd-attrs" style="margin-top:14px">' +
      types.map(function (t) {
        return '<button class="pill ' + (ui.asType === t ? 'orange' : 'gray') + '" data-act="as-type" data-id="' + t + '" style="padding:8px 12px;font-size:12.5px">' + t + '</button>';
      }).join('') +
    '</div>' +
    '<div class="field" style="margin-top:8px"><label>问题描述<span class="hint">越具体处理越快</span></label><textarea class="input" data-bind="asDesc" placeholder="例如：草莓 6 颗中有 3 颗压坏、脐橙少了 1 个">' + esc(ui.asDesc || '') + '</textarea></div>' +
    '<div class="tip"><span class="i">🩹</span><div>团长核实后按实际情况退款或补发，退款原路退回，一般 1-3 个工作日到账。</div></div>' +
    '<button class="btn primary block" style="margin-top:14px" data-act="do-aftersale" data-id="' + o.id + '">提交售后</button>'
  );
}

function modalProductEdit() {
  var d = ui.pdraft;
  var isNew = !d.id;
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<h2>' + (isNew ? '新增商品' : '编辑商品') + '</h2><p class="sub">修改后学生端立即生效</p>' +
    '<div class="row" style="gap:10px;margin-top:12px">' +
      '<div class="field grow"><label>名称</label><input class="input" data-pd="name" value="' + esc(d.name) + '"></div>' +
      '<div class="field" style="width:88px"><label>图标</label><input class="input" data-pd="emoji" value="' + esc(d.emoji) + '" style="text-align:center;font-size:20px"></div>' +
    '</div>' +
    '<div class="field"><label>规格</label><input class="input" data-pd="spec" value="' + esc(d.spec) + '"></div>' +
    '<div class="row" style="gap:10px">' +
      '<div class="field grow"><label>单价（元）</label><input class="input" type="number" step="0.1" data-pd="price" value="' + d.price + '"></div>' +
      '<div class="field grow"><label>库存</label><input class="input" type="number" data-pd="stock" value="' + d.stock + '"></div>' +
      '<div class="field grow"><label>限购</label><input class="input" type="number" data-pd="limit" value="' + d.limit + '"></div>' +
    '</div>' +
    '<div class="field"><label>产地</label><input class="input" data-pd="origin" value="' + esc(d.origin) + '"></div>' +
    '<div class="field"><label>描述</label><textarea class="input" data-pd="desc">' + esc(d.desc) + '</textarea></div>' +
    '<div class="sheet-actions">' +
      (isNew ? '' : '<button class="btn line" data-act="del-product" data-id="' + d.id + '">删除</button>') +
      '<button class="btn primary" data-act="save-product">保存</button>' +
    '</div>'
  );
}

function modalOrderAdmin() {
  var o = order(ui.modal.id);
  if (!o) return '';
  var b = batch(o.batchId);
  return sheetWrap('' +
    '<button class="close" data-act="close-modal">✕</button>' +
    '<div class="grab"></div>' +
    '<h2>订单 ' + o.code + '</h2><p class="sub">' + esc(o.name) + ' · ' + maskPhone(o.phone) + '</p>' +
    '<div class="hr"></div>' +
    o.items.map(function (i) {
      return '<div class="sumline"><span>' + esc(i.name) + ' ×' + i.qty + '</span><span>' + money2(i.price * i.qty) + '</span></div>';
    }).join('') +
    '<div class="sumline total"><span>实付</span><em>' + money2(o.amount) + '</em></div>' +
    '<div class="hr"></div>' +
    '<div class="sumline"><span>取货方式</span><span>' + (o.mode === 'delivery' ? '配送 · ' + esc(o.address) : '自提 · ' + esc((b.points.filter(function (p) { return p.id === o.pointId; })[0] || {}).name || '')) + '</span></div>' +
    '<div class="sumline"><span>下单时间</span><span>' + dtFull(o.createdAt) + '</span></div>' +
    '<div class="sumline"><span>备注</span><span>' + esc(o.note || '无') + '</span></div>' +
    (o.afterSale ? '<div class="tip" style="margin-top:12px"><span class="i">🩹</span><div>售后：' + esc(o.afterSale.type) + ' · ' + esc(o.afterSale.desc || '无描述') + '</div></div>' : '') +
    (o.status === 'pending' ? '<button class="btn primary block" style="margin-top:16px" data-act="verify-one" data-id="' + o.id + '">核销并完成</button>' : '')
  );
}

function renderModal() {
  var root = $('#modal-root');
  if (!root) return;
  if (!ui.modal) { root.className = ''; root.innerHTML = ''; return; }
  root.className = 'on';
  var body = '';
  switch (ui.modal.type) {
    case 'product': body = modalProduct(); break;
    case 'cart': body = modalCart(); break;
    case 'account': body = modalAccount(); break;
    case 'pay': body = modalPay(); break;
    case 'success': body = modalSuccess(); break;
    case 'cancel': body = modalCancel(); break;
    case 'aftersale': body = modalAfterSale(); break;
    case 'productEdit': body = modalProductEdit(); break;
    case 'orderAdmin': body = modalOrderAdmin(); break;
    default: body = '';
  }
  root.innerHTML = '<div class="scrim" data-act="close-modal"></div>' + body;
}

function toast(msg) {
  var root = $('#toast-root');
  if (!root) return;
  var el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.innerHTML = '';
  root.appendChild(el);
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { root.innerHTML = ''; }, 2400);
}

/* ===== 2. 路由与外壳 ===== */
function parseRoute() {
  var h = (location.hash || '').replace(/^#\/?/, '');
  if (!h) h = me().role === 'leader' ? 'leader' : 'home';
  var seg = h.split('/');
  return { name: seg[0], param: seg[1] || '', path: h };
}

function renderLogin() {
  var root = $('#app');
  document.body.className = 'view-login';
  root.innerHTML = '' +
    '<div class="login-wrap">' +
      '<div class="login-brand"><div class="logo">鲜</div><div><b>鲜到</b><span>宿舍楼下 · 鲜果直达</span></div></div>' +
      '<div class="card pad">' +
        '<h2 style="font-size:17px">手机号进入</h2>' +
        '<p class="sub">用手机号识别身份，首次进入填姓名即完成注册。多人共用一个链接时，各自登录、各自下单。</p>' +
        '<div class="field" style="margin-top:14px"><label>手机号</label><input id="login-phone" class="input" inputmode="numeric" maxlength="11" placeholder="11 位手机号" value="' + esc(ui.loginPhone || '') + '"></div>' +
        '<div class="field"><label>姓名<span class="hint">首次进入时填写</span></label><input id="login-name" class="input" placeholder="如 王小明" value="' + esc(ui.loginName || '') + '"></div>' +
        (ui.authErr ? '<div class="errmsg" style="margin-bottom:10px">' + esc(ui.authErr) + '</div>' : '') +
        '<button class="btn primary block" style="margin-top:6px;height:48px" data-act="do-login">进入鲜到</button>' +
      '</div>' +
      '<div class="card pad" style="margin-top:12px">' +
        '<div class="row between"><b style="font-size:13.5px">演示账号</b><span class="tiny">一键进入，数据在服务端共享</span></div>' +
        '<div class="hr"></div>' +
        '<button class="list-row" style="width:100%;padding:12px 0" data-act="quick-login" data-id="13800000002|林小满"><div class="grow" style="text-align:left"><b>学生 · 林小满</b><span>下单、取货码、取消与售后</span></div><span class="muted">›</span></button>' +
        '<button class="list-row" style="width:100%;padding:12px 0" data-act="quick-login" data-id="13800000001|苏晴"><div class="grow" style="text-align:left"><b>团长 · 苏晴</b><span>开团、核销、售后与数据看板</span></div><span class="muted">›</span></button>' +
      '</div>' +
      '<p class="tiny" style="text-align:center;margin-top:16px">订单与库存保存在服务器，团长端看到的是所有人下的单</p>' +
    '</div>';
}

function studentShell(content, route) {
  var r = route.name;
  var tabs = [['home', '首页', '🏠'], ['orders', '订单', '🧾'], ['messages', '消息', '🔔'], ['me', '我的', '👤']];
  var cartN = cartQty();
  var cartBar = (cartN > 0 && r !== 'checkout')
    ? '<div class="cartbar"><span class="n">' + cartN + '</span><span class="sum">' + money2(cartTotal()) + '</span><span class="grow"></span><button class="btn" data-act="open-cart">去结算</button></div>'
    : '';
  return '' +
    '<header class="topbar">' +
      '<div class="brand"><div class="logo">鲜</div><div class="brand-txt"><b>鲜到</b><span>宿舍楼下 · 鲜果直达</span></div></div>' +
      '<div class="spacer"></div>' +
      '<button class="role-chip" data-act="open-account"><i></i>' + esc(me().name.slice(0, 1) || '我') + ' · 学生</button>' +
    '</header>' +
    '<main class="page' + (['checkout', 'order', 'orders', 'messages', 'me', 'rules'].indexOf(r) > -1 ? ' narrow' : '') + '">' + content + '</main>' +
    cartBar +
    (r === 'checkout' ? '' : '<nav class="tabbar">' +
      tabs.map(function (t) {
        var on = r === t[0] || (t[0] === 'orders' && r === 'order') || (t[0] === 'me' && r === 'rules');
        return '<button class="' + (on ? 'on' : '') + '" data-act="go" data-to="' + t[0] + '"><em>' + t[2] + '</em>' + t[1] +
          (t[0] === 'messages' && unreadCount() ? '<span class="dot">' + unreadCount() + '</span>' : '') + '</button>';
      }).join('') +
    '</nav>');
}

function leaderShell(content, route) {
  var tabs = [['leader', '概览'], ['leader/products', '开团 / 商品'], ['leader/orders', '订单核销'], ['leader/aftersale', '售后'], ['leader/archive', '历史团购']];
  return '' +
    '<header class="topbar">' +
      '<div class="brand"><div class="logo">鲜</div><div class="brand-txt"><b>鲜到</b><span>团长工作台 · ' + esc(me().name) + '</span></div></div>' +
      '<div class="spacer"></div>' +
      '<button class="role-chip" data-act="open-account"><i></i>团长</button>' +
    '</header>' +
    '<nav class="lnav">' + tabs.map(function (t) {
      return '<button class="' + (route.path === t[0] ? 'on' : '') + '" data-act="go" data-to="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</nav>' +
    '<main class="page">' + content + '</main>';
}

function render() {
  if (!hasToken()) { renderLogin(); return; }
  var route = parseRoute();
  ui.route = route;
  var isLeaderRoute = route.name === 'leader';
  if (me().role === 'leader' && !isLeaderRoute) { location.hash = '#/leader'; return; }
  if (me().role === 'student' && isLeaderRoute) { location.hash = '#/home'; return; }

  var content = '';
  if (route.name === 'leader') {
    if (route.param === 'products') content = viewLeaderProducts();
    else if (route.param === 'orders') content = viewLeaderOrders();
    else if (route.param === 'aftersale') content = viewLeaderAfterSale();
    else if (route.param === 'archive') content = viewLeaderArchive();
    else content = viewLeaderDash();
  } else if (route.name === 'orders') content = viewOrders();
  else if (route.name === 'order') content = viewOrder(route.param);
  else if (route.name === 'checkout') content = viewCheckout();
  else if (route.name === 'messages') content = viewMessages();
  else if (route.name === 'me') content = viewMe();
  else if (route.name === 'rules') content = viewRules();
  else content = viewHome();

  document.body.className = 'view-' + (me().role === 'leader' ? 'leader' : 'student');
  $('#app').innerHTML = me().role === 'leader' ? leaderShell(content, route) : studentShell(content, route);
  renderModal();
  if (route.name === 'messages' && unreadCount() > 0) {
    api('/api/messages/read', { method: 'POST' }).then(function () { /* 静默 */ }).catch(function () { /* 忽略 */ });
  }
}

function go(to) {
  if (to === 'checkout') {
    if (!cartItems().length) { toast('购物车是空的'); return; }
    ui.form = {
      name: me().name, phone: me().phone, mode: 'pickup',
      pointId: (currentBatch().points[0] || {}).id, address: '', note: '', err: {}
    };
  }
  if (to === 'leader') ui.ledger = currentBatch().id;
  location.hash = '#/' + to;
  ui.modal = null;
  render();
  window.scrollTo(0, 0);
}

/* ===== 3. 写操作（全部走服务端） ===== */
function validateAndPay() {
  var b = currentBatch(), f = ui.form, err = {};
  if (b.status !== 'open') { toast('本期已截单，无法下单'); return false; }
  if (!String(f.name || '').trim()) err.name = '请填写取货人姓名';
  if (!isValidPhone(f.phone)) err.phone = '请输入正确的 11 位手机号';
  if (f.mode === 'pickup' && !f.pointId) err.pointId = '请选择自提点';
  if (f.mode === 'delivery') {
    if (cartTotal() < b.threshold) err.mode = '未满 ' + money(b.threshold) + '，请选择自提';
    if (String(f.address || '').trim().length < 5) err.address = '请填写楼栋与房间号';
  }
  cartItems().forEach(function (it) {
    if (it.qty > it.p.stock) err.stock = it.p.name + ' 库存不足，仅剩 ' + it.p.stock;
    if (usedQty(me().id, it.p.id) + it.qty > it.p.limit) err.limit = it.p.name + ' 每人限购 ' + it.p.limit + ' ' + it.p.unit;
  });
  f.err = err;
  if (Object.keys(err).length) { render(); toast(Object.values(err)[0]); return false; }
  return true;
}

async function placeOrder() {
  var f = ui.form;
  try {
    var data = await api('/api/orders', {
      method: 'POST',
      body: {
        items: cartItems().map(function (it) { return { pid: it.p.id, qty: it.qty }; }),
        mode: f.mode, pointId: f.pointId, address: f.address, note: f.note, name: f.name
      }
    });
    clearCart();
    ui.form = null;
    ui.modal = { type: 'success', id: data.orderId };
    location.hash = '#/order/' + data.orderId;
    render();
    toast('支付成功，取货码 ' + data.code);
  } catch (e) {
    ui.modal = null;
    render();
    toast(e.message);
    if (e.code === 'stock' || e.code === 'limit' || e.code === 'closed') refresh().then(render).catch(function () {});
  }
}

async function doCancel(id) {
  var reason = (ui.cancelReason || '行程变动，无法按时取货') + (ui.cancelNote ? '：' + ui.cancelNote : '');
  try {
    var data = await api('/api/orders/' + id + '/cancel', { method: 'POST', body: { reason: reason } });
    ui.modal = null; ui.cancelReason = ''; ui.cancelNote = '';
    render();
    toast('已取消，款项原路退回，剩余 ' + data.left + ' 次机会');
  } catch (e) { toast(e.message); }
}

async function doAfterSale(id) {
  var desc = String(ui.asDesc || '').trim();
  if (desc.length < 4) { toast('请补充问题描述（至少 4 个字）'); return; }
  try {
    await api('/api/orders/' + id + '/aftersale', { method: 'POST', body: { type: ui.asType, desc: desc } });
    ui.modal = null; ui.asDesc = '';
    render();
    toast('售后已提交，等待团长处理');
  } catch (e) { toast(e.message); }
}

async function doVerify(orderId) {
  try {
    await api('/api/orders/' + orderId + '/verify', { method: 'POST', body: {} });
    ui.verifyMsg = '核销成功'; ui.verifyOk = true;
    render();
    toast('核销成功');
  } catch (e) {
    ui.verifyMsg = e.message; ui.verifyOk = false;
    render();
    toast(e.message);
  }
}

async function doVerifyByCode(code) {
  code = String(code || '').trim();
  if (!/^\d{6}$/.test(code)) { ui.verifyMsg = '请输入 6 位数字取货码'; ui.verifyOk = false; render(); return; }
  try {
    await api('/api/verify-by-code', { method: 'POST', body: { code: code } });
    ui.verifyMsg = '核销成功 · 取货码 ' + code; ui.verifyOk = true; ui.verifyCode = '';
    render();
    toast('核销成功');
  } catch (e) {
    ui.verifyMsg = e.message; ui.verifyOk = false;
    render();
    toast(e.message);
  }
}

async function saveBatch() {
  var b = leaderBatch();
  var title = $$b('title'), cutoff = $$b('cutoffAt'), arrive = $$b('arriveAt');
  if (!title || !cutoff || !arrive) { toast('请填写完整的批次信息'); return; }
  try {
    await api('/api/batches/' + b.id, {
      method: 'PATCH',
      body: {
        title: title,
        cutoffAt: new Date(cutoff).getTime(),
        arriveAt: new Date(arrive).getTime(),
        threshold: Math.max(0, Number($$b('threshold')) || 0),
        deliveryFee: Math.max(0, Number($$b('deliveryFee')) || 0),
        points: b.points
      }
    });
    render();
    toast('批次设置已保存');
  } catch (e) { toast(e.message); }
}

async function closeBatch() {
  var b = leaderBatch();
  if (!confirm('立即截单后学生无法再下单，确认？')) return;
  try {
    await api('/api/batches/' + b.id + '/close', { method: 'POST', body: {} });
    render();
    toast('已截单');
  } catch (e) { toast(e.message); }
}

async function saveProduct() {
  var d = ui.pdraft;
  if (!String(d.name || '').trim()) { toast('请填写商品名称'); return; }
  if (!(Number(d.price) > 0)) { toast('请填写正确的单价'); return; }
  try {
    if (d.id) {
      await api('/api/products/' + d.id, {
        method: 'PATCH',
        body: { name: d.name, spec: d.spec, price: Number(d.price), stock: Number(d.stock), limit: Number(d.limit), origin: d.origin, desc: d.desc, emoji: d.emoji }
      });
    } else {
      await api('/api/products', {
        method: 'POST',
        body: { batchId: leaderBatch().id, name: d.name, spec: d.spec, price: Number(d.price), stock: Number(d.stock), limit: Number(d.limit), origin: d.origin, desc: d.desc, emoji: d.emoji, unit: '份' }
      });
    }
    ui.modal = null;
    render();
    toast('已保存');
  } catch (e) { toast(e.message); }
}

async function deleteProduct(id) {
  if (!confirm('确认删除该商品？已有订单不受影响。')) return;
  try {
    await api('/api/products/' + id, { method: 'DELETE' });
    ui.modal = null;
    render();
    toast('已删除');
  } catch (e) { toast(e.message); }
}

async function newBatch() {
  try {
    var data = await api('/api/batches', { method: 'POST', body: { from: leaderBatch().id } });
    ui.ledger = data.batchId;
    render();
    toast('已创建新批次，请调整截单时间与商品');
  } catch (e) { toast(e.message); }
}

async function decideAfterSale(orderId, approve) {
  var o = order(orderId);
  if (!o || !o.afterSale) { toast('售后单不存在'); return; }
  try {
    await api('/api/aftersales/' + o.afterSale.id + '/decision', { method: 'POST', body: { approve: approve } });
    render();
    toast(approve ? '已同意退款' : '已驳回');
  } catch (e) { toast(e.message); }
}

async function exportCsv(bid) {
  try {
    var res = await fetch('/api/export?batch=' + encodeURIComponent(bid), {
      headers: { authorization: 'Bearer ' + TOKEN }
    });
    if (!res.ok) {
      var p = await res.json().catch(function () { return null; });
      throw apiError((p && p.error && p.error.message) || '导出失败');
    }
    var blob = await res.blob();
    var b = batch(bid);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '鲜到订单_' + (b ? b.title.replace(/[ ·]/g, '_') : bid) + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    toast('已导出 ' + ordersOf(bid).length + ' 笔订单');
  } catch (e) { toast(e.message); }
}

function $$b(k) {
  var el = document.querySelector('[data-bfield="' + k + '"]');
  return el ? el.value : '';
}

/* 购物车：本机操作，提交时由服务端复核 */
function addCart(pid, qty) {
  var p = product(pid), b = batch(p.batchId);
  if (!b || b.status !== 'open') { toast('本期已截单'); return false; }
  var c = cartOf();
  var inCart = c[pid] || 0;
  var used = usedQty(me().id, pid);
  if (used + inCart + qty > p.limit) { toast('每人限购 ' + p.limit + ' ' + p.unit + '，你已买 ' + used + ' ' + p.unit); return false; }
  if (inCart + qty > p.stock) { toast('库存不足，仅剩 ' + p.stock + ' ' + p.unit); return false; }
  c[pid] = inCart + qty;
  saveCart(c);
  toast('已加入购物车');
  return true;
}

function setCart(pid, qty) {
  var p = product(pid);
  var c = cartOf();
  if (qty <= 0) { delete c[pid]; saveCart(c); return; }
  if (usedQty(me().id, pid) + qty > p.limit) { toast('每人限购 ' + p.limit + ' ' + p.unit); return; }
  if (qty > p.stock) { toast('库存不足，仅剩 ' + p.stock + ' ' + p.unit); return; }
  c[pid] = qty; saveCart(c);
}

async function quickLogin(phone, name) {
  try {
    ui.authErr = '';
    await login(phone, name);
    ui.modal = null;
    location.hash = me().role === 'leader' ? '#/leader' : '#/home';
    render();
    toast('已进入' + (me().role === 'leader' ? '团长端' : '学生端'));
  } catch (e) {
    ui.authErr = e.message;
    renderLogin();
  }
}

async function doLogin() {
  var phoneEl = $('#login-phone'), nameEl = $('#login-name');
  var phone = phoneEl ? phoneEl.value.trim() : '';
  var name = nameEl ? nameEl.value.trim() : '';
  ui.loginPhone = phone; ui.loginName = name;
  if (!isValidPhone(phone)) { ui.authErr = '请输入正确的 11 位手机号'; renderLogin(); return; }
  try {
    ui.authErr = '';
    await login(phone, name);
    ui.loginPhone = ''; ui.loginName = '';
    location.hash = me().role === 'leader' ? '#/leader' : '#/home';
    render();
    toast('欢迎，' + me().name);
  } catch (e) {
    ui.authErr = e.message;
    renderLogin();
  }
}

async function doLogout() {
  await logout();
  ui.modal = null;
  location.hash = '';
  renderLogin();
  toast('已退出登录');
}

/* ===== 4. 事件 ===== */
document.addEventListener('click', async function (e) {
  var el = e.target.closest('[data-act]');
  if (!el) return;
  var act = el.getAttribute('data-act');
  var id = el.getAttribute('data-id');
  var b = currentBatch();

  switch (act) {
    case 'go': go(el.getAttribute('data-to')); break;
    case 'back': history.length > 1 ? history.back() : go('home'); break;
    case 'open-account':
    case 'switch-role': ui.modal = { type: 'account' }; renderModal(); break;
    case 'logout': await doLogout(); break;
    case 'quick-login': {
      var parts = String(id || '').split('|');
      await quickLogin(parts[0], parts[1] || '');
      break;
    }
    case 'do-login': await doLogin(); break;
    case 'close-modal': ui.modal = null; renderModal(); break;
    case 'open-product': ui.qty = 1; ui.modal = { type: 'product', id: id }; renderModal(); break;
    case 'q-plus': ui.qty = (ui.qty || 1) + 1; renderModal(); break;
    case 'q-minus': ui.qty = Math.max(1, (ui.qty || 1) - 1); renderModal(); break;
    case 'quick-add': if (addCart(id, 1)) render(); break;
    case 'add-cart': {
      var q = ui.qty || 1;
      if (addCart(id, q)) { ui.modal = null; renderModal(); render(); }
      break;
    }
    case 'open-cart': ui.modal = { type: 'cart' }; renderModal(); break;
    case 'cart-plus': setCart(id, (cartOf()[id] || 0) + 1); renderModal(); render(); break;
    case 'cart-minus': setCart(id, (cartOf()[id] || 0) - 1); renderModal(); render(); break;
    case 'cart-del': { var c1 = cartOf(); delete c1[id]; saveCart(c1); renderModal(); render(); break; }
    case 'go-checkout': go('checkout'); break;
    case 'add-point':
      b.points.push({ id: uid('pt_'), name: '新自提点', desc: '位置说明' });
      render(); break;
    case 'del-point':
      b.points = b.points.filter(function (p) { return p.id !== id; });
      render(); break;
    case 'save-batch': await saveBatch(); break;
    case 'close-batch': await closeBatch(); break;
    case 'new-batch': await newBatch(); break;
    case 'new-product':
      ui.pdraft = { batchId: b.id, name: '', spec: '5 斤装', price: 19.9, stock: 20, limit: 2, unit: '份', emoji: '🍎', origin: '广西', desc: '' };
      ui.modal = { type: 'productEdit' }; renderModal(); break;
    case 'edit-product': {
      var pp = product(id);
      ui.pdraft = JSON.parse(JSON.stringify(pp));
      ui.modal = { type: 'productEdit' }; renderModal(); break;
    }
    case 'save-product': await saveProduct(); break;
    case 'del-product': await deleteProduct(id); break;
    case 'lf': ui.lf = id; render(); break;
    case 'verify': {
      var input = $('#verify-input');
      await doVerifyByCode(input ? input.value : '');
      break;
    }
    case 'verify-one': await doVerify(id); break;
    case 'open-order-admin': ui.modal = { type: 'orderAdmin', id: id }; renderModal(); break;
    case 'as-approve': await decideAfterSale(id, true); break;
    case 'as-reject': await decideAfterSale(id, false); break;
    case 'export': await exportCsv(id || b.id); break;
    case 'view-batch': ui.ledger = id; go('leader/orders'); break;
    case 'order-tab': ui.orderTab = id; render(); break;
    case 'open-order': ui.modal = null; location.hash = '#/order/' + id; render(); break;
    case 'go-order': ui.modal = null; location.hash = '#/order/' + id; render(); break;
    case 'ask-cancel':
      ui.modal = { type: 'cancel', id: id }; ui.cancelReason = '行程变动，无法按时取货'; ui.cancelNote = '';
      renderModal(); break;
    case 'pick-reason':
      ui.cancelReason = ['行程变动，无法按时取货', '临时有事，改天再买', '拍错了 / 想换其他商品', '其他原因'][Number(id)];
      renderModal(); break;
    case 'do-cancel': await doCancel(id); break;
    case 'ask-aftersale': ui.modal = { type: 'aftersale', id: id }; ui.asType = '坏果'; ui.asDesc = ''; renderModal(); break;
    case 'as-type': ui.asType = id; renderModal(); break;
    case 'do-aftersale': await doAfterSale(id); break;
    case 'pay-start': if (validateAndPay()) { ui.modal = { type: 'pay' }; renderModal(); } break;
    case 'pay-confirm': await placeOrder(); break;
    case 'set-mode': ui.form.mode = id; ui.form.err = {}; render(); break;
    case 'set-point': ui.form.pointId = id; ui.form.err = {}; render(); break;
    case 'reset-demo':
      if (confirm('将清空全部演示数据并恢复初始状态（所有账号生效），确认？')) {
        try {
          await api('/api/demo-reset', { method: 'POST', body: {} });
          toast('已重置');
          location.hash = '#/leader';
          await doLogout();
        } catch (err) { toast(err.message); }
      }
      break;
  }
});

document.addEventListener('input', function (e) {
  var el = e.target;
  if (el.hasAttribute('data-bind')) {
    var k = el.getAttribute('data-bind');
    if (k === 'cancelNote') ui.cancelNote = el.value;
    else if (k === 'asDesc') ui.asDesc = el.value;
    else if (ui.form) { ui.form[k] = el.value; if (ui.form.err && ui.form.err[k]) { ui.form.err[k] = ''; } }
    return;
  }
  if (el.hasAttribute('data-bind-q')) {
    ui.q = el.value;
    clearTimeout(window.__qT);
    window.__qT = setTimeout(function () {
      var v = el.value;
      render();
      setTimeout(function () { var i2 = $('[data-bind-q]'); if (i2) { i2.value = v; i2.focus(); } }, 0);
    }, 380);
    return;
  }
  if (el.id === 'verify-input') { ui.verifyCode = el.value; return; }
  if (el.hasAttribute('data-bfield')) {
    var f = el.getAttribute('data-bfield'), bb = leaderBatch();
    if (f === 'threshold' || f === 'deliveryFee') bb[f] = Math.max(0, Number(el.value) || 0);
    else if (f === 'cutoffAt' || f === 'arriveAt') { var t2 = new Date(el.value).getTime(); if (t2) bb[f] = t2; }
    else bb[f] = el.value;
    return;
  }
  if (el.hasAttribute('data-pt')) {
    var bid = leaderBatch().id;
    var pt = batch(bid).points.filter(function (p3) { return p3.id === el.getAttribute('data-pt'); })[0];
    if (pt) pt[el.getAttribute('data-pf')] = el.value;
    return;
  }
  if (el.hasAttribute('data-pd')) { ui.pdraft[el.getAttribute('data-pd')] = el.value; return; }
});

window.addEventListener('hashchange', function () {
  var r = parseRoute();
  if (r.name !== 'checkout') ui.form = null;
  if (r.name === 'leader' && r.param === 'orders') { ui.verifyMsg = ''; }
  render();
});

/* 倒计时 + 服务端轮询（多人共享的关键：别人下的单会自动出现在你的看板上） */
setInterval(function () {
  var nodes = document.querySelectorAll('[data-cd]');
  for (var i = 0; i < nodes.length; i++) {
    nodes[i].textContent = cdText(Number(nodes[i].getAttribute('data-cd')));
  }
}, 1000);

setInterval(async function () {
  if (!hasToken() || document.hidden || ui.modal) return;
  var active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;
  try {
    await refresh();
    render();
  } catch (e) { /* 网络抖动忽略 */ }
}, 5000);

/* 启动 */
(async function boot() {
  if (!hasToken()) { renderLogin(); return; }
  try {
    await refresh();
  } catch (e) {
    if (!hasToken()) { renderLogin(); return; }
    toast(e.message);
  }
  if (!location.hash) location.hash = me().role === 'leader' ? '#/leader' : '#/home';
  render();
})();
