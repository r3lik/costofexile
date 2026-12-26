/* CostofExile — runs in <head>: https redirect and theme flag before the page paints.
   Fonts are self-hosted (@font-face in cost.css, files in assets/fonts): no font requests to other sites. */
(() => {
  // always use HTTPS on the live site (the price API only answers https://costofexile.com)
  if (location.protocol === "http:" && /costofexile\.com$/.test(location.hostname)) { location.replace("https://" + location.host + location.pathname + location.search + location.hash); return; }
  document.documentElement.dataset.theme = "obsidian";
  try { localStorage.removeItem("cost.theme"); } catch (e) {}
  // the tab icon is a real file now (favicon.ico / favicon.svg, linked in each page's head): search engines
  // do not run scripts to find an icon
  if (window.top !== window) document.documentElement.classList.add("in-frame");
})();
