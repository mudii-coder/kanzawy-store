/* كنزاوي: الاتصال بقاعدة الطلبات على Supabase */
window.KZ_DB = (function () {
  "use strict";
  var URL_BASE = "https://nmgjjcdbogysoxurvruv.supabase.co";
  var KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY"; /* put your own project's publishable key here */
  var SESS = "kz_session_v1";
  var QUEUE = "kz_pending_v1";

  function authHeaders(token) {
    return { apikey: KEY, Authorization: "Bearer " + (token || KEY), "Content-Type": "application/json" };
  }
  function rest(path, opts) {
    opts = opts || {};
    var h = authHeaders(opts.token);
    if (opts.prefer) h.Prefer = opts.prefer;
    return fetch(URL_BASE + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        return r.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
          if (!r.ok) {
            var err = new Error((data && (data.message || data.error_description || data.msg)) || ("HTTP " + r.status));
            err.status = r.status; err.data = data;
            throw err;
          }
          return data;
        });
      });
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function fmt(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "/" + pad(d.getMonth() + 1) + "/" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function isoDay(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function mapOrder(row) {
    return {
      code: row.code,
      date: fmt(row.created_at),
      createdAt: row.created_at,
      items: row.items || [],
      subtotal: row.subtotal,
      ship: row.ship,
      shipTbd: !!row.ship_tbd,
      total: row.total,
      gov: row.gov,
      name: row.name,
      phone: row.phone,
      addr: row.addr,
      area: row.area || "",
      street: row.street || "",
      building: row.building || "",
      floor: row.floor || "",
      apt: row.apt || "",
      landmark: row.landmark || "",
      lat: row.lat === null || row.lat === undefined ? null : Number(row.lat),
      lng: row.lng === null || row.lng === undefined ? null : Number(row.lng),
      mapUrl: row.map_url || "",
      note: row.note || "",
      status: row.status || "processing",
      statusDays: row.status_days == null ? null : row.status_days,
      statusAt: row.status_at ? isoDay(row.status_at) : null,
      pay: row.pay === "wallet" ? "wallet" : "cod",
      payMode: row.pay_mode === "deposit" ? "deposit" : "full",
      paidAmount: Number(row.paid_amount || 0),
      dueAmount: Number(row.due_amount || 0),
      transferPaid: !!row.transfer_paid
    };
  }

  /* ---------- إدخال طلب من العميل (anon insert فقط) ---------- */
  function payload(o) {
    return {
      code: o.code, name: o.name, phone: o.phone, gov: o.gov, addr: o.addr, note: o.note || null,
      items: o.items, subtotal: o.subtotal, ship: o.ship, ship_tbd: !!o.shipTbd, total: o.total,
      pay: o.pay === "wallet" ? "wallet" : "cod",
      pay_mode: o.payMode === "deposit" ? "deposit" : "full",
      paid_amount: Number(o.paidAmount || 0),
      due_amount: Number(o.dueAmount || 0),
      transfer_paid: false,
      status: "processing", status_days: null,
      email: o.email ? String(o.email).trim().toLowerCase() : null,
      user_id: o.userId || null,
      area: o.area || null, street: o.street || null, building: o.building || null,
      floor: o.floor || null, apt: o.apt || null, landmark: o.landmark || null,
      lat: (o.lat === null || o.lat === undefined || o.lat === "") ? null : Number(o.lat),
      lng: (o.lng === null || o.lng === undefined || o.lng === "") ? null : Number(o.lng),
      map_url: o.mapUrl || null
    };
  }
  function insertOrder(o) {
    var s = getSession();
    var body = payload(o);
    if (body.user_id && (!s || s.user_id !== body.user_id)) body.user_id = null;
    return rest("/rest/v1/orders", { method: "POST", token: (s && s.access_token) || null, body: [body], prefer: "return=minimal" });
  }
  function queue(o) {
    try {
      var q = JSON.parse(localStorage.getItem(QUEUE) || "[]");
      if (!Array.isArray(q)) q = [];
      if (!q.some(function (x) { return x.code === o.code; })) q.push(o);
      localStorage.setItem(QUEUE, JSON.stringify(q));
    } catch (e) {}
  }
  function flushQueue() {
    var q = [];
    try { q = JSON.parse(localStorage.getItem(QUEUE) || "[]") || []; } catch (e) { q = []; }
    if (!q.length) return Promise.resolve(0);
    var left = [], done = 0;
    return q.reduce(function (p, o) {
      return p.then(function () {
        return insertOrder(o).then(function () { done++; }, function (err) { if (err && err.status === 409) { done++; } else { left.push(o); } });
      });
    }, Promise.resolve()).then(function () {
      try { localStorage.setItem(QUEUE, JSON.stringify(left)); } catch (e) {}
      return done;
    });
  }
  function saveOrder(o) {
    return insertOrder(o).catch(function () { queue(o); throw new Error("queued"); });
  }

  /* ---------- حالة الطلب للعميل (RPC، بيرجع الحالة بس) ---------- */
  function getOrderStatus(code) {
    return rest("/rest/v1/rpc/order_status", { method: "POST", body: { p_code: String(code || "").trim() } })
      .then(function (rows) { return rows && rows.length ? rows[0] : null; });
  }

  /* ---------- دخول المتجر ---------- */
  function getSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESS) || "null");
      if (!s || !s.access_token) return null;
      return s;
    } catch (e) { return null; }
  }
  function setSession(s) { try { localStorage.setItem(SESS, JSON.stringify(s)); } catch (e) {} }
  function clearSession() { try { localStorage.removeItem(SESS); } catch (e) {} }

  function signIn(email, password) {
    return fetch(URL_BASE + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw new Error(d.error_description || d.msg || d.message || "بيانات الدخول غلط");
        var s = {
          access_token: d.access_token, refresh_token: d.refresh_token,
          expires_at: Date.now() + ((d.expires_in || 3600) - 60) * 1000, email: email,
          user_id: (d.user && d.user.id) || null
        };
        setSession(s); return s;
      });
    });
  }
  /* ---------- حساب العميل ---------- */
  function signUp(email, password) {
    return fetch(URL_BASE + "/auth/v1/signup", {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw new Error(d.error_description || d.msg || d.message || "مش قادر أعمل الحساب");
        if (!d.access_token) throw new Error("اتعمل الحساب، بس محتاج تأكيد الإيميل الأول");
        var s = {
          access_token: d.access_token, refresh_token: d.refresh_token,
          expires_at: Date.now() + ((d.expires_in || 3600) - 60) * 1000, email: email,
          user_id: (d.user && d.user.id) || null
        };
        setSession(s); return s;
      });
    });
  }
  function listMyOrders() {
    return withToken(function (t) {
      return rest("/rest/v1/orders?select=*&order=created_at.desc&limit=100", { token: t });
    }).then(function (rows) { return (rows || []).map(mapOrder); });
  }
  function claimOrders() {
    return withToken(function (t) {
      return rest("/rest/v1/rpc/claim_my_orders", { method: "POST", token: t, body: {} });
    });
  }
  function getMyProfile() {
    return withToken(function (t) {
      return rest("/rest/v1/profiles?select=name,phone,gov,area,street,building,floor,apt,landmark", { token: t });
    }).then(function (rows) { return rows && rows[0] ? rows[0] : null; });
  }
  var PROF_FIELDS = ["name", "phone", "gov", "area", "street", "building", "floor", "apt", "landmark"];
  function saveMyProfile(p) {
    var s = getSession();
    if (!s || !s.user_id) return Promise.reject(new Error("مش مسجل دخول"));
    var row = { id: s.user_id, updated_at: new Date().toISOString() };
    PROF_FIELDS.forEach(function (k) { if (p && p[k] !== undefined) row[k] = p[k] || null; });
    return withToken(function (t) {
      return rest("/rest/v1/profiles", {
        method: "POST", token: t, prefer: "resolution=merge-duplicates,return=representation", body: [row]
      });
    }).then(function (rows) { return rows && rows[0] ? rows[0] : null; });
  }
  /* ---------- دخول بجوجل / فيسبوك (محتاج تفعيل المزوّد في Supabase) ---------- */
  function oauth(provider) {
    var redirect = location.origin + location.pathname;
    location.href = URL_BASE + "/auth/v1/authorize?provider=" + encodeURIComponent(provider) +
      "&redirect_to=" + encodeURIComponent(redirect);
  }
  function captureOAuthSession() {
    var h = location.hash || "";
    if (h.indexOf("access_token=") === -1) return null;
    var q = {};
    h.replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("="); if (i < 0) return;
      q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    if (!q.access_token) return null;
    var s = {
      access_token: q.access_token, refresh_token: q.refresh_token || null,
      expires_at: Date.now() + ((parseInt(q.expires_in, 10) || 3600) - 60) * 1000, email: "", user_id: null
    };
    try {
      var b = q.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      var p = JSON.parse(decodeURIComponent(escape(atob(b))));
      s.email = p.email || ""; s.user_id = p.sub || null;
    } catch (e) {}
    setSession(s);
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return s;
  }
  function refresh() {
    var s = getSession();
    if (!s || !s.refresh_token) return Promise.reject(new Error("no session"));
    return fetch(URL_BASE + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) { clearSession(); throw new Error("الجلسة خلصت، سجّل الدخول تاني"); }
        var ns = {
          access_token: d.access_token, refresh_token: d.refresh_token || s.refresh_token,
          expires_at: Date.now() + ((d.expires_in || 3600) - 60) * 1000, email: s.email,
          user_id: s.user_id || (d.user && d.user.id) || null
        };
        setSession(ns); return ns;
      });
    });
  }
  function withToken(fn) {
    var s = getSession();
    if (!s) return Promise.reject(new Error("مش مسجل دخول"));
    var p = (s.expires_at && s.expires_at < Date.now()) ? refresh() : Promise.resolve(s);
    return p.then(function (cur) {
      return fn(cur.access_token).catch(function (e) {
        if (e && e.status === 401) {
          return refresh().then(function (n) { return fn(n.access_token); });
        }
        throw e;
      });
    });
  }
  function signOut() {
    var s = getSession();
    clearSession();
    if (!s) return Promise.resolve();
    return fetch(URL_BASE + "/auth/v1/logout", { method: "POST", headers: authHeaders(s.access_token) }).catch(function () {});
  }

  function listOrders() {
    return withToken(function (t) {
      return rest("/rest/v1/orders?select=*&order=created_at.desc&limit=500", { token: t });
    }).then(function (rows) { return (rows || []).map(mapOrder); });
  }
  function updateOrder(code, status, days) {
    return withToken(function (t) {
      var body = { status: status, status_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      body.status_days = (status === "shipped") ? (days == null ? 3 : days) : null;
      return rest("/rest/v1/orders?code=eq." + encodeURIComponent(code), {
        method: "PATCH", token: t, body: body, prefer: "return=representation"
      });
    }).then(function (rows) { return rows && rows.length ? mapOrder(rows[0]) : null; });
  }

  function markTransferPaid(code, paid) {
    return withToken(function (t) {
      return rest("/rest/v1/orders?code=eq." + encodeURIComponent(code), {
        method: "PATCH", token: t, prefer: "return=representation",
        body: { transfer_paid: !!paid, updated_at: new Date().toISOString() }
      });
    }).then(function (rows) { return rows && rows.length ? mapOrder(rows[0]) : null; });
  }

  return {
    config: { url: URL_BASE, key: KEY },
    saveOrder: saveOrder, insertOrder: insertOrder, flushQueue: flushQueue, queue: queue,
    getOrderStatus: getOrderStatus,
    signIn: signIn, signUp: signUp, signOut: signOut, getSession: getSession, refresh: refresh,
    listMyOrders: listMyOrders, claimOrders: claimOrders, getMyProfile: getMyProfile, saveMyProfile: saveMyProfile,
    oauth: oauth, captureOAuthSession: captureOAuthSession,
    listOrders: listOrders, updateOrder: updateOrder, markTransferPaid: markTransferPaid, mapOrder: mapOrder
  };
})();
