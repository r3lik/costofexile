/* CostofExile — runs in <head>: https redirect and theme flag before the page paints.
   Fonts are self-hosted (@font-face in cost.css, files in assets/fonts): no font requests to other sites. */
(() => {
  // always use HTTPS on the live site (the price API only answers https://costofexile.com)
  if (location.protocol === "http:" && /costofexile\.com$/.test(location.hostname)) { location.replace("https://" + location.host + location.pathname + location.search + location.hash); return; }
  document.documentElement.dataset.theme = "obsidian";
  /* The league's colours before the first paint, so a page doesn't flash red and then turn violet (or the reverse):
     the league this tab is on, else the visitor's last pick, else Softcore. cost.js keeps "cost.lgmap" (which league
     numbers are Hardcore) and corrects the class once the league list has loaded. */
  try {
    const i = sessionStorage.getItem("cost.league"), map = JSON.parse(localStorage.getItem("cost.lgmap") || "null"), pick = localStorage.getItem("cost.league.pick") || "";
    const hc = i != null && map && typeof map[+i] === "boolean" ? map[+i] : /^HC /.test(pick);
    document.documentElement.classList.add(hc ? "lg-hc" : "lg-sc");
  } catch (e) { document.documentElement.classList.add("lg-sc"); }
  try { localStorage.removeItem("cost.theme"); } catch (e) {}
  // the tab icon is a real file now (favicon.ico / favicon.svg, linked in each page's head): search engines
  // do not run scripts to find an icon
  if (window.top !== window) document.documentElement.classList.add("in-frame");
})();
