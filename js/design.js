"use strict";
/* Two designs, one address. The new one is the site; Classic is the site as it was before the redesign, kept whole in
   classic/. The choice is stored in the visitor's browser and shared by both, like every other setting, because both
   are served from the same place. This file runs first in either, so the wrong design is never drawn:
   - the main address, or a link into Classic, opens whichever design the visitor picked (the new one if none);
   - classic/ typed on its own, with nothing after it, is a visitor asking for Classic, and counts as picking it;
   - a browser that will not store anything is left where it is. */
const DESIGN = (() => {
  const now = document.currentScript.dataset.design || 'new', KEY = 'dcc:design';
  const home = { new: now === 'new' ? './' : '../', classic: now === 'classic' ? './' : 'classic/' };
  let picked = null, stores = true;
  try { picked = JSON.parse(localStorage.getItem(KEY)); } catch (e) { stores = false; }
  const open = (k, hash) => location.replace(home[k] + (hash || ''));
  const want = picked === 'classic' ? 'classic' : 'new';
  if (stores && now === 'classic' && !picked && !location.hash) { try { localStorage.setItem(KEY, '"classic"'); } catch (e) { } }
  else if (stores && want !== now) open(want, location.hash);
  return {
    now, home,
    /** Go to the other design, on the same page of the same league. */
    pick(k) {
      if (k === now) return;
      try { localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) { }
      track('design-' + k, 'Design: ' + k, true);
      open(k, S.league ? shareHash() : '');            // in place of this page, so Back goes to the one before it
    }
  };
})();
/** The switch, as Settings shows it. */
function designGroup(group) {
  return group('Design', segmented([{ k: 'new', label: 'New' }, { k: 'classic', label: 'Classic' }], DESIGN.now, k => DESIGN.pick(k)),
    (DESIGN.now === 'new' ? 'Classic is the site as it looked before.' : 'New features are only added to the new design.')
    + (HYP.on ? ' Your hypothetical moves do not carry over.' : ''));
}
/** The same switch on the start screen, where there is no Settings menu. */
function designLink() {
  const to = DESIGN.now === 'new' ? 'classic' : 'new';
  return h('button.linkish', { type: 'button', onclick: () => DESIGN.pick(to) }, to === 'classic' ? 'Use the classic design' : 'Use the new design');
}
