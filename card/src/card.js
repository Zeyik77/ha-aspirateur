
if (!customElements.get('aspirateur-robot')) customElements.define('aspirateur-robot', AspirateurRobot);

const CARD_VERSION = '__VERSION__';

class AspirateurCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._tab = null;
    this._views = {};
    this._lastSelector = null;
    this._onClick = this._handleClick.bind(this);
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    if (!this._built) this._build();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) return;
    const robots = this._robots();
    this._syncFromSelector(robots);
    this._render();
    Object.values(this._views).forEach(v => { v.hass = hass; });
  }

  getCardSize() { return 8; }
  static getStubConfig() { return {}; }

  _build() {
    this._built = true;
    const style = document.createElement('style');
    style.textContent = CARD_CSS;
    this.shadowRoot.append(style);
    this._root = document.createElement('div');
    this._root.className = 'ac-card';
    this.shadowRoot.append(this._root);
    this._head = document.createElement('div');
    this._body = document.createElement('div');
    this._root.append(this._head, this._body);
    this.shadowRoot.addEventListener('click', this._onClick);
  }

  // ----- Découverte des aspirateurs fournis par l'intégration -----
  _robots() {
    const states = this._hass?.states || {};
    return Object.values(states)
      .filter(s => s.attributes?.integration === 'aspirateur' && s.attributes?.kind === 'robot')
      .sort((a, b) => (a.attributes.order ?? 0) - (b.attributes.order ?? 0));
  }
  _esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  _norm(v) { return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  _syncFromSelector(robots) {
    const sel = this._config.selector;
    const value = sel ? this._hass?.states?.[sel]?.state : null;
    if (!value || value === this._lastSelector) return;
    this._lastSelector = value;
    const found = robots.find(r => this._norm(r.attributes.name) === this._norm(value));
    if (found) this._tab = found.attributes.robot;
  }

  _view(robot) {
    const key = robot.attributes.robot;
    const overrides = (this._config.robots || {})[key] || {};
    const conf = {
      ...overrides,
      profile: robot.attributes.profile,
      vacuum: robot.attributes.vacuum,
      tracker: robot.entity_id,
      robot: key,
      name: robot.attributes.name,
    };
    let view = this._views[key];
    if (!view) {
      view = document.createElement('aspirateur-robot');
      this._views[key] = view;
    }
    const signature = JSON.stringify(conf);
    if (view._signature !== signature) {
      view._signature = signature;
      view.setConfig(conf);
    }
    return view;
  }

  _render() {
    if (!this._built) return;
    const robots = this._robots();
    if (!this._hass) return;
    if (!robots.length) {
      this._head.innerHTML = '';
      this._body.innerHTML = '<div class="no-robot">Intégration « Aspirateurs » introuvable ou sans robot configuré. Ajoute-la dans Paramètres → Appareils et services.</div>';
      return;
    }
    const keys = robots.map(r => r.attributes.robot);
    if (this._tab !== 'settings' && !keys.includes(this._tab)) this._tab = keys[0];
    const tabs = robots.map(r => {
      const key = r.attributes.robot;
      const bad = !!r.attributes.error;
      const crit = Object.values(r.attributes.wear || {}).some(w => w.level === 'crit');
      const warn = Object.values(r.attributes.wear || {}).some(w => w.level === 'warn');
      const dot = bad || crit ? '<i class="dot crit"></i>' : warn ? '<i class="dot warn"></i>' : '';
      const on = this._tab === key;
      return `<button class="tab ${on ? 'on' : ''} ${bad ? 'bad' : ''}" data-action="tab" data-tab="${this._esc(key)}" role="tab" aria-selected="${on}">${this._esc(r.attributes.name)}${dot}</button>`;
    }).join('');
    const gear = this._tab === 'settings';
    this._head.innerHTML = `<nav class="tabs" role="tablist">${tabs}<button class="tab gear ${gear ? 'on' : ''}" data-action="tab" data-tab="settings" role="tab" aria-selected="${gear}" aria-label="Réglages"><ha-icon icon="mdi:cog-outline"></ha-icon></button></nav>`;
    if (gear) {
      this._detachViews();
      this._renderSettings(robots);
      return;
    }
    const robot = robots.find(r => r.attributes.robot === this._tab);
    const view = this._view(robot);
    if (view.parentNode !== this._body) {
      this._body.replaceChildren(view);
    }
    view.hass = this._hass;
  }

  _detachViews() {
    Object.values(this._views).forEach(v => v.remove());
  }

  // ----- Onglet réglages -----
  _settings(robots) { return robots[0]?.attributes?.settings || {}; }

  _toggle(key, title, text, on) {
    return `<div class="row"><div class="row-copy"><strong>${title}</strong>${text ? `<small>${text}</small>` : ''}</div><button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-action="toggle" data-key="${key}" aria-label="${title}"><i></i></button></div>`;
  }
  _stepper(key, title, text, value, min, max, step, unit = '') {
    const shown = key === 'repeat' && Number(value) === 0 ? 'Aucun' : `${value}${unit ? '\u00a0' + unit : ''}`;
    return `<div class="row"><div class="row-copy"><strong>${title}</strong>${text ? `<small>${text}</small>` : ''}</div><div class="stepper-s"><button data-action="step" data-key="${key}" data-delta="${-step}" data-min="${min}" data-max="${max}" aria-label="Moins" ${Number(value) <= min ? 'disabled' : ''}><ha-icon icon="mdi:minus"></ha-icon></button><b>${shown}</b><button data-action="step" data-key="${key}" data-delta="${step}" data-min="${min}" data-max="${max}" aria-label="Plus" ${Number(value) >= max ? 'disabled' : ''}><ha-icon icon="mdi:plus"></ha-icon></button></div></div>`;
  }

  _renderSettings(robots) {
    const s = this._settings(robots);
    const available = robots[0]?.attributes?.targets || [];
    const chosen = Array.isArray(s.notify) ? s.notify : [];
    const targets = [...new Set([...available, ...chosen])];
    const phones = targets.length
      ? targets.map(t => `<button class="phone ${chosen.includes(t) ? 'on' : ''}" data-action="phone" data-target="${this._esc(t)}" aria-pressed="${chosen.includes(t)}"><ha-icon icon="mdi:cellphone"></ha-icon><span>${this._esc(t.replace(/^mobile_app_/, '').replaceAll('_', ' '))}</span><ha-icon class="check" icon="mdi:check-circle"></ha-icon></button>`).join('')
      : '<div class="note">Aucun téléphone trouvé (service notify.mobile_app_…).</div>';
    const stocks = robots.map(r => {
      const items = [['filter', 'Filtre', 'mdi:air-filter'], ['main_brush', 'Brosse principale', 'mdi:broom'], ['side_brush', 'Brosse latérale', 'mdi:pinwheel-outline'], ['mop', 'Serpillière', 'mdi:waves'], ['bag', 'Sac', 'mdi:package-variant']];
      const rows = items.map(([k, label, icon]) => {
        const n = Number(r.attributes.stocks?.[k] ?? 0);
        return `<div class="row slim"><span class="ico"><ha-icon icon="${icon}"></ha-icon></span><div class="row-copy"><strong>${label}</strong></div><div class="stepper-s"><button data-action="stock" data-robot="${this._esc(r.attributes.robot)}" data-item="${k}" data-delta="-1" ${n <= 0 ? 'disabled' : ''} aria-label="Retirer un"><ha-icon icon="mdi:minus"></ha-icon></button><b class="${n <= (s.stock_min ?? 1) ? (n <= 0 ? 'empty' : 'low') : ''}">${n}</b><button data-action="stock" data-robot="${this._esc(r.attributes.robot)}" data-item="${k}" data-delta="1" aria-label="Ajouter un"><ha-icon icon="mdi:plus"></ha-icon></button></div></div>`;
      }).join('');
      return `<div class="sub">${this._esc(r.attributes.name)}</div>${rows}`;
    }).join('');
    const html = `
      <section class="panel hero-set"><div><div class="eyebrow">RÉGLAGES</div><strong>Aspirateurs</strong></div><ha-icon icon="mdi:cog-outline"></ha-icon></section>
      <section class="panel">
        <div class="eyebrow">NOTIFICATIONS</div>
        <div class="phones">${phones}</div>
        ${this._toggle('finished', 'Nettoyage terminé', 'Durée et surface nettoyée', s.finished)}
        ${this._toggle('error', 'Robot bloqué ou en erreur', 'Avec rappel tant que ça dure', s.error)}
        ${this._toggle('wear', 'Consommable à changer', 'Filtre, brosses, serpillière, capteurs', s.wear)}
        ${this._toggle('stock', 'Stock bas', 'Après un remplacement', s.stock)}
        ${this._toggle('station', 'Eau de la station', 'Réservoir à remplir ou à vider', s.station)}
        ${this._toggle('back', 'Retour à la normale', 'Quand l’erreur est résolue', s.back)}
        ${this._toggle('critical', 'Alerte critique', 'Les erreurs passent même en silencieux (iPhone)', s.critical)}
        ${this._stepper('repeat', 'Rappel tant que ça dure', 'Toutes les…', s.repeat ?? 30, 0, 240, 5, 'min')}
        <button class="test" data-action="test"><ha-icon icon="mdi:bell-ring-outline"></ha-icon><span>Envoyer un essai</span></button>
      </section>
      <section class="panel">
        <div class="eyebrow">SEUILS</div>
        ${this._stepper('warn_percent', 'Usure : orange à', 'Reste moins de…', s.warn_percent ?? 20, 2, 90, 5, '%')}
        ${this._stepper('crit_percent', 'Usure : rouge à', 'Reste moins de…', s.crit_percent ?? 10, 1, 80, 1, '%')}
        ${this._stepper('stock_min', 'Stock bas à', 'Alerte quand il en reste…', s.stock_min ?? 1, 0, 20, 1)}
        ${this._stepper('min_minutes', 'Nettoyage minimum', 'Les plus courts sont ignorés', s.min_minutes ?? 3, 0, 30, 1, 'min')}
      </section>
      <section class="panel">
        <div class="eyebrow">STOCKS</div>
        ${stocks}
      </section>
      <div class="foot">Aspirateurs ${CARD_VERSION}</div>`;
    if (html !== this._lastSettingsHtml || !this._body.querySelector('.hero-set')) {
      this._lastSettingsHtml = html;
      this._body.innerHTML = html;
    }
  }

  async _call(domain, service, data) {
    if (!this._hass) return;
    try { await this._hass.callService(domain, service, data); }
    catch (err) { console.error('Aspirateur card service error', err); }
  }

  async _handleClick(ev) {
    const el = ev.composedPath().find(n => n?.dataset?.action);
    if (!el || el.disabled) return;
    const robots = this._robots();
    const s = this._settings(robots);
    const a = el.dataset.action;
    if (a === 'tab') {
      this._tab = el.dataset.tab;
      const robot = robots.find(r => r.attributes.robot === this._tab);
      const sel = this._config.selector;
      if (robot && sel && this._hass.states[sel]) {
        const options = this._hass.states[sel].attributes?.options || [];
        const wanted = options.find(o => this._norm(o) === this._norm(robot.attributes.name));
        if (wanted && this._hass.states[sel].state !== wanted) {
          this._lastSelector = wanted;
          await this._call('input_select', 'select_option', { entity_id: sel, option: wanted });
        }
      }
      this._render();
    } else if (a === 'toggle') {
      await this._call('aspirateur', 'configure', { [el.dataset.key]: !s[el.dataset.key] });
    } else if (a === 'step') {
      const key = el.dataset.key;
      const next = Math.max(Number(el.dataset.min), Math.min(Number(el.dataset.max), Number(s[key] ?? 0) + Number(el.dataset.delta)));
      await this._call('aspirateur', 'configure', { [key]: next });
    } else if (a === 'phone') {
      const t = el.dataset.target;
      const cur = Array.isArray(s.notify) ? s.notify : [];
      await this._call('aspirateur', 'configure', { notify: cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t] });
    } else if (a === 'test') {
      await this._call('aspirateur', 'test', {});
    } else if (a === 'stock') {
      await this._call('aspirateur', 'adjust_stock', { robot: el.dataset.robot, item: el.dataset.item, delta: Number(el.dataset.delta) });
    }
  }
}

customElements.define('aspirateur-card', AspirateurCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'aspirateur-card',
  name: 'Aspirateurs',
  description: 'Un onglet par aspirateur : commandes, pièces, entretien, stocks, historique et réglages des notifications.',
});
