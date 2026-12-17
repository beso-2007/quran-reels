// Boot guard. A cached old app.js served next to a new index.html leaves the page empty
// (the old code looks for elements that no longer exist), so if the app has not started
// within 4 seconds, reload once with a cache-buster. Versioned URLs do the rest.
(function () {
  setTimeout(function () {
    if (window.__quranReady) return;
    var url = new URL(location.href);
    if (url.searchParams.get("fresh") === "1") return;
    url.searchParams.set("fresh", "1");
    url.searchParams.set("t", String(Date.now()));
    location.replace(url.toString());
  }, 4000);
})();
