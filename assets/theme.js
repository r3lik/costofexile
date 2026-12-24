/* CostofExile — runs in <head>: sets the theme (Obsidian), the tab icon and the web fonts before the page paints.
   The other themes stay defined in cost.css but are no longer selectable. */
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
  const fam = ["Cinzel:wght@400;600", "Cormorant+Garamond:wght@400;500;600", "Cormorant+SC:wght@500", "EB+Garamond:ital,wght@0,400;0,500;1,400",
    "UnifrakturCook:wght@700", "Grenze+Gotisch:wght@700", "Marcellus+SC", "Spectral:wght@400;500", "Jost:wght@400;500", "IBM+Plex+Mono:wght@400;500;600"];
  document.write(`<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fam.map((f) => "family=" + f).join("&")}&display=swap">`);
})();
