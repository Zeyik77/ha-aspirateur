// Icônes des consommables : modifiables ici, à un seul endroit
const ICONS = {
  filter: 'mdi:air-filter',
  mainBrush: 'mdi:broom',
  sideBrush: 'mdi:pinwheel-outline',
  mop: 'mdi:waves',
  bag: 'mdi:package-variant',
  sensors: 'mdi:eye-outline',
};

class AspirateurRobot extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._modal = null;
    this._lastRender = 0;
    this._selectedRooms = new Set();
    this._maps = null;
    this._roomsLoading = false;
    this._roomsError = '';
    this._roomsRetryAt = 0;
    this._lastMap = null;
    this._onClick = this._handleClick.bind(this);
    this._onChange = this._handleChange.bind(this);
  }

  setConfig(config) {
    const profile = config?.profile === 'xiaomi' ? 'xiaomi' : 'roborock';
    const p = String(config?.vacuum || '').split('.')[1] || (profile === 'xiaomi' ? 'xiaomi_robot_vacuum_x20' : 'roborock_qrevo_edge_series');
    const XIAOMI = {
      eyebrow: 'XIAOMI X20+', model: 'Xiaomi X20+',
      battery: `sensor.${p}_battery_level`, charging: null, progress: null,
      duration: `sensor.${p}_cleaning_time`, durationDivisor: 1, area: `sensor.${p}_cleaned_area`,
      room: `sensor.${p}_current_room`, map: `select.${p}_selected_map`,
      cleanMode: `select.${p}_cleaning_mode`, mop: `select.${p}_mopping_type`, fanSelect: `select.${p}_suction_level`,
      water: `select.${p}_mop_pad_humidity`, dockMode: `select.${p}_auto_empty_frequency`,
      filter: `sensor.${p}_filter_time_left`, mainBrush: `sensor.${p}_main_brush_time_left`,
      sideBrush: `sensor.${p}_side_brush_time_left`, mopPad: `sensor.${p}_mop_pad_time_left`, sensors: null,
      filterPct: `sensor.${p}_filter_left`, mainBrushPct: `sensor.${p}_main_brush_left`,
      sideBrushPct: `sensor.${p}_side_brush_left`, mopPadPct: `sensor.${p}_mop_pad_left`,
      wearUnit: 'h',
      resetFilter: `button.${p}_reset_filter`, resetMainBrush: `button.${p}_reset_main_brush`,
      resetSideBrush: `button.${p}_reset_side_brush`, resetMop: `button.${p}_reset_mop_pad`, resetSensors: null,
      cleanWater: null, dirtyWater: null, mopAttached: null, mopDrying: null, tankAttached: null, waterShortage: null,
      dockError: null, dockErrorButton: null,
      lowWater: `sensor.${p}_low_water_warning`, mopPadState: `sensor.${p}_mop_pad`,
      autoEmptyStatus: `sensor.${p}_auto_empty_status`, selfWashStatus: `sensor.${p}_self_wash_base_status`,
      vacuumError: `sensor.${p}_error`, customized: `switch.${p}_customized_cleaning`, roomEntity: `select.${p}_room_{id}_{key}`,
      cleanService: 'dreame_vacuum.vacuum_clean_segment', roomsService: null,
    };
    const ROBOROCK = {
      eyebrow: 'QREVO EDGE', model: 'Qrevo Edge', durationDivisor: 60, wearUnit: '',
      cleanService: 'roborock.vacuum_clean_segment', roomsService: 'roborock.get_maps',
      battery: `sensor.${p}_batterie`, charging: `binary_sensor.${p}_en_charge`,
      progress: `sensor.${p}_nettoyage_en_cours`, duration: `sensor.${p}_duree_de_nettoyage`,
      area: `sensor.${p}_surface_de_nettoyage`, room: `sensor.${p}_piece_actuelle`,
      map: `select.${p}_carte_selectionnee`, water: `select.${p}_intensite_de_frottement`,
      mop: `select.${p}_parcours_de_lavage_de_sol`,
      filter: `sensor.${p}_temps_restant_filtre`, mainBrush: `sensor.${p}_temps_restant_brosse_principale`,
      sideBrush: `sensor.${p}_temps_restant_brosse_laterale`, sensors: `sensor.${p}_temps_restant_capteurs`,
      resetFilter: `button.${p}_reinitialiser_le_consommable_du_filtre_a_air`,
      resetMainBrush: `button.${p}_reinitialiser_le_consommable_de_la_brosse_principale`,
      resetSideBrush: `button.${p}_reinitialiser_le_consommable_de_la_brosse_laterale`,
      resetSensors: `button.${p}_reinitialiser_le_consommable_du_capteur`,
      cleanMode: `select.${p}_mode_de_nettoyage`, dockMode: `select.${p}_dock_mode_de_vidage`,
      cleanWater: `binary_sensor.${p}_dock_reservoir_d_eau_propre`, dirtyWater: `binary_sensor.${p}_dock_reservoir_d_eau_sale`,
      mopAttached: `binary_sensor.${p}_serpilliere_fixee`, mopDrying: `sensor.${p}_dock_temps_de_sechage_de_la_serpilliere_restant`,
      tankAttached: `binary_sensor.${p}_reservoir_d_eau_fixe`, waterShortage: `binary_sensor.${p}_penurie_d_eau`,
      dockError: `sensor.${p}_dock_erreur_de_dock`, dockErrorButton: `button.${p}_dock_resolve_dock_error`,
      vacuumError: `sensor.${p}_erreur_de_l_aspirateur`,
      warnPercent: 20, critPercent: 10,
    };
    this._config = { warnPercent: 20, critPercent: 10, ...(profile === 'xiaomi' ? XIAOMI : ROBOROCK), ...config, profile };
    this._config.lifetimes = { filter: 150, mainBrush: 300, sideBrush: 200, sensors: 30, mop: 80, ...(config.lifetimes || {}) };
    const mapSig = JSON.stringify(config.map_card || null);
    if (this._mapSig !== undefined && this._mapSig !== mapSig) { this._mapEl = null; this._mapWrap?.remove(); this._mapWrap = null; }
    this._mapSig = mapSig;
    if (!this._built) this._build();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._mapEl) this._mapEl.hass = hass;
    this._render();
    this._renderMap();
    this._updateStockModal();
    this._maybeLoadRooms();
  }

  getCardSize() { return 5; }

  _build() {
    this._built = true;
    const css = document.createElement('style');
    css.textContent = CARD_CSS;
    this.shadowRoot.append(css);
    this._root = document.createElement('div');
    this._root.className = 'rr-card';
    this.shadowRoot.append(this._root);
    // Bas de carte (station, entretien, historique) : rendu après la section Carte
    this._tail = document.createElement('div');
    this._tail.className = 'rr-card tail';
    this.shadowRoot.append(this._tail);
    this.shadowRoot.addEventListener('touchstart', e => {
      const h = e.composedPath().find(el => el?.classList?.contains?.('drawer-head'));
      this._dragY = h ? e.touches[0].clientY : null;
    }, { passive: true });
    this.shadowRoot.addEventListener('touchend', e => {
      if (this._dragY == null) return;
      const dy = e.changedTouches[0].clientY - this._dragY;
      this._dragY = null;
      if (Math.abs(dy) < 28) return;
      const open = this._openSections().has('drawer');
      this._swiped = Date.now();
      if ((dy < 0) !== open) this._toggleSection('drawer');
    }, { passive: true });
    this.shadowRoot.addEventListener('click', this._onClick);
    this.shadowRoot.addEventListener('change', this._onChange);
  }

  _state(entity) { return this._hass?.states?.[entity]; }
  _value(entity, fallback = '—') {
    const s = this._state(entity);
    return s && s.state !== 'unknown' && s.state !== 'unavailable' ? s.state : fallback;
  }
  _attr(entity, attr, fallback = '') { return this._state(entity)?.attributes?.[attr] ?? fallback; }
  _esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  _num(entity) {
    const n = Number.parseFloat(this._value(entity, ''));
    return Number.isFinite(n) ? n : null;
  }
  _fmt(entity, suffix = '') {
    const n = this._num(entity);
    return n === null ? '—' : `${Math.round(n * 10) / 10}${suffix}`;
  }
  _clock(minutes) {
    if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
    const total = Math.max(0, Math.round(minutes));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  _durationText() {
    const raw = this._num(this._config.duration);
    return raw === null ? '—' : this._clock(raw / (this._config.durationDivisor || 60));
  }
  _label(value) {
    const labels = {
      off: 'Désactivé', quiet: 'Silencieux', balanced: 'Équilibré', turbo: 'Turbo',
      max: 'Maximum', max_plus: 'Max+', custom: 'Personnalisé',
      mild: 'Léger', moderate: 'Modéré', intense: 'Intense', high: 'Élevé', low: 'Faible',
      standard: 'Standard', deep: 'En profondeur', deep_plus: 'Très approfondi',
      auto: 'Automatique',
      vacuum: 'Aspiration', mop: 'Lavage', vac_and_mop: 'Aspiration + lavage',
      vac_then_mop: 'Aspiration puis lavage', vacuum_then_mop: 'Aspiration puis lavage',
      smart: 'Intelligent', light: 'Léger', unknown: 'Inconnu',
      sweeping: 'Aspiration', sweeping_and_mopping: 'Aspiration + lavage', mopping_after_sweeping: 'Aspiration puis lavage',
      strong: 'Fort', daily: 'Quotidien', accurate: 'Précis', slightly_dry: 'Peu humide', moist: 'Humide', wet: 'Très humide',
      idle: 'En attente', installed: 'Installée', not_installed: 'Non installée', no_warning: 'Aucune alerte',
      washing: 'Lavage en cours', drying: 'Séchage en cours', emptying: 'Vidage en cours', working: 'En cours',
    };
    const key = String(value ?? '—');
    if (labels[key]) return labels[key];
    const text = key.replaceAll('_', ' ').trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  _friendlyStatus() {
    const state = this._value(this._config.vacuum, 'unknown');
    const labels = {
      cleaning: 'Nettoyage en cours', paused: 'En pause', returning: 'Retour à la station',
      docked: 'À la station', idle: 'En attente', error: 'Erreur', unavailable: 'Indisponible',
      segment_cleaning: 'Nettoyage en cours', zone_cleaning: 'Nettoyage de zone',
    };
    return labels[state] || state.replaceAll('_', ' ');
  }
  _isActive() { return ['cleaning', 'segment_cleaning', 'zone_cleaning'].includes(this._value(this._config.vacuum)); }
  _selectOptions(entity) {
    const s = this._state(entity);
    const options = s?.attributes?.options;
    if (Array.isArray(options) && options.length) {
      const usable = options.filter(o => !['unknown', 'unavailable'].includes(String(o).toLowerCase()));
      return usable.length ? usable : options;
    }
    return s ? [s.state] : [];
  }
  _render() {
    if (!this._built || !this._hass) return;
    const vacuum = this._state(this._config.vacuum);
    if (!vacuum) {
      this._root.innerHTML = `<div class="error">Entité introuvable\u00a0: ${this._esc(this._config.vacuum)}</div>`;
      this._tail.innerHTML = '';
      return;
    }
    const currentMap = this._value(this._config.map, '');
    if (this._lastMap !== currentMap) {
      this._lastMap = currentMap;
      this._loadSelectedRooms();
    }
    this._root.innerHTML = `
      ${this._hero(vacuum)}
      <section class="actions">
        <button class="action primary" data-action="start" ${this._isActive() ? 'disabled' : ''}><ha-icon icon="mdi:play"></ha-icon><span>Démarrer${this._selectedCount() ? ` (${this._selectedCount()})` : ''}</span></button>
        <button class="action" data-action="pause" ${!this._isActive() ? 'disabled' : ''}><ha-icon icon="mdi:pause"></ha-icon><span>Pause</span></button>
        <button class="action" data-action="home" ${['docked','returning'].includes(vacuum.state) ? 'disabled' : ''}><ha-icon icon="mdi:home-import-outline"></ha-icon><span>Retour</span></button>
      </section>
      ${this._scopeToggle()}
      ${this._settingsBlock()}
      ${this._roomsSection()}
      ${this._roomSettingsSection()}`;
    this._tail.innerHTML = `
      ${this._stationSection()}
      ${this._collapsible('maintenance', 'SUIVI DU ROBOT', 'Entretien', 'mdi:tools', this._maintenanceRows())}
      ${this._historySection()}`;
  }

  // ----- Bandeau : état, pièce, durée, surface, batterie -----
  _heroMood(state) {
    if (this._errorText() || state === 'error') return 'danger';
    if (this._isActive()) return 'active';
    if (state === 'paused') return 'paused';
    if (state === 'returning') return 'returning';
    return '';
  }
  _hero(vacuum) {
    const c = this._config;
    const state = vacuum.state;
    const battery = this._num(c.battery);
    const batteryPct = battery === null ? 0 : Math.max(0, Math.min(100, battery));
    const batteryClass = battery === null ? '' : battery < 20 ? 'low' : battery < 50 ? 'mid' : 'ok';
    const progress = this._num(c.progress);
    const hasProgress = !!this._state(c.progress);
    const progressPct = progress === null ? 0 : Math.max(0, Math.min(100, progress));
    const room = this._value(c.room, '');
    const charging = this._value(c.charging, 'off') === 'on';
    const fan = this._fanText(vacuum);
    const err = this._errorText();
    const mood = this._heroMood(state);
    const status = err || this._friendlyStatus();
    const sub = [room && room !== '—' ? room : '', this._isActive() || state === 'paused' ? this._durationText() : ''].filter(Boolean);
    const area = this._num(c.area);
    const chips = [
      this._isActive() || state === 'paused' ? `<span><ha-icon icon="mdi:clock-outline"></ha-icon>${this._durationText()}</span>` : '',
      area !== null && (this._isActive() || state === 'paused' || area > 0) ? `<span><ha-icon icon="mdi:texture-box"></ha-icon>${Math.round(area * 10) / 10} m²</span>` : '',
      `<span><ha-icon icon="mdi:fan"></ha-icon>${this._esc(fan)}</span>`,
    ].filter(Boolean).join('');
    const icon = mood === 'danger' ? 'mdi:alert-circle-outline' : this._isActive() ? 'mdi:robot-vacuum' : state === 'paused' ? 'mdi:pause-circle-outline' : state === 'returning' ? 'mdi:home-import-outline' : charging ? 'mdi:lightning-bolt' : 'mdi:robot-vacuum';
    return `<section class="hero ${mood}">
      <div class="hero-main">
        <div class="hero-eyebrow">${this._esc(c.eyebrow || '')}${this._esc(c.eyebrow && room && room !== '—' && this._isActive() ? ' · ' : '')}${this._isActive() && room && room !== '—' ? this._esc(room) : ''}</div>
        <div class="hero-status"><ha-icon icon="${icon}"></ha-icon><strong>${this._esc(status)}</strong></div>
        <div class="hero-chips">${chips}</div>
      </div>
      <div class="battery-block">
        <div class="battery-ring ${batteryClass}" style="--level:${batteryPct}%"><div class="battery-inner"><ha-icon icon="${charging ? 'mdi:battery-charging' : 'mdi:battery'}"></ha-icon><strong>${battery === null ? '—' : Math.round(battery)}%</strong></div></div>
      </div>
      ${hasProgress && (this._isActive() || state === 'paused') ? `<div class="hero-progress"><div class="progress-track"><span style="width:${progressPct}%"></span></div><strong>${progress === null ? '…' : `${Math.round(progressPct)}%`}</strong></div>` : ''}
    </section>`;
  }

  // ----- Historique des 7 derniers jours (fourni par l'intégration) -----
  _historySection() {
    const days = this._tracker()?.attributes?.history;
    if (!Array.isArray(days) || !days.length) return '';
    const max = Math.max(...days.map(d => d.area || 0), 1);
    const names = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
    const today = days[days.length - 1]?.date;
    const bars = days.map(d => {
      const dt = new Date(`${d.date}T12:00:00`);
      const h = d.area ? Math.max(6, Math.round((d.area / max) * 100)) : 0;
      return `<div class="hist-col ${d.date === today ? 'today' : ''}" title="${this._esc(d.date)} · ${d.count} nettoyage${d.count > 1 ? 's' : ''} · ${this._clock(d.minutes)} · ${Math.round(d.area)} m²"><span class="hist-val">${d.area ? Math.round(d.area) : ''}</span><div class="hist-track"><i style="height:${h}%"></i></div><small>${names[dt.getDay()]}</small></div>`;
    }).join('');
    const a = this._tracker().attributes;
    const total = `${a.total_count_7d || 0} nettoyage${(a.total_count_7d || 0) > 1 ? 's' : ''} · ${this._clock(a.total_minutes_7d || 0)} · ${Math.round(a.total_area_7d || 0)} m²`;
    const content = `<div class="hist"><div class="hist-bars">${bars}</div><div class="hist-total">${total}</div></div>`;
    const n = a.total_count_7d || 0;
    return this._collapsible('history', 'SUR 7 JOURS', 'Historique', 'mdi:chart-bar', content, true, `${n} passage${n > 1 ? 's' : ''}`);
  }

  // ----- Réglages : mode de nettoyage en barre, puis tuiles -----
  _modeInfo(option) {
    const o = String(option);
    if (['vacuum', 'sweeping'].includes(o)) return { icon: 'mdi:robot-vacuum', text: 'Aspiration' };
    if (['mop', 'mopping'].includes(o)) return { icon: 'mdi:waves', text: 'Lavage' };
    if (['vac_and_mop', 'sweeping_and_mopping'].includes(o)) return { icon: 'mdi:layers-outline', text: 'Les deux' };
    if (['vac_then_mop', 'vacuum_then_mop', 'mopping_after_sweeping'].includes(o)) return { icon: 'mdi:arrow-right-circle-outline', text: 'Puis lavage' };
    return { icon: 'mdi:tune-variant', text: this._label(o) };
  }
  _modeBar(def) {
    const cur = this._value(def.entity, '');
    const opts = this._selectOptions(def.entity);
    const buttons = opts.map(o => {
      const info = this._modeInfo(o);
      const on = o === cur;
      return `<button class="${on ? 'selected' : ''}" data-action="set-mode" data-entity="${this._esc(def.entity)}" data-value="${this._esc(o)}" aria-pressed="${on}"><ha-icon icon="${info.icon}"></ha-icon><span>${this._esc(info.text)}</span></button>`;
    }).join('');
    return `<div class="mode-bar" style="--n:${opts.length}" role="group" aria-label="Mode de nettoyage">${buttons}</div>`;
  }
  _settingsBlock() {
    if (this._config.settingsStyle !== 'tiles') return `${this._mapBar()}${this._drawer()}`;
    const defs = this._settingDefs();
    const custom = Array.isArray(this._config.settings) && this._config.settings.length;
    const tiles = defs.filter(d => !(d.key === 'map' && !custom && this._selectOptions(d.entity).length <= 1));
    let bar = '';
    const mode = custom || !this._config.modeBar ? null : tiles.find(d => d.key === 'mode');
    let rest = tiles;
    if (mode && this._usable(mode.entity) && this._selectOptions(mode.entity).length > 1) {
      bar = this._modeBar(mode);
      rest = tiles.filter(d => d !== mode);
    }
    return `${bar}<section class="settings">${rest.map(d => this._settingTile(d)).join('')}</section>`;
  }

  // ----- Réglages en tiroir : une ligne résumé, qui s'ouvre sur des ronds d'icônes -----
  _drawerDefs() {
    const custom = Array.isArray(this._config.settings) && this._config.settings.length;
    const defs = this._settingDefs().filter(d => d.key !== 'map' && (custom || d.key !== 'dock'));
    if (custom) return defs;
    const order = ['mode', 'fan', 'water', 'mop'];
    return defs.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }
  // Sélecteur de carte, au-dessus du tiroir (boutons directs jusqu'à 3 cartes, sinon menu)
  _mapBar() {
    const def = this._settingDefs().find(d => d.key === 'map');
    if (!def || !this._usable(def.entity)) return '';
    const opts = this._selectOptions(def.entity);
    if (opts.length <= 1) return '';
    const cur = this._value(def.entity, '');
    if (opts.length <= 3) {
      const buttons = opts.map(o => `<button class="${o === cur ? 'selected' : ''}" data-action="set-mode" data-entity="${this._esc(def.entity)}" data-value="${this._esc(o)}" aria-pressed="${o === cur}"><ha-icon icon="mdi:layers-outline"></ha-icon><span>${this._esc(o)}</span></button>`).join('');
      return `<div class="map-bar" style="--n:${opts.length}" role="group" aria-label="Carte">${buttons}</div>`;
    }
    return `<button class="map-pick" data-action="open-map"><ha-icon icon="mdi:map-outline"></ha-icon><span>Carte</span><strong>${this._esc(cur)}</strong><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon></button>`;
  }
  _defCurrent(def) {
    if (def.vacuumFan) return this._attr(def.entity, 'fan_speed', '');
    return this._value(def.entity, '');
  }
  _defOptions(def) {
    if (def.vacuumFan) {
      const list = this._config.profile === 'xiaomi' ? this._attr(def.entity, 'fan_speed_list', null) : null;
      return Array.isArray(list) && list.length ? list : ['off', 'quiet', 'balanced', 'turbo', 'max', 'custom', 'max_plus'];
    }
    return this._selectOptions(def.entity);
  }
  _optionIcon(def, option, index, count) {
    if (def.key === 'mode') return this._modeInfo(option).icon;
    if (def.key === 'fan') {
      const o = this._norm(option);
      if (/off|arret/.test(o)) return 'mdi:fan-off';
      if (/quiet|silenc/.test(o)) return 'mdi:weather-night';
      if (/balanced|standard|equil/.test(o)) return 'mdi:fan-speed-1';
      if (/turbo|fort|strong/.test(o)) return 'mdi:fan-speed-2';
      if (/max/.test(o)) return 'mdi:fan-speed-3';
      return 'mdi:fan';
    }
    if (def.key === 'water') return ['mdi:water-outline', 'mdi:water', 'mdi:water-plus', 'mdi:water-plus-outline', 'mdi:waves'][Math.min(index, 4)];
    if (def.key === 'mop') return index === 0 ? 'mdi:waves' : 'mdi:waves-arrow-right';
    if (def.key === 'dock') return ['mdi:delete-empty-outline', 'mdi:delete-restore', 'mdi:delete-sweep-outline'][Math.min(index, 2)];
    return def.icon;
  }
  _optionText(def, option) {
    return def.key === 'mode' ? this._modeInfo(option).text : this._label(option);
  }
  _optionSection(d) {
    const ok = d.vacuumFan ? !!this._state(d.entity) : this._usable(d.entity);
    const cur = this._defCurrent(d);
    const opts = ok ? this._defOptions(d) : [];
    const curText = ok ? (cur ? this._optionText(d, cur) : '—') : (this._perRoom() && ['mode', 'fan', 'water'].includes(d.key) ? 'Réglage par pièce' : 'Indisponible');
    const buttons = opts.map((o, i) => `<button class="drawer-opt ${o === cur ? 'selected' : ''}" data-action="set-mode" data-entity="${this._esc(d.entity)}" data-value="${this._esc(o)}" aria-pressed="${o === cur}"><span class="drawer-dot"><ha-icon icon="${this._optionIcon(d, o, i, opts.length)}"></ha-icon></span><span class="drawer-label">${this._esc(this._optionText(d, o))}</span></button>`).join('');
    return `<div class="drawer-sec"><div class="drawer-title">${d.title}<span>${this._esc(curText)}</span></div>${buttons ? `<div class="drawer-opts">${buttons}</div>` : ''}</div>`;
  }
  _drawer() {
    const defs = this._drawerDefs();
    const open = this._openSections().has('drawer');
    const summary = defs.filter(d => ['mode', 'fan', 'water'].includes(d.key) || (Array.isArray(this._config.settings) && this._config.settings.length && d.key !== 'map')).map(d => {
      const cur = this._defCurrent(d);
      if (!this._usable(d.entity) && !d.vacuumFan) return null;
      return cur ? this._optionText(d, cur) : null;
    }).filter(Boolean).join(' · ') || 'Réglages';
    const head = `<button class="drawer-head" data-action="toggle-section" data-section="drawer" aria-expanded="${open}"><span class="drawer-grip"></span><span class="drawer-line"><span class="lead"><ha-icon icon="mdi:tune-variant"></ha-icon></span><span class="drawer-copy"><span class="eyebrow">RÉGLAGES</span><span class="drawer-sum">${this._esc(summary)}</span></span><ha-icon class="drawer-chevron" icon="mdi:chevron-up"></ha-icon></span></button>`;
    if (!open) return `<section class="drawer">${head}</section>`;
    const sections = defs.map(d => this._optionSection(d)).join('');
    return `<section class="drawer open">${head}<div class="drawer-body">${sections}</div></section>`;
  }

  // ----- Cartographie : carte tierce (ex. xiaomi-vacuum-map-card) hébergée dans une section repliable -----
  _mapEnabled() { return !!this._config.map_card && typeof this._config.map_card === 'object'; }
  _renderMap() {
    if (!this._mapEnabled()) { this._mapWrap?.remove(); this._mapWrap = null; return; }
    if (!this._mapWrap) {
      this._mapWrap = document.createElement('section');
      this._mapWrap.className = 'maintenance collapsible map-wrap';
      this._mapWrap.innerHTML = `<button class="section-head section-toggle" data-action="toggle-section" data-section="map" aria-expanded="false"><div><div class="eyebrow">ZONES ET DÉPLACEMENTS</div><strong>Carte</strong></div><span class="lead"><ha-icon icon="mdi:map-outline"></ha-icon></span><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon></button><div class="map-body"></div>`;
      this._root.after(this._mapWrap);
    }
    const open = this._openSections().has('map');
    this._mapWrap.classList.toggle('open', open);
    this._mapWrap.querySelector('.section-toggle').setAttribute('aria-expanded', String(open));
    const body = this._mapWrap.querySelector('.map-body');
    body.hidden = !open;
    if (open && !this._mapEl && !this._mapLoading) this._createMapCard(body);
  }
  async _createMapCard(body) {
    this._mapLoading = true;
    try {
      const helpers = await window.loadCardHelpers();
      const el = await helpers.createCardElement(this._config.map_card);
      el.hass = this._hass;
      this._mapEl = el;
      body.append(el);
    } catch (err) {
      console.error('Aspirateur card map error', err);
      body.innerHTML = `<div class="rooms-note">Carte indisponible\u00a0: ${this._esc(err?.message || err)}</div>`;
    } finally {
      this._mapLoading = false;
    }
  }

  _usable(entity) {
    const s = this._state(entity);
    return !!s && !['unavailable', 'unknown'].includes(s.state);
  }
  // Aspiration : le select du robot s'il est utilisable, sinon l'attribut fan_speed de l'aspirateur
  _fanFromVacuum() {
    const c = this._config;
    return !!c.fanSelect && !this._usable(c.fanSelect) && !!this._attr(c.vacuum, 'fan_speed', '');
  }
  _roomEntity(id, key) {
    return String(this._config.roomEntity || '').replace('{id}', id).replace('{key}', key);
  }
  _roomSettingDefs() {
    return [
      { key: 'cleaning_mode', icon: 'mdi:robot-vacuum-variant', title: 'Mode de nettoyage' },
      { key: 'suction_level', icon: 'mdi:fan', title: 'Aspiration' },
      { key: 'mop_pad_humidity', icon: 'mdi:water-outline', title: 'Humidité serpillière' },
      { key: 'cleaning_times', icon: 'mdi:repeat', title: 'Passages' },
    ];
  }
  _currentRoomTab() {
    const rooms = this._availableRooms() || [];
    if (!rooms.length) return null;
    return rooms.find(r => r.id === this._roomTab) || rooms[0];
  }
  _roomSettingsSection() {
    if (!this._config.roomEntity || !this._perRoom()) return '';
    const rooms = this._availableRooms() || [];
    const room = this._currentRoomTab();
    if (!room) return '';
    const tabs = rooms.map(r => `<button class="room-tab ${r.id === room.id ? 'selected' : ''}" data-action="room-tab" data-room="${r.id}" aria-pressed="${r.id === room.id}">${this._esc(r.name)}</button>`).join('');
    const tiles = this._roomSettingDefs().map(d => this._settingTile({ key: `room-${d.key}`, icon: d.icon, title: d.title, entity: this._roomEntity(room.id, d.key) })).join('');
    return `<section class="room-settings"><div class="section-head"><div><div class="eyebrow">RÉGLAGE PAR PIÈCE</div><strong>${this._esc(room.name)}</strong></div><ha-icon icon="mdi:tune-variant"></ha-icon></div><div class="room-tabs">${tabs}</div><div class="settings">${tiles}</div></section>`;
  }
  _collapseAll() {
    if (!this._sections?.size) return;
    this._sections.clear();
    this._render();
    this._renderMap();
  }
  connectedCallback() {
    this._onVisible = () => { if (document.visibilityState === 'visible') this._collapseAll(); };
    document.addEventListener('visibilitychange', this._onVisible);
    this._collapseAll();
  }
  disconnectedCallback() {
    document.removeEventListener('visibilitychange', this._onVisible);
  }
  _openSections() {
    if (!this._sections) {
      // Volontairement non persistant : tout est replié à chaque ouverture de la page.
      this._sections = new Set();
      try { localStorage.removeItem('aspirateur-card-sections'); } catch (e) { /* ignore */ }
    }
    return this._sections;
  }
  _toggleSection(id) {
    const set = this._openSections();
    if (set.has(id)) set.delete(id); else set.add(id);
    if (id === 'map') this._renderMap(); else this._render();
  }
  _collapsible(id, eyebrow, title, icon, content, raw = false, note = '') {
    const open = this._openSections().has(id);
    const crit = (content.match(/class="maint-row [^"]*\bcrit\b/g) || []).length;
    const warn = (content.match(/class="maint-row [^"]*\bwarn\b/g) || []).length;
    const badge = crit ? `<span class="section-badge crit">${crit}</span>` : warn ? `<span class="section-badge warn">${warn}</span>` : '';
    return `<section class="maintenance collapsible ${open ? 'open' : ''}"><button class="section-head section-toggle" data-action="toggle-section" data-section="${id}" aria-expanded="${open}"><div><div class="eyebrow">${eyebrow}</div><strong>${title}</strong></div>${note ? `<span class="head-note">${note}</span>` : ''}${badge}<span class="lead"><ha-icon icon="${icon}"></ha-icon></span><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon></button>${open ? (raw ? content : `<div class="maint-list">${content}</div>`) : ''}</section>`;
  }
  _scopeToggle() {
    const sw = this._config.customized;
    if (!sw || !this._state(sw)) return '';
    const on = this._perRoom();
    const off = !this._usable(sw);
    return `<div class="scope-toggle" role="group" aria-label="Type de réglage"><button class="${on ? '' : 'selected'}" data-action="scope-general" aria-pressed="${!on}" ${off ? 'disabled' : ''}><ha-icon icon="mdi:home-outline"></ha-icon><span>Général</span></button><button class="${on ? 'selected' : ''}" data-action="scope-rooms" aria-pressed="${on}" ${off ? 'disabled' : ''}><ha-icon icon="mdi:tune-variant"></ha-icon><span>Par pièce</span></button></div>`;
  }
  _perRoom() { return !!this._config.customized && this._value(this._config.customized, 'off') === 'on'; }
  _fanText(vacuum) {
    const c = this._config;
    if (this._perRoom() && c.fanSelect && !this._usable(c.fanSelect) && !this._attr(c.vacuum, 'fan_speed', '')) return 'Par pièce';
    if (c.fanSelect && !this._fanFromVacuum()) return this._label(this._value(c.fanSelect, 'Indisponible'));
    return this._label(vacuum?.attributes?.fan_speed || 'Indisponible');
  }
  _settingDefs() {
    const c = this._config;
    if (Array.isArray(c.settings) && c.settings.length) return c.settings;
    const fan = c.fanSelect && !this._fanFromVacuum()
      ? { key: 'fan', icon: 'mdi:fan', title: 'Aspiration', entity: c.fanSelect }
      : { key: 'fan', icon: 'mdi:fan', title: 'Aspiration', entity: c.vacuum, vacuumFan: true };
    if (c.profile === 'xiaomi') {
      return [
        { key: 'mode', icon: 'mdi:robot-vacuum-variant', title: 'Mode de nettoyage', entity: c.cleanMode },
        { key: 'mop', icon: 'mdi:waves', title: 'Type de passage', entity: c.mop },
        fan,
        { key: 'water', icon: 'mdi:water-outline', title: 'Humidité serpillière', entity: c.water },
        { key: 'dock', icon: 'mdi:delete-empty-outline', title: 'Fréquence de vidage', entity: c.dockMode },
        { key: 'map', icon: 'mdi:map-outline', title: 'Carte sélectionnée', entity: c.map },
      ];
    }
    return [
      { key: 'mode', icon: 'mdi:robot-vacuum-variant', title: 'Mode de nettoyage', entity: c.cleanMode },
      { key: 'mop', icon: 'mdi:waves', title: 'Parcours de lavage', entity: c.mop },
      fan,
      { key: 'water', icon: 'mdi:water-outline', title: 'Intensité d’eau', entity: c.water },
      { key: 'dock', icon: 'mdi:delete-empty-outline', title: 'Mode de vidage', entity: c.dockMode },
      { key: 'map', icon: 'mdi:map-outline', title: 'Carte sélectionnée', entity: c.map },
    ];
  }
  _settingTile(def) {
    if (def.vacuumFan) return this._setting(def.key, def.icon, def.title, this._fanText(this._state(def.entity)));
    const s = this._state(def.entity);
    const ok = this._usable(def.entity);
    const text = ok ? (def.key === 'map' ? s.state : this._label(s.state)) : (s ? (this._perRoom() && ['mode', 'fan', 'water'].includes(def.key) ? 'Réglage par pièce' : 'Indisponible') : 'Introuvable');
    return this._setting(def.key, def.icon, def.title, text, !ok, ok ? '' : String(def.entity));
  }
  _maintenanceRows() {
    const c = this._config, L = c.lifetimes;
    const rows = [
      this._wearRow({ key: 'filter', title: 'Filtre', icon: ICONS.filter, entity: c.filter, pct: c.filterPct, life: L.filter, stockKey: 'filter' }),
      this._wearRow({ key: 'main-brush', title: 'Brosse principale', icon: ICONS.mainBrush, entity: c.mainBrush, pct: c.mainBrushPct, life: L.mainBrush, stockKey: 'main-brush' }),
      this._wearRow({ key: 'side-brush', title: 'Brosse latérale', icon: ICONS.sideBrush, entity: c.sideBrush, pct: c.sideBrushPct, life: L.sideBrush, stockKey: 'side-brush' }),
    ];
    if (c.mopPad) rows.push(this._wearRow({ key: 'mop', title: 'Serpillière', icon: ICONS.mop, entity: c.mopPad, pct: c.mopPadPct, life: L.mop, stockKey: 'mop' }));
    else rows.push(this._stockRow('mop', 'Serpillières', ICONS.mop));
    rows.push(this._stockRow('bag', 'Sacs', ICONS.bag));
    if (c.sensors) rows.push(this._wearRow({ key: 'sensors', title: 'Capteurs', icon: ICONS.sensors, entity: c.sensors, life: L.sensors }));
    return rows.join('');
  }

  _key(value) {
    return this._norm(value).replace(/[^a-z0-9]/g, '');
  }
  _norm(value) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  }
  _roomIcon(name) {
    const n = this._norm(name);
    const table = [
      [/cuisine/, 'mdi:silverware-fork-knife'], [/wc|toilet/, 'mdi:toilet'],
      [/salle de bain|sdb|douche|bain/, 'mdi:shower'], [/salon|sejour|living|salle a manger/, 'mdi:sofa'],
      [/chambre|dressing/, 'mdi:bed'], [/bureau/, 'mdi:desk'], [/couloir|hall|palier/, 'mdi:door-open'],
      [/entree/, 'mdi:door'], [/buanderie|cellier|lingerie/, 'mdi:washing-machine'],
      [/garage/, 'mdi:garage'], [/escalier/, 'mdi:stairs'],
    ];
    for (const [re, icon] of table) if (re.test(n)) return icon;
    return 'mdi:floor-plan';
  }
  _parseMaps(response, entity) {
    const node = response?.[entity] ?? Object.values(response || {})[0] ?? response;
    let list = node?.maps ?? node;
    if (!Array.isArray(list)) list = list && typeof list === 'object' ? Object.values(list) : [];
    return list.map(m => {
      const raw = m?.rooms ?? [];
      let rooms = [];
      if (Array.isArray(raw)) {
        rooms = raw.map(r => {
          const id = r?.segment_id ?? r?.id ?? r?.segment;
          return { id: Number(id), name: String(r?.name ?? r?.label ?? `Pièce ${id}`) };
        });
      } else if (raw && typeof raw === 'object') {
        rooms = Object.entries(raw).map(([k, v]) => {
          if (/^\d+$/.test(k)) return { id: Number(k), name: String(typeof v === 'object' ? (v?.name ?? `Pièce ${k}`) : v) };
          return { id: Number(typeof v === 'object' ? (v?.segment_id ?? v?.id) : v), name: k };
        });
      }
      return { name: String(m?.name ?? m?.map_name ?? m?.flag ?? ''), rooms: rooms.filter(r => Number.isFinite(r.id)) };
    }).filter(m => m.rooms.length);
  }
  _roomsStorageKey() {
    return `aspirateur-card:${this._config.vacuum}:rooms:${this._key(this._value(this._config.map, '')) || 'default'}`;
  }
  _loadSelectedRooms() {
    this._selectedRooms = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(this._roomsStorageKey()) || '[]');
      if (Array.isArray(saved)) saved.map(Number).filter(Number.isFinite).forEach(id => this._selectedRooms.add(id));
    } catch (err) { /* stockage indisponible : la sélection reste en mémoire */ }
  }
  _saveSelectedRooms() {
    try {
      const key = this._roomsStorageKey();
      if (this._selectedRooms.size) localStorage.setItem(key, JSON.stringify([...this._selectedRooms]));
      else localStorage.removeItem(key);
    } catch (err) { /* stockage indisponible */ }
  }
  _manualRooms() {
    const manual = this._config.rooms;
    if (!Array.isArray(manual) || !manual.length) return [];
    const currentMap = this._key(this._value(this._config.map, ''));
    return manual
      .filter(r => r && (r.segment ?? r.id) != null && (!r.map || !currentMap || [].concat(r.map).some(m => this._key(m) === currentMap)))
      .map(r => ({ id: Number(r.segment ?? r.id), name: r.name || `Pièce ${r.segment ?? r.id}`, icon: r.icon }));
  }
  _hasDeclaredRooms() {
    return Array.isArray(this._config.rooms) && this._config.rooms.length > 0;
  }
  _maybeLoadRooms() {
    if (this._hasDeclaredRooms() || !this._config.roomsService) return;
    if (this._maps || this._roomsLoading || Date.now() < this._roomsRetryAt) return;
    this._loadRooms();
  }
  async _loadRooms() {
    if (this._roomsLoading || !this._hass) return;
    this._roomsLoading = true;
    try {
      const res = await this._hass.callWS({
        type: 'call_service', domain: 'roborock', service: 'get_maps', service_data: {},
        target: { entity_id: this._config.vacuum }, return_response: true,
      });
      const maps = this._parseMaps(res?.response, this._config.vacuum);
      this._maps = maps.length ? maps : null;
      this._roomsError = maps.length ? '' : 'aucune pièce renvoyée par roborock.get_maps';
    } catch (err) {
      this._maps = null;
      this._roomsError = err?.message || 'erreur roborock.get_maps';
      console.error('Aspirateur card get_maps error', err);
    } finally {
      this._roomsLoading = false;
      this._roomsRetryAt = Date.now() + 60000;
      this._render();
    }
  }
  _availableRooms() {
    // Pièces déclarées dans le YAML : elles seules comptent (aucune pour une carte = pas de sélection)
    if (this._hasDeclaredRooms()) return this._manualRooms();
    const currentMap = this._key(this._value(this._config.map, ''));
    if (!this._maps) return null;
    let found = this._maps.find(m => this._key(m.name) === currentMap);
    if (!found && this._maps.length === 1) found = this._maps[0];
    return found ? found.rooms : [];
  }
  _roomsSection() {
    if (!this._hasDeclaredRooms() && !this._config.roomsService) return '';
    const rooms = this._availableRooms();
    if (this._hasDeclaredRooms() && rooms && !rooms.length) return '';
    let body;
    let count = 0;
    let headAction = '';
    if (rooms === null) {
      body = this._roomsError && !this._roomsLoading
        ? `<div class="rooms-note">Pièces indisponibles\u00a0: ${this._esc(this._roomsError)}. Tu peux aussi les déclarer dans le YAML avec <code>rooms:</code>.</div>`
        : '<div class="rooms-note">Chargement des pièces…</div>';
    } else if (!rooms.length) {
      body = `<div class="rooms-note">Aucune pièce trouvée pour la carte «\u00a0${this._esc(this._value(this._config.map, '—'))}\u00a0».</div>`;
    } else {
      count = rooms.filter(r => this._selectedRooms.has(r.id)).length;
      headAction = count === rooms.length
        ? '<button class="rooms-toggle" data-action="rooms-clear">Effacer</button>'
        : '<button class="rooms-toggle" data-action="rooms-all">Tout</button>';
      const chips = rooms.map(r => {
        const on = this._selectedRooms.has(r.id);
        return `<button class="drawer-opt room-opt ${on ? 'selected' : ''}" data-action="room-toggle" data-room="${r.id}" aria-pressed="${on}"><span class="drawer-dot"><ha-icon icon="${this._esc(r.icon || this._roomIcon(r.name))}"></ha-icon></span><span class="drawer-label">${this._esc(r.name)}</span></button>`;
      }).join('');
      body = `<div class="drawer-opts">${chips}</div>${count ? '<div class="rooms-note">Démarrer lancera uniquement les pièces sélectionnées.</div>' : ''}`;
    }
    const note = count ? `<span class="head-note">${count} sélectionnée${count > 1 ? 's' : ''}</span>` : '';
    return `<section class="rooms block"><div class="section-head"><span class="lead"><ha-icon icon="mdi:door-open"></ha-icon></span><div><div class="eyebrow">NETTOYAGE CIBLÉ</div><strong>Pièces</strong></div>${note}${headAction}</div>${body}</section>`;
  }
  _toggleRoom(id) {
    if (!Number.isFinite(id)) return;
    if (this._selectedRooms.has(id)) this._selectedRooms.delete(id); else this._selectedRooms.add(id);
    this._saveSelectedRooms();
    this._render();
  }
  _selectedCount() {
    const rooms = this._availableRooms() || [];
    return rooms.filter(r => this._selectedRooms.has(r.id)).length;
  }
  async _cleanRooms() {
    const rooms = this._availableRooms() || [];
    const segments = rooms.filter(r => this._selectedRooms.has(r.id)).map(r => r.id);
    if (!segments.length) return;
    const [domain, service] = String(this._config.cleanService || 'roborock.vacuum_clean_segment').split('.');
    const known = !this._hass?.services || !!this._hass.services[domain]?.[service];
    if (!known && domain === 'roborock') {
      // Action roborock.vacuum_clean_segment absente : commande native du robot
      await this._call('vacuum', 'send_command', { entity_id: this._config.vacuum, command: 'app_segment_clean', params: [{ segments, repeat: 1 }] });
      return;
    }
    await this._call(domain, service, { entity_id: this._config.vacuum, segments });
  }

  _wearMinutes(entity) {
    const raw = this._value(entity, '—');
    const unit = (String(this._attr(entity, 'unit_of_measurement', '')).trim() || this._config.wearUnit || '').toLowerCase();
    if (raw === '—' || !/^-?\d+(?:[.,]\d+)?$/.test(String(raw).trim())) return null;
    const numeric = Number(String(raw).replace(',', '.'));
    if (['h', 'hr', 'hrs', 'hour', 'hours'].includes(unit)) return Math.max(0, Math.round(numeric * 60));
    if (['min', 'mins', 'minute', 'minutes'].includes(unit)) return Math.max(0, Math.round(numeric));
    if (['s', 'sec', 'secs', 'second', 'seconds'].includes(unit)) return Math.max(0, Math.round(numeric / 60));
    return null;
  }

  _formatWear(entity) {
    const raw = this._value(entity, '—');
    const unit = String(this._attr(entity, 'unit_of_measurement', '')).trim() || this._config.wearUnit || '';
    const total = this._wearMinutes(entity);
    if (total === null) {
      const numeric = raw !== '—' && /^-?\d+(?:[.,]\d+)?$/.test(String(raw).trim());
      return this._esc(numeric && unit ? `${raw} ${unit}` : raw);
    }
    return this._clock(total);
  }

  // Alerte d'usure : orange sous warnPercent %, rouge sous critPercent % de la durée de vie nominale
  _wearLevel(minutes, lifeHours, pctEntity) {
    const given = pctEntity ? this._num(pctEntity) : null;
    if (given !== null) return given <= this._config.critPercent ? 'crit' : given <= this._config.warnPercent ? 'warn' : '';
    if (minutes === null || !lifeHours) return '';
    const pct = (minutes / (lifeHours * 60)) * 100;
    if (pct <= this._config.critPercent) return 'crit';
    if (pct <= this._config.warnPercent) return 'warn';
    return '';
  }

  // ----- Stocks : gérés par l'intégration (attribut « stocks » du capteur de suivi) -----
  _tracker() { return this._state(this._config.tracker); }
  _stockCount(key) {
    const v = this._tracker()?.attributes?.stocks?.[String(key).replaceAll('-', '_')];
    return Number.isFinite(Number(v)) && v !== undefined && v !== null ? Number(v) : null;
  }
  _stockLevel(key) {
    const n = this._stockCount(key);
    if (n === null) return '';
    const min = Number(this._tracker()?.attributes?.settings?.stock_min ?? 1);
    if (n <= 0) return 'empty';
    return n <= min ? 'low' : '';
  }
  _stockInfo(key) {
    return ({
      filter: { title: 'Filtre' },
      'main-brush': { title: 'Brosse principale' },
      'side-brush': { title: 'Brosse latérale' },
      mop: { title: 'Serpillières' },
      bag: { title: 'Sacs' },
    })[key];
  }
  _stockButton(stockKey) {
    const info = this._stockInfo(stockKey);
    const n = this._stockCount(stockKey);
    if (!info || n === null) return '';
    return `<button class="inline-stock ${this._stockLevel(stockKey)}" data-action="adjust-${stockKey}" aria-label="Ajuster le stock\u00a0: ${info.title}"><b>${n}</b> en stock</button>`;
  }

  // Pourcentage de vie restante : valeur du robot si elle existe, sinon temps restant / durée de vie nominale
  _wearPercent(minutes, lifeHours, pctEntity) {
    let value = pctEntity ? this._num(pctEntity) : null;
    if (value === null && minutes !== null && lifeHours) value = (minutes / (lifeHours * 60)) * 100;
    return value === null ? null : Math.max(0, Math.min(100, Math.round(value)));
  }
  _wearRow({ key, title, icon, entity, life, stockKey, pct }) {
    const minutes = this._wearMinutes(entity);
    const level = this._wearLevel(minutes, life, pct);
    const percent = this._wearPercent(minutes, life, pct);
    const left = (minutes === null ? '' : ' <em>restantes</em>') + (percent === null ? '' : ` <em class="wear-pct">· ${percent} %</em>`);
    const stock = stockKey ? this._stockButton(stockKey) : '';
    return `<div class="maint-row ${level}"><span class="wear-icon"><ha-icon icon="${icon}"></ha-icon></span><span class="wear-copy"><small>${title}</small><strong>${this._formatWear(entity)}${left}</strong></span>${stock}${key ? `<button class="wear-reset" data-action="reset-${key}" aria-label="Réinitialiser ${title}" title="Réinitialiser ${title}"><ha-icon icon="mdi:restart"></ha-icon></button>` : ''}</div>`;
  }

  _stockRow(stockKey, title, icon) {
    if (this._stockCount(stockKey) === null) return '';
    return `<div class="maint-row"><span class="wear-icon"><ha-icon icon="${icon}"></ha-icon></span><span class="wear-copy"><strong class="stock-title">${title}</strong></span>${this._stockButton(stockKey)}<button class="wear-reset" data-action="adjust-${stockKey}" aria-label="Ajuster le stock\u00a0: ${title}" title="Ajuster le stock\u00a0: ${title}"><ha-icon icon="mdi:plus-minus-variant"></ha-icon></button></div>`;
  }

  _openStockModal(key) {
    const info = this._stockInfo(key);
    if (!info) return;
    this._closeModal();
    this._stockKey = key;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="eyebrow">STOCK · ${this._esc(String(this._config.name || '').toUpperCase())}</div><h3>${this._esc(info.title)}</h3></div><button class="close" data-action="close-modal" aria-label="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="modal-body"><div class="stepper"><button class="step" data-action="stock-dec" aria-label="Retirer un"><ha-icon icon="mdi:minus"></ha-icon></button><div class="stock-big"><strong>—</strong><span>en stock</span></div><button class="step" data-action="stock-inc" aria-label="Ajouter un"><ha-icon icon="mdi:plus"></ha-icon></button></div><div class="reset-actions"><button class="reset-confirm" data-action="close-modal">Terminé</button></div></div></div>`;
    modal.addEventListener('click', e => { if (e.target === modal) this._closeModal(); });
    this.shadowRoot.append(modal);
    this._modal = modal;
    this._updateStockModal();
  }

  _updateStockModal() {
    if (!this._modal || !this._stockKey) return;
    const n = this._stockCount(this._stockKey);
    const big = this._modal.querySelector('.stock-big strong');
    if (big) big.textContent = n === null ? '—' : String(n);
    const dec = this._modal.querySelector('[data-action="stock-dec"]');
    if (dec) dec.disabled = !(n !== null && n > 0);
  }

  async _adjustStock(delta) {
    const n = this._stockCount(this._stockKey);
    if (n === null || (delta < 0 && n <= 0)) return;
    await this._call('aspirateur', 'adjust_stock', { robot: this._config.robot, item: String(this._stockKey).replaceAll('-', '_'), delta });
  }

  _errorText() {
    const raw = this._value(this._config.vacuumError, 'none');
    if (['none', 'no_error', 'unknown', 'unavailable', '—', ''].includes(raw)) return '';
    const labels = {
      lidar_blocked: 'Capteur laser bloqué', bumper_stuck: 'Pare-chocs coincé', wheels_suspended: 'Roues soulevées',
      cliff_sensor_error: 'Capteur antichute sale ou défaillant', main_brush_jammed: 'Brosse principale bloquée',
      side_brush_jammed: 'Brosse latérale bloquée', side_brush_stuck: 'Brosse latérale bloquée',
      wheels_jammed: 'Roues bloquées', robot_trapped: 'Robot coincé', no_dustbin: 'Bac à poussière absent',
      strainer_error: 'Problème de filtre', compass_error: 'Boussole défaillante',
      optical_flow_sensor_dirt: 'Capteur de sol sale', vertical_bumper_pressed: 'Pare-chocs enfoncé',
      dock_locator_error: 'Station introuvable', return_to_dock_fail: 'Retour à la station impossible',
      low_battery: 'Batterie faible', charging_error: 'Erreur de charge', water_empty: 'Réservoir d’eau vide',
    };
    return labels[raw] || this._label(raw);
  }
  _errorBanner() {
    const text = this._errorText();
    return text ? `<div class="alert-banner" role="alert"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><span>${this._esc(text)}</span></div>` : '';
  }
  _isOn(entity) { return this._value(entity, 'off') === 'on'; }
  _statusRow({ icon, title, text, level = '', button = '' }) {
    return `<div class="maint-row ${level}"><span class="wear-icon"><ha-icon icon="${icon}"></ha-icon></span><span class="wear-copy"><small>${title}</small><strong>${this._esc(text)}</strong></span>${button}</div>`;
  }
  _stationSection() {
    const c = this._config;
    const rows = [];
    if (this._state(c.cleanWater)) {
      rows.push(this._isOn(c.cleanWater)
        ? this._statusRow({ icon: 'mdi:water-outline', title: 'Eau propre', text: 'À remplir', level: 'crit' })
        : this._statusRow({ icon: 'mdi:water-outline', title: 'Eau propre', text: 'Niveau suffisant' }));
    }
    if (this._state(c.dirtyWater)) {
      rows.push(this._isOn(c.dirtyWater)
        ? this._statusRow({ icon: 'mdi:water-opacity', title: 'Eau sale', text: 'À vider', level: 'crit' })
        : this._statusRow({ icon: 'mdi:water-opacity', title: 'Eau sale', text: 'Niveau correct' }));
    }
    if (this._state(c.mopAttached)) {
      const drying = this._wearMinutes(c.mopDrying);
      const attached = this._isOn(c.mopAttached);
      const text = drying > 0 ? `Séchage en cours · ${this._formatWear(c.mopDrying)}` : attached ? 'Fixée' : 'Non fixée';
      rows.push(this._statusRow({ icon: ICONS.mop, title: 'Serpillière', text, level: attached ? '' : 'warn' }));
    }
    if (this._state(c.tankAttached) || this._state(c.waterShortage)) {
      let text = 'Fixé';
      let level = '';
      if (this._isOn(c.waterShortage)) { text = 'Manque d’eau'; level = 'crit'; }
      else if (this._state(c.tankAttached) && !this._isOn(c.tankAttached)) { text = 'Réservoir retiré'; level = 'warn'; }
      rows.push(this._statusRow({ icon: 'mdi:cup-water', title: 'Réservoir du robot', text, level }));
    }
    const dockErr = this._value(c.dockError, 'ok');
    if (!['ok', 'none', 'unknown', 'unavailable', '—'].includes(dockErr)) {
      const button = this._state(c.dockErrorButton)
        ? '<button class="wear-reset" data-action="resolve-dock" aria-label="Résoudre l’erreur" title="Résoudre l’erreur"><ha-icon icon="mdi:wrench-outline"></ha-icon></button>' : '';
      rows.push(this._statusRow({ icon: 'mdi:alert-outline', title: 'Erreur de la station', text: this._label(dockErr), level: 'crit', button }));
    }
    if (this._state(c.lowWater)) {
      const w = this._value(c.lowWater, 'no_warning');
      rows.push(w === 'no_warning'
        ? this._statusRow({ icon: 'mdi:water-outline', title: 'Eau de la station', text: 'Niveau suffisant' })
        : this._statusRow({ icon: 'mdi:water-alert-outline', title: 'Eau de la station', text: this._label(w), level: 'crit' }));
    }
    if (this._state(c.mopPadState)) {
      const m = this._value(c.mopPadState, '—');
      rows.push(this._statusRow({ icon: ICONS.mop, title: 'Serpillière', text: m === 'installed' ? 'Fixée' : this._label(m), level: m === 'installed' ? '' : 'warn' }));
    }
    if (this._state(c.autoEmptyStatus)) rows.push(this._statusRow({ icon: 'mdi:delete-empty-outline', title: 'Vidage automatique', text: this._label(this._value(c.autoEmptyStatus, '—')) }));
    if (this._state(c.selfWashStatus)) rows.push(this._statusRow({ icon: 'mdi:washing-machine', title: 'Lavage de la serpillière', text: this._label(this._value(c.selfWashStatus, '—')) }));
    const custom = Array.isArray(c.settings) && c.settings.length;
    const dock = custom ? null : this._settingDefs().find(d => d.key === 'dock');
    const dockOk = dock && this._usable(dock.entity) && this._selectOptions(dock.entity).length > 1;
    if (!rows.length && !dockOk) return '';
    const dockBlock = dockOk ? `<div class="station-setting">${this._optionSection(dock)}</div>` : '';
    return this._collapsible('station', 'STATION D’ACCUEIL', 'Station', 'mdi:home-import-outline', dockBlock + rows.join(''));
  }
  _setting(key, icon, title, value, disabled = false, hint = '') {
    return `<button class="setting ${disabled ? 'is-off' : ''}" data-action="open-${key}" ${disabled ? 'disabled' : ''} ${hint ? `title="${this._esc(hint)}"` : ''}><span class="setting-icon"><ha-icon icon="${icon}"></ha-icon></span><span class="setting-copy"><span class="setting-title">${title}</span><strong>${this._esc(value)}</strong></span><ha-icon class="chevron" icon="mdi:chevron-right"></ha-icon></button>`;
  }

  async _call(domain, service, data) {
    if (!this._hass) return;
    await this._hass.callService(domain, service, data);
  }
  async _handleClick(ev) {
    if (this._swiped && Date.now() - this._swiped < 400) { this._swiped = 0; return; }
    const button = ev.composedPath().find(el => el?.dataset?.action);
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    const vacuum = this._config.vacuum;
    try {
      if (action === 'start') { if (this._selectedCount()) await this._cleanRooms(); else await this._call('vacuum', 'start', { entity_id: vacuum }); }
      if (action === 'pause') await this._call('vacuum', 'pause', { entity_id: vacuum });
      if (action === 'home') await this._call('vacuum', 'return_to_base', { entity_id: vacuum });
      if (action === 'locate') await this._call('vacuum', 'locate', { entity_id: vacuum });
      if (action === 'scope-general' && this._perRoom()) await this._call('switch', 'turn_off', { entity_id: this._config.customized });
      if (action === 'scope-rooms' && !this._perRoom()) await this._call('switch', 'turn_on', { entity_id: this._config.customized });
      if (action === 'set-mode') { if (button.dataset.value !== this._value(button.dataset.entity, '')) await this._applyOption(button.dataset.entity, button.dataset.value); }
      if (action === 'toggle-section') this._toggleSection(button.dataset.section);
      if (action === 'room-tab') { this._roomTab = Number(button.dataset.room); this._render(); }
      if (action === 'room-toggle') this._toggleRoom(Number(button.dataset.room));
      if (action === 'rooms-all') { (this._availableRooms() || []).forEach(r => this._selectedRooms.add(r.id)); this._saveSelectedRooms(); this._render(); }
      if (action === 'rooms-clear') { this._selectedRooms.clear(); this._saveSelectedRooms(); this._render(); }
      if (action.startsWith('adjust-')) this._openStockModal(action.slice(7));
      if (action === 'stock-inc') await this._adjustStock(1);
      if (action === 'stock-dec') await this._adjustStock(-1);
      if (action === 'resolve-dock') await this._call('button', 'press', { entity_id: this._config.dockErrorButton });
      if (action.startsWith('open-')) this._openMenu(action.slice(5), button);
      if (action === 'pick-option') {
        const { entity, value, current } = button.dataset;
        this._closeModal();
        if (value !== current) await this._applyOption(entity, value);
      }
      if (action.startsWith('reset-')) this._openResetModal(action.slice(6));
      if (action === 'confirm-reset') await this._confirmReset();
      if (action === 'close-modal') this._closeModal();
      if (action === 'modal-backdrop') this._closeModal();
    } catch (err) {
      console.error('Aspirateur card service error', err);
    }
  }
  async _applyOption(entity, value) {
    if (!entity || value == null) return;
    if (entity === this._config.vacuum) {
      await this._call('vacuum', 'set_fan_speed', { entity_id: entity, fan_speed: value });
    } else if (entity.startsWith('input_select.')) {
      await this._call('input_select', 'select_option', { entity_id: entity, option: value });
    } else {
      await this._call('select', 'select_option', { entity_id: entity, option: value });
    }
  }
  async _handleChange(ev) {
    const select = ev.composedPath().find(el => el?.dataset?.entity);
    if (!select) return;
    try {
      await this._applyOption(select.dataset.entity, select.value);
      this._closeModal();
    } catch (err) {
      console.error('Aspirateur card selection error', err);
    }
  }
  _openMenu(key, anchor) {
    let item;
    if (key.startsWith('room-')) {
      const room = this._currentRoomTab();
      const d = this._roomSettingDefs().find(x => `room-${x.key}` === key);
      if (!room || !d) return;
      const entity = this._roomEntity(room.id, d.key);
      item = { title: `${d.title} · ${room.name}`, entity, options: this._selectOptions(entity), current: this._value(entity) };
    } else {
      const def = this._settingDefs().find(d => d.key === key);
      if (def?.vacuumFan) {
        const list = this._config.profile === 'xiaomi' ? this._attr(def.entity, 'fan_speed_list', null) : null;
        item = { title: 'Puissance d’aspiration', entity: def.entity, options: Array.isArray(list) && list.length ? list : ['off','quiet','balanced','turbo','max','custom','max_plus'], current: this._attr(def.entity, 'fan_speed', 'off') };
      } else if (def) {
        item = { title: def.title, entity: def.entity, options: this._selectOptions(def.entity), current: this._value(def.entity) };
      }
    }
    if (!item || !item.entity) return;
    this._closeModal();
    const rows = item.options.map(option => {
      const on = option === item.current;
      return `<button class="menu-option ${on ? 'selected' : ''}" role="option" aria-selected="${on}" data-action="pick-option" data-entity="${this._esc(item.entity)}" data-value="${this._esc(option)}" data-current="${this._esc(item.current)}">${this._esc(this._label(option))}</button>`;
    }).join('');
    const backdrop = document.createElement('div');
    backdrop.className = 'menu-backdrop';
    backdrop.innerHTML = `<div class="menu" role="listbox" aria-label="${this._esc(item.title)}">${rows}</div>`;
    backdrop.addEventListener('click', e => { if (e.target === backdrop) this._closeModal(); });
    this.shadowRoot.append(backdrop);
    this._modal = backdrop;
    this._anchor = anchor || null;
    this._anchor?.classList?.add('open');
    this._positionMenu(backdrop, anchor);
    this._onKey = e => { if (e.key === 'Escape') this._closeModal(); };
    document.addEventListener('keydown', this._onKey);
    backdrop.querySelector('.menu-option.selected')?.focus?.({ preventScroll: true });
  }

  _positionMenu(backdrop, anchor) {
    const menu = backdrop.querySelector?.('.menu');
    if (!menu || !anchor?.getBoundingClientRect) return;
    const area = backdrop.getBoundingClientRect();   // repère réel (même si un parent est transformé)
    const rect = anchor.getBoundingClientRect();
    const gap = 6, margin = 12;
    const width = Math.min(Math.max(rect.width, 230), area.width - margin * 2);
    menu.style.width = `${width}px`;
    const height = menu.scrollHeight;
    const below = area.bottom - rect.bottom - margin - gap;
    const above = rect.top - area.top - margin - gap;
    const openBelow = height <= below || below >= above;
    const room = Math.max(120, openBelow ? below : above);
    menu.style.maxHeight = `${room}px`;
    const shown = Math.min(height, room);
    const top = openBelow ? rect.bottom - area.top + gap : rect.top - area.top - gap - shown;
    // aligné à droite de la tuile si elle est dans la moitié droite de l'écran
    const alignRight = rect.left + rect.width / 2 > area.left + area.width / 2;
    let left = alignRight ? rect.right - area.left - width : rect.left - area.left;
    left = Math.max(margin, Math.min(left, area.width - width - margin));
    menu.style.top = `${Math.max(margin, top)}px`;
    menu.style.left = `${left}px`;
    menu.classList.toggle('up', !openBelow);
  }

  _openResetModal(key) {
    const resets = {
      filter: { entity: this._config.resetFilter, item: 'filter', label: 'le filtre', stock: 'filter' },
      'main-brush': { entity: this._config.resetMainBrush, item: 'main_brush', label: 'la brosse principale', stock: 'main-brush' },
      'side-brush': { entity: this._config.resetSideBrush, item: 'side_brush', label: 'la brosse latérale', stock: 'side-brush' },
      mop: { entity: this._config.resetMop, item: 'mop', label: 'la serpillière', stock: 'mop' },
      sensors: { entity: this._config.resetSensors, item: 'sensors', label: 'les capteurs', stock: null },
    };
    const item = resets[key];
    if (!item?.entity) return;
    this._closeModal();
    this._pendingReset = item;
    let note = '';
    if (item.stock) {
      const n = this._stockCount(item.stock);
      note = n !== null && n > 0
        ? ` Le stock passera de ${n} à ${n - 1}.`
        : ' Le stock est déjà à 0\u00a0: il ne sera pas modifié.';
    }
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="eyebrow">ENTRETIEN · ${this._esc(String(this._config.name || '').toUpperCase())}</div><h3>Confirmer la réinitialisation</h3></div><button class="close" data-action="close-modal" aria-label="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="modal-body"><p>Veux-tu vraiment réinitialiser ${item.label}\u00a0? Cette action remettra son compteur d’usure à zéro.${note}</p><div class="reset-actions"><button class="reset-cancel" data-action="close-modal">Annuler</button><button class="reset-confirm" data-action="confirm-reset"><ha-icon icon="mdi:restart"></ha-icon> Réinitialiser</button></div></div></div>`;
    modal.addEventListener('click', e => { if (e.target === modal) this._closeModal(); });
    this.shadowRoot.append(modal);
    this._modal = modal;
  }

  async _confirmReset() {
    const item = this._pendingReset;
    if (!item?.entity) return;
    const integration = this._hass?.services?.aspirateur?.replace_item && this._config.robot;
    if (integration) {
      // L'intégration remet le compteur du robot à zéro et décompte le stock
      await this._call('aspirateur', 'replace_item', { robot: this._config.robot, item: item.item });
    } else {
      await this._call('button', 'press', { entity_id: item.entity });
    }
    this._closeModal();
  }

  _closeModal() {
    this._anchor?.classList?.remove('open');
    this._anchor = null;
    if (this._onKey) { document.removeEventListener('keydown', this._onKey); this._onKey = null; }
    this._pendingReset = null;
    this._stockKey = null;
    this._modal?.remove();
    this._modal = null;
  }
}
