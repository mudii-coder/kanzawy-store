/* كنزاوي، المتجر، السلة، الخطوات، التتبع (JS خالص) */
(function () {
  "use strict";

  var WA_NUMBER = "201125278228";
  var STORE_NAME = "كنزاوي";
  var SITE_DOMAIN = "kanzawy.surge.sh";
  var PRODUCTS = window.KANZAWY_PRODUCTS || [];
  var SHIP = window.KANZAWY_SHIPPING || { confirmed: false, governorates: [] };
  var ST = window.KANZAWY_STATUS || { order: ["processing", "shipped", "delivered", "canceled"], labels: { processing: "قيد التنفيذ", shipped: "تم الشحن", delivered: "تم التوصيل", canceled: "ملغي" } };
  function statusLabel(s) { return ST.labels[s] || ST.labels.processing; }

  var CATEGORIES = [
    { slug: "home", label: "البيت" }, { slug: "kitchen", label: "المطبخ" },
    { slug: "bath", label: "الحمام" }, { slug: "phone", label: "الموبايل" }
  ];
  /* ترتيب العرض: الأقسام اللي فيها حاجات أكتر الأول */
  var CAT_PRIORITY = { home: 0, kitchen: 1, bath: 2, phone: 3 };
  var CAT_LABEL = {};
  CATEGORIES.forEach(function (c) { CAT_LABEL[c.slug] = c.label; });
  /* المنتجات المخفية مش بتظهر ولا بتتباع، لكن بياناتها لسه محفوظة */
  var ALL_PRODUCTS = PRODUCTS;
  PRODUCTS = PRODUCTS.filter(function (p) { return !p.hidden; });
  var BY_ID = {};
  PRODUCTS.forEach(function (p) { BY_ID[p.id] = p; });

  var BUNDLES = (window.KANZAWY_BUNDLES || []).filter(function (b) { return !b.hidden; });
  CAT_LABEL.bundles = "باقات";
  BUNDLES.forEach(function (b) {
    b.cat = "bundles"; b.bundle = true;
    b._hay = normalize(b.name + " باقة " + (b.sub || "") + " " +
      b.items.map(function (id) { return BY_ID[id] ? BY_ID[id].name : ""; }).join(" "));
    BY_ID[b.id] = b;
  });

  var $ = function (id) { return document.getElementById(id); };
  function pieces(n) {
    if (n === 1) return "قطعة واحدة";
    if (n === 2) return "قطعتين";
    return n + " قطع";
  }

  function money(n) {
    var v = Math.round(n * 100) / 100;
    return (v % 1 === 0 ? v.toFixed(0) : v.toFixed(2)) + " ج.م";
  }
  function normalize(str) {
    if (!str) return "";
    return String(str).replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه")
      .replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); })
      .toLowerCase().replace(/\s+/g, " ").trim();
  }
  PRODUCTS.forEach(function (p) { p._hay = normalize(p.name + " " + (CAT_LABEL[p.cat] || "") + " " + p.id); });
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(d) {
    var months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    return d.getDate() + " " + months[d.getMonth()];
  }

  /* ---------------- حالة ---------------- */
  var CART_KEY = "kz_cart_v1", GOV_KEY = "kz_gov_v1", ORD_KEY = "kz_orders_v1", PROF_KEY = "kz_profile_v1";
  var state = { q: "", cat: "all", view: "shop", step: 1 };
  var cart = loadJSON(CART_KEY, {});
  var gov = localStorage.getItem(GOV_KEY) || "";
  var orders = loadJSON(ORD_KEY, []);
  var profile = loadJSON(PROF_KEY, {});

  function loadJSON(k, dflt) {
    try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? dflt : v; }
    catch (e) { return dflt; }
  }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function saveCart() { save(CART_KEY, cart); if (gov) localStorage.setItem(GOV_KEY, gov); }

  /* كود المورد: كود تاجر لو المنتج من تاجر، وإلا كود المتجر */
  function codeOf(p) { return (p && p.sku) ? p.sku : (p ? p.id : ""); }

  /* ---------------- الدفع ---------------- */
  var PAY = "cod";
  var PAY_NUM = "01125278228";
  var PAY_MODE = "full";          /* full | deposit */
  var DEPOSIT_AMT = null;
  /* العربون مبني وجاهز، ومقفول بمفتاح واحد لحد ما نعرف إجابة تاجر:
     مبلغ التحصيل عند الاستلام لازم ينفع يتخصم منه العربون، وإلا العميل بيدفع مرتين. */
  var DEPOSIT_ON = false;
  /* استقبال الطلبات: خليه true يوقف الطلبات الجديدة كلها لحد ما التوفر يتأكد */
  var ORDERS_PAUSED = false;
  function paidNow() {
    var t = payTotal();
    if (PAY !== "wallet" || t === null) return 0;
    if (PAY_MODE !== "deposit") return t;
    var d = Number(DEPOSIT_AMT);
    if (!isFinite(d) || d <= 0) return 0;
    return Math.max(0, Math.min(d, t));
  }
  function dueNow() {
    var t = payTotal();
    if (t === null) return null;
    return Math.max(0, t - paidNow());
  }
  function depositDefault() {
    var t = payTotal() || 0;
    var s = shipCostFor(gov) || 0;
    var d = Math.max(50, s);
    return Math.min(d, Math.max(50, t - 50));
  }
  function syncPaySplit() {
    var box = $("paySplit");
    if (!box) return;
    var show = DEPOSIT_ON && PAY === "wallet" && !shipTbd(gov);
    box.hidden = !show;
    if (!show) PAY_MODE = "full";
    [["payFull", "full"], ["payDeposit", "deposit"]].forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) return;
      var on = PAY_MODE === pair[1];
      el.classList.toggle("on", on);
      el.setAttribute("aria-checked", on ? "true" : "false");
      var r = el.querySelector(".radio"); if (r) r.classList.toggle("on", on);
    });
    var t = payTotal() || 0;
    if ($("payFullMeta")) $("payFullMeta").textContent = "تحوّل " + money(t) + " كامل";
    var field = $("depositField");
    if (field) field.hidden = !(show && PAY_MODE === "deposit");
    var sum = $("paySplitSum");
    if (sum) sum.hidden = !(show && PAY_MODE === "deposit");
    if ($("splitPaid")) $("splitPaid").textContent = money(paidNow());
    if ($("splitDue")) $("splitDue").textContent = money(dueNow() || 0);
  }
  function payTotal() {
    var tbd = shipTbd(gov);
    if (tbd) return null;
    return subtotal() + (shipCostFor(gov) || 0);
  }
  function syncPayUI() {
    var cod = $("payCod"), wal = $("payWallet");
    [cod, wal].forEach(function (el) {
      if (!el) return;
      var on = el.getAttribute("data-pay") === PAY;
      el.classList.toggle("on", on);
      el.setAttribute("aria-checked", on ? "true" : "false");
      var r = el.querySelector(".radio"); if (r) r.classList.toggle("on", on);
    });
    syncPaySplit();
  }
  function setPay(v) {
    PAY = (v === "wallet") ? "wallet" : "cod";
    if (PAY === "wallet" && DEPOSIT_ON && DEPOSIT_AMT == null) {
      DEPOSIT_AMT = depositDefault();
      if ($("fDeposit")) $("fDeposit").value = DEPOSIT_AMT;
    }
    syncPayUI();
  }
  (function bindPay() {
    ["payCod", "payWallet"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var pick = function () { setPay(el.getAttribute("data-pay")); };
      el.addEventListener("click", pick);
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
    });
    ["payFull", "payDeposit"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var pick = function () {
        PAY_MODE = el.getAttribute("data-mode") === "deposit" ? "deposit" : "full";
        if (PAY_MODE === "deposit" && (DEPOSIT_AMT == null || DEPOSIT_AMT <= 0)) {
          DEPOSIT_AMT = depositDefault();
          if ($("fDeposit")) $("fDeposit").value = DEPOSIT_AMT;
        }
        syncPaySplit();
      };
      el.addEventListener("click", pick);
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
      });
    });
    if ($("fDeposit")) {
      $("fDeposit").addEventListener("input", function () {
        DEPOSIT_AMT = Number(this.value);
        syncPaySplit();
      });
    }
    syncPayUI();
  })();

  /* ---------------- سلة ---------------- */
  function cartLines() {
    return Object.keys(cart).map(function (id) {
      var p = BY_ID[id];
      if (!p) { delete cart[id]; return null; }   /* منتج اتشال من المتجر: يتنضف من السلة بدل ما الصفحة تقع */
      return { p: p, qty: cart[id], line: p.price * cart[id] };
    }).filter(function (x) { return !!x; });
  }
  function cartCountN() { return Object.keys(cart).reduce(function (s, id) { return s + cart[id]; }, 0); }
  function subtotal() { return cartLines().reduce(function (s, l) { return s + l.line; }, 0); }
  function govInfo(name) {
    for (var i = 0; i < SHIP.governorates.length; i++) {
      if (SHIP.governorates[i].name === name) {
        var g = SHIP.governorates[i];
        return { rate: g.rate, days: g.days || [4, 6], assumed: (SHIP.assumed || []).indexOf(name) !== -1 };
      }
    }
    return null;
  }
  function shippingCost() {
    var g = gov ? govInfo(gov) : null;
    if (!g || g.rate == null) return null;
    return g.rate;
  }
  function shipCostFor(name) {
    var g = govInfo(name);
    if (!g || g.rate == null) return null;
    return g.rate;
  }
  function govAssumed() { var g = gov ? govInfo(gov) : null; return !!(g && g.assumed); }
  /* محافظة الشحن فيها بيتأكد على واتساب (سيناء): مفيش مبلغ شحن في الإجمالي */
  function shipTbd(name) { var g = govInfo(name || gov); return !!(g && (g.quote || g.rate == null)); }
  var TBD_TXT = "بيتأكد على واتساب";
  var TBD_SINAI = "التوصيل لسيناء بيتأكد على واتساب قبل الشحن";
  var RETURN_LINES = [
    "عندك ١٤ يوم من استلام الطلب تستبدل أو ترجع وتاخد فلوسك، والمنتج يكون بحالته وبتغليفه. بنحتاج نعرف سبب الإرجاع عشان نرتبه مع المورد.",
    "ولو المنتج فيه عيب، كلّمنا على واتساب في أول ١٤ يوم من الاستلام وبنرتب الإجراء معاك.",
    "لو رجعت المنتج من غير عيب، مصاريف شحن الإرجاع بتتخصم من المبلغ اللي بيرجعلك. وكل الحالات بنرتبها معاك على واتساب."
  ];
  var RETURN_POLICY = '<div class="panel note-panel"><b>الاستبدال والاسترجاع</b>' +
    RETURN_LINES.map(function (t) { return "<p>" + t + "</p>"; }).join("") + "</div>";
  function shipLabel() {
    if (shipTbd()) return "الشحن (بيتأكد على واتساب)";
    if (!SHIP.confirmed) return "الشحن التقديري";
    return govAssumed() ? "الشحن (يتأكد على واتساب)" : "الشحن";
  }
  function etaText(name) {
    var g = govInfo(name || gov);
    if (!g) return "بيتحدد بعد اختيار المحافظة";
    if (shipTbd(name)) return "بيتحدد بعد تأكيد الشحن على واتساب";
    return "من " + g.days[0] + " لـ " + g.days[1] + " أيام عمل";
  }
  /* أيام العمل: الجمعة والسبت أجازة في مصر */
  function isWorkDay(d) { var w = d.getDay(); return w !== 5 && w !== 6; }
  function addWorkDays(n) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var left = n;
    while (left > 0) { d.setDate(d.getDate() + 1); if (isWorkDay(d)) left--; }
    return d;
  }
  function etaDates(name) {
    var g = govInfo(name || gov);
    if (!g) return "";
    if (shipTbd(name)) return "بيتحدد على واتساب";
    var a = addWorkDays(g.days[0]), b = addWorkDays(g.days[1]);
    if (a.getMonth() === b.getMonth()) return a.getDate() + " إلى " + fmtDate(b);
    return fmtDate(a) + " إلى " + fmtDate(b);
  }
  /* السطر الوحيد اللي بيبني ميعاد التوصيل، عشان شاشة التأكيد والتتبع ميتفرقوش */
  function workDateFrom(baseISO, n) {
    var d = baseISO ? new Date(baseISO) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    d.setHours(0, 0, 0, 0);
    var left = Math.max(0, n | 0);
    while (left > 0) { d.setDate(d.getDate() + 1); if (isWorkDay(d)) left--; }
    return d;
  }
  function etaLine(name) {
    var g = govInfo(name || gov);
    if (!g) return "بيتحدد بعد اختيار المحافظة";
    if (shipTbd(name)) return etaText(name);
    return etaText(name) + " (" + etaDates(name) + ")";
  }

  var toastEl = $("toast"), toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
  }

  /* ---------------- كروت ---------------- */
  var CART_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h-.5a1 1 0 0 0-.98.8L4.1 10H3a1 1 0 0 0 0 2h1.1l.9 4.5A2 2 0 0 0 7 18h10a2 2 0 0 0 1.96-1.57l1.02-5.1A1 1 0 0 0 19 10H6.28l.6-2.6h.12A2.5 2.5 0 0 0 9.5 9H17a1 1 0 0 0 0-2H9.5a.5.5 0 0 1-.5-.5V6a1 1 0 0 0-1-1H7z"/></svg>';

  function card(p) {
    var el = document.createElement("article");
    el.className = "card"; el.dataset.id = p.id;
    var media = document.createElement("a"); media.className = "card-media";
    media.href = "#/product/" + encodeURIComponent(p.id); media.dataset.prod = p.id;
    media.setAttribute("aria-label", "تفاصيل " + p.name);
    var img = document.createElement("img");
    img.src = p.img; img.alt = p.name; img.loading = "lazy"; img.decoding = "async";
    img.width = 350; img.height = 350;
    img.addEventListener("error", function () { img.src = "assets/placeholder.svg"; });
    var cat = document.createElement("span"); cat.className = "card-cat";
    cat.textContent = CAT_LABEL[p.cat] || "";
    media.appendChild(img); media.appendChild(cat);

    var body = document.createElement("div"); body.className = "card-body";
    var name = document.createElement("a"); name.className = "card-name";
    name.href = "#/product/" + encodeURIComponent(p.id); name.dataset.prod = p.id;
    name.textContent = p.name; name.title = p.name;
    var priceRow = document.createElement("div"); priceRow.className = "price-row";
    var price = document.createElement("span"); price.className = "price"; price.textContent = p.price;
    var cur = document.createElement("span"); cur.className = "currency"; cur.textContent = "ج.م";
    priceRow.appendChild(price); priceRow.appendChild(cur);
    var badge = document.createElement("span"); badge.className = "in-cart"; badge.hidden = true;
    var addBtn = document.createElement("button");
    addBtn.type = "button"; addBtn.className = "btn-add";
    addBtn.innerHTML = CART_ICO + "<span>أضف إلى السلة</span>";
    addBtn.setAttribute("aria-label", "أضف " + p.name + " إلى السلة");
    addBtn.addEventListener("click", function () { addToCart(p.id); });
    var ask = document.createElement("a");
    ask.className = "card-ask"; ask.href = askUrl(p);
    ask.target = "_blank"; ask.rel = "noopener";
    ask.textContent = "اسأل عن المنتج";
    body.appendChild(name); body.appendChild(priceRow); body.appendChild(badge); body.appendChild(addBtn); body.appendChild(ask);
    el.appendChild(media); el.appendChild(body);
    return el;
  }

  function addToCart(id) {
    cart[id] = Math.min((cart[id] || 0) + 1, 99);
    saveCart(); syncCartUI();
    toast("اتضاف للسلة · " + pieces(cartCountN()));
  }
  function setQty(id, qty) {
    qty = parseInt(qty, 10);
    if (isNaN(qty) || qty < 1) delete cart[id]; else cart[id] = Math.min(qty, 99);
    saveCart(); syncCartUI(); renderCart(); renderStep2(); renderStep3();
  }
  function removeItem(id) {
    delete cart[id]; saveCart(); syncCartUI(); renderCart(); renderStep2(); renderStep3();
    toast("اتشال من السلة");
  }
  function syncCartUI() {
    var n = cartCountN(), t = subtotal();
    $("cartCount").hidden = n === 0;
    $("cartCount").textContent = n;
    $("cartBar").hidden = n === 0 || state.view !== "shop";
    $("cartBarCount").textContent = n + (n === 1 ? " منتج" : " منتجات");
    $("cartBarTotal").textContent = money(t);
    Array.prototype.forEach.call(document.querySelectorAll(".card"), function (c) {
      var id = c.dataset.id, q = cart[id] || 0;
      var badge = c.querySelector(".in-cart");
      if (badge) { badge.hidden = q === 0; badge.textContent = "×" + q + " في السلة"; }
      var b = c.querySelector(".btn-add");
      if (b) b.classList.toggle("has", q > 0);
    });
    var hc = $("cartHeadCount"); if (hc) hc.textContent = n ? pieces(n) : "";
  }

  /* ---------------- بحث وأقسام ---------------- */
  function makeChip(slug, label, n) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.dataset.cat = slug;
    b.setAttribute("aria-pressed", String(state.cat === slug));
    b.innerHTML = label + ' <span class="n">' + n + "</span>";
    b.addEventListener("click", function () { state.cat = slug; syncChips(); renderShop(); });
    return b;
  }
  function buildChips() {
    var counts = {};
    PRODUCTS.forEach(function (p) { counts[p.cat] = (counts[p.cat] || 0) + 1; });
    var frag = document.createDocumentFragment();
    frag.appendChild(makeChip("all", "الكل", PRODUCTS.length));
    CATEGORIES.forEach(function (c) { if (counts[c.slug]) frag.appendChild(makeChip(c.slug, c.label, counts[c.slug])); });
    $("chips").innerHTML = ""; $("chips").appendChild(frag);

    var dc = CATEGORIES.filter(function (c) { return counts[c.slug]; }).map(function (c) {
      return '<button type="button" class="dchip" data-cat="' + c.slug + '">' + c.label +
        ' <span class="n">' + counts[c.slug] + "</span></button>";
    }).join("");
    $("drawerCats").innerHTML = '<p class="drawer-title">الأقسام</p><div class="dchips">' + dc + "</div>";
  }
  function syncChips() {
    Array.prototype.forEach.call($("chips").children, function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.cat === state.cat));
    });
  }
  /* ترتيب المتجر: الفئة الأعلى سعرًا الأول، وبالتناوب بين الأقسام عشان الشبكة متنبقاش صف واحد متكرر */
  var CAT_TIER = { home: 0, kitchen: 1, bath: 1, phone: 1 };
  function shopOrder(list) {
    var tiers = [[], []];
    list.forEach(function (p) { tiers[CAT_TIER[p.cat] == null ? 1 : CAT_TIER[p.cat]].push(p); });
    var out = [];
    tiers.forEach(function (group) {
      var buckets = {};
      group.forEach(function (p) { (buckets[p.cat] = buckets[p.cat] || []).push(p); });
      var keys = Object.keys(buckets).sort(function (a, b) {
        return (CAT_PRIORITY[a] == null ? 99 : CAT_PRIORITY[a]) - (CAT_PRIORITY[b] == null ? 99 : CAT_PRIORITY[b]);
      });
      keys.forEach(function (k) { buckets[k].sort(function (a, b) { return b.price - a.price; }); });
      var moved = true;
      while (moved) {
        moved = false;
        keys.forEach(function (k) { var it = buckets[k].shift(); if (it) { out.push(it); moved = true; } });
      }
    });
    return out;
  }

  function currentList() {
    var q = normalize(state.q), terms = q ? q.split(" ").filter(Boolean) : [];
    var list = PRODUCTS.filter(function (p) {
      if (state.cat !== "all" && p.cat !== state.cat) return false;
      if (!terms.length) return true;
      return terms.every(function (t) { return p._hay.indexOf(t) !== -1; });
    });
    if (state.cat === "all" && !terms.length) list = shopOrder(list);
    return list;
  }
  function renderBundles() {
    var g = $("bundlesGrid"); if (!g) return;
    var frag = document.createDocumentFragment();
    BUNDLES.forEach(function (b) { frag.appendChild(card(b)); });
    g.innerHTML = ""; g.appendChild(frag);
  }
  function renderShop() {
    var list = currentList();
    var frag = document.createDocumentFragment();
    list.forEach(function (p) { frag.appendChild(card(p)); });
    $("grid").innerHTML = ""; $("grid").appendChild(frag);
    $("empty").hidden = list.length > 0;
    $("grid").hidden = list.length === 0;
    var catLabel = state.cat === "all" ? "" : " في «" + CAT_LABEL[state.cat] + "»";
    $("resultCount").innerHTML = state.q
      ? "<b>" + list.length + "</b> نتيجة لـ «" + escapeHtml(state.q.trim()) + "»" + catLabel + " من " + PRODUCTS.length + " منتج"
      : "<b>" + list.length + "</b> منتج" + (catLabel || " متاح للطلب الآن");
    $("clearSearch").hidden = !state.q;
    if ($("bundlesSec")) $("bundlesSec").hidden = !BUNDLES.length || !!(state.q || state.cat !== "all");
    syncCartUI();
  }

  /* ---------------- السلة: عرض ---------------- */
  function govOptions() {
    return SHIP.governorates.filter(function (g) { return !g.hidden; }).map(function (g) {
      return '<option value="' + escapeHtml(g.name) + '">' + escapeHtml(g.name) + "، " + g.rate + " ج.م</option>";
    }).join("");
  }
  function fillGovSelects() {
    if (gov && !govInfo(gov)) { gov = ""; try { localStorage.removeItem(GOV_KEY); } catch (e) {} }
    $("cartGov").innerHTML = '<option value="">اختار المحافظة</option>' + govOptions();
    $("fGov").innerHTML = '<option value="">اختار المحافظة</option>' + govOptions();
    if (gov) { $("cartGov").value = gov; $("fGov").value = gov; }
    updateAreaList();
  }

  function renderCart() {
    var lines = cartLines();
    $("cartEmpty").hidden = lines.length > 0;
    $("cartBody").hidden = lines.length === 0;
    if (!lines.length) { $("cartHeadCount").textContent = ""; return; }
    $("cartList").innerHTML = lines.map(function (l) {
      return '<li class="cart-item" data-id="' + l.p.id + '">' +
        '<img class="ci-img" src="' + l.p.img + '" alt="" loading="lazy" onerror="this.src=\'assets/placeholder.svg\'">' +
        '<div class="ci-main"><p class="ci-name">' + escapeHtml(l.p.name) + "</p>" +
        '<p class="ci-unit">' + money(l.p.price) + " للقطعة</p>" +
        '<div class="qty"><button type="button" class="qty-btn" data-act="dec" aria-label="قلل الكمية">−</button>' +
        '<input class="qty-in" type="number" min="1" max="99" inputmode="numeric" value="' + l.qty + '" aria-label="الكمية">' +
        '<button type="button" class="qty-btn" data-act="inc" aria-label="زود الكمية">+</button></div></div>' +
        '<div class="ci-side"><b class="ci-line">' + money(l.line) + "</b>" +
        '<button type="button" class="ci-del" data-act="del">احذف</button></div></li>';
    }).join("");

    var sub = subtotal(), ship = shippingCost(), tbd = shipTbd();
    $("sumSubtotal").textContent = money(sub);
    $("sumShipLabel").textContent = shipLabel();
    $("sumShip").textContent = tbd ? TBD_TXT : (ship === null ? "اختار المحافظة" : money(ship));
    $("sumTotalLabel").textContent = tbd ? "الإجمالي (بدون الشحن)" : "الإجمالي";
    $("sumTotal").textContent = (ship === null || tbd) ? money(sub) : money(sub + ship);
    $("cartHeadCount").textContent = pieces(cartCountN());

    var hint = $("shipHint");
    if (!SHIP.confirmed) {
      hint.innerHTML = "أسعار الشحن <b>مبدئية</b> وبتتأكد على واتساب قبل الشحن."; hint.hidden = false;
    } else if (tbd) {
      hint.innerHTML = "<b>" + escapeHtml(TBD_SINAI) + "</b>، والإجمالي اللي فوق بدون الشحن.";
      hint.hidden = false;
    } else { hint.hidden = true; }
  }

  /* ---------------- خطوات الطلب ---------------- */
  function setStep(n) {
    state.step = n;
    toastEl.classList.remove("show");
    [1, 2, 3].forEach(function (i) {
      $("coStep" + i).hidden = (i !== n);
      var s = document.querySelector('.step[data-step="' + i + '"]');
      s.classList.toggle("active", i === n);
      s.classList.toggle("done", i < n);
    });
    if (n === 2) renderStep2();
    if (n === 3) renderStep3();
    window.scrollTo(0, 0);
  }
  function renderStep2() {
    var sub = subtotal(), ship = shippingCost(), tbd = shipTbd();
    $("shipOptMeta").textContent = gov
      ? (tbd ? "محافظة " + gov + " · " + TBD_SINAI : "محافظة " + gov + " · ميعاد التوصيل بيتأكد بعد تأكيد الطلب")
      : "اختار المحافظة الأول";
    $("shipOptPrice").textContent = tbd ? "—" : (ship === null ? "—" : money(ship));
    $("s2Subtotal").textContent = money(sub);
    $("s2Ship").textContent = tbd ? TBD_TXT : (ship === null ? "—" : money(ship));
    $("s2TotalLabel").textContent = tbd ? "الإجمالي (بدون الشحن)" : "الإجمالي";
    $("s2Total").textContent = money(sub + (tbd ? 0 : (ship || 0)));
    var h = $("shipHint2");
    if (tbd) {
      h.innerHTML = "<b>" + escapeHtml(TBD_SINAI) + "</b>، والإجمالي اللي فوق بدون الشحن.";
      h.hidden = false;
    } else h.hidden = true;
    syncPaySplit();
  }
  function renderStep3() {
    $("coItems").innerHTML = cartLines().map(function (l) {
      return "<li><span>" + escapeHtml(l.p.name) + " <b>×" + l.qty + "</b></span><b>" + money(l.line) + "</b></li>";
    }).join("");
    var sub = subtotal(), tbd = shipTbd(), ship = tbd ? 0 : (shippingCost() || 0);
    $("coSubtotal").textContent = money(sub);
    $("coShip").textContent = tbd ? TBD_TXT : money(ship);
    $("coTotalLabel").textContent = tbd ? "الإجمالي (بدون الشحن)" : "الإجمالي";
    $("coTotal").textContent = money(sub + ship);
    $("rvName").textContent = $("fName").value.trim() || "—";
    $("rvPhone").textContent = $("fPhone").value.trim() || "—";
    $("rvGov").textContent = $("fGov").value || "—";
    $("rvAddr").textContent = composeAddr() || "—";
    if (pin) { $("rvMapRow").hidden = false; $("rvMap").href = mapUrlFor(pin); } else { $("rvMapRow").hidden = true; }
    $("rvEta").textContent = "بيتأكد على واتساب بعد تأكيد الطلب";
    $("rvEtaDates").textContent = "—";
    $("rvEtaDates").parentNode.hidden = true;
    var showPay = PAY === "wallet" && !tbd;
    $("coPaidRow").hidden = !showPay;
    $("coDueRow").hidden = !showPay;
    if (showPay) {
      $("coPaid").textContent = money(paidNow());
      $("coDue").textContent = money(dueNow() || 0);
    }
  }
  function setErr(id, msg) {
    var e = document.querySelector('.err[data-for="' + id + '"]');
    var f = $(id);
    if (e) e.textContent = msg || "";
    if (f) f.classList.toggle("bad", !!msg);
  }

  var pin = null, pinMap = null, pinMarker = null;
  /* ---------------- العنوان والموقع على الخريطة ---------------- */
  var AREAS = {
    "القاهرة": ["مدينة نصر","عين شمس","المطرية","مصر الجديدة","المعادي","حلوان","شبرا","الزيتون","حدائق القبة","الوايلي","وسط البلد","السيدة زينب","المقطم","النزهة","روض الفرج","عابدين","منشية ناصر","البساتين","دار السلام","المعصرة","التبين","15 مايو","الشروق","بدر","القاهرة الجديدة","الرحاب","مدينتي","المرج","السلام","شرابية","حدائق حلوان"],
    "الجيزة": ["الهرم","فيصل","الدقي","المهندسين","العجوزة","إمبابة","الوراق","بولاق الدكرور","الشيخ زايد","6 أكتوبر","حدائق الأهرام","كرداسة","أوسيم","منشأة القناطر","أبو النمرس","الحوامدية","البدرشين","العياط","الصف","أطفيح"],
    "الإسكندرية": ["سموحة","سيدي جابر","العجمي","المنتزه","العطارين","محرم بك","كرموز","غبريال","باكوس","سيدي بشر","كليوباترا","سبورتنج","الإبراهيمية","لوران","الشاطبي","المكس","الدخيلة","برج العرب","العامرية","الورديان"],
    "القليوبية": ["بنها","شبرا الخيمة","القناطر الخيرية","قليوب","الخانكة","كفر شكر","طوخ","شبين القناطر"],
    "الدقهلية": ["المنصورة","طلخا","ميت غمر","دكرنس","بلقاس","شربين","المنزلة","أجا","بني عبيد"],
    "الغربية": ["المحلة الكبرى","طنطا","كفر الزيات","زفتى","السنطة","بسيون","قطور"],
    "الشرقية": ["الزقازيق","العاشر من رمضان","بلبيس","أبو حماد","منيا القمح","فاقوس","ههيا","ديرب نجم"],
    "المنوفية": ["شبين الكوم","منوف","قويسنا","الباجور","أشمون","تلا","بركة السبع","السادات"],
    "البحيرة": ["دمنهور","كفر الدوار","إيتاي البارود","أبو حمص","رشيد","إدكو","كوم حمادة","المحمودية"],
    "الفيوم": ["الفيوم","سنورس","إطسا","طامية","أبشواي","يوسف الصديق"],
    "بورسعيد": ["الشرق","المناخ","الزهور","الجنوب","بورفؤاد"],
    "دمياط": ["دمياط","رأس البر","كفر سعد","فارسكور","الزرقا"],
    "الإسماعيلية": ["الإسماعيلية","فايد","القنطرة شرق","القنطرة غرب","التل الكبير"],
    "السويس": ["الأربعين","فيصل","عتاقة","الجناين"],
    "كفر الشيخ": ["كفر الشيخ","دسوق","فوه","مطوبس","بلطيم","سيدي سالم"],
  };
  function updateAreaList() {
    var g = $("fGov").value, list = AREAS[g] || [], dl = $("areaList");
    if (!dl) return;
    dl.innerHTML = list.map(function (a) { return '<option value="' + escapeHtml(a) + '"></option>'; }).join("");
  }
  function composeAddr() {
    var parts = [];
    var area = $("fArea").value.trim(), street = $("fStreet").value.trim();
    var b = $("fBuilding").value.trim(), fl = $("fFloor").value.trim();
    var apt = $("fApt").value.trim(), lm = $("fLandmark").value.trim();
    if (area) parts.push(area);
    if (street) parts.push(street);
    if (b) parts.push("عمارة " + b);
    if (fl) parts.push("دور " + fl);
    if (apt) parts.push("شقة " + apt);
    if (lm) parts.push("علامة: " + lm);
    var s = parts.join(" - ");
    $("fAddr").value = s;
    return s;
  }
  function fillAddrFromProfile() {
    $("fArea").value = profile.area || "";
    $("fStreet").value = profile.street || "";
    $("fBuilding").value = profile.building || "";
    $("fFloor").value = profile.floor || "";
    $("fApt").value = profile.apt || "";
    $("fLandmark").value = profile.landmark || "";
    if (profile.lat && profile.lng) { pin = { lat: profile.lat, lng: profile.lng }; syncPinUI(); }
    composeAddr();
  }
  /* مركز كل محافظة: مكان الدبوس الافتراضي لو المتصفح مش بيدينا الموقع */
  var GOV_CENTERS = {
    "القاهرة": { lat: 30.0444, lng: 31.2357 },
    "الجيزة": { lat: 30.0131, lng: 31.2089 },
    "الإسكندرية": { lat: 31.2001, lng: 29.9187 },
    "القليوبية": { lat: 30.4648, lng: 31.1837 },
    "الغربية": { lat: 30.8754, lng: 31.0335 },
    "الدقهلية": { lat: 31.0409, lng: 31.3785 },
    "الشرقية": { lat: 30.5877, lng: 31.5020 },
    "المنوفية": { lat: 30.5972, lng: 30.9876 },
    "كفر الشيخ": { lat: 31.1107, lng: 30.9388 },
    "البحيرة": { lat: 31.0341, lng: 30.4682 },
    "دمياط": { lat: 31.4165, lng: 31.8133 },
    "بورسعيد": { lat: 31.2653, lng: 32.3019 },
    "الإسماعيلية": { lat: 30.5965, lng: 32.2715 },
    "السويس": { lat: 29.9668, lng: 32.5498 },
    "الفيوم": { lat: 29.3084, lng: 30.8428 }
  };
  function mapUrlFor(p) { return "https://maps.google.com/?q=" + p.lat + "," + p.lng; }
  function parseMapsLink(v) {
    v = (v || "").trim();
    if (!v) return null;
    var m = /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/.exec(v) ||
            /[?&](?:q|ll|daddr|destination)=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/.exec(v) ||
            /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(v) ||
            /^(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(v);
    if (!m) return null;
    var lat = parseFloat(m[1]), lng = parseFloat(m[2]);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
  }
  function syncPinUI() {
    var note = $("pinNote"), clr = $("clearPin");
    if (!note) return;
    if (pin) {
      note.hidden = false;
      note.innerHTML = 'الموقع متسجل ✓ — <a href="' + mapUrlFor(pin) + '" target="_blank" rel="noopener">افتحه على الخريطة</a>';
      clr.hidden = false;
    } else { note.hidden = true; note.textContent = ""; clr.hidden = true; }
  }
  function setPin(lat, lng, keepZoom) {
    lat = Math.round(lat * 1e6) / 1e6; lng = Math.round(lng * 1e6) / 1e6;
    pin = { lat: lat, lng: lng };
    if (pinMap) {
      if (!pinMarker) {
        pinMarker = L.marker([lat, lng], { draggable: true }).addTo(pinMap);
        pinMarker.on("dragend", function () { var p = pinMarker.getLatLng(); setPin(p.lat, p.lng, true); });
      } else pinMarker.setLatLng([lat, lng]);
      if (!keepZoom) pinMap.setView([lat, lng], Math.max(pinMap.getZoom(), 16));
    }
    syncPinUI();
  }
  function openMapBlock() {
    if ($("mapWrap").hidden) {
      $("mapWrap").hidden = false;
      $("mapToggle").setAttribute("aria-expanded", "true");
      initPinMap();
    }
    if (!pin && !mapLocTried) { mapLocTried = true; setTimeout(attemptLocate, 60); }
  }
  var mapLocTried = false;
  function initPinMap() {
    if (!$("pinMap")) return;
    if (!window.L) {
      showGeoNote("الخريطة مش بتحمل في المتصفح ده. الصق لينك الموقع من جوجل مابس تحت، أو افتح المتجر في كروم أو سفاري.");
      return;
    }
    if (pinMap) return;
    var c = pin || { lat: 30.0444, lng: 31.2357 };
    pinMap = L.map("pinMap", { center: [c.lat, c.lng], zoom: pin ? 16 : 11, scrollWheelZoom: false });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(pinMap);
    pinMap.on("click", function (e) { setPin(e.latlng.lat, e.latlng.lng); });
    if (pin) setPin(pin.lat, pin.lng, true);
    pinMap.on("click", function () { hideGeoNote(); });
    setTimeout(function () { if (pinMap) pinMap.invalidateSize(); }, 80);
  }

  function validateStep1() {
    var ok = true;
    var name = $("fName").value.trim();
    var phone = $("fPhone").value.replace(/[\s-]/g, "");
    if (name.length < 3) { setErr("fName", "اكتب اسمك بالكامل"); ok = false; } else setErr("fName", "");
    if (!/^01[0125][0-9]{8}$/.test(phone)) { setErr("fPhone", "رقم موبايل مصري، 11 رقم ويبدأ بـ 01"); ok = false; } else setErr("fPhone", "");
    if (!$("fGov").value) { setErr("fGov", "اختار المحافظة"); ok = false; } else setErr("fGov", "");
    if ($("fArea").value.trim().length < 2) { setErr("fArea", "اكتب المنطقة أو الحي"); ok = false; } else setErr("fArea", "");
    if ($("fStreet").value.trim().length < 3) { setErr("fStreet", "اكتب اسم الشارع"); ok = false; } else setErr("fStreet", "");
    if ($("fBuilding").value.trim().length < 1) { setErr("fBuilding", "اكتب رقم العمارة"); ok = false; } else setErr("fBuilding", "");
    composeAddr();
    if (composeAddr().length > 500) { setErr("fStreet", "العنوان طويل أوي، اختصره شوية"); ok = false; }
    var em = ($("fEmail") && $("fEmail").value || "").trim();
    if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(em)) { setErr("fEmail", "الإيميل مش مظبوط، أو سيب الخانة فاضية"); ok = false; } else setErr("fEmail", "");
    return ok;
  }

  /* ---------------- رسالة الطلب ---------------- */
  function orderCode() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return "KZ-" + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + "-" +
      String(Math.floor(Math.random() * 9000) + 1000);
  }
  function orderMessage(data) {
    var lines = cartLines(), sub = subtotal(), tbd = shipTbd(data.gov), ship = tbd ? 0 : (shipCostFor(data.gov) || 0), total = sub + ship;
    var out = ["طلب جديد من " + STORE_NAME + "، " + data.code, "————————————"];
    lines.forEach(function (l, i) {
      out.push((i + 1) + ") " + l.p.name);
      out.push("   " + l.qty + " × " + money(l.p.price) + " = " + money(l.line) + "   [كود " + codeOf(l.p) + "]");
    });
    out.push("————————————");
    out.push("الإجمالي الفرعي: " + money(sub));
    if (tbd) {
      out.push("الشحن (" + data.gov + "): " + TBD_SINAI);
      out.push("الإجمالي: " + money(total) + " (بدون الشحن)");
    } else {
      out.push((SHIP.confirmed ? "الشحن" : "الشحن التقديري") + " (" + data.gov + "): " + money(ship));
      out.push("الإجمالي: " + money(total));
    }
    out.push("التوصيل: بيتأكد على واتساب بعد تأكيد الطلب.");
    out.push("————————————");
    out.push("الاستبدال والاسترجاع: ١٤ يوم من الاستلام والمنتج بحالته وبتغليفه، وبنحتاج نعرف سبب الإرجاع.");
    out.push("ولو فيه عيب كلّمنا في أول ١٤ يوم. ومصاريف شحن الإرجاع من غير عيب بتتخصم من المبلغ الراجع.");
    out.push("————————————");
    out.push("الاسم: " + data.name);
    out.push("الموبايل: " + data.phone);
    out.push("المحافظة: " + data.gov);
    out.push("المنطقة: " + data.area);
    out.push("العنوان: " + data.addr);
    if (data.mapUrl) out.push("الموقع على الخريطة: " + data.mapUrl);
    if (data.note) out.push("ملاحظات: " + data.note);
    if (PAY === "wallet") {
      var paidM = paidNow(), dueM = dueNow();
      out.push("الدفع: تحويل إنستاباي أو محفظة اتصالات" + (PAY_MODE === "deposit" ? " (عربون)" : ""));
      out.push("رقم التحويل: " + PAY_NUM);
      out.push("المبلغ المطلوب تحويله: " + (tbd ? "بيتحدد بعد تأكيد الشحن" : money(paidM)));
      if (!tbd && dueM > 0) out.push("الباقي عند الاستلام: " + money(dueM));
      out.push("متحولش قبل ما نأكدلك على واتساب إن الطلب متوفر. بعد التأكيد حوّل، وابعت صورة التحويل مع رقم الطلب، والشحن بيبدأ بعد تأكيد التحويل.");
    } else {
      out.push("الدفع: كاش عند الاستلام");
    }
    return out.join("\n");
  }
  function waUrl(text) { return "https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent(text); }
  function askUrl(p) { return waUrl("استفسار عن المنتج: " + p.name); }
  function supportUrl(text) { return waUrl(text || "استفسار أو شكوى عن المتجر"); }

  /* ---------------- التنقل ---------------- */
  var VIEWS = { shop: "viewShop", product: "viewProduct", cart: "viewCart", checkout: "viewCheckout", done: "viewDone", track: "viewTrack", receipt: "viewReceipt", account: "viewAccount", about: "viewAbout", contact: "viewContact" };
  function go(view) {
    state.view = view;
    toastEl.classList.remove("show");
    Object.keys(VIEWS).forEach(function (k) { $(VIEWS[k]).hidden = (k !== view); });
    $("cartBar").hidden = cartCountN() === 0 || view !== "shop";
    closeDrawer();
    window.scrollTo(0, 0);
    if (view === "cart") renderCart();
    if (view === "checkout") setStep(1);
    if (view === "account") renderAccount();
    if (view === "track") { $("trackResult").innerHTML = ""; }
    history.replaceState(null, "", "#/" + (view === "shop" ? "" : view));
    var head = $(VIEWS[view]) && $(VIEWS[view]).querySelector("h1");
    if (head && view !== "product") { head.setAttribute("tabindex", "-1"); head.focus({ preventScroll: true }); }
  }

  /* ---------------- صفحة المنتج ---------------- */
  function openProduct(id, noPush) {
    var p = BY_ID[id];
    if (!p) { toast("المنتج ده مش موجود"); go("shop"); return; }
    var img = $("prodImg");
    img.src = p.img; img.alt = p.name;
    img.onerror = function () { img.src = "assets/placeholder.svg"; };
    $("prodCat").textContent = CAT_LABEL[p.cat] || "";
    $("prodCrumb").textContent = "المتجر / " + (CAT_LABEL[p.cat] || "منتجات");
    $("prodName").textContent = p.name;
    var pd = $("prodDesc");
    if (pd) { if (p.desc) { pd.textContent = p.desc; pd.hidden = false; } else { pd.textContent = ""; pd.hidden = true; } }
    $("prodPrice").textContent = p.price;
    $("prodAsk").href = askUrl(p);
    var bl = $("prodBundle");
    if (p.bundle) {
      bl.hidden = false;
      bl.innerHTML = '<li class="bundle-head"><span>الباقة فيها</span><span>السعر لوحده</span></li>' +
        p.items.map(function (id) {
          var it = BY_ID[id];
          return "<li><span>" + escapeHtml(it.name) + "</span><b>" + money(it.price) + "</b></li>";
        }).join("") +
        '<li class="bundle-total"><span>مجموعهم لو اشتريتهم لوحدهم</span><b>' + money(p.retail) + "</b></li>";
    } else {
      bl.hidden = true; bl.innerHTML = "";
    }
    $("prodFacts").innerHTML = (p.bundle ? [
      "الدفع كاش عند الاستلام، والشحن بيتحسب في السلة حسب المحافظة وبيتدفع للمندوب",
      "الضمان على المورد، ومدته بتختلف من منتج للتاني"
    ] : [
      "الدفع كاش عند الاستلام",
      "الشحن بيتحسب في السلة حسب المحافظة، وبيتدفع للمندوب عند الاستلام",
      "الضمان على المورد، ومدته بتختلف من منتج للتاني"
    ]).map(function (t) { return "<li>" + t + "</li>"; }).join("");
    $("prodNote").innerHTML = p.bundle
      ? '<b>قبل ما تطلب</b><p>سعر الباقة هو سعر الباقة، والتوصيل بيتحسب في السلة حسب المحافظة وبيتدفع للمندوب عند الاستلام. لو محتاج تفاصيل عن أي حاجة جوه الباقة، كلّمنا على واتساب وقولنا كود الباقة ' + escapeHtml(p.id) + ".</p>"
      : '<b>قبل ما تطلب</b><p>الصور من مورد المنتج، وممكن يبان عليها العلامة المائية بتاعته. لو محتاج صورة أو مقاس أو تفاصيل تانية، كلّمنا على واتساب وقولنا اسم المنتج.</p>';
    var addBtn = $("prodAdd");
    addBtn.onclick = function () { addToCart(p.id); toast("اتضاف للسلة"); };
    go("product");
    if (!noPush) history.pushState({ product: id }, "", "#/product/" + encodeURIComponent(id));
    window.scrollTo(0, 0);
    $("prodName").focus({ preventScroll: true });
  }
  window.addEventListener("popstate", function () {
    var m = /^#\/product\/(.+)$/.exec(location.hash || "");
    if (m) { openProduct(decodeURIComponent(m[1]), true); return; }
    var rc = /^#\/receipt\/(.+)$/.exec(location.hash || "");
    if (rc) { openReceipt(decodeURIComponent(rc[1]), true); return; }
    go("shop");
  });
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest ? e.target.closest("[data-receipt]") : null;
    if (!t) return;
    e.preventDefault();
    openReceipt(t.getAttribute("data-receipt"));
  });

  /* ---------------- القائمة الجانبية ---------------- */
  function openDrawer() {
    $("drawer").classList.add("open");
    $("drawer").setAttribute("aria-hidden", "false");
    $("drawerScrim").hidden = false;
    $("menuBtn").setAttribute("aria-expanded", "true");
    document.body.classList.add("no-scroll");
  }
  function closeDrawer() {
    $("drawer").classList.remove("open");
    $("drawer").setAttribute("aria-hidden", "true");
    $("drawerScrim").hidden = true;
    $("menuBtn").setAttribute("aria-expanded", "false");
    document.body.classList.remove("no-scroll");
  }

  /* ---------------- تتبع وحساب ---------------- */
  function findOrder(code) {
    var c = normalize(code).toUpperCase().replace(/\s/g, "");
    for (var i = 0; i < orders.length; i++) {
      if (normalize(orders[i].code).toUpperCase().replace(/\s/g, "") === c) return orders[i];
    }
    return null;
  }
  function statusCardHTML(o) {
    var s = o.status || "processing";
    var out = '<div class="panel status-card st-' + s + '">' +
      '<div class="status-head"><span class="status-pill">' + escapeHtml(statusLabel(s)) + "</span>" +
      "<b>حالة الطلب: " + escapeHtml(statusLabel(s)) + "</b></div>";
    if (s === "shipped") {
      out += '<p class="status-detail">الطلب اتسجل عند المورد واتشحن، وميعاد الوصول بيتأكد على واتساب.</p>';
    } else if (s === "delivered") {
      out += '<p class="status-detail">الطلب وصل. لو فيه أي مشكلة كلّمنا على واتساب.</p>';
    } else if (s === "canceled") {
      out += '<p class="status-detail">الطلب اتلغى. لو ده مش متوقع كلّمنا على واتساب.</p>';
    } else {
      out += '<p class="status-detail">استلمنا طلبك، ولسه بيتسجل عند المورد. بنأكد الطلب والتوفر على واتساب، وأول ما يتشحن هتلاقي الحالة هنا اتغيرت.</p>';
    }
    out += '<small>الحالة دي بيحددها المتجر. مفيش تتبع لحظي من شركة الشحن على الموقع.</small></div>';
    return out;
  }
  /* ---------------- إيصال الطلب ---------------- */
  function payLabel(p, mode) {
    if (p !== "wallet") return "كاش عند الاستلام";
    return "تحويل إنستاباي أو محفظة اتصالات" + (mode === "deposit" ? " (عربون)" : "");
  }
  function receiptHTML(o) {
    var rows = (o.items || []).map(function (it) {
      return "<tr><td>" + escapeHtml(it.name) + "</td>" +
        '<td class="rc-num">' + it.qty + "</td>" +
        '<td class="rc-num">' + money(it.price) + "</td>" +
        '<td class="rc-num">' + money(it.price * it.qty) + "</td></tr>";
    }).join("");
    return '<article class="receipt" id="receiptCard">' +
      '<header class="rc-head"><div class="rc-logo">كنزاوي</div>' +
      '<div class="rc-tag">حاجات البيت والمطبخ</div>' +
      '<h2 class="rc-title">إيصال طلب</h2></header>' +
      '<div class="rc-grid">' +
      '<div><span>رقم الطلب</span><b dir="ltr">' + escapeHtml(o.code) + "</b></div>" +
      '<div><span>التاريخ</span><b>' + escapeHtml(o.date || "") + "</b></div>" +
      '<div class="rc-wide"><span>الدفع</span><b>' + payLabel(o.pay, o.payMode) + "</b></div>" +
      (o.pay === "wallet" ? '<div class="rc-wide"><span>حالة الدفع</span><b>' + (o.transferPaid ? "التحويل اتأكد" : "مستني تأكيد التحويل على واتساب") + "</b></div>" : "") +
      "</div>" +
      '<div class="rc-grid rc-buyer">' +
      '<div><span>الاسم</span><b>' + escapeHtml(o.name || "") + "</b></div>" +
      '<div><span>الموبايل</span><b dir="ltr">' + escapeHtml(o.phone || "") + "</b></div>" +
      '<div class="rc-wide"><span>العنوان</span><b>' + escapeHtml((o.addr || "") + (o.gov ? " - " + o.gov : "")) + "</b></div>" +
      "</div>" +
      '<table class="rc-items"><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + rows + "</tbody></table>" +
      '<div class="rc-totals">' +
      '<div><span>الإجمالي الفرعي</span><b>' + money(o.subtotal) + "</b></div>" +
      '<div><span>الشحن (' + escapeHtml(o.gov || "") + ")</span><b>" + (o.shipTbd ? TBD_TXT : money(o.ship)) + "</b></div>" +
      '<div class="rc-grand"><span>' + (o.shipTbd ? "الإجمالي (بدون الشحن)" : "الإجمالي") + "</span><b>" + money(o.total) + "</b></div>" +
      (o.pay === "wallet" ? '<div><span>المدفوع دلوقتي</span><b>' + money(o.paidAmount || 0) + "</b></div>" +
        '<div><span>الباقي عند الاستلام</span><b>' + money(o.dueAmount || 0) + "</b></div>" : "") +
      "</div>" +
      '<div class="rc-policy"><b>الاستبدال والاسترجاع</b>' +
      RETURN_LINES.map(function (t) { return "<p>" + t + "</p>"; }).join("") + "</div>" +
      '<p class="rc-foot">ده إيصال طلب من متجر كنزاوي، ومكتوب من بيانات الطلب نفسه. احتفظ برقم الطلب.</p>' +
      "</article>" +
      '<div class="rc-actions no-print">' +
      '<button class="btn-primary" type="button" id="rcPrint">اطبع أو احفظ PDF</button>' +
      '<button class="btn-ghost" type="button" id="rcBack">→ رجوع للطلب</button>' +
      "</div>";
  }
  function showReceiptView() {
    state.view = "receipt";
    Object.keys(VIEWS).forEach(function (k) { $(VIEWS[k]).hidden = (k !== "receipt"); });
    $("cartBar").hidden = true;
    closeDrawer();
    window.scrollTo(0, 0);
  }
  function receiptMissing(code) {
    $("receiptBody").innerHTML = '<div class="panel note-panel"><b>مفيش إيصال بالرقم ده على الجهاز ده</b>' +
      "<p>الإيصال بيتبني من بيانات الطلب. افتحه من الجهاز اللي عملت عليه الطلب، أو من حسابك على المتجر لو الطلب متسجل عليه.</p>" +
      '<p>ولو محتاجه على جهاز تاني، كلّمنا على واتساب وقولنا رقم الطلب <b dir="ltr">' + escapeHtml(code) + "</b> وهنبعتلك نسخة.</p></div>";
  }
  function renderReceipt(o) {
    $("receiptBody").innerHTML = receiptHTML(o);
    var p = $("rcPrint");
    if (p) p.onclick = function () { window.print(); };
    var b = $("rcBack");
    if (b) b.onclick = function () { $("trackCode").value = o.code; go("track"); doTrack(); };
  }
  function openReceipt(code, noPush) {
    code = String(code || "").trim();
    showReceiptView();
    if (!noPush) history.pushState({ receipt: code }, "", "#/receipt/" + encodeURIComponent(code));
    var local = findOrder(code);
    if (local) { renderReceipt(local); return; }
    var s = acSession();
    if (window.KZ_DB && s) {
      $("receiptBody").innerHTML = '<div class="panel note-panel"><b>بنجهز الإيصال…</b><p>ثانية واحدة.</p></div>';
      window.KZ_DB.listMyOrders().then(function (list) {
        var want = code.toUpperCase();
        var hit = (list || []).filter(function (x) { return String(x.code || "").trim().toUpperCase() === want; })[0];
        if (hit) renderReceipt(hit); else receiptMissing(code);
      }).catch(function () { receiptMissing(code); });
      return;
    }
    receiptMissing(code);
  }

  function statusOnlyHTML(code, s, d, t) {
    var o = { code: code, status: s, statusDays: (d === null || d === "" ? null : parseInt(d, 10)), statusAt: t || null };
    return '<div class="panel totals"><div class="review-row"><span>رقم الطلب</span><b>' + escapeHtml(code) + "</b></div></div>" +
      statusCardHTML(o) + RETURN_POLICY +
      '<div class="panel note-panel"><b>ده لينك حالة الطلب</b><p>افتح «حسابي» لو عندك حساب على المتجر وهتلاقي طلباتك وتفاصيلها، أو كلّمنا على واتساب وقولنا رقم الطلب.</p></div>';
  }
  function orderCardHTML(o) {
    var items = o.items.map(function (it) {
      return "<li><span>" + escapeHtml(it.name) + " <b>×" + it.qty + "</b></span><b>" + money(it.price * it.qty) + "</b></li>";
    }).join("");
    return '<div class="panel totals">' +
      '<div class="review-row"><span>رقم الطلب</span><b>' + escapeHtml(o.code) + "</b></div>" +
      '<div class="review-row"><span>تاريخ الطلب</span><b>' + escapeHtml(o.date) + "</b></div>" +
      '<ul class="co-items">' + items + "</ul>" +
      '<div class="trow"><span>الإجمالي الفرعي</span><b>' + money(o.subtotal) + "</b></div>" +
      '<div class="trow"><span>الشحن (' + escapeHtml(o.gov) + ")</span><b>" + (o.shipTbd ? TBD_TXT : money(o.ship)) + "</b></div>" +
      '<div class="trow grand"><span>' + (o.shipTbd ? "الإجمالي (بدون الشحن)" : "الإجمالي") + "</span><b>" + money(o.total) + "</b></div>" +
      (o.pay === "wallet" ? '<div class="trow"><span>المدفوع دلوقتي (تحويل)</span><b>' + money(o.paidAmount || 0) + "</b></div>" +
        '<div class="trow"><span>الباقي عند الاستلام</span><b>' + money(o.dueAmount || 0) + "</b></div>" : "") +
      '<div class="review-row" style="margin-top:10px"><span>العنوان</span><b>' + escapeHtml(o.addr) + "</b></div>" +
      '<div class="review-row"><span>التوصيل</span><b>بيتأكد على واتساب بعد تأكيد الطلب</b></div>' +
      "</div>" +
      '<div class="order-actions"><button class="btn-ghost" type="button" data-receipt="' + escapeHtml(o.code) + '">افتح الإيصال</button></div>' +
      statusCardHTML(o) + RETURN_POLICY + "</div>";
  }
  /* ---------------- حساب العميل (Supabase auth) ---------------- */
  var AC = { mode: "in", busy: false };
  var ORDER_BUSY = false, LAST_WA = "";
  function coErr(msg) {
    var el = $("coErr"), wa = $("coWaFallback");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    if (wa) wa.hidden = !msg;
  }
  function acSession() { return (window.KZ_DB && window.KZ_DB.getSession()) || null; }
  function setAcMsg(txt, bad) {
    var el = $("acMsg"); if (!el) return;
    el.textContent = txt || "";
    el.style.color = bad ? "#b4552a" : "";
  }
  function setAcMode(mode) {
    AC.mode = mode;
    $("acFormTitle").textContent = mode === "up" ? "حساب جديد" : "تسجيل الدخول";
    $("acSubmit").textContent = mode === "up" ? "إنشاء الحساب" : "دخول";
    $("acToggle").textContent = mode === "up" ? "عندي حساب بالفعل — دخول" : "معنديش حساب — أعمل حساب جديد";
    $("acPassInput").setAttribute("autocomplete", mode === "up" ? "new-password" : "current-password");
    if ($("dacSubmit")) $("dacSubmit").textContent = mode === "up" ? "إنشاء الحساب" : "دخول";
    if ($("dacToggle")) $("dacToggle").textContent = mode === "up" ? "عندي حساب بالفعل — دخول" : "معنديش حساب — أعمل حساب جديد";
    if ($("dacPassInput")) $("dacPassInput").setAttribute("autocomplete", mode === "up" ? "new-password" : "current-password");
  }
  var SOCIAL = { google: false, facebook: false };  /* بتتفتح لما مزوّد جوجل/فيسبوك يتفعّل في Supabase */
  function syncSocial() {
    [["dacGoogle", "google"], ["acGoogle", "google"], ["dacFacebook", "facebook"], ["acFacebook", "facebook"]].forEach(function (p) {
      var el = $(p[0]); if (el) el.hidden = !SOCIAL[p[1]];
    });
  }
  function syncAccountUI() {
    var s = acSession();
    if ($("dacOut")) $("dacOut").hidden = !!s;
    if ($("dacIn")) $("dacIn").hidden = !s;
    if (s) {
      var nm = String((profile && profile.name) || "").trim();
      if (nm === "زائر") nm = "";
      if ($("dacName")) $("dacName").textContent = nm || String(s.email || "").split("@")[0] || "—";
      if ($("dacEmail")) $("dacEmail").textContent = s.email || "";
    }
    syncSocial();
    return s;
  }
  function setDacMsg(txt, bad) {
    var el = $("dacMsg"); if (!el) return;
    el.textContent = txt || "";
    el.style.color = bad ? "#b4552a" : "";
  }
  function loadServerProfile() {
    if (!acSession() || !window.KZ_DB) return Promise.resolve(null);
    return window.KZ_DB.getMyProfile().then(function (row) {
      if (!row) return null;
      ["name", "phone", "gov", "area", "street", "building", "floor", "apt", "landmark"].forEach(function (k) {
        if (row[k]) profile[k] = row[k];
      });
      profile.addr = [profile.area, profile.street, profile.building ? "عمارة " + profile.building : "",
        profile.floor ? "دور " + profile.floor : "", profile.apt ? "شقة " + profile.apt : "",
        profile.landmark ? "علامة: " + profile.landmark : ""].filter(Boolean).join(" - ") || profile.addr || "";
      save(PROF_KEY, profile);
      if ($("viewCheckout") && !$("viewCheckout").hidden) fillAddrFromProfile();
      if (profile.name && $("fName") && !$("fName").value) { $("fName").value = profile.name; $("fPhone").value = profile.phone || ""; }
      return row;
    }).catch(function () { return null; });
  }
  function doAuth(email, pass, mode, onMsg, btn) {
    if (!window.KZ_DB) { onMsg("مفيش اتصال بالسيرفر دلوقتي، جرّب تاني", true); return Promise.resolve(); }
    if (btn) btn.disabled = true;
    onMsg("ثانية…");
    var p = mode === "up" ? window.KZ_DB.signUp(email, pass) : window.KZ_DB.signIn(email, pass);
    return p.then(function () {
      onMsg("");
      var fe = $("fEmail"); if (fe && !fe.value) fe.value = email;
      return loadServerProfile().catch(function () { return null; });
    }).then(function () {
      renderAccount(); syncAccountUI();
      if ($("dacForm")) $("dacForm").hidden = true;
      if ($("drawer") && $("drawer").getAttribute("aria-hidden") === "false") closeDrawer();
      toast(mode === "up" ? "اتعمل الحساب، أهلاً بيك" : "أهلاً بيك تاني");
    }).catch(function (e) {
      var m = (e && e.message) || "مش قادر أكمل";
      if (/invalid login credentials/i.test(m)) m = "الإيميل أو كلمة السر غلط";
      else if (/already registered|already been registered/i.test(m)) m = "الإيميل ده متسجل قبل كده، جرّب تسجيل الدخول";
      onMsg(m, true);
    }).then(function () { if (btn) btn.disabled = false; });
  }
  function submitPageAuth() {
    var email = (($("acEmailInput").value || "").trim()).toLowerCase();
    var pass = $("acPassInput").value || "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { setAcMsg("اكتب إيميل صح", true); $("acEmailInput").focus(); return; }
    if (pass.length < 6) { setAcMsg("كلمة السر ٦ حروف على الأقل", true); $("acPassInput").focus(); return; }
    if (AC.busy) return;
    AC.busy = true;
    doAuth(email, pass, AC.mode, setAcMsg, $("acSubmit")).then(function () { AC.busy = false; $("acPassInput").value = ""; });
  }
  function submitDrawerAuth() {
    var email = (($("dacEmailInput").value || "").trim()).toLowerCase();
    var pass = $("dacPassInput").value || "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { setDacMsg("اكتب إيميل صح", true); $("dacEmailInput").focus(); return; }
    if (pass.length < 6) { setDacMsg("كلمة السر ٦ حروف على الأقل", true); $("dacPassInput").focus(); return; }
    if (AC.busy) return;
    AC.busy = true;
    doAuth(email, pass, AC.mode, setDacMsg, $("dacSubmit")).then(function () { AC.busy = false; $("dacPassInput").value = ""; });
  }
  function doLogout() {
    if (window.KZ_DB) window.KZ_DB.signOut();
    if ($("fEmail")) $("fEmail").value = "";
    setAcMsg(""); setDacMsg("");
    if ($("dacForm")) $("dacForm").hidden = true;
    renderAccount(); syncAccountUI();
    toast("خرجت من الحساب");
  }
  function acDate(o) {
    var d = o.createdAt ? new Date(o.createdAt) : null;
    if (!d || isNaN(d.getTime())) return o.date || "";
    var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
    return fmtDate(d) + " " + d.getFullYear() + " · " + hh + ":" + mm;
  }
  function loadMyOrders() {
    var box = $("acOnlineOrders");
    if (!box) return;
    if (!acSession()) { box.innerHTML = ""; return; }
    box.innerHTML = '<li class="muted">بنجيب طلباتك…</li>';
    window.KZ_DB.claimOrders().catch(function () { return 0; })
      .then(function () { return window.KZ_DB.listMyOrders(); })
      .then(function (rows) {
        var spent = 0, i;
        for (i = 0; i < rows.length; i++) spent += (rows[i].total || 0);
        if ($("acStats")) $("acStats").hidden = false;
        if ($("acStatOrders")) $("acStatOrders").textContent = rows.length;
        if ($("acStatSpent")) $("acStatSpent").textContent = money(spent);
        if ($("acStatLast")) $("acStatLast").textContent = rows.length ? statusLabel(rows[0].status) : "—";
        if (!rows || !rows.length) { box.innerHTML = '<li class="muted">مفيش طلبات في حسابك لحد الآن.</li>'; return; }
        box.innerHTML = rows.map(function (o) {
          var items = (o.items || []).map(function (it) { return escapeHtml(it.name) + " ×" + it.qty; }).join("، ");
          return '<li><div><b>' + escapeHtml(o.code) + "</b><small>" + escapeHtml(acDate(o)) + " · " + items +
            '</small><small>' + money(o.total) + " · " + escapeHtml(statusLabel(o.status)) + "</small></div>" +
            '<button type="button" class="btn-mini" data-track="' + escapeHtml(o.code) + '">تتبع</button></li>';
        }).join("");
      })
      .catch(function (e) { box.innerHTML = '<li class="muted">' + escapeHtml((e && e.message) || "مش قادر أجيب الطلبات") + "</li>"; });
  }
  function renderAccount() {
    $("acName").textContent = profile.name || "—";
    $("acPhone").textContent = profile.phone || "—";
    $("acGov").textContent = profile.gov || "—";
    $("acAddr").textContent = profile.addr || "—";
    var list = orders.slice().reverse();
    $("acOrders").innerHTML = list.length
      ? list.map(function (o) {
          return '<li><div><b>' + escapeHtml(o.code) + "</b><small>" + escapeHtml(o.date) + " · " + o.items.length +
            " صنف · " + money(o.total) + "</small></div>" +
            '<button type="button" class="btn-mini" data-track="' + escapeHtml(o.code) + '">تفاصيل</button></li>';
        }).join("")
      : '<li class="muted">مفيش طلبات على الجهاز ده لحد الآن.</li>';
    $("acArea").textContent = profile.area || "—";
    var streetLine = [profile.street, profile.building ? "عمارة " + profile.building : "",
      profile.floor ? "دور " + profile.floor : "", profile.apt ? "شقة " + profile.apt : ""].filter(Boolean).join(" · ");
    $("acStreet").textContent = streetLine || "—";
    $("acLandmark").textContent = profile.landmark || "—";
    if (profile.lat && profile.lng) {
      $("acMapRow").hidden = false;
      $("acMap").href = mapUrlFor({ lat: Number(profile.lat), lng: Number(profile.lng) });
    } else { $("acMapRow").hidden = true; }
    var s = syncAccountUI();
    $("acIn").hidden = !s;
    $("acOut").hidden = !!s;
    if (!s) { setAcMode(AC.mode); return; }
    $("acEmail").textContent = s.email || "—";
    if ($("acPhoneInput") && !$("acPhoneInput").value) $("acPhoneInput").value = profile.phone || "";
    loadMyOrders();
  }

  function openDacForm(mode) {
    setAcMode(mode);
    $("dacForm").hidden = false;
    $("dacOut").hidden = true;
    setDacMsg("");
    setTimeout(function () { if ($("dacEmailInput")) $("dacEmailInput").focus(); }, 80);
  }
  $("dacOpenIn").addEventListener("click", function () { openDacForm("in"); });
  $("dacOpenUp").addEventListener("click", function () { openDacForm("up"); });
  $("dacCancel").addEventListener("click", function () { $("dacForm").hidden = true; setDacMsg(""); syncAccountUI(); });
  $("dacToggle").addEventListener("click", function () { setAcMode(AC.mode === "up" ? "in" : "up"); setDacMsg(""); });
  $("dacSubmit").addEventListener("click", submitDrawerAuth);
  $("dacPassInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); submitDrawerAuth(); } });
  $("dacLogout").addEventListener("click", doLogout);
  [["dacGoogle", "google"], ["acGoogle", "google"], ["dacFacebook", "facebook"], ["acFacebook", "facebook"]].forEach(function (p) {
    var el = $(p[0]);
    if (el) el.addEventListener("click", function () { if (window.KZ_DB) window.KZ_DB.oauth(p[1]); });
  });
  $("acToggle").addEventListener("click", function () { setAcMode(AC.mode === "up" ? "in" : "up"); setAcMsg(""); });
  $("acPassInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("acSubmit").click(); } });
  $("acSubmit").addEventListener("click", submitPageAuth);
  $("acLogout").addEventListener("click", doLogout);
  $("acSavePhone").addEventListener("click", function () {
    var ph = ($("acPhoneInput").value || "").replace(/[\s-]/g, "");
    if (!/^01[0125][0-9]{8}$/.test(ph)) { $("acClaimNote").textContent = "اكتب رقم موبايل مصري صح (11 رقم)"; return; }
    $("acClaimNote").textContent = "بندوّر على طلباتك…";
    window.KZ_DB.saveMyProfile({ phone: ph }).then(function () {
      return window.KZ_DB.claimOrders();
    }).then(function (n) {
      $("acClaimNote").textContent = n ? ("ارتبط " + n + " طلب بحسابك") : "مفيش طلبات قديمة بالرقم ده";
      loadMyOrders();
    }).catch(function (e) { $("acClaimNote").textContent = (e && e.message) || "حصلت مشكلة، جرّب تاني"; });
  });

  /* ---------------- أحداث ---------------- */
  var t;
  $("search").addEventListener("input", function () {
    state.q = $("search").value;
    if (state.q.trim() && state.cat !== "all") { state.cat = "all"; syncChips(); }
    clearTimeout(t); t = setTimeout(renderShop, 90);
  });
  $("search").addEventListener("keydown", function (e) {
    if (e.key === "Escape") { $("search").value = ""; state.q = ""; renderShop(); }
  });
  $("clearSearch").addEventListener("click", function () { $("search").value = ""; state.q = ""; renderShop(); $("search").focus(); });
  $("resetFilters").addEventListener("click", function () { state.q = ""; state.cat = "all"; $("search").value = ""; syncChips(); renderShop(); });

  $("menuBtn").addEventListener("click", openDrawer);
  $("drawerClose").addEventListener("click", closeDrawer);
  $("drawerScrim").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrawer(); });

  $("drawerCats").addEventListener("click", function (e) {
    var b = e.target.closest(".dchip");
    if (!b) return;
    state.cat = b.dataset.cat; state.q = ""; $("search").value = "";
    syncChips(); go("shop"); renderShop();
    document.querySelector(".chips").scrollIntoView({ block: "start" });
  });

  document.addEventListener("click", function (e) {
    var pr = e.target.closest("[data-prod]");
    if (pr) { e.preventDefault(); openProduct(pr.dataset.prod); return; }
    var g = e.target.closest("[data-go]");
    if (g) { go(g.dataset.go); return; }
    var tr = e.target.closest("[data-track]");
    if (tr) { $("trackCode").value = tr.dataset.track; go("track"); doTrack(); }
  });

  $("cartBtn").addEventListener("click", function () { go("cart"); });
  $("cartBarBtn").addEventListener("click", function () { go("cart"); });
  $("toCheckout").addEventListener("click", function () {
    if (!cartCountN()) { toast("السلة فاضية"); return; }
    if (!gov) { toast("اختار المحافظة الأول"); $("cartGov").focus(); return; }
    $("fGov").value = gov;
    go("checkout");
  });

  $("cartList").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]"); if (!btn) return;
    var id = btn.closest(".cart-item").dataset.id, q = cart[id] || 1;
    if (btn.dataset.act === "inc") setQty(id, q + 1);
    else if (btn.dataset.act === "dec") setQty(id, q - 1);
    else removeItem(id);
  });
  $("cartList").addEventListener("change", function (e) {
    var inp = e.target.closest(".qty-in"); if (!inp) return;
    setQty(inp.closest(".cart-item").dataset.id, inp.value);
  });
  $("cartGov").addEventListener("change", function () {
    gov = $("cartGov").value; $("fGov").value = gov; saveCart(); renderCart();
  });
  $("fGov").addEventListener("change", function () {
    gov = $("fGov").value; $("cartGov").value = gov; saveCart(); syncPayUI(); updateAreaList();
  });

  ["fName", "fPhone", "fEmail", "fArea", "fStreet", "fBuilding", "fFloor", "fApt", "fLandmark", "fMapLink", "fNote"].forEach(function (id) {
    $(id).addEventListener("keydown", function (e) {
      if (e.key === "Enter" && id !== "fNote") { e.preventDefault(); $("toStep2").click(); }
    });
  });
  $("prodBack").addEventListener("click", function () { go("shop"); });
  /* ---------------- خريطة تحديد الموقع ---------------- */
  $("mapToggle").addEventListener("click", function () {
    if ($("mapWrap").hidden) { openMapBlock(); } else {
      $("mapWrap").hidden = true; this.setAttribute("aria-expanded", "false");
    }
  });
  var GEO_FAIL = "المتصفح مش بيدينا موقعك، فحطينا الدبوس على مركز المحافظة. اسحبه لمكانك بالظبط، أو افتح المتجر في كروم أو سفاري.";
  var locTimer = null;
  function showGeoNote(msg) {
    var n = $("geoNote");
    if (!n) return;
    n.hidden = false;
    n.textContent = msg;
  }
  function hideGeoNote() { var n = $("geoNote"); if (n) { n.hidden = true; n.textContent = ""; } }
  function centrePin() {
    var c = GOV_CENTERS[gov] || GOV_CENTERS["القاهرة"];
    openMapBlock();
    setPin(c.lat, c.lng);
    showGeoNote(GEO_FAIL);
    toast("حطينا الدبوس على مركز المحافظة، اسحبه لمكانك");
  }
  function attemptLocate() {
    openMapBlock();
    if (!navigator.geolocation || !window.isSecureContext) { centrePin(); return; }
    clearTimeout(locTimer);
    locTimer = setTimeout(function () { if (!pin) centrePin(); }, 5000);
    navigator.geolocation.getCurrentPosition(function (pos) {
      clearTimeout(locTimer);
      hideGeoNote();
      setPin(pos.coords.latitude, pos.coords.longitude);
      toast("تم تحديد موقعك");
    }, function () {
      clearTimeout(locTimer);
      if (!pin) centrePin();
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }
  $("useMyLoc").addEventListener("click", function () { attemptLocate(); });
  $("clearPin").addEventListener("click", function () {
    pin = null;
    if (pinMarker && pinMap) { pinMap.removeLayer(pinMarker); pinMarker = null; }
    syncPinUI(); toast("اتمسح الموقع");
  });
  $("fMapLink").addEventListener("change", function () {
    var p = parseMapsLink(this.value);
    if (!p) { setErr("fMapLink", "مش قادر أطلع الموقع من اللينك، جرّب لينك تاني أو حدد على الخريطة"); return; }
    setErr("fMapLink", ""); openMapBlock(); hideGeoNote(); setPin(p.lat, p.lng); toast("تم تحديد الموقع من اللينك");
  });
  ["fArea", "fStreet", "fBuilding", "fFloor", "fApt", "fLandmark"].forEach(function (id) {
    if ($(id)) $(id).addEventListener("input", composeAddr);
  });

  $("toStep2").addEventListener("click", function () {
    if (!validateStep1()) { toast("راجع البيانات الناقصة"); return; }
    gov = $("fGov").value; saveCart();
    setStep(2);
  });
  $("toStep3").addEventListener("click", function () { setStep(3); });
  $("editStep1").addEventListener("click", function () { coErr(""); setStep(1); });
  if ($("coWaFallback")) $("coWaFallback").addEventListener("click", function () {
    if (!LAST_WA) return;
    window.open(LAST_WA, "_blank");
    coErr("");
    toast("لو الرسالة اتبعتت، المتجر هيأكد الطلب على واتساب");
  });
  $("coBack").addEventListener("click", function () {
    if (state.step > 1) setStep(state.step - 1); else go("cart");
  });
  Array.prototype.forEach.call(document.querySelectorAll(".step"), function (s) {
    s.addEventListener("click", function () {
      var n = parseInt(s.dataset.step, 10);
      if (n < state.step) setStep(n);
    });
  });

  $("sendOrder").addEventListener("click", function () {
    if (ORDERS_PAUSED) {
      coErr("استقبال الطلبات واقف مؤقتًا لحد ما نتأكد من التوفر. كلّمنا على واتساب ونرتبهالك.");
      toast("الطلبات واقفة مؤقتًا");
      return;
    }
    if (!cartCountN()) { toast("السلة فاضية"); go("cart"); return; }
    if (!validateStep1()) { setStep(1); toast("راجع البيانات الناقصة"); return; }
    var data = {
      code: orderCode(),
      name: $("fName").value.trim(),
      phone: $("fPhone").value.replace(/[\s-]/g, ""),
      gov: $("fGov").value,
      area: $("fArea").value.trim(),
      street: $("fStreet").value.trim(),
      building: $("fBuilding").value.trim(),
      floor: $("fFloor").value.trim(),
      apt: $("fApt").value.trim(),
      landmark: $("fLandmark").value.trim(),
      lat: pin ? pin.lat : null,
      lng: pin ? pin.lng : null,
      mapUrl: pin ? mapUrlFor(pin) : null,
      addr: composeAddr(),
      note: $("fNote").value.trim(),
      email: ($("fEmail") && $("fEmail").value || "").trim().toLowerCase()
    };
    var sub = subtotal(), tbd = shipTbd(data.gov), ship = tbd ? 0 : (shipCostFor(data.gov) || 0), total = sub + ship;
    var text = orderMessage(data), url = waUrl(text);

    var order = {
      code: data.code, date: fmtDate(new Date()) + " " + new Date().getFullYear(),
      items: cartLines().map(function (l) { return { id: l.p.id, code: codeOf(l.p), name: l.p.name, qty: l.qty, price: l.p.price }; }),
      subtotal: sub, ship: ship, shipTbd: tbd, total: total, gov: data.gov,
      name: data.name, phone: data.phone, email: data.email, addr: data.addr, note: data.note,
      area: data.area, street: data.street, building: data.building, floor: data.floor,
      apt: data.apt, landmark: data.landmark, lat: data.lat, lng: data.lng, mapUrl: data.mapUrl,
      eta: etaLine(data.gov), etaShort: etaDates(data.gov),
      status: "processing", statusDays: null, statusAt: null,
      pay: PAY, payMode: PAY === "wallet" ? PAY_MODE : "cod",
      paidAmount: paidNow(), dueAmount: dueNow() == null ? 0 : dueNow(), transferPaid: false
    };
    var payload = {
      code: order.code, name: order.name, phone: order.phone, gov: order.gov, addr: order.addr, note: order.note,
      area: order.area, street: order.street, building: order.building, floor: order.floor, apt: order.apt,
      landmark: order.landmark, lat: order.lat, lng: order.lng, mapUrl: order.mapUrl,
      items: order.items, subtotal: order.subtotal, ship: order.ship, shipTbd: order.shipTbd, total: order.total, pay: order.pay,
      payMode: order.payMode, paidAmount: order.paidAmount, dueAmount: order.dueAmount,
      email: data.email, userId: (acSession() || {}).user_id || null
    };

    function finishOrder(queued) {
      orders.push(order); save(ORD_KEY, orders);
      profile = { name: data.name, phone: data.phone, gov: data.gov, addr: data.addr,
        area: data.area, street: data.street, building: data.building, floor: data.floor,
        apt: data.apt, landmark: data.landmark, lat: data.lat, lng: data.lng };
      save(PROF_KEY, profile);
      if (acSession() && window.KZ_DB) window.KZ_DB.saveMyProfile(profile).catch(function () {});
      $("doneCode").textContent = data.code;
      var dr = $("doneReceipt");
      if (dr) dr.onclick = function () { openReceipt(data.code); };
      $("doneSummary").innerHTML =
        '<h2 class="panel-title">ملخص الطلب</h2>' +
        '<ul class="co-items">' + order.items.map(function (it) {
          return "<li><span>" + escapeHtml(it.name) + " <b>×" + it.qty + "</b></span><b>" + money(it.price * it.qty) + "</b></li>";
        }).join("") + "</ul>" +
        '<div class="trow"><span>الإجمالي الفرعي</span><b>' + money(sub) + "</b></div>" +
        '<div class="trow"><span>الشحن (' + escapeHtml(data.gov) + ")</span><b>" + (tbd ? TBD_TXT : money(ship)) + "</b></div>" +
        '<div class="trow grand"><span>' + (tbd ? "الإجمالي (بدون الشحن)" : "الإجمالي") + "</span><b>" + money(total) + "</b></div>" +
        '<div class="review-row" style="margin-top:8px"><span>العنوان</span><b>' + escapeHtml(data.addr) + "</b></div>" +
        (data.mapUrl ? '<div class="review-row"><span>الموقع</span><b><a href="' + data.mapUrl + '" target="_blank" rel="noopener">افتح على الخريطة</a></b></div>' : "");
      var dbox = $("donePayBox");
      if (dbox) {
        if (PAY === "wallet") {
          var pn = paidNow(), du = dueNow();
          $("donePayAmount").textContent = tbd ? "بيتحدد بعد تأكيد الشحن على واتساب" : money(pn);
          $("donePayCode").textContent = data.code;
          var dueRow = $("doneDueRow");
          if (dueRow) {
            dueRow.hidden = !(du && du > 0);
            if (du && du > 0) $("doneDue").textContent = money(du);
          }
          if ($("donePaySteps")) {
            $("donePaySteps").textContent = PAY_MODE === "deposit"
              ? "متحولش قبل ما نأكدلك على واتساب إن الطلب متوفر. بعد التأكيد حوّل العربون من إنستاباي أو محفظة اتصالات، وابعت صورة التحويل مع رقم الطلب. الباقي بتدفعه للمندوب عند الاستلام، والشحن بيبدأ بعد ما نتأكد إن التحويل وصل."
              : "متحولش قبل ما نأكدلك على واتساب إن الطلب متوفر. بعد التأكيد حوّل المبلغ من إنستاباي أو محفظة اتصالات، وابعت صورة التحويل مع رقم الطلب. الشحن بيبدأ بعد ما نتأكد إن التحويل وصل.";
          }
          dbox.hidden = false;
        } else { dbox.hidden = true; }
      }
      var isQ = !!queued;
      var dchk = document.querySelector("#viewDone .done-check");
      if (dchk) dchk.hidden = isQ;
      if ($("doneTitle")) $("doneTitle").textContent = isQ ? "طلبك محفوظ على الموبايل ده" : "تم إنشاء طلبك";
      if ($("doneNote")) $("doneNote").textContent = isQ
        ? "الطلب ده محفوظ على الموبايل ده بس، ولسه ما وصلناش. ابعته على واتساب من الزرار اللي فوق عشان يبقى طلب حقيقي، واحتفظ برقم الطلب ده."
        : "طلبك اتسجل هنا، وفيه نسخة بتتبعت على واتساب المتجر كنسخة احتياطية. احتفظ برقم الطلب ده، وتقدر تتابع حالته في أي وقت من «تتبع طلبك».";
      if ($("doneTrack")) $("doneTrack").hidden = isQ;
      if ($("doneReceipt")) $("doneReceipt").hidden = isQ;
      $("doneEta").textContent = isQ
        ? "لسه ما استلمناش الطلب. مش هيبقى طلب عندنا غير لما تبعت رسالة الواتساب."
        : "استلمنا طلبك وبنأكده على واتساب.";
      $("doneEtaDates").hidden = false;
      $("doneEtaDates").textContent = isQ
        ? "افتح واتساب وابعت الرسالة الجاهزة. لو ما بعتهاش، الطلب مش هيوصلنا ومش هيتحسب."
        : "مفيش ميعاد توصيل مؤكد لحد ما نأكد الطلب والتوفر على واتساب، وبعدها بنبعتلك الميعاد.";
      $("doneWa").textContent = isQ ? "ابعت الطلب على واتساب دلوقتي (لازم)" : "ابعت نسخة الطلب على واتساب";
      $("doneWa").href = url;
      if (isQ && $("donePolicy") && $("doneWa").parentNode) $("donePolicy").parentNode.insertBefore($("doneWa"), $("donePolicy"));

      if (queued) toast("الطلب محفوظ على الموبايل — ابعته على واتساب");
      window.open(url, "_blank");
      cart = {}; saveCart(); syncCartUI();
      go("done");
      window.scrollTo(0, 0);
    }

    if (!window.KZ_DB) { finishOrder(true); return; }
    if (ORDER_BUSY) return;
    var sendBtn = $("sendOrder");
    ORDER_BUSY = true; sendBtn.disabled = true; sendBtn.textContent = "بنسجل طلبك…"; coErr("");
    window.KZ_DB.insertOrder(payload).then(function () {
      ORDER_BUSY = false; sendBtn.disabled = false; sendBtn.textContent = "تأكيد الطلب";
      finishOrder(false);
    }).catch(function (e) {
      ORDER_BUSY = false; sendBtn.disabled = false; sendBtn.textContent = "تأكيد الطلب";
      if (e && e.status === 409) {
        LAST_WA = url;
        coErr("الطلب ده اتسجل عندنا خلاص — كود الطلب " + data.code + ". مش محتاج تعمله تاني، وتقدر تتابعه من «تتبع طلبك».");
        setStep(3);
        return;
      }
      if (e && e.status >= 400 && e.status < 500) {
        LAST_WA = url;
        var em = String(e.message || "").trim();
        if (!/[\u0600-\u06FF]/.test(em)) em = "مش قادرين نسجل الطلب دلوقتي";
        coErr(em + " — تقدر تبعت الطلب على واتساب والمتجر يأكدهولك.");
        setStep(3);
        return;
      }
      window.KZ_DB.queue(payload);
      finishOrder(true);
    });
  });

  $("acEdit").addEventListener("click", function () {
    $("fName").value = profile.name || "";
    $("fPhone").value = profile.phone || "";
    fillAddrFromProfile();
    if (profile.gov) { $("fGov").value = profile.gov; gov = profile.gov; updateAreaList(); }
    go("checkout");
  });

  function trackNotFound() {
    $("trackResult").innerHTML = '<div class="panel note-panel"><b>مفيش طلب بالرقم ده</b>' +
      "<p>راجع رقم الطلب زي ما جالك في رسالة التأكيد. لو متأكد منه، ابعتلنا على واتساب وهنقولك حالته وميعاد وصوله.</p></div>";
  }
  function doTrack() {
    var code = $("trackCode").value.trim();
    if (!code) { toast("اكتب رقم الطلب"); return; }
    var o = findOrder(code);
    if (o) { $("trackResult").innerHTML = orderCardHTML(o); return; }
    var qp = new URLSearchParams(location.search);
    if (qp.get("order") === code && qp.get("s")) {
      $("trackResult").innerHTML = statusOnlyHTML(code, qp.get("s"), qp.get("d"), qp.get("t"));
      return;
    }
    if (!window.KZ_DB) { trackNotFound(); return; }
    $("trackResult").innerHTML = '<div class="panel note-panel"><b>بندور على الطلب…</b><p>ثانية واحدة.</p></div>';
    window.KZ_DB.getOrderStatus(code).then(function (r) {
      if (r) $("trackResult").innerHTML = statusOnlyHTML(r.code, r.status, r.status_days, r.status_at);
      else trackNotFound();
    }).catch(function () { trackNotFound(); });
  }
  $("trackBtn").addEventListener("click", doTrack);
  $("trackCode").addEventListener("keydown", function (e) { if (e.key === "Enter") doTrack(); });

  /* ---------------- أخطاء غير متوقعة ---------------- */
  window.addEventListener("error", function () { toast("حصل خطأ غير متوقع، جرّب تحديث الصفحة"); });

  /* ---------------- إقلاع ---------------- */
  fillGovSelects(); buildChips(); renderBundles(); renderShop();
  if (window.KZ_DB) { window.KZ_DB.flushQueue().catch(function () {}); }
  $("brandUrlText").textContent = "Kanzawy";
  if (profile.name) { $("fName").value = profile.name; $("fPhone").value = profile.phone || ""; fillAddrFromProfile(); }
  (function () {
    var s = syncAccountUI();
    var fe = $("fEmail");
    if (s && s.email && fe && !fe.value) fe.value = s.email;
  })();
  if (window.KZ_DB) {
    if (window.KZ_DB.captureOAuthSession()) { toast("تم تسجيل الدخول"); }
    if (acSession()) loadServerProfile().catch(function () {});
  }
  syncAccountUI();
  (function () {
    var hdr = document.querySelector(".site-header");
    if (!hdr) return;
    var onScroll = function () { hdr.classList.toggle("hdr-scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  })();
  if (gov) $("fGov").value = gov;
  if (ORDERS_PAUSED) {
    if ($("pauseBanner")) $("pauseBanner").hidden = false;
    if ($("pauseBox")) $("pauseBox").hidden = false;
    if ($("pauseWa")) $("pauseWa").href = supportUrl("عايز أطلب من كنزاوي");
    if ($("sendOrder")) { $("sendOrder").disabled = true; $("sendOrder").textContent = "استقبال الطلبات واقف مؤقتًا"; }
  }
  $("sumTotal").setAttribute("aria-live", "polite");
  $("s2Total").setAttribute("aria-live", "polite");
  var startProduct = /^#\/product\/(.+)$/.exec(location.hash || "");
  if (startProduct && BY_ID[decodeURIComponent(startProduct[1])]) openProduct(decodeURIComponent(startProduct[1]), true);
  var startReceipt = /^#\/receipt\/(.+)$/.exec(location.hash || "");
  if (startReceipt) openReceipt(decodeURIComponent(startReceipt[1]), true);

  // لينك تتبع جاي من المتجر: ?order=KZ-...&s=shipped&d=3&t=2026-12-06
  var qpBoot = new URLSearchParams(location.search);
  if (qpBoot.get("order")) {
    $("trackCode").value = qpBoot.get("order");
    go("track");
    doTrack();
  }
  // اختصارات التطبيق المثبّت: ?go=track / ?go=cart
  var qpGo = qpBoot.get("go");
  if (qpGo && VIEWS[qpGo]) go(qpGo);

  // أدوات الاختبار
  window.__kanzawy = {
    products: PRODUCTS, state: state, ship: SHIP,
    setQuery: function (q) { $("search").value = q; state.q = q; renderShop(); },
    setCat: function (c) { state.cat = c; syncChips(); renderShop(); },
    visible: currentList,
    cart: function () { return cart; },
    add: addToCart, setQty: setQty, remove: removeItem,
    setGov: function (g) { gov = g; $("cartGov").value = g; $("fGov").value = g; saveCart(); renderCart(); renderStep2(); renderStep3(); },
    totals: function () { var t = shipTbd(); return { sub: subtotal(), ship: shippingCost(), shipTbd: t, total: subtotal() + (t ? 0 : (shippingCost() || 0)), count: cartCountN() }; },
    go: go, setStep: setStep, orderMessage: orderMessage, waUrl: waUrl,
    orders: function () { return orders; }, findOrder: findOrder, doTrack: doTrack, openReceipt: openReceipt,
    openDrawer: openDrawer, closeDrawer: closeDrawer, profile: function () { return profile; },
    db: window.KZ_DB, statusLabel: statusLabel, askUrl: askUrl, supportUrl: supportUrl, workDateFrom: workDateFrom
  };
})();
