import { isKid } from '../core/kids';
import { store } from '../core/storage';

/** Tiny DOM helpers: h('div.card', {onclick}, children) */
type Child = Node | string | number | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(sel: string, attrs: Record<string, any> = {}, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div') as HTMLElementTagNameMap[K];
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) (el as any)[k.toLowerCase()] = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let cleanup: (() => void) | null = null;
export function mount(el: HTMLElement, onLeave?: () => void) {
  cleanup?.();
  cleanup = onLeave ?? null;
  const app = document.getElementById('app')!;
  document.body.classList.toggle('kid', isKid(store.settings));
  app.replaceChildren(el);
  window.scrollTo(0, 0);
}

export function toast(msg: string, ms = 2200) {
  const t = h('div.toast', {}, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
