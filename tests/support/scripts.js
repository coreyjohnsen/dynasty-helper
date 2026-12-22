'use strict';
/* Loads the site's own scripts without a browser, for the parts that are plain calculation. The scripts share one global
   scope, as they do in index.html, so they are joined and run as one, and the names a test asks for are handed back. */
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function loadScripts(files, names) {
  const code = files.map(f => fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8')).join('\n');
  const none = () => null, store = {};
  const box = vm.createContext({
    console, setTimeout, clearTimeout, setInterval: none, URLSearchParams, navigator: { onLine: true },
    localStorage: { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { addEventListener: none, querySelector: none, querySelectorAll: () => [], documentElement: { dataset: {}, style: {} }, body: {} },
    location: { hash: '', search: '', hostname: 'localhost', href: '' }, matchMedia: () => ({ matches: false, addEventListener: none }), addEventListener: none
  });
  box.window = box;
  return vm.runInContext(code + '\n;({' + names.join(',') + '})', box);
};
