// Eigene Auswahllisten statt der Browser-Klappliste: Das echte <select> bleibt (versteckt) erhalten,
// liefert Wert und change-Ereignis wie bisher – die Ansichten müssen nichts davon wissen.

let openMenu = null;
const closeMenu = () => { if (openMenu) { openMenu.close(); openMenu = null; } };

function enhance(sel) {
  if (sel.dataset.enhanced || sel.multiple || sel.size > 1) return;
  sel.dataset.enhanced = '1';
  const wrap = document.createElement('span');
  wrap.className = 'xsel';
  if (sel.style.flex) wrap.style.flex = sel.style.flex;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'xsel-btn ' + sel.className.replace(/\bselect\b/, '').trim();
  btn.setAttribute('aria-haspopup', 'listbox');
  const label = document.createElement('span');
  label.className = 'xsel-label';
  btn.append(label);
  btn.insertAdjacentHTML('beforeend', '<svg class="xsel-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');
  sel.before(wrap);
  wrap.append(btn, sel);
  sel.classList.add('xsel-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const sync = () => {
    const o = sel.options[sel.selectedIndex];
    label.textContent = o ? o.textContent : '';
    btn.disabled = sel.disabled;
    if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
  };
  sync();
  // Wert von außen gesetzt (sel.value = …) → Beschriftung nachziehen
  const desc = /** @type {PropertyDescriptor & { get: () => any, set: (v: any) => void }} */ (Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value'));
  Object.defineProperty(sel, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
  sel.addEventListener('change', sync);
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });

  const open = () => {
    closeMenu();
    const opts = [...sel.options];
    let cur = sel.selectedIndex;
    const menu = document.createElement('div');
    menu.className = 'xsel-menu';
    menu.setAttribute('role', 'listbox');
    const items = opts.map((o, i) => {
      const it = document.createElement('button');
      it.type = 'button';
      it.className = 'xsel-opt' + (i === sel.selectedIndex ? ' on' : '');
      it.setAttribute('role', 'option');
      it.disabled = o.disabled;
      it.innerHTML = '<span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
      /** @type {Node} */ (it.firstChild).textContent = o.textContent;
      it.addEventListener('click', () => pick(i));
      it.addEventListener('pointermove', () => mark(i));
      menu.append(it);
      return it;
    });
    const mark = (i) => { cur = i; items.forEach((it, j) => it.classList.toggle('hl', j === i)); items[i]?.scrollIntoView({ block: 'nearest' }); };
    const pick = (i) => {
      if (opts[i].disabled) return;
      const changed = sel.selectedIndex !== i;
      sel.selectedIndex = i;
      sync();
      close();
      btn.focus();
      if (changed) { sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); mark(Math.min(items.length - 1, cur + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); mark(Math.max(0, cur - 1)); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(cur); }
      else if (e.key === 'Tab') close();
    };
    const onDown = (e) => { if (!menu.contains(e.target) && !btn.contains(e.target)) close(); };
    const place = () => {
      const r = btn.getBoundingClientRect();
      const w = Math.max(r.width, 200);
      const below = innerHeight - r.bottom - 12;
      const h = Math.min(menu.scrollHeight, 320);
      menu.style.minWidth = `${w}px`;
      menu.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
      if (below < h && r.top > below) { menu.style.top = ''; menu.style.bottom = `${innerHeight - r.top + 6}px`; menu.classList.add('up'); }
      else { menu.style.bottom = ''; menu.style.top = `${r.bottom + 6}px`; menu.classList.remove('up'); }
    };
    document.body.append(menu);
    place();
    mark(Math.max(0, cur));
    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    addEventListener('keydown', onKey, true);
    addEventListener('pointerdown', onDown, true);
    addEventListener('resize', close);
    const onScroll = (e) => { if (!menu.contains(e.target)) close(); };
    addEventListener('scroll', onScroll, true);
    function close() {
      removeEventListener('keydown', onKey, true);
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('resize', close);
      removeEventListener('scroll', onScroll, true);
      btn.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
      menu.classList.add('closing');
      setTimeout(() => menu.remove(), 140);
      if (openMenu?.menu === menu) openMenu = null;
    }
    openMenu = { menu, close };
  };
  btn.addEventListener('click', () => (openMenu && btn.classList.contains('open') ? closeMenu() : open()));
  btn.addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); open(); } });
}

/** Alle (auch später erzeugten) Auswahllisten mit der Klasse „select“ umbauen. */
export function initSelects() {
  const scan = (root) => root.querySelectorAll?.('select.select:not([data-enhanced])').forEach(enhance);
  scan(document);
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const el = /** @type {Element} */ (n);
      if (el.matches('select.select:not([data-enhanced])')) enhance(el); else scan(el);
    }
  }).observe(document.body, { childList: true, subtree: true });
  addEventListener('hashchange', closeMenu);
}
