// ============================================================================
//  前后端同步 — 把 localStorage 数据与 /api/state(KV) 双向同步。
//  localStorage 仍是本地缓存,后端为唯一真相源。
//  未配置后端(404/500/网络异常)时静默失败并回退 localStorage,不影响使用。
// ============================================================================

const SYNC_API = '/api/state';
// 键名与 shared.js 的 KEY_* 常量保持一致(shared.js 先于本文件加载)
const SYNC_KEYS = [KEY_START, KEY_INITIAL, KEY_DATA_VERSION];

async function syncLoad() {
  try {
    const res = await fetch(SYNC_API, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    // 云端还是旧版数据（没有当前的数据版本标记）就整份忽略，避免把旧的起始日期/座位表拉回来
    if (data[KEY_DATA_VERSION] !== DATA_VERSION) return false;
    let changed = false;
    for (const k of SYNC_KEYS) {
      if (data[k] != null) { localStorage.setItem(k, data[k]); changed = true; }
    }
    return changed;
  } catch (e) {
    return false;
  }
}

async function syncPush() {
  try {
    const payload = {};
    // 只发本地确实有值的键；服务端会与云端现有数据合并，不会把别的键抹掉
    for (const k of SYNC_KEYS) {
      const v = localStorage.getItem(k);
      if (v != null) payload[k] = v;
    }
    const res = await fetch(SYNC_API, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}
