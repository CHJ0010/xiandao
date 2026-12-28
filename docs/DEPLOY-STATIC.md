# 前后端分开部署：静态页 + 远程 API

「鲜到」有两种跑法。**多人共享**（不同人看到同一份库存和订单）只有第二种能实现。

## 一、一个进程搞定（最简单）

```bash
node server/index.js        # 默认 http://localhost:8787
```

Node 同时托管页面和接口，同源，没有任何跨域问题。部署到 Render / 自己的服务器后，
直接把那个域名发给同学即可，所有人共用同一份数据。

## 二、静态页 + 远程 API（页面挂在 GitHub Pages / 对象存储 / doubao.link 上）

静态托管不能跑 Node，所以页面必须知道后端在哪：

```
https://你的静态页地址/?api=https://你的后端域名
```

- `?api=` 会写进 `localStorage`（键名 `xiandao.api`），下次直接打开静态页也继续连同一个后端；
  传空的 `?api=` 可以清空。
- 想固定下来，也可以在页面里加一行 `window.XIANDAO_API = 'https://你的后端域名'`。
- 服务端对 `/api/*` 已开 CORS（含 `OPTIONS` 预检），允许 `content-type` 与 `authorization` 头，
  不需要额外反代。
- 前端所有以 `/api/` 开头的相对请求（包括导出 CSV）会自动改写加上这个前缀，不用逐个改调用点。

> 提醒：静态托管只是个空壳。想让一个链接被多人共用，后端必须有一个公网可访问的地址，
> 否则每个人的浏览器各自为政，库存和订单不会同步。

## 三、把静态页重新打包

```bash
python3 build.py           # 内联 index.html + assets/*.css + assets/*.js → dist/index.html
```

`dist/index.html` 是自包含单文件，可以直接拖到任意静态托管上。
