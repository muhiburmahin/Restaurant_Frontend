import { THEME_PRESETS, THEME_STORAGE_KEY } from "./presets";
/** No-flash theme init: applies saved preset tokens before first paint. */
export function themeInitScript(): string {
  const presets = JSON.stringify(THEME_PRESETS.map((p) => ({ id: p.id, light: p.light, dark: p.dark })));
  return `(function(){try{var presets=${presets};var raw=localStorage.getItem("${THEME_STORAGE_KEY}");var c=raw?JSON.parse(raw):{presetId:"ember-oak",mode:"light",custom:null};var dark=c.mode==="dark"||(c.mode==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var p=presets.filter(function(x){return x.id===c.presetId})[0]||presets[0];var tokens=dark?p.dark:p.light;var root=document.documentElement;for(var k in tokens)root.style.setProperty(k,tokens[k]);if(c.custom){root.style.setProperty("--color-primary",c.custom.primary);root.style.setProperty("--color-gold-text",c.custom.accent);root.style.setProperty("--color-background",c.custom.background);}root.dataset.theme=dark?"dark":"light";root.dataset.preset=p.id;}catch(e){}})();`;
}
