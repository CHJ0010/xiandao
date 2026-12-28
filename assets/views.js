/* ===== 5. 通用片段 ===== */
function productCard(p, b) {
  var soldOut = p.stock <= 0;
  var low = p.stock > 0 && p.stock <= 5;
  return '' +
    '<article class="pcard' + (soldOut ? ' out' : '') + '" data-act="open-product" data-id="' + p.id + '">' +
      '<div class="pimg" style="--c1:' + p.c1 + ';--c2:' + p.c2 + '">' +
        '<span class="emoji">' + p.emoji + '</span>' +
        (p.tag ? '<span class="hot">' + esc(p.tag) + '</span>' : '') +
        (low ? '<span class="stocktag">仅剩 ' + p.stock + ' 份</span>' : '') +
      '</div>' +
      '<div class="pbody">' +
        '<h3>' + esc(p.name) + '</h3>' +
        '<p class="spec">' + esc(p.spec) + '</p>' +
        '<div class="prow">' +
          '<span class="price">' + money(p.price) + '<small>/' + p.unit + '</small></span>' +
          '<button class="add' + (soldOut ? ' off' : '') + '" data-act="quick-add" data-id="' + p.id + '" aria-label="加入购物车">' + (soldOut ? '×' : '+') + '</button>' +
        '</div>' +
        '<div class="limit"><span>每人限购 ' + p.limit + ' ' + p.unit + '</span><span>' + (b.status === 'open' ? '库存 ' + p.stock : '已截单') + '</span></div>' +
      '</div>' +
    '</article>';
}

function thumb(p, small) {
  return '<div class="thumb' + (small ? ' sm' : '') + '" style="--c1:' + p.c1 + ';--c2:' + p.c2 + '">' + p.emoji + '</div>';
}

function orderCard(o) {
  var b = batch(o.batchId), st = statusMeta(o);
  var thumbs = o.items.map(function (i) {
    var p = product(i.pid);
    return p ? thumb(p, true) : '';
  }).join('');
  var txt = o.items.map(function (i) { return i.name + ' ×' + i.qty; }).join(' · ');
  var place = o.mode === 'delivery' ? '配送 · ' + o.address : '自提 · ' + (b.points.filter(function (p) { return p.id === o.pointId; })[0] || {}).name;
  return '' +
    '<button class="ocard" data-act="open-order" data-id="' + o.id + '">' +
      '<div class="top"><span class="pill ' + st.c + '">' + st.t + '</span><span class="muted">' + dt(o.createdAt) + '</span></div>' +
      '<div class="items"><div class="thumbs">' + thumbs + '</div><div class="txt">' + esc(txt) + '</div></div>' +
      '<div class="foot"><span class="muted">' + esc(place) + '</span><span class="price">' + money2(o.amount) + '</span></div>' +
    '</button>';
}

function emptyState(ico, text) {
  return '<div class="empty"><div class="ico">' + ico + '</div><p>' + text + '</p></div>';
}

/* ===== 6. 学生端视图 ===== */
function viewHome() {
  var b = currentBatch(), ps = productsOf(b.id).filter(function (p) { return p.batchId === b.id; });
  var st = stats(b.id);
  var open = b.status === 'open';
  var pendingOrders = DB.orders.filter(function (o) { return o.userId === me().id && o.status === 'pending'; });
  var html = '';

  html += '<section class="hero' + (open ? '' : ' closed') + '">' +
    '<div class="hero-top"><span class="live">' + (open ? '<b></b>正在开团' : '本期已截单') + '</span><span class="muted" style="color:rgba(255,255,255,.75);font-size:11.5px">' + (st.count || 0) + ' 人已下单</span></div>' +
    '<h1>' + esc(b.title.split(' · ')[0] || b.title) + '</h1>' +
    '<p class="sub">今天下单 · 后天到楼下 · 预售集中采购</p>' +
    '<div class="cd">' +
      (open
        ? '<span>距截单</span><strong data-cd="' + b.cutoffAt + '">' + cdText(b.cutoffAt) + '</strong>'
        : '<span>截单时间</span><strong style="font-size:20px">' + dt(b.cutoffAt) + '</strong>') +
    '</div>' +
    '<div class="hero-art"><span>🍊</span><span>🍓</span><span>🍇</span></div>' +
    '<div class="hero-meta">' +
      '<div>截单<strong>' + dtShort(b.cutoffAt) + '</strong></div>' +
      '<div>到货<strong>' + dtShort(b.arriveAt) + '</strong></div>' +
      '<div>自提点<strong>' + b.points.length + ' 个</strong></div>' +
    '</div>' +
  '</section>';

  html += '<div class="tip"><span class="i">🚚</span><div>满 <b>' + money(b.threshold) + '</b> 可送货到宿舍楼下，未满请到自提点自取。截单后系统<b>自动关闭下单</b>，不会超卖。</div></div>';

  if (pendingOrders.length) {
    var po = pendingOrders[0];
    html += '<button class="card pad" style="width:100%;margin-top:12px;text-align:left;display:flex;align-items:center;gap:12px" data-act="open-order" data-id="' + po.id + '">' +
      '<span style="font-size:24px">🎟️</span>' +
      '<div class="grow"><div style="font-size:13px;font-weight:600">你有 ' + pendingOrders.length + ' 个待取货订单</div><div class="muted">取货码 <b style="letter-spacing:2px;color:var(--green-d)">' + po.code + '</b> · ' + esc((b.points.filter(function (p) { return p.id === po.pointId; })[0] || {}).name || '') + '</div></div>' +
      '<span class="link">查看 ›</span>' +
    '</button>';
  }

  html += '<div class="section-head"><h2>本期鲜果</h2><span class="muted">共 ' + ps.length + ' 款 · 售完即止</span></div>';
  html += '<div class="pgrid">' + ps.map(function (p) { return productCard(p, b); }).join('') + '</div>';

  html += '<div class="section" style="margin-top:22px">' +
    '<div class="card pad">' +
      '<div class="row between"><b style="font-size:13.5px">怎么买？</b><span class="tiny">3 步搞定</span></div>' +
      '<div class="hr"></div>' +
      '<div class="row" style="align-items:flex-start;gap:10px;padding:4px 0"><span class="pill green">1</span><div class="grow" style="font-size:12.5px;color:var(--ink-2)">选水果加入购物车，系统按库存与限购自动校验</div></div>' +
      '<div class="row" style="align-items:flex-start;gap:10px;padding:4px 0"><span class="pill green">2</span><div class="grow" style="font-size:12.5px;color:var(--ink-2)">微信支付后生成 6 位取货码，订单即锁定库存</div></div>' +
      '<div class="row" style="align-items:flex-start;gap:10px;padding:4px 0"><span class="pill green">3</span><div class="grow" style="font-size:12.5px;color:var(--ink-2)">到货后凭取货码自提，团长扫码/输码核销</div></div>' +
    '</div>' +
  '</div>';
  return html;
}

function viewOrders() {
  var all = DB.orders.filter(function (o) { return o.userId === me().id; })
    .sort(function (a, b) { return b.createdAt - a.createdAt; });
  var tabs = [
    { k: 'all', t: '全部' }, { k: 'pending', t: '待取货' }, { k: 'picked', t: '已完成' }, { k: 'cancelled', t: '已取消' }
  ];
  var list = all.filter(function (o) {
    if (ui.orderTab === 'all') return true;
    if (ui.orderTab === 'cancelled') return o.status === 'cancelled' || o.status === 'refunded';
    return o.status === ui.orderTab;
  });
  var current = DB.orders.filter(function (o) { return o.userId === me().id && o.batchId === currentBatch().id; });
  return '' +
    '<div class="page-title"><h1>我的订单</h1><p>共 ' + all.length + ' 笔 · 本期待取 ' + current.filter(function (o) { return o.status === 'pending'; }).length + ' 笔</p></div>' +
    '<div class="seg" style="margin-bottom:14px">' +
      tabs.map(function (t) { return '<button class="' + (ui.orderTab === t.k ? 'on' : '') + '" data-act="order-tab" data-id="' + t.k + '">' + t.t + '</button>'; }).join('') +
    '</div>' +
    (list.length ? list.map(orderCard).join('') : emptyState('🧺', ui.orderTab === 'all' ? '还没有订单，去首页挑点水果吧' : '这里还没有订单'));
}

function viewOrder(id) {
  var o = order(id);
  if (!o) return emptyState('🧾', '订单不存在');
  var b = batch(o.batchId), st = statusMeta(o);
  var point = b.points.filter(function (p) { return p.id === o.pointId; })[0];
  var canCancel = o.status === 'pending' && me().cancelUsed < 3;
  var canAS = (o.status === 'picked' || o.status === 'pending') && asOpen(o) && !o.afterSale;

  var tl = '';
  tl += '<div class="tl done"><span class="dot"></span><div><b>提交订单并支付</b><span>' + dtFull(o.paidAt || o.createdAt) + ' · ' + money2(o.amount) + '</span></div></div>';
  if (o.status === 'cancelled') {
    tl += '<div class="tl now"><span class="dot"></span><div><b>已取消，款项原路退回</b><span>' + dtFull(o.cancelAt) + ' · ' + esc(o.cancelReason || '') + '</span></div></div>';
  } else {
    tl += '<div class="tl ' + (Date.now() >= b.arriveAt ? 'done' : '') + '"><span class="dot"></span><div><b>统一到货 · 分拣上架</b><span>预计 ' + dtFull(b.arriveAt) + '</span></div></div>';
    tl += '<div class="tl ' + (o.status === 'picked' ? 'done' : (Date.now() >= b.arriveAt ? 'now' : '')) + '"><span class="dot"></span><div><b>' + (o.mode === 'delivery' ? '配送到宿舍' : '到自提点取货') + '</b><span>' + (o.status === 'picked' ? '已核销 ' + dtFull(o.pickedAt) : (o.mode === 'delivery' ? esc(o.address) : esc(point ? point.name : ''))) + '</span></div></div>';
    if (o.afterSale) {
      tl += '<div class="tl ' + (o.afterSale.status === 'pending' ? 'now' : 'done') + '"><span class="dot"></span><div><b>售后 · ' + esc(o.afterSale.type) + '</b><span>' + (o.afterSale.status === 'pending' ? '已提交，团长处理中' : (o.afterSale.status === 'approved' ? '已退款 ' + money2(o.amount) : '已驳回：' + esc(o.afterSale.reply || '不符合售后条件'))) + '</span></div></div>';
    }
  }

  var html = '' +
    '<div class="row" style="margin:6px 0 12px;gap:8px">' +
      '<button class="btn line sm" data-act="go" data-to="orders">‹ 订单</button>' +
      '<span class="pill ' + st.c + '">' + st.t + '</span>' +
      '<span class="grow"></span><span class="tiny">' + o.id.replace('o_', 'No.') + '</span>' +
    '</div>' +
    '<div class="card pad">' +
      '<div class="row between"><b style="font-size:14px">' + (o.mode === 'delivery' ? '送货上门' : '到点自提') + '</b><span class="muted">' + dt(o.createdAt) + '</span></div>' +
      '<div class="muted" style="margin-top:2px">' + (o.mode === 'delivery' ? esc(o.address) : esc((point || {}).name || '')) + (o.mode === 'pickup' && point ? ' · ' + esc(point.desc) : '') + '</div>' +
      (o.status === 'pending' && o.mode === 'pickup'
        ? '<div class="codebox"><div><div class="lb">取货码</div><div class="cd-num">' + o.code + '</div></div><div style="text-align:right"><div class="tiny">到货后出示给团长</div><div class="tiny">预计 ' + dtShort(b.arriveAt) + '</div></div></div>'
        : '') +
      (o.status === 'pending' && o.mode === 'delivery'
        ? '<div class="codebox"><div><div class="lb">配送单号</div><div class="cd-num">' + o.code + '</div></div><div style="text-align:right"><div class="tiny">团长配送时核验</div><div class="tiny">预计 ' + dtShort(b.arriveAt) + '</div></div></div>'
        : '') +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<div class="row between"><b style="font-size:14px">商品清单</b><span class="tiny">' + o.items.length + ' 种</span></div>' +
      '<div class="hr"></div>' +
      o.items.map(function (i) {
        var p = product(i.pid) || { c1: '#f3f5f3', c2: '#e8ece8', emoji: '🍏' };
        return '<div class="citem">' + thumb(p) + '<div class="grow"><div class="nm">' + esc(i.name) + '</div><div class="sp">' + esc(i.spec) + ' · ×' + i.qty + '</div></div><div class="price" style="font-size:14px">' + money2(i.price * i.qty) + '</div></div>';
      }).join('') +
      '<div class="hr"></div>' +
      '<div class="sumline"><span>商品金额</span><span>' + money2(o.amount) + '</span></div>' +
      '<div class="sumline"><span>' + (o.mode === 'delivery' ? '配送费（满 ' + money(b.threshold) + ' 免）' : '自提') + '</span><span>' + (o.mode === 'delivery' ? '¥0.00' : '—') + '</span></div>' +
      '<div class="sumline total"><span>实付</span><em>' + money2(o.amount) + '</em></div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<b style="font-size:14px">订单进度</b><div class="timeline" style="margin-top:12px">' + tl + '</div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<b style="font-size:14px">联系人与备注</b>' +
      '<div class="sumline" style="margin-top:8px"><span>联系人</span><span>' + esc(o.name) + ' · ' + maskPhone(o.phone) + '</span></div>' +
      '<div class="sumline"><span>备注</span><span>' + esc(o.note || '无') + '</span></div>' +
    '</div>' +
    '<div class="row" style="gap:10px;margin-top:16px">' +
      (canCancel ? '<button class="btn line grow" data-act="ask-cancel" data-id="' + o.id + '">申请取消</button>' : '') +
      (canAS ? '<button class="btn line grow" style="color:#c2410c;border-color:#f6d9c9" data-act="ask-aftersale" data-id="' + o.id + '">申请售后</button>' : '') +
      (o.status === 'picked' && o.afterSale && o.afterSale.status === 'approved' ? '<button class="btn line grow" disabled>已退款 ' + money2(o.amount) + '</button>' : '') +
    '</div>' +
    (o.status === 'pending' && me().cancelUsed >= 3 ? '<p class="tiny" style="text-align:center;margin-top:10px">本月 3 次取消机会已用完，如需取消请联系团长</p>' : '') +
    ((o.status === 'picked' || o.status === 'pending') && !asOpen(o) && !o.afterSale ? '<p class="tiny" style="text-align:center;margin-top:10px">售后通道已关闭（取货后 24 小时内可申请）</p>' : '');
  return html;
}

function viewCheckout() {
  var b = currentBatch();
  var items = cartItems();
  if (!items.length) return emptyState('🛒', '购物车是空的');
  if (!ui.form) {
    ui.form = { name: me().name, phone: me().phone, mode: 'pickup', pointId: (b.points[0] || {}).id, address: '', note: '', err: {} };
  }
  var subtotal = cartTotal();
  var f = ui.form;
  var canDelivery = subtotal >= b.threshold;
  var err = f.err || {};
  return '' +
    '<div class="row" style="margin:6px 0 14px;gap:8px"><button class="btn line sm" data-act="back">‹ 返回</button><b style="font-size:16px">确认订单</b><span class="grow"></span><span class="tiny">' + esc(b.title) + '</span></div>' +
    '<div class="card pad">' +
      '<div class="row between"><b style="font-size:14px">取货方式</b><span class="tiny">满 ' + money(b.threshold) + ' 可配送</span></div>' +
      '<div class="opt" style="margin-top:10px">' +
        '<button class="optcard' + (f.mode === 'pickup' ? ' on' : '') + '" data-act="set-mode" data-id="pickup"><b>到点自提</b><span>' + esc(b.points[0].name) + ' 等 ' + b.points.length + ' 个点</span></button>' +
        '<button class="optcard' + (f.mode === 'delivery' ? ' on' : '') + '" data-act="set-mode" data-id="delivery"' + (canDelivery ? '' : ' disabled') + '><b>送货上门</b><span>' + (canDelivery ? '免配送费' : '还差 ' + money(b.threshold - subtotal) + ' 可配送') + '</span></button>' +
      '</div>' +
      (f.mode === 'pickup'
        ? '<div class="radios" style="margin-top:12px">' +
            b.points.map(function (pt) {
              return '<button class="radio' + (f.pointId === pt.id ? ' on' : '') + '" data-act="set-point" data-id="' + pt.id + '"><span class="rk"></span><div><b>' + esc(pt.name) + '</b><span>' + esc(pt.desc) + '</span></div></button>';
            }).join('') +
          '</div>'
        : '<div class="field" style="margin-top:14px;margin-bottom:0"><label>收货地址<span class="hint">宿舍楼栋 + 房间号</span></label>' +
            '<input class="input' + (err.address ? ' err' : '') + '" data-bind="address" placeholder="如：桃李苑 5 栋 302 室" value="' + esc(f.address || '') + '">' +
            (err.address ? '<div class="errmsg">' + err.address + '</div>' : '') +
          '</div>') +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<b style="font-size:14px">联系人</b>' +
      '<div class="row" style="gap:10px;margin-top:10px">' +
        '<div class="field grow" style="margin:0"><input class="input' + (err.name ? ' err' : '') + '" data-bind="name" placeholder="取货人姓名" value="' + esc(f.name || '') + '">' + (err.name ? '<div class="errmsg">' + err.name + '</div>' : '') + '</div>' +
        '<div class="field grow" style="margin:0"><input class="input' + (err.phone ? ' err' : '') + '" data-bind="phone" inputmode="numeric" maxlength="11" placeholder="11 位手机号" value="' + esc(f.phone || '') + '">' + (err.phone ? '<div class="errmsg">' + err.phone + '</div>' : '') + '</div>' +
      '</div>' +
      '<div class="tiny" style="margin-top:8px">手机号用于到货提醒与取货核验，仅团购双方可见。</div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<b style="font-size:14px">商品 ' + items.length + ' 种</b>' +
      '<div class="hr"></div>' +
      items.map(function (it) {
        return '<div class="citem">' + thumb(it.p) + '<div class="grow"><div class="nm">' + esc(it.p.name) + '</div><div class="sp">' + esc(it.p.spec) + '</div></div><div style="text-align:right"><div class="price" style="font-size:14px">' + money2(it.p.price * it.qty) + '</div><div class="tiny">×' + it.qty + '</div></div></div>';
      }).join('') +
      '<div class="field" style="margin:12px 0 0"><input class="input" data-bind="note" placeholder="给团长留言（选填）：如 帮忙挑熟一点的" value="' + esc(f.note || '') + '"></div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:12px">' +
      '<div class="sumline"><span>商品金额</span><span>' + money2(subtotal) + '</span></div>' +
      '<div class="sumline"><span>配送费</span><span>' + (f.mode === 'delivery' ? '¥0.00' : '—') + '</span></div>' +
      '<div class="sumline total"><span>应付</span><em>' + money2(subtotal) + '</em></div>' +
    '</div>' +
    '<div class="tip" style="margin-top:12px"><span class="i">⏰</span><div>本期截单时间 <b>' + dt(b.cutoffAt) + '</b>，支付后订单生效并锁定库存；取消请联系规则，每人累计 3 次取消机会。</div></div>' +
    '<button class="btn primary block" style="margin-top:16px;height:50px" data-act="pay-start">微信支付 ' + money2(subtotal) + '</button>';
}

function viewMessages() {
  var list = DB.messages.filter(function (m) { return m.userId === me().id; });
  var icons = { order: '🧾', arrive: '📦', cancel: '↩️', aftersale: '🩹', cutoff: '⏰', system: '🔔' };
  if (!list.length) return '<div class="page-title"><h1>消息</h1></div>' + emptyState('🔔', '暂无消息');
  return '' +
    '<div class="page-title"><h1>消息</h1><p>下单、到货与退款通知</p></div>' +
    list.map(function (m) {
      return '<div class="card pad" style="margin-bottom:10px;' + (m.read ? 'opacity:.72' : '') + '">' +
        '<div class="row" style="align-items:flex-start;gap:10px">' +
          '<span style="font-size:20px;line-height:1.3">' + (icons[m.type] || '🔔') + '</span>' +
          '<div class="grow"><div class="row between"><b style="font-size:13.5px">' + esc(m.title) + '</b><span class="tiny">' + dt(m.at) + '</span></div>' +
          '<div style="font-size:12.5px;color:var(--muted);margin-top:3px;line-height:1.6">' + esc(m.body) + '</div></div>' +
        '</div>' +
      '</div>';
    }).join('');
}

function viewMe() {
  var u = me(), b = currentBatch();
  var mine = DB.orders.filter(function (o) { return o.userId === u.id; });
  return '' +
    '<div class="page-title"><h1>我的</h1></div>' +
    '<div class="card pad" style="display:flex;gap:14px;align-items:center">' +
      '<div style="width:54px;height:54px;border-radius:50%;background:linear-gradient(135deg,#3bb47a,#156b46);color:#fff;display:grid;place-items:center;font-size:20px;font-weight:700">' + esc(u.name.slice(0, 1)) + '</div>' +
      '<div class="grow"><div style="font-size:16px;font-weight:700">' + esc(u.name) + '</div><div class="muted">' + esc(u.title || '学生') + ' · ' + maskPhone(u.phone) + '</div></div>' +
      '<span class="pill green">学生</span>' +
    '</div>' +
    '<div class="stat-grid" style="margin-top:12px">' +
      '<div class="card pad"><div class="tiny">累计订单</div><div style="font-size:22px;font-weight:700">' + mine.length + '<small style="font-size:12px;color:var(--muted)"> 笔</small></div></div>' +
      '<div class="card pad"><div class="tiny">剩余取消机会</div><div style="font-size:22px;font-weight:700">' + Math.max(0, 3 - u.cancelUsed) + '<small style="font-size:12px;color:var(--muted)"> / 3 次</small></div></div>' +
    '</div>' +
    '<div class="card" style="margin-top:12px">' +
      '<button class="list-row" style="width:100%;padding:14px 16px" data-act="switch-role"><div class="grow" style="text-align:left"><b>切换身份</b><span>团长端可开团、核销、导出订单</span></div><span class="muted">›</span></button>' +
      '<button class="list-row" style="width:100%;padding:14px 16px" data-act="go" data-to="rules"><div class="grow" style="text-align:left"><b>团购规则</b><span>截单、限购、取消与售后说明</span></div><span class="muted">›</span></button>' +
      '<button class="list-row" style="width:100%;padding:14px 16px" data-act="reset-demo"><div class="grow" style="text-align:left"><b>重置演示数据</b><span>恢复初始订单与库存</span></div><span class="muted">›</span></button>' +
    '</div>' +
    '<p class="tiny" style="text-align:center;margin-top:20px">鲜到 v1.0 前端原型 · 数据保存在本机浏览器</p>';
}

function viewRules() {
  var b = currentBatch();
  var rules = [
    ['预售集中采购', '本期商品为预售，截单后统一向产地/批发市场采购，到货时间以批次公布为准（本期 ' + dtFull(b.arriveAt) + '）。'],
    ['库存与限购', '下单支付即锁定库存，库存不足或超过每人限购数量时无法提交；截单后系统自动关闭下单入口，避免超采。'],
    ['先付款后订单生效', '所有订单统一先付款，未支付订单不占用库存。支付成功后生成 6 位取货码。'],
    ['自提与配送', '满 ' + money(b.threshold) + ' 可选择送货上门，未满则到自提点自取。自提时出示取货码，由团长核验后完成交付。'],
    ['取消规则', '未取货前可申请取消，需填写原因，款项原路退回。每位用户累计 3 次取消机会，用完后如需取消请联系团长。'],
    ['售后时效', '取货后 24 小时内可提交坏果、缺件、重量不足等售后，逾期通道关闭；团长核实后原路退款。'],
    ['隐私与记录', '手机号仅用于到货提醒和取货核验，团长端默认脱敏显示；下单、核销、退款等操作均写入操作日志。']
  ];
  return '<div class="row" style="margin:6px 0 14px;gap:8px"><button class="btn line sm" data-act="back">‹ 返回</button><b style="font-size:16px">团购规则</b></div>' +
    '<div class="card pad">' + rules.map(function (r, i) {
      return '<div style="padding:11px 0;border-bottom:' + (i === rules.length - 1 ? '0' : '1px solid var(--line-2)') + '"><div class="row" style="gap:8px"><span class="pill green">' + (i + 1) + '</span><b style="font-size:13.5px">' + r[0] + '</b></div><p style="font-size:12.5px;color:var(--muted);line-height:1.7;margin-top:5px">' + r[1] + '</p></div>';
    }).join('') + '</div>';
}

/* ===== 7. 团长端视图 ===== */
function leaderBatch() {
  var b = batch(ui.ledger) || currentBatch();
  return b;
}

function viewLeaderDash() {
  var b = leaderBatch(), s = stats(b.id);
  var trad = Math.round(s.count * 2.5), ours = Math.round(s.count * 0.4);
  var conv = DB.metrics.visits ? s.buyers / DB.metrics.visits : 0;
  var asPending = DB.orders.filter(function (o) { return o.batchId === b.id && o.afterSale && o.afterSale.status === 'pending'; });
  var top = productsOf(b.id).map(function (p) {
    var q = s.count ? DB.orders.filter(function (o) { return o.batchId === b.id && (o.status === 'pending' || o.status === 'picked'); })
      .reduce(function (a, o) { return a + o.items.filter(function (i) { return i.pid === p.id; }).reduce(function (x, i) { return x + i.qty; }, 0); }, 0) : 0;
    return { p: p, q: q };
  }).filter(function (t) { return t.q > 0; }).sort(function (a, b2) { return b2.q - a.q; }).slice(0, 5);
  var maxQ = Math.max(1, top.length ? top[0].q : 1);

  return '' +
    '<div class="page-title"><h1>本期概览</h1><p>' + esc(b.title) + ' · ' + (b.status === 'open' ? '正在开团，' + dtShort(b.cutoffAt) + ' 自动截单' : '已截单') + '</p></div>' +
    '<div class="kpis">' +
      '<div class="kpi"><div class="k">销售额</div><div class="v">' + money2(s.revenue) + '</div><div class="d">' + s.count + ' 笔有效订单</div></div>' +
      '<div class="kpi"><div class="k">客单价</div><div class="v">' + money2(s.aov) + '</div><div class="d">共 ' + s.items + ' 件商品</div></div>' +
      '<div class="kpi"><div class="k">待核销</div><div class="v">' + s.pending + '<small>单</small></div><div class="d">' + (b.status === 'open' ? '截单后统一到货' : '到货后请及时核销') + '</div></div>' +
      '<div class="kpi"><div class="k">下单人数</div><div class="v">' + s.buyers + '<small>人</small></div><div class="d">访问转化 ' + (conv * 100).toFixed(0) + '%</div></div>' +
    '</div>' +
    '<div class="grid2" style="margin-top:14px">' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">核心指标</b><span class="tiny">截单后继续更新</span></div>' +
        '<div class="metric"><span>核销率</span><b>' + (s.pickupRate * 100).toFixed(0) + '%（' + s.picked + '/' + s.count + '）</b></div><div class="bar"><i style="width:' + (s.pickupRate * 100) + '%"></i></div>' +
        '<div class="metric"><span>取消率</span><b>' + (s.cancelRate * 100).toFixed(0) + '%（' + s.cancelled + ' 单）</b></div><div class="bar orange"><i style="width:' + Math.min(100, s.cancelRate * 100) + '%"></i></div>' +
        '<div class="metric"><span>售后率</span><b>' + (s.asRate * 100).toFixed(0) + '%（' + s.asCount + ' 单）</b></div><div class="bar orange"><i style="width:' + Math.min(100, s.asRate * 100) + '%"></i></div>' +
        '<div class="metric"><span>配送占比</span><b>' + (s.deliveryRate * 100).toFixed(0) + '%</b></div><div class="bar"><i style="width:' + (s.deliveryRate * 100) + '%"></i></div>' +
      '</div>' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">团长效率</b><span class="pill green">省时 ' + Math.round((1 - ours / Math.max(trad, 1)) * 100) + '%</span></div>' +
        '<p class="tiny" style="margin-top:6px;line-height:1.7">按每单人工核对接龙、收付款、汇总约 2.5 分钟估算，系统自动汇总只需 0.4 分钟/单。</p>' +
        '<div class="metric"><span>传统微信群接龙</span><b>' + trad + ' 分钟</b></div>' +
        '<div class="metric"><span>鲜到自动统计</span><b>' + ours + ' 分钟</b></div>' +
        '<div class="hr"></div>' +
        '<div class="row between"><span class="tiny">本期节省</span><b style="color:var(--green-d);font-size:18px">' + Math.max(0, trad - ours) + ' 分钟</b></div>' +
      '</div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:14px">' +
      '<div class="row between"><b style="font-size:14px">待办</b><span class="tiny">' + (b.status === 'open' ? '距截单 ' + cdText(b.cutoffAt) : '已截单') + '</span></div>' +
      '<div class="hr"></div>' +
      '<div class="row between" style="padding:6px 0"><span style="font-size:13px">🧾 待核销订单</span><b>' + s.pending + ' 单</b></div>' +
      '<div class="row between" style="padding:6px 0"><span style="font-size:13px">🩹 待处理售后</span><b>' + asPending.length + ' 单</b></div>' +
      '<div class="row between" style="padding:6px 0"><span style="font-size:13px">📦 到货时间</span><b>' + dt(b.arriveAt) + '</b></div>' +
    '</div>' +
    '<div class="grid2" style="margin-top:14px">' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">热销商品</b><span class="tiny">按件数</span></div>' +
        '<div class="hr"></div>' +
        (top.length ? top.map(function (t, i) {
          return '<div class="rank"><span class="no ' + (i === 0 ? 'top' : '') + '">' + (i + 1) + '</span><span class="nm">' + t.p.emoji + ' ' + esc(t.p.name) + '</span><div class="bar"><i style="width:' + (t.q / maxQ * 100) + '%"></i></div><span class="qt">' + t.q + ' 件</span></div>';
        }).join('') : '<div class="empty" style="padding:24px"><p>暂无销量</p></div>') +
      '</div>' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">最近动态</b><span class="tiny">操作日志</span></div>' +
        '<div class="hr"></div>' +
        DB.logs.slice(0, 5).map(function (l) {
          return '<div class="log"><time>' + dtShort(l.at) + '</time><span style="flex:1;color:var(--ink-2)">' + esc(l.actor) + ' ' + esc(l.action) + '</span><span>' + esc(l.detail) + '</span></div>';
        }).join('') +
      '</div>' +
    '</div>';
}

function viewLeaderProducts() {
  var b = leaderBatch(), ps = productsOf(b.id);
  return '' +
    '<div class="page-title"><h1>开团与商品</h1><p>配置批次时间、自提点、库存与限购，截单自动关闭</p></div>' +
    '<div class="grid2">' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">批次设置</b><span class="pill ' + (b.status === 'open' ? 'green' : 'gray') + '">' + (b.status === 'open' ? '正在开团' : '已截单') + '</span></div>' +
        '<div class="field" style="margin-top:12px"><label>批次名称</label><input class="input" data-bfield="title" value="' + esc(b.title) + '"></div>' +
        '<div class="row" style="gap:10px">' +
          '<div class="field grow"><label>截单时间</label><input class="input" type="datetime-local" data-bfield="cutoffAt" value="' + toLocalInput(b.cutoffAt) + '"></div>' +
          '<div class="field grow"><label>到货时间</label><input class="input" type="datetime-local" data-bfield="arriveAt" value="' + toLocalInput(b.arriveAt) + '"></div>' +
        '</div>' +
        '<div class="row" style="gap:10px">' +
          '<div class="field grow"><label>配送门槛（元）</label><input class="input" type="number" min="0" step="1" data-bfield="threshold" value="' + b.threshold + '"></div>' +
          '<div class="field grow"><label>配送费（元）</label><input class="input" type="number" min="0" step="1" data-bfield="deliveryFee" value="' + b.deliveryFee + '"></div>' +
        '</div>' +
        '<div class="field"><label>自提点<span class="hint">名称 + 位置说明</span></label>' +
          b.points.map(function (pt, i) {
            return '<div class="row" style="gap:6px;margin-bottom:6px"><input class="input" style="height:38px" data-pt="' + pt.id + '" data-pf="name" value="' + esc(pt.name) + '"><input class="input" style="height:38px" data-pt="' + pt.id + '" data-pf="desc" value="' + esc(pt.desc) + '"><button class="btn line sm" data-act="del-point" data-id="' + pt.id + '" style="height:38px;padding:0 9px">×</button></div>';
          }).join('') +
          '<button class="btn line sm" style="margin-top:4px" data-act="add-point">+ 添加自提点</button>' +
        '</div>' +
        '<div class="row" style="gap:8px;margin-top:14px">' +
          '<button class="btn primary grow" data-act="save-batch">保存设置</button>' +
          (b.status === 'open' ? '<button class="btn line" data-act="close-batch">立即截单</button>' : '<button class="btn line" data-act="new-batch">复制开新团</button>') +
        '</div>' +
        '<p class="tiny" style="margin-top:10px">到达截单时间后，系统自动把批次置为「已截单」，学生端同步关闭下单入口。</p>' +
      '</div>' +
      '<div class="card pad">' +
        '<div class="row between"><b style="font-size:14px">商品 ' + ps.length + ' 款</b><button class="btn primary sm" data-act="new-product">+ 新增商品</button></div>' +
        '<div class="hr"></div>' +
        ps.map(function (p) {
          var sold = DB.orders.filter(function (o) { return o.batchId === b.id && (o.status === 'pending' || o.status === 'picked'); })
            .reduce(function (a, o) { return a + o.items.filter(function (i) { return i.pid === p.id; }).reduce(function (x, i) { return x + i.qty; }, 0); }, 0);
          return '<div class="list-row">' +
            thumb(p) +
            '<div class="grow"><b>' + esc(p.name) + ' <span class="tiny">' + esc(p.spec) + '</span></b><span>已售 ' + sold + ' · 剩余库存 ' + p.stock + ' · 限购 ' + p.limit + ' · ' + money(p.price) + '</span></div>' +
            '<button class="btn line sm" data-act="edit-product" data-id="' + p.id + '">编辑</button>' +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';
}

function viewLeaderOrders() {
  var b = leaderBatch();
  var list = ordersOf(b.id).sort(function (a, c) { return c.createdAt - a.createdAt; });
  var f = ui.lf || 'all';
  var q = (ui.q || '').trim();
  if (f !== 'all') {
    list = list.filter(function (o) {
      if (f === 'aftersale') return !!o.afterSale;
      return o.status === f;
    });
  }
  if (q) list = list.filter(function (o) { return o.name.indexOf(q) > -1 || o.phone.indexOf(q) > -1 || o.code.indexOf(q) > -1; });
  var pending = ordersOf(b.id).filter(function (o) { return o.status === 'pending'; });

  return '' +
    '<div class="page-title"><h1>订单与核销</h1><p>' + esc(b.title) + ' · 共 ' + ordersOf(b.id).length + ' 笔订单</p></div>' +
    '<div class="verify">' +
      '<h3>取货码核销</h3><p>输入学生出示的 6 位取货码，确认后订单标记为已完成</p>' +
      '<div class="flex"><input id="verify-input" inputmode="numeric" maxlength="6" placeholder="输入 6 位取货码" value="' + esc(ui.verifyCode || '') + '"><button class="btn" data-act="verify">核销</button></div>' +
      (ui.verifyMsg ? '<div class="verify-msg ' + (ui.verifyOk ? 'ok' : 'no') + '">' + esc(ui.verifyMsg) + '</div>' : '') +
    '</div>' +
    '<div class="card pad" style="margin-top:14px">' +
      '<div class="row between"><b style="font-size:14px">待核销 ' + pending.length + ' 单</b><span class="tiny">到货后集中核销</span></div>' +
      '<div class="hr"></div>' +
      (pending.length ? pending.map(function (o) {
        return '<div class="list-row"><span class="code" style="font-family:ui-monospace,Menlo,monospace;font-size:14px;font-weight:700;letter-spacing:1px;color:var(--green-d)">' + o.code + '</span><div class="grow" style="margin-left:6px"><b>' + esc(o.name) + ' · ' + money2(o.amount) + '</b><span>' + esc(o.items.map(function (i) { return i.name + '×' + i.qty; }).join('、')) + ' · ' + (o.mode === 'delivery' ? '配送' : '自提') + '</span></div><button class="btn primary sm" data-act="verify-one" data-id="' + o.id + '">核销</button></div>';
      }).join('') : '<p class="tiny" style="padding:8px 0">暂无待核销订单</p>') +
    '</div>' +
    '<div class="card pad" style="margin-top:14px">' +
      '<div class="row between" style="gap:8px"><div class="seg" style="flex:1">' +
        [['all', '全部'], ['pending', '待核销'], ['picked', '已核销'], ['cancelled', '已取消'], ['aftersale', '售后']].map(function (t) {
          return '<button class="' + (f === t[0] ? 'on' : '') + '" data-act="lf" data-id="' + t[0] + '">' + t[1] + '</button>';
        }).join('') +
      '</div><button class="btn line sm" data-act="export" data-id="' + b.id + '">导出 CSV</button></div>' +
      '<div class="field" style="margin:12px 0 4px"><input class="input" data-bind-q="1" placeholder="搜索姓名 / 手机号 / 取货码" value="' + esc(q) + '"></div>' +
      '<div class="orders-table-wrap"><table class="tbl"><thead><tr><th>取货码</th><th>同学</th><th>商品</th><th>金额</th><th>方式</th><th>状态</th><th>下单时间</th><th></th></tr></thead><tbody>' +
      (list.length ? list.map(function (o) {
        var st = statusMeta(o);
        return '<tr><td class="num" style="font-family:ui-monospace,Menlo,monospace;font-weight:600">' + o.code + '</td>' +
          '<td>' + esc(o.name) + '<div class="tiny">' + maskPhone(o.phone) + '</div></td>' +
          '<td style="max-width:180px">' + esc(o.items.map(function (i) { return i.name + '×' + i.qty; }).join('、')) + '</td>' +
          '<td class="num">' + money2(o.amount) + '</td>' +
          '<td>' + (o.mode === 'delivery' ? '配送' : '自提') + '</td>' +
          '<td><span class="pill ' + st.c + '">' + st.t + '</span></td>' +
          '<td class="tiny" style="white-space:nowrap">' + dtShort(o.createdAt) + '</td>' +
          '<td>' + (o.status === 'pending' ? '<button class="btn primary sm" data-act="verify-one" data-id="' + o.id + '">核销</button>' : '<button class="btn line sm" data-act="open-order-admin" data-id="' + o.id + '">详情</button>') + '</td></tr>';
      }).join('') : '<tr><td colspan="8"><div class="empty" style="padding:26px"><p>没有符合条件的订单</p></div></td></tr>') +
      '</tbody></table></div>' +
    '</div>';
}

function viewLeaderAfterSale() {
  var b = leaderBatch();
  var list = ordersOf(b.id).filter(function (o) { return !!o.afterSale; }).sort(function (a, c) { return c.afterSale.at - a.afterSale.at; });
  var pending = list.filter(function (o) { return o.afterSale.status === 'pending'; });
  return '' +
    '<div class="page-title"><h1>售后处理</h1><p>仅受理取货后 24 小时内的坏果、缺件、重量不足</p></div>' +
    '<div class="kpis" style="grid-template-columns:repeat(3,1fr)">' +
      '<div class="kpi"><div class="k">待处理</div><div class="v">' + pending.length + '<small>单</small></div></div>' +
      '<div class="kpi"><div class="k">售后总数</div><div class="v">' + list.length + '<small>单</small></div></div>' +
      '<div class="kpi"><div class="k">本期售后率</div><div class="v">' + (stats(b.id).asRate * 100).toFixed(0) + '<small>%</small></div></div>' +
    '</div>' +
    '<div class="card pad" style="margin-top:14px">' +
      (list.length ? list.map(function (o) {
        var st = o.afterSale.status;
        return '<div style="padding:12px 0;border-bottom:1px solid var(--line-2)">' +
          '<div class="row between"><b style="font-size:13.5px">' + esc(o.name) + ' · ' + esc(o.afterSale.type) + '</b><span class="pill ' + (st === 'pending' ? 'purple' : st === 'approved' ? 'green' : 'gray') + '">' + (st === 'pending' ? '待处理' : st === 'approved' ? '已退款' : '已驳回') + '</span></div>' +
          '<div class="tiny" style="margin-top:4px">订单 ' + o.code + ' · ' + money2(o.amount) + ' · 提交于 ' + dt(o.afterSale.at) + '</div>' +
          '<p style="font-size:12.5px;color:var(--ink-2);margin-top:6px;line-height:1.6">' + esc(o.afterSale.desc || '（未填写描述）') + '</p>' +
          (st === 'pending'
            ? '<div class="row" style="gap:8px;margin-top:9px"><button class="btn primary sm" data-act="as-approve" data-id="' + o.id + '">同意退款</button><button class="btn line sm" data-act="as-reject" data-id="' + o.id + '">驳回</button><button class="btn line sm" data-act="open-order-admin" data-id="' + o.id + '">查看订单</button></div>'
            : '<div class="tiny" style="margin-top:6px">' + esc(o.afterSale.reply || '') + '</div>') +
        '</div>';
      }).join('') : emptyState('🩹', '本期还没有售后申请')) +
    '</div>';
}

function viewLeaderArchive() {
  var arr = DB.batches.filter(function (b) { return b.status !== 'open'; }).sort(function (a, c) { return c.cutoffAt - a.cutoffAt; });
  return '' +
    '<div class="page-title"><h1>历史团购</h1><p>往期批次归档，用于对账与复盘</p></div>' +
    arr.map(function (b) {
      var s = stats(b.id);
      return '<div class="card pad" style="margin-bottom:12px">' +
        '<div class="row between"><b style="font-size:14.5px">' + esc(b.title) + '</b><span class="pill ' + (b.status === 'open' ? 'green' : 'gray') + '">' + (b.status === 'open' ? '进行中' : '已归档') + '</span></div>' +
        '<div class="tiny" style="margin-top:3px">截单 ' + dtFull(b.cutoffAt) + ' · 到货 ' + dtFull(b.arriveAt) + '</div>' +
        '<div class="stat-grid" style="grid-template-columns:repeat(4,1fr);margin-top:12px">' +
          '<div><div class="tiny">销售额</div><b style="font-size:15px">' + money(s.revenue) + '</b></div>' +
          '<div><div class="tiny">订单</div><b style="font-size:15px">' + s.count + ' 笔</b></div>' +
          '<div><div class="tiny">核销率</div><b style="font-size:15px">' + (s.pickupRate * 100).toFixed(0) + '%</b></div>' +
          '<div><div class="tiny">取消/售后</div><b style="font-size:15px">' + s.cancelled + '/' + s.asCount + '</b></div>' +
        '</div>' +
        '<div class="row" style="gap:8px;margin-top:12px"><button class="btn line sm" data-act="export" data-id="' + b.id + '">导出订单</button><button class="btn line sm" data-act="view-batch" data-id="' + b.id + '">查看明细</button></div>' +
      '</div>';
    }).join('');
}
