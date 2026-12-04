/* TrajetVIP — fonctions partagées par toutes les pages */
'use strict';

const SITE = {
  WHATSAPP: '41779127755', // numéro du chauffeur, format international sans "+"
};

/* ---------- Thème clair / sombre ---------- */
const Theme = {
  KEY: 'vtc-theme',
  listeners: [],
  isDark() { return document.documentElement.classList.contains('dark'); },
  apply(mode) {
    document.documentElement.classList.toggle('dark', mode === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === 'dark' ? '#0C0C0D' : '#F7F6F2';
    try { localStorage.setItem(this.KEY, mode); } catch (e) { /* navigation privée */ }
    this.listeners.forEach(fn => fn(mode));
  },
  toggle() { this.apply(this.isDark() ? 'light' : 'dark'); },
  onChange(fn) { this.listeners.push(fn); },
};

document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
  btn.addEventListener('click', () => Theme.toggle());
});

/* ---------- Utilitaires ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Échappe le texte saisi par l'utilisateur avant de l'insérer dans le HTML. */
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Construit une liste <dl> de récapitulatif à partir de paires [libellé, valeur]. */
function recapHtml(rows) {
  return rows
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v, cls]) => `<div class="recap-row"><dt>${escapeHtml(k)}</dt><dd${cls ? ` class="${cls}"` : ''}>${escapeHtml(v)}</dd></div>`)
    .join('');
}

/** Numéro de téléphone plausible (8 à 15 chiffres, "+" optionnel). */
function isValidPhone(v) {
  const digits = String(v).replace(/[\s().-]/g, '');
  return /^\+?\d{8,15}$/.test(digits);
}

function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d)) return '';
  return d.toLocaleString('fr-CH', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Valeur "min" pour un champ datetime-local (maintenant, heure locale). */
function nowForInput(offsetMinutes = 0) {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function whatsappUrl(text) {
  return `https://wa.me/${SITE.WHATSAPP}?text=${encodeURIComponent(text)}`;
}

/* ---------- Notification courte ---------- */
let toastTimer;
function toast(message) {
  let el = $('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

/* ---------- Boutons à choix unique (aria-pressed) ---------- */
function bindChoiceGroup(container, onChange) {
  const buttons = $$('button[data-value]', container);
  buttons.forEach(btn => {
    btn.type = 'button';
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      onChange(btn.dataset.value, btn);
    });
  });
}

/* ---------- Année du pied de page ---------- */
$$('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });

/* ---------- Publicité Google AdSense (chargée une seule fois) ---------- */
window.addEventListener('load', () => {
  const slots = $$('ins.adsbygoogle');
  if (!slots.length) return;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7709468108536158';
  s.onload = () => slots.forEach(() => { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* bloqueur de pub */ } });
  document.head.appendChild(s);
});
