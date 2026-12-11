/* Firebird Hub iOS bridge. Loaded only inside the iOS app (build-www.mjs adds it before
   app.js), never on the website. Talks to the Capacitor plugins through
   window.Capacitor.Plugins, so no bundler is needed. Every call fails quietly: a missing
   plugin must never break the web app underneath. */
(function(){
  "use strict";
  window.FH_NATIVE = true;
  document.documentElement.classList.add("native");
  function P(){ return (window.Capacitor && window.Capacitor.Plugins) || {}; }
  function quiet(p){ return Promise.resolve(p).catch(function(){ return null; }); }

  var lastTap = 0;
  var FH = {
    // A light tap of the Taptic Engine, at most every 60 ms.
    tap: function(kind){
      var now = Date.now(); if(now - lastTap < 60) return; lastTap = now;
      var H = P().Haptics; if(!H) return;
      if(kind === "success") quiet(H.notification({ type: "SUCCESS" }));
      else quiet(H.impact({ style: kind === "medium" ? "MEDIUM" : "LIGHT" }));
    },
    // Asks once, at the moment the student turns something on. Resolves true or false.
    allowNotifications: function(){
      var L = P().LocalNotifications; if(!L) return Promise.resolve(false);
      return quiet(L.checkPermissions()).then(function(s){
        if(s && s.display === "granted") return true;
        if(s && s.display === "denied") return false;
        return quiet(L.requestPermissions()).then(function(r){ return !!(r && r.display === "granted"); });
      });
    },
    // list: [{ id, title, body, at: Date }]
    schedule: function(list){
      var L = P().LocalNotifications; if(!L || !list.length) return Promise.resolve(false);
      var now = Date.now() + 30000;
      var items = list.filter(function(n){ return n.at && n.at.getTime() > now; }).map(function(n){
        return { id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true }, extra: n.extra || null };
      });
      if(!items.length) return Promise.resolve(false);
      return quiet(L.schedule({ notifications: items })).then(function(r){ return !!r; });
    },
    cancel: function(ids){
      var L = P().LocalNotifications; if(!L || !ids.length) return Promise.resolve();
      return quiet(L.cancel({ notifications: ids.map(function(id){ return { id: id }; }) }));
    },
    pendingIds: function(){
      var L = P().LocalNotifications; if(!L) return Promise.resolve([]);
      return quiet(L.getPending()).then(function(r){ return ((r && r.notifications) || []).map(function(n){ return n.id; }); });
    },
    // Web pages open in an in-app Safari sheet; mail, phone and app links go to iOS.
    open: function(url){
      var B = P().Browser;
      if(/^https?:/i.test(url) && B) return quiet(B.open({ url: url, presentationStyle: "popover", toolbarColor: "#8F1106" }));
      var A = P().App;
      if(A && A.openUrl) return quiet(A.openUrl({ url: url }));
      location.href = url;
    },
    share: function(data){
      var S = P().Share; if(!S) return Promise.resolve(false);
      return quiet(S.share(data)).then(function(r){ return !!r; });
    }
  };
  window.FHNative = FH;

  // Links that leave the app: the bundled pages live at capacitor://localhost, so anything
  // with another scheme or host opens outside the web view instead of replacing the app.
  document.addEventListener("click", function(ev){
    if(ev.defaultPrevented) return;
    var a = ev.target && ev.target.closest && ev.target.closest("a[href]"); if(!a) return;
    var href = a.getAttribute("href") || "";
    if(!href || href.charAt(0) === "#") return;
    var u; try{ u = new URL(href, location.href); }catch(e){ return; }
    if(u.protocol === location.protocol && u.host === location.host) return;
    ev.preventDefault();
    FH.open(u.href);
  }, false);
  var nativeOpen = window.open;
  window.open = function(url){
    if(url && /^(https?:|mailto:|tel:|sms:)/i.test(String(url))){ FH.open(String(url)); return null; }
    return nativeOpen ? nativeOpen.apply(window, arguments) : null;
  };

  // A light tap on tab changes and buttons.
  document.addEventListener("click", function(ev){
    var t = ev.target && ev.target.closest && ev.target.closest("nav [data-nav], .btn, .segbtn, .askfab, button.primary");
    if(t && !t.disabled) FH.tap();
  }, true);

  function ready(){
    var SB = P().StatusBar;
    // "DARK" means light text, for the cardinal header.
    if(SB){ quiet(SB.setStyle({ style: "DARK" })); }
    // The splash stays until the app has painted (or 7 s at most), so there is no blank page.
    var SS = P().SplashScreen, hidden = false;
    function hideSplash(){ if(hidden || !SS) return; hidden = true; quiet(SS.hide({ fadeOutDuration: 200 })); }
    // Hide once the page's own content has painted (DOM ready plus two frames); remote images
    // and feeds keep loading behind it. 7 s at most.
    function afterPaint(){ requestAnimationFrame(function(){ requestAnimationFrame(hideSplash); }); }
    if(document.readyState !== "loading") afterPaint();
    else document.addEventListener("DOMContentLoaded", afterPaint);
    setTimeout(hideSplash, 7000);
    var A = P().App;
    if(A && A.addListener){
      // Coming back to the app refreshes live data (app.js listens for visibilitychange and this).
      quiet(A.addListener("resume", function(){ document.dispatchEvent(new Event("fh:resume")); }));
    }
    var L = P().LocalNotifications;
    if(L && L.addListener){
      // Tapping a reminder opens the matching tab.
      quiet(L.addListener("localNotificationActionPerformed", function(e){
        var view = e && e.notification && e.notification.extra && e.notification.extra.view;
        if(view) location.hash = "#" + view;
      }));
    }
  }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready); else ready();
})();
