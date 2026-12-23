/* Cost — design option loader. Runs in <head> so the page paints in the chosen theme.
   ?theme=<id> wins (used by options.html), then the saved choice, then obsidian. */
(() => {
  const THEMES = {
    obsidian: { name: "Obsidian", swatch: "#d7dbe6", bg: "#09090b" },
    bloodmoon: { name: "Blood Moon", swatch: "#d8343f", bg: "#0a0607" },
    verdigris: { name: "Verdigris", swatch: "#5fd3b1", bg: "#060b0a" },
    astral: { name: "Astral", swatch: "#9cb8ff", bg: "#05070f" },
    amethyst: { name: "Amethyst", swatch: "#c39bf0", bg: "#09070d" },
  };
  const q = new URLSearchParams(location.search).get("theme");
  const t = THEMES[q] ? q : THEMES[localStorage.getItem("cost.theme")] ? localStorage.getItem("cost.theme") : "obsidian";
  if (THEMES[q] && window.top === window) localStorage.setItem("cost.theme", q);
  document.documentElement.dataset.theme = t;
  if (window.top !== window) document.documentElement.classList.add("in-frame");
  window.COST_THEMES = THEMES;
  const fam = ["Cinzel:wght@400;600", "Cormorant+Garamond:wght@400;500;600", "Cormorant+SC:wght@500", "EB+Garamond:ital,wght@0,400;0,500;1,400",
    "UnifrakturCook:wght@700", "Grenze+Gotisch:wght@700", "Marcellus+SC", "Spectral:wght@400;500", "Jost:wght@400;500", "IBM+Plex+Mono:wght@400;500;600"];
  document.write(`<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fam.map((f) => "family=" + f).join("&")}&display=swap">`);
})();
