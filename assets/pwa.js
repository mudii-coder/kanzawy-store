/* كنزاوي: تسجيل عامل الخدمة وزر التثبيت على الشاشة */
(function () {
  "use strict";
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    });
  }

  var btn = document.getElementById("installBtn");
  var hint = document.getElementById("installHint");
  var deferred = null;

  function standalone() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
  }
  function hideAll() {
    if (btn) btn.hidden = true;
    if (hint) hint.hidden = true;
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (btn && !standalone()) btn.hidden = false;
  });

  if (btn) {
    btn.addEventListener("click", function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; hideAll(); }, function () {});
    });
  }

  window.addEventListener("appinstalled", hideAll);

  /* سفاري على الآيفون مابيدعمش beforeinstallprompt، فبنقول الخطوات */
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isIOS && !standalone() && hint) hint.hidden = false;
  if (standalone()) hideAll();
})();
