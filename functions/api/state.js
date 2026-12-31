// ============================================================================
//  Cloudflare Pages Function — 座位表后端存储(KV)
//  路由: /api/state   GET 读取 / PUT 写入
//  依赖 Cloudflare 后台把 KV 命名空间绑定为变量名 SEATS。
//  共享状态(学期开始日期 / 初始座位表 / 数据版本)以单个 key "state" 整体读写。
// ============================================================================

// 与客户端 sync.js 的 SYNC_KEYS 对应;本文件运行在独立 Worker 运行时,无法 import 共享常量,改动需两处同步。
const KEYS = ['seat-semester-start', 'seat-initial', 'seat-data-version'];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestGet(context) {
  try {
    const raw = await context.env.SEATS.get('state');
    if (!raw) return json({});
    return json(JSON.parse(raw));
  } catch (e) {
    return json({ error: 'read failed' }, 500);
  }
}

export async function onRequestPut(context) {
  try {
    const body = await context.request.json();
    // 只允许写入白名单内的键,防止脏数据
    const clean = {};
    for (const k of KEYS) {
      if (body[k] != null) clean[k] = String(body[k]);
    }

    // 与云端现有数据合并（只更新本次带来的键）。
    // 旧版是整体覆盖：某个设备没加载完整就保存时，会把其它键一起抹掉。
    const raw = await context.env.SEATS.get('state');
    let current = {};
    if (raw) {
      try { current = JSON.parse(raw) || {}; } catch (e) { current = {}; }
    }
    const next = Object.assign({}, current, clean);
    await context.env.SEATS.put('state', JSON.stringify(next));
    return json({ ok: true, updated: Object.keys(clean) });
  } catch (e) {
    return json({ error: 'write failed' }, 500);
  }
}
