/* CostofExile — runs in <head>: https redirect, theme flag and the tab icon before the page paints.
   Fonts are self-hosted (@font-face in cost.css, files in assets/fonts): no font requests to other sites. */
(() => {
  // always use HTTPS on the live site (the price API only answers https://costofexile.com)
  if (location.protocol === "http:" && /costofexile\.com$/.test(location.hostname)) { location.replace("https://" + location.host + location.pathname + location.search + location.hash); return; }
  document.documentElement.dataset.theme = "obsidian";
  try { localStorage.removeItem("cost.theme"); } catch (e) {}
  // tab icon: a skull, drawn as an emoji inside an SVG (no image file needed)
  const ico = document.createElement("link");
  ico.rel = "icon";
  ico.href = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">💀</text></svg>');
  document.head.appendChild(ico);
  if (window.top !== window) document.documentElement.classList.add("in-frame");
})();
