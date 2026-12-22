// Pruebas de render aislado, sin navegador ni React real. TYPESCRIPT_PATH permite reutilizar un compilador existente.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire, register } from "node:module";
import { join } from "node:path";

register("./alias-loader.mjs", import.meta.url);
const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const trophies = await import("../src/lib/trophies.ts");
const boty = await import("../src/lib/boty.ts");
const reading = await import("../src/lib/reading-activity.ts");

/** Biblioteca de ejemplo con tres logros obtenidos en 2026 y una lectura anterior. */
function exampleBooks() {
  return [
    { $id: "current", authors: ["A"], status: "read", finishedYear: 2026, pageCount: 1000 },
    { $id: "previous", authors: ["B"], status: "read", finishedYear: 2025, pageCount: 100 },
  ];
}

/** Entorno aislado de hooks, reloj y almacenamiento para probar estados y acciones de los componentes. */
function environment(day = "2026-11-11", blocked = false) {
  let now = Date.parse(`${day}T12:00:00Z`);
  let params = new URLSearchParams("tab=desafios&year=2026");
  const storage = new Map();
  const timers = new Map();
  const effects = [];
  const library = { books: exampleBooks(), activity: [], markedDays: [], loading: false, historyMissing: [], storageMode: "local" };
  const windowMock = {
    localStorage: {
      getItem(key) { if (blocked) throw new Error("storage blocked"); return storage.get(key) ?? null; },
      setItem(key, value) { if (blocked) throw new Error("storage blocked"); storage.set(key, value); },
    },
    setInterval(callback) { const id = timers.size + 1; timers.set(id, callback); return id; },
    clearInterval(id) { timers.delete(id); },
    addEventListener() {}, removeEventListener() {},
    history: { replaceState(_state, _title, url) { params = new URLSearchParams(url.slice(1)); } },
  };
  const documentMock = { addEventListener() {}, removeEventListener() {} };
  const jsx = (type, props) => ({ type, props });
  const mocks = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    react: {
      useState: () => [now, (value) => { now = value; }],
      useEffect: (callback) => effects.push(callback),
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    },
    "lucide-react": new Proxy({}, { get: (_target, name) => String(name) }),
    "next/link": { default: "a", __esModule: true },
    "next/navigation": { useSearchParams: () => params },
    "@/components/library-provider": { useLibrary: () => library },
    "@/lib/trophies": trophies, "@/lib/boty": boty, "@/lib/reading-activity": reading,
    "@/components/boty-badge": { BotyBadge: "BotyBadge" },
  };

  /** Transpila en memoria un componente y resuelve solo sus dependencias declaradas. */
  function load(relativePath) {
    const file = new URL(relativePath, import.meta.url);
    const result = ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file.pathname, reportDiagnostics: true,
      compilerOptions: { target: ts.ScriptTarget.ES2017, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    });
    assert.ok(!(result.diagnostics ?? []).some((item) => item.category === ts.DiagnosticCategory.Error));
    const module = { exports: {} };
    const Clock = class extends Date { static now() { return now; } };
    new Function("require", "module", "exports", "window", "document", "Date", result.outputText)(
      (name) => { assert.ok(name in mocks, `Dependencia no simulada: ${name}`); return mocks[name]; },
      module, module.exports, windowMock, documentMock, Clock,
    );
    return module.exports;
  }
  const panel = load("../src/components/trophies-panel.tsx");
  mocks["@/components/trophies-panel"] = panel;
  const home = load("../src/components/trophy-announcements.tsx");

  /** Establece los avisos locales del ano indicado con una fecha de deteccion controlada. */
  function notices(ids, year = 2026, at = now) {
    const seen = [...new Set([...trophies.annualTrophies(library.books, library.activity, library.markedDays, year).filter((trophy) => trophy.earned).map((trophy) => trophy.id), ...ids])];
    storage.set(`alejandria-trophy-notices-v1-local-${year}`, JSON.stringify({ seen, pending: ids.map((id) => ({ id, at })) }));
  }

  /** Ejecuta los efectos registrados y devuelve su limpieza, como en un montaje aislado. */
  function flushEffects() {
    const cleanups = effects.splice(0).map((effect) => effect()).filter((cleanup) => typeof cleanup === "function");
    return () => cleanups.forEach((cleanup) => cleanup());
  }

  return {
    home, panel, library, storage, timers, notices, flushEffects,
    render: () => home.HomeAnnouncements(),
    advance: (milliseconds) => { now += milliseconds; timers.forEach((callback) => callback()); },
    query: (value) => { params = new URLSearchParams(value); },
  };
}

/** Aplana el arbol JSX simulado para inspeccionar propiedades y acciones. */
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object") return [];
  return [value, ...nodes(value.props?.children)];
}

/** Banners en el orden real del componente, excluyendo el contenedor de espaciado. */
function banners(tree) {
  return nodes(tree).filter((node) => node.props?.className?.includes("boty-banner"));
}

let count = 0;
/** Ejecuta una comprobacion sincronica y muestra su resultado. */
function test(name, callback) { callback(); count += 1; console.log(`ok  ${name}`); }

test("inicio vacio no deja un contenedor ni margenes", () => {
  assert.equal(environment().render(), null);
});

test("trofeo normal y multiples agrupados sin BOTY", () => {
  const env = environment();
  env.notices(["monumental-1"]);
  assert.equal(banners(env.render())[0].props["data-trophy-format"], "normal");
  env.notices(["monumental-1", "long-1", "new-authors-1"]);
  const tree = env.render();
  assert.equal(banners(tree).length, 1);
  assert.ok(nodes(tree).some((node) => node.type === "strong" && node.props.children.includes("3 trofeos")));
});

test("BOTY solo y BOTY con trofeo reducido", () => {
  const env = environment("2026-12-11");
  assert.equal(banners(env.render()).length, 1);
  env.notices(["monumental-1"]);
  const list = banners(env.render());
  assert.equal(list.length, 2);
  assert.equal(list[0].props.href, "/estadisticas?tab=boty");
  assert.equal(list[1].props["data-trophy-format"], "reduced");
});

test("las cuatro estaciones aparecen reducidas solo en su dia de 2026", () => {
  for (const [day, name, color] of [["2026-03-20", "primavera", "emerald"], ["2026-06-21", "verano", "yellow"], ["2026-09-23", "otoño", "orange"], ["2026-12-21", "invierno", "sky"]]) {
    const tree = environment(day).render();
    const season = banners(tree).find((node) => node.props["data-season-format"]);
    assert.equal(season.props["data-season-format"], "reduced");
    assert.match(season.props.className, new RegExp(color));
    assert.ok(nodes(season).some((node) => node.type === "strong" && node.props.children.join("") === `Ya estamos en ${name}`));
    assert.ok(nodes(season).some((node) => node.props?.size === 16 && node.props?.strokeWidth === 1.5));
    for (const offset of [-1, 1]) {
      assert.ok(!banners(environment(reading.addDays(day, offset)).render()).some((node) => node.props["data-season-format"]));
    }
  }
});

test("cumpleanos el 16 de octubre y ano nuevo el 1 de enero, siempre reducidos", () => {
  for (const [day, id, phrase, color] of [
    ["2026-10-16", "birthday", "¡Feliz cumpleaños!", "pink"],
    ["2027-10-16", "birthday", "¡Feliz cumpleaños!", "pink"],
    ["2026-01-01", "new-year", "¡Feliz año nuevo!", "amber"],
    ["2031-01-01", "new-year", "¡Feliz año nuevo!", "amber"],
  ]) {
    const tree = environment(day).render();
    const notice = banners(tree).find((node) => node.props["data-special-day"] === id);
    assert.equal(notice.props["data-special-format"], "reduced");
    assert.ok(notice.props.className.includes("!bg-none"));
    assert.match(notice.props.className, new RegExp(color));
    assert.ok(nodes(notice).some((node) => node.type === "strong" && [].concat(node.props.children).join("") === phrase));
    assert.ok(nodes(notice).some((node) => node.props?.size === 16 && node.props?.strokeWidth === 1.5));
  }
  for (const day of ["2026-10-15", "2026-10-17", "2026-01-02", "2026-12-31", "2026-11-11"]) {
    assert.ok(!banners(environment(day).render()).some((node) => node.props["data-special-day"]));
  }
});

test("fechas especiales despues de estacion y trofeo", () => {
  const env = environment("2026-10-16");
  env.notices(["monumental-1"]);
  const list = banners(env.render());
  assert.equal(list.at(-1).props["data-special-day"], "birthday");
  assert.equal(list.at(-2).props["data-trophy-format"], "normal");
  assert.ok(list.every((banner) => banner.props.className.includes("!mb-0")));
});

test("trofeo antes que estacion y BOTY antes que ambos", () => {
  for (const day of ["2026-03-20", "2026-12-21"]) {
    const env = environment(day);
    env.notices(["monumental-1"]);
    const tree = env.render();
    const list = banners(tree);
    assert.equal(list.at(-1).props["data-season-format"], "reduced");
    assert.equal(list.at(-2).props["data-trophy-format"], day.includes("-12-") ? "reduced" : "normal");
    assert.match(tree.props.className, /gap-2/);
    assert.ok(list.every((banner) => banner.props.className.includes("!mb-0")));
  }
});

test("fechas variables: verano bisiesto, invierno 2027 y primavera 2048", () => {
  for (const day of ["2027-12-22", "2028-06-20", "2030-09-23", "2048-03-19"]) {
    assert.ok(banners(environment(day).render()).some((node) => node.props["data-season-format"]));
  }
  assert.equal(environment("2050-03-20").render(), null);
});

test("caducados, futuros e historial incompleto no muestran trofeos", () => {
  const env = environment();
  env.notices(["monumental-1"], 2026, Date.parse("2026-11-08T12:00:00Z"));
  assert.equal(env.render(), null);
  env.notices(["monumental-1"], 2026, Date.parse("2026-11-12T12:00:00Z"));
  assert.equal(env.render(), null);
  env.notices(["monumental-1"]);
  env.library.historyMissing = ["activity"];
  assert.equal(env.render(), null);
});

test("cerrar el aviso y abrir su enlace lo retiran sin repetirlo", () => {
  for (const action of ["button", "a"]) {
    const env = environment();
    env.notices(["monumental-1"]);
    const control = nodes(env.render()).find((node) => node.type === action && node.props.onClick);
    if (action === "a") assert.equal(control.props.href, "/estadisticas?tab=desafios&year=2026");
    control.props.onClick();
    assert.equal(env.render(), null);
    env.home.TrophyNoticeTracker();
    env.flushEffects()();
    assert.equal(env.render(), null);
  }
});

test("rastreador: primera carga silenciosa, nuevos logros y limpieza de timers", () => {
  const env = environment();
  env.library.books = [];
  env.home.TrophyNoticeTracker();
  env.flushEffects()();
  env.library.books = exampleBooks();
  env.home.TrophyNoticeTracker();
  env.flushEffects()();
  assert.equal(banners(env.render()).length, 1);
  env.flushEffects()();
  assert.equal(env.timers.size, 0);
  const initial = environment();
  initial.home.TrophyNoticeTracker();
  initial.flushEffects()();
  assert.equal(initial.render(), null);
});

test("almacenamiento bloqueado mantiene avisos y cierre durante la sesion", () => {
  const env = environment("2026-11-11", true);
  env.library.books = [];
  env.home.TrophyNoticeTracker();
  env.flushEffects()();
  env.library.books = exampleBooks();
  env.home.TrophyNoticeTracker();
  env.flushEffects()();
  const tree = env.render();
  assert.equal(banners(tree).length, 1);
  nodes(tree).find((node) => node.type === "button").props.onClick();
  assert.equal(env.render(), null);
});

test("cambio de ano retira BOTY y no arrastra trofeos del anterior", () => {
  const env = environment("2026-12-31");
  env.notices(["monumental-1"]);
  assert.equal(banners(env.render()).length, 2);
  const cleanup = env.flushEffects();
  env.advance(24 * 60 * 60 * 1000);
  const nextYear = banners(env.render());
  assert.equal(nextYear.length, 1);
  assert.equal(nextYear[0].props["data-special-day"], "new-year");
  assert.ok(!nextYear.some((node) => node.props["data-trophy-format"]));
  cleanup();
});

test("selector anual sigue la URL y conserva el ano al cambiarlo", () => {
  const env = environment();
  env.query("tab=desafios&year=2025");
  assert.equal(nodes(env.panel.TrophiesPanel()).find((node) => node.type === "select").props.value, 2025);
  env.query("tab=desafios&year=2026");
  const select = nodes(env.panel.TrophiesPanel()).find((node) => node.type === "select");
  assert.equal(select.props.value, 2026);
  select.props.onChange({ target: { value: "2025" } });
  assert.equal(nodes(env.panel.TrophiesPanel()).find((node) => node.type === "select").props.value, 2025);
  env.query("tab=desafios&year=invalido");
  assert.equal(nodes(env.panel.TrophiesPanel()).find((node) => node.type === "select").props.value, 2026);
});

test("recap anual solo obtenido, vacio explicito e iconos gris/color", () => {
  const env = environment();
  const earned = trophies.annualTrophies(env.library.books, [], [], 2026);
  assert.equal(nodes(env.panel.TrophyGrid({ trophies: earned, earnedOnly: true })).filter((node) => node.type === "li").length, 3);
  assert.match(env.panel.TrophyGrid({ trophies: trophies.annualTrophies([], [], [], 2027), earnedOnly: true }).props.children, /ningún trofeo/);
  assert.match(env.panel.TrophyIcon({ family: "books", earned: false }).props.className, /text-zinc-400/);
  assert.match(env.panel.TrophyIcon({ family: "books", earned: true }).props.className, /text-lime-300/);
});

console.log(`\n${count} pruebas de render aislado OK`);

/** Genera una vista temporal con React, Lucide, componentes y estilos reales; no arranca Next ni instala paquetes. */
function visualFixture() {
  const modules = {};
  for (const name of ["lib/reading-activity", "lib/trophies", "lib/boty", "lib/rating", "lib/recap", "lib/recap-insights", "components/year-fold", "components/library-recap", "components/boty-badge", "components/trophies-panel", "components/trophy-announcements"]) {
    const file = new URL(`../src/${name}.${name.startsWith("lib/") ? "ts" : "tsx"}`, import.meta.url);
    modules[`@/${name}`] = ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file.pathname, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
  }
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const sources = JSON.stringify(modules).replaceAll("<", "\\u003c");
  const directory = mkdtempSync(new URL("../.trophies-review-", import.meta.url).pathname);
  const file = join(directory, "index.html");
  writeFileSync(file, `<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script type="importmap">{"imports":{"react":"https://esm.sh/react@19.2.8","react/jsx-runtime":"https://esm.sh/react@19.2.8/jsx-runtime"}}</script>
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script><style type="text/tailwindcss">${css}</style>
</head><body><main class="page-shell" id="review-root"></main><script type="module">
import * as React from 'react';
import * as JSXRuntime from 'react/jsx-runtime';
import {createRoot} from 'https://esm.sh/react-dom@19.2.8/client?external=react';
import * as Icons from 'https://esm.sh/lucide-react@1.38.0?external=react';
const sources = ${sources};
const library = {books:[],collections:[],activity:[],markedDays:[],loading:false,historyMissing:[],storageMode:'local'};
let now = Date.parse('2026-11-11T12:00:00Z');
const RealDate = Date;
class Clock extends RealDate { static now() { return now; } }
const navigationListeners = new Set();
const replaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = (...args) => { replaceState(...args); navigationListeners.forEach(notify => notify()); };
const mocks = {
  react: React, 'react/jsx-runtime': JSXRuntime, 'lucide-react': Icons,
  'next/link': {__esModule:true,default:({href,children,...props}) => React.createElement('a',{href,...props},children)},
  'next/navigation': {useSearchParams:() => new URLSearchParams(React.useSyncExternalStore(notify => {navigationListeners.add(notify);return () => navigationListeners.delete(notify);},() => window.location.search,() => ''))},
  '@/components/library-provider': {useLibrary:() => library},
  '@/components/library-charts': {ReadingYearsChart:() => null}
};
const cache = {};
function require(name) { if (name in mocks) return mocks[name]; if (name in cache) return cache[name]; if (!(name in sources)) throw new Error(name); const module = {exports:{}}; cache[name] = module.exports; new Function('require','module','exports','Date',sources[name])(require,module,module.exports,Clock); return module.exports; }
const {HomeAnnouncements} = require('@/components/trophy-announcements');
const {TrophiesPanel} = require('@/components/trophies-panel');
const {LibraryRecap} = require('@/components/library-recap');
const {annualTrophies} = require('@/lib/trophies');
const root = createRoot(document.getElementById('review-root'));
window.setTrophyReviewScenario = (scenario) => {
  const dates = {'none':'2026-11-11','trophy':'2026-11-11','multiple':'2026-11-11','boty':'2026-12-11','boty-trophy':'2026-12-11','spring':'2026-03-20','summer':'2026-06-21','autumn':'2026-09-23','winter':'2026-12-21','spring-trophy':'2026-03-20','trio':'2026-12-21','all-trophies':'2026-12-21','empty-trophies':'2026-11-11','recap':'2026-11-11','recap-empty':'2026-11-11'};
  now = RealDate.parse(dates[scenario] + 'T12:00:00Z');
  library.books = [{ $id:'current',authors:['A'],status:'read',finishedYear:2026,pageCount:1000 },{ $id:'previous',authors:['B'],status:'read',finishedYear:2025,pageCount:100 }];
  library.markedDays = [];
  if (scenario === 'all-trophies') { library.books = Array.from({length:25},(_,index) => ({$id:'book-'+index,authors:['Autor '+index],status:'read',finishedYear:2026,pageCount:1000})); library.markedDays = [...Array.from({length:25},(_,index) => '2026-01-'+String(index+1).padStart(2,'0')),...Array.from({length:12},(_,index) => '2026-'+String(index+1).padStart(2,'0')+'-01')]; }
  if (scenario === 'empty-trophies') library.books = [];
  if (scenario === 'recap-empty') library.books = [{$id:'empty-awards',authors:[],status:'read',finishedYear:2026,pageCount:100}];
  library.books = library.books.map((book,index) => ({googleBooksId:'',title:'Libro '+index,coverUrl:null,publishedYear:null,synopsis:'',favorite:false,order:null,collectionId:null,rating:null,finishedMonth:5,addedAt:'2026-01-01T00:00:00Z',progress:100,notes:'',...book}));
  localStorage.setItem('alejandria-open-recap-years-v1',JSON.stringify({'2026':true,'2025':true,'total':true}));
  const earned = annualTrophies(library.books,[],library.markedDays,2026).filter(trophy => trophy.earned).map(trophy => trophy.id);
  const ids = ['trophy','boty-trophy','spring-trophy','trio'].includes(scenario) ? ['monumental-1'] : scenario === 'multiple' || scenario === 'all-trophies' ? earned : [];
  localStorage.setItem('alejandria-trophy-notices-v1-local-2026',JSON.stringify({seen:earned,pending:ids.map(id => ({id,at:now}))}));
  window.history.replaceState(null,'','?tab=desafios&year=2026');
  root.render(React.createElement(React.Fragment,{key:scenario}, React.createElement(HomeAnnouncements), React.createElement('div',{className:'home-reading-header','data-next-section':true},React.createElement('div',{className:'section-label'},React.createElement('span',null,'Leyendo ahora'))), scenario.startsWith('recap') ? React.createElement(LibraryRecap,{books:library.books}) : React.createElement(TrophiesPanel)));
};
window.setTrophyReviewScenario('trio');
</script></body></html>`);
  console.log(`Vista temporal: ${file}`);
}

if (process.argv.includes("--visual-fixture")) visualFixture();