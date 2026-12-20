function doGet(e) {
  if (e && e.parameter && e.parameter.app === 'yonggye2027') return yonggyeGet_();
  var files = DriveApp.getFilesByName("dalnuri_world_food_books.json");
  var content = "[]";
  if (files.hasNext()) {
    content = files.next().getBlob().getDataAsString("UTF-8");
  }
  return ContentService.createTextOutput(content)
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  if (e && e.parameter && e.parameter.app === 'yonggye2027') return yonggyePost_(e);
  try {
    var body = e.postData.contents;
    var files = DriveApp.getFilesByName("dalnuri_world_food_books.json");
    var file;
    if (files.hasNext()) {
      file = files.next();
      file.setContent(body);
    } else {
      file = DriveApp.createFile("dalnuri_world_food_books.json", body, "application/json");
    }
    return ContentService.createTextOutput(JSON.stringify({ok: true}))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ok: false, error: err.toString()}))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/* ══════════ 2026-12-20 · 용계유치원 2027 개원 예산 보드 실시간 공유 (app=yonggye2027) ══════════
 * 저장: 내 드라이브의 yonggye2027_open_prep_sync.json
 *   { revision, updatedAt, updatedBy, state }
 * GET  ?app=yonggye2027 → { ok, revision, updatedAt, updatedBy, state }
 * POST ?app=yonggye2027 { action:'create'|'overwrite'|'merge', state, base, by }
 *   - create    : 서버가 비어 있을 때만 저장(이미 데이터가 있으면 conflict 반환)
 *   - overwrite : 내 기기 상태로 통째로 교체
 *   - merge     : base(마지막 동기화 상태)와 state(현재 상태)의 차이만 반영(다른 사람 변경 유지)
 */
var YG_FILE_NAME = 'yonggye2027_open_prep_sync.json';

function ygJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ygRead_() {
  var files = DriveApp.getFilesByName(YG_FILE_NAME);
  if (!files.hasNext()) return { revision: 0, updatedAt: null, updatedBy: null, state: null };
  var txt = files.next().getBlob().getDataAsString("UTF-8");
  try {
    var d = JSON.parse(txt);
    if (d && typeof d === 'object') return d;
  } catch (err) {}
  return { revision: 0, updatedAt: null, updatedBy: null, state: null };
}

function ygWrite_(obj) {
  var body = JSON.stringify(obj);
  var files = DriveApp.getFilesByName(YG_FILE_NAME);
  if (files.hasNext()) files.next().setContent(body);
  else DriveApp.createFile(YG_FILE_NAME, body, "application/json");
}

function yonggyeGet_() {
  try {
    var m = ygRead_();
    return ygJson_({ ok: true, revision: Number(m.revision || 0) || 0, updatedAt: m.updatedAt || null, updatedBy: m.updatedBy || null, state: m.state || null });
  } catch (err) {
    return ygJson_({ ok: false, error: String((err && err.message) || err) });
  }
}

function ygSameCustom_(a, b) {
  if (!a || !b) return false;
  return a.id === b.id && a.no === b.no && a.space === b.space && a.name === b.name &&
    String(a.spec || '') === String(b.spec || '') && String(a.vendor || '') === String(b.vendor || '') &&
    Number(a.price) === Number(b.price) && String(a.ref || '') === String(b.ref || '') &&
    Number(a.defQty || 1) === Number(b.defQty || 1) && Number(a.created || 0) === Number(b.created || 0);
}

function ygClone_(o) { return JSON.parse(JSON.stringify(o)); }

function ygMerge_(server, base, incoming) {
  var out = server && server.spaces ? ygClone_(server) : { spaces: {}, customItems: [] };
  if (!out.spaces) out.spaces = {};
  if (!Array.isArray(out.customItems)) out.customItems = [];
  var baseSpaces = (base && base.spaces) || {};
  var inSpaces = (incoming && incoming.spaces) || {};
  var baseCustom = Array.isArray(base && base.customItems) ? base.customItems : [];
  var inCustom = Array.isArray(incoming && incoming.customItems) ? incoming.customItems : [];
  var baseById = {}, inById = {}, outById = {};
  baseCustom.forEach(function (c) { if (c && c.id) baseById[c.id] = c; });
  inCustom.forEach(function (c) { if (c && c.id) inById[c.id] = c; });
  out.customItems.forEach(function (c) { if (c && c.id) outById[c.id] = c; });
  Object.keys(inById).forEach(function (id) {
    if (!baseById[id] || !ygSameCustom_(inById[id], baseById[id])) outById[id] = inById[id];
  });
  Object.keys(baseById).forEach(function (id) { if (!inById[id]) delete outById[id]; });
  out.customItems = Object.keys(outById).map(function (id) { return outById[id]; });

  var sids = {};
  Object.keys(out.spaces).forEach(function (s) { sids[s] = 1; });
  Object.keys(inSpaces).forEach(function (s) { sids[s] = 1; });
  Object.keys(baseSpaces).forEach(function (s) { sids[s] = 1; });
  Object.keys(sids).forEach(function (sid) {
    if (!out.spaces[sid]) out.spaces[sid] = {};
    var cur = out.spaces[sid];
    var inc = inSpaces[sid] || {};
    var bas = baseSpaces[sid] || {};
    Object.keys(inc).forEach(function (iid) {
      var a = inc[iid] || {}, b = bas[iid];
      if (!b || Number(a.q) !== Number(b.q) || Number(a.o) !== Number(b.o)) {
        cur[iid] = { q: Number(a.q) || 0, o: Number(a.o) || 0 };
      }
    });
    Object.keys(bas).forEach(function (iid) { if (!inc[iid]) delete cur[iid]; });
  });
  return out;
}

function yonggyePost_(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { body = {}; }
    var meta = ygRead_();
    var curRev = Number(meta.revision || 0) || 0;
    var curState = meta.state || null;
    var action = String(body.action || 'merge');
    var incoming = body.state;
    if (!incoming || typeof incoming !== 'object' || !incoming.spaces) {
      return ygJson_({ ok: false, error: 'invalid state' });
    }
    if (action === 'create' && curState) {
      return ygJson_({ ok: true, conflict: true, revision: curRev, updatedAt: meta.updatedAt || null, updatedBy: meta.updatedBy || null, state: curState });
    }
    var next;
    if (action === 'overwrite' || action === 'create' || !curState) next = incoming;
    else next = ygMerge_(curState, body.base || null, incoming);
    var nextRev = curRev + 1;
    var now = new Date().toISOString();
    ygWrite_({ revision: nextRev, updatedAt: now, updatedBy: String(body.by || '').slice(0, 60), state: next });
    return ygJson_({ ok: true, revision: nextRev, updatedAt: now, state: next });
  } catch (err) {
    return ygJson_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}
