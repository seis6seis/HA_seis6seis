/* Seis6seis: tarjetas del panel de casa, cada una con su editor visual */
const ESC = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BAD = ['unavailable', 'unknown', '', undefined, null];
const ICON = (i) => `<ha-icon icon="${ESC(i)}"></ha-icon>`;
const NUM = (v, d = 1) => (BAD.includes(v) || isNaN(+v) ? '—' : (+v).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }));
const WEATHER = {
  'clear-night': ['mdi:weather-night', 'Despejado'], cloudy: ['mdi:weather-cloudy', 'Nublado'], fog: ['mdi:weather-fog', 'Niebla'],
  hail: ['mdi:weather-hail', 'Granizo'], lightning: ['mdi:weather-lightning', 'Tormenta'], 'lightning-rainy': ['mdi:weather-lightning-rainy', 'Tormenta'],
  partlycloudy: ['mdi:weather-partly-cloudy', 'Parcialmente nublado'], pouring: ['mdi:weather-pouring', 'Lluvia fuerte'],
  rainy: ['mdi:weather-rainy', 'Lluvia'], snowy: ['mdi:weather-snowy', 'Nieve'], 'snowy-rainy': ['mdi:weather-snowy-rainy', 'Aguanieve'],
  sunny: ['mdi:weather-sunny', 'Soleado'], windy: ['mdi:weather-windy', 'Viento'], 'windy-variant': ['mdi:weather-windy-variant', 'Viento'],
  exceptional: ['mdi:alert', 'Excepcional'],
};
const HVAC = { off: 'Apagado', heat: 'Calefacción', cool: 'Frío', auto: 'Automático', heat_cool: 'Automático', dry: 'Deshumidificando', fan_only: 'Ventilando' };
const NOISE = /block_internet|network_indicator|child_lock|bloqueo_infantil|announcements|communications|no_molestar|do_not_disturb|^switch\.camara_salon_|^switch\.(dormitorio_|salon_)?aire_|^switch\.schedule_/;

/* ---------- ayudas para los formularios ---------- */
const text = (name, label) => ({ name, label, selector: { text: {} } });
const iconSel = (name = 'icon', label = 'Icono') => ({ name, label, selector: { icon: {} } });
const bool = (name, label) => ({ name, label, selector: { boolean: {} } });
const num = (name, label, min, max) => ({ name, label, selector: { number: { min, max, mode: 'box' } } });
const ent = (name, label, domain, multiple = false) => ({ name, label, selector: { entity: { ...(domain ? { domain } : {}), multiple, ...(multiple ? { reorder: true } : {}) } } });
const sel = (name, label, options) => ({ name, label, selector: { select: { mode: 'dropdown', options: options.map(([value, l]) => ({ value, label: l })) } } });
const LOOK = [text('title', 'Título'), iconSel(), text('accent', 'Color de acento (ej. #42a5f5)'), text('background', 'Fondo (color o degradado CSS)')];

/* ---------- base de las tarjetas ---------- */
class S66Card extends HTMLElement {
  static schema = [];
  static lists = [];
  static defaults = {};

  static async getConfigElement() {
    // Fuerza a Home Assistant a cargar ha-form y los selectores
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'entities', entities: [] });
      await card.constructor.getConfigElement();
    } catch (e) { /* ya cargados */ }
    const editor = document.createElement('seis6seis-editor');
    editor.card = this;
    return editor;
  }

  static getStubConfig() { return { ...this.defaults }; }

  setConfig(config) {
    this._config = { ...this.constructor.defaults, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._click(e));
    }
    this._sig = null;
    this._slowAt = 0;
    this._unsubscribe();
    if (this._hass) this._update();
  }

  getCardSize() { return 4; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }

  set hass(hass) { this._hass = hass; this._update(); }

  connectedCallback() {
    this._timer = setInterval(() => this._hass && this._update(), 15000);
    if (this._hass) this._update();
  }

  disconnectedCallback() { clearInterval(this._timer); this._unsubscribe(); }

  _unsubscribe() {
    (this._subs || []).forEach((p) => p.then((u) => u && u()).catch(() => {}));
    this._subs = null;
  }

  _update() {
    if (!this._config) return;
    this.load();
    const c = this._config;
    const html = this.render();
    if (html === this._sig) return;
    this._sig = html;
    const vars = [c.accent ? `--accent:${c.accent}` : '', c.background ? `--card-bg:${c.background}` : ''].filter(Boolean).join(';');
    this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="root" style="${ESC(vars)}">${html}</div>`;
  }

  load() {}
  render() { return ''; }

  _head(defTitle, defIcon, extra = '') {
    const c = this._config;
    return `<header>${ICON(c.icon || defIcon)}<h2>${ESC(c.title || defTitle)}</h2>${extra}</header>`;
  }

  /* ---------- entidades ---------- */
  _st(id) { return this._hass.states[id]; }
  _ok(id) { const s = this._st(id); return s && !BAD.includes(s.state); }
  _name(id) { return this._st(id)?.attributes.friendly_name || id; }
  _area(id) {
    const e = this._hass.entities?.[id];
    return e?.area_id || this._hass.devices?.[e?.device_id]?.area_id || null;
  }
  _hidden(id) {
    const e = this._hass.entities?.[id];
    return e?.hidden || (e?.labels || []).includes('ocultar_panel');
  }
  _domain(domain) { return Object.keys(this._hass.states).filter((id) => id.startsWith(`${domain}.`) && !this._hidden(id)); }
  _byClass(cls) { return this._domain('binary_sensor').filter((id) => this._st(id).attributes.device_class === cls); }

  // Elegidas (en su orden) y, si "auto" está activo, el resto del dominio
  _items(domain) {
    const c = this._config;
    const chosen = (c.entities || []).filter((i) => i?.entity && this._st(i.entity));
    if (c.auto === false) return chosen;
    const seen = new Set([...chosen.map((i) => i.entity), ...(c.exclude || [])]);
    return [...chosen, ...this._domain(domain).filter((id) => !seen.has(id)).map((entity) => ({ entity }))];
  }

  _img(file) {
    if (!file) return '';
    if (file.startsWith('/') || file.includes('://')) return file;
    return `${this._config.image_path || '/local/img'}/${file}`;
  }

  /* ---------- acciones ---------- */
  _click(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const { act, id } = el.dataset;
    if (act === 'nav') {
      if (!id) return;
      history.pushState(null, '', id);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    } else if (act === 'more') {
      if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
    } else if (act === 'toggle') {
      this._hass.callService('homeassistant', 'toggle', { entity_id: id });
    } else {
      this.action(act, id);
    }
  }

  action() {}
}

/* ---------- cabecera ---------- */
class S66Header extends S66Card {
  static defaults = { image_path: '/local/img', height: 230 };
  static schema = [
    text('title', 'Título fijo (vacío = saludo según la hora)'), text('subtitle', 'Subtítulo fijo'), iconSel(),
    text('image', 'Imagen fija (vacío = cambia según el sol)'), text('image_path', 'Carpeta de imágenes'),
    num('height', 'Altura (px)', 100, 600), bool('hide_clock', 'Ocultar fecha y hora'),
  ];
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  _phase() {
    const sun = this._st('sun.sun');
    if (!sun) return 'dia';
    const { elevation, rising } = sun.attributes;
    if (elevation < -6) return 'noche';
    if (elevation < 8) return rising ? 'amanecer' : 'atardecer';
    return 'dia';
  }
  render() {
    const c = this._config, now = new Date(), h = now.getHours();
    const hello = h >= 6 && h < 14 ? 'Buenos días' : h >= 14 && h < 21 ? 'Buenas tardes' : 'Buenas noches';
    const user = (this._hass.user?.name || '').split(' ')[0];
    const date = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    return `<div class="hero" style="--img:url('${ESC(this._img(c.image || `header-casa-${this._phase()}.jpg`))}');min-height:${+c.height || 230}px">
      <div class="hello">${ICON(c.icon || 'mdi:home-lock')}<div><h1>${ESC(c.title || (user ? `${hello}, ${user}` : hello))}</h1><p>${ESC(c.subtitle || 'Bienvenido a casa.')}</p></div></div>
      ${c.hide_clock ? '' : `<div class="clock"><span>${ESC(date.charAt(0).toUpperCase() + date.slice(1))}</span><b>${now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</b></div>`}</div>`;
  }
}

/* ---------- estados (chips) ---------- */
const CHIPS = [['people', 'En casa'], ['alarm', 'Alarma'], ['doors', 'Puertas'], ['windows', 'Ventanas'],
  ['motion', 'Movimiento'], ['lights', 'Luces'], ['climate', 'Climatización'], ['smoke', 'Humo'], ['leak', 'Fugas de agua'], ['covers', 'Persianas'], ['battery', 'Baterías'],
  ['entity', 'Otra entidad']];
class S66Chips extends S66Card {
  static defaults = { items: [{ type: 'people' }, { type: 'alarm' }, { type: 'doors' }, { type: 'windows' }] };
  static schema = [
    ent('persons', 'Personas', 'person', true), ent('alarm', 'Alarma', 'alarm_control_panel'), ent('lock', 'Cerradura', 'lock'),
    ent('doors', 'Sensores de puerta', 'binary_sensor', true), ent('windows', 'Ventanas (vacío = todas)', 'binary_sensor', true),
    ent('motion', 'Sensores de movimiento (vacío = todos)', 'binary_sensor', true), ent('lights', 'Luces (vacío = todas)', ['light', 'switch'], true),
    ent('climate', 'Climatización (vacío = todos los equipos)', ['climate', 'fan'], true), ent('smoke', 'Detectores de humo (vacío = todos)', 'binary_sensor', true),
    ent('leak', 'Sensores de fugas (vacío = todos)', 'binary_sensor', true), ent('covers', 'Persianas (vacío = todas)', 'cover', true),
    ent('batteries', 'Baterías (vacío = todas)', ['sensor', 'binary_sensor'], true), num('battery_level', 'Avisar de batería por debajo de (%)', 1, 100),
    bool('overlap', 'Superponer sobre la cabecera'),
  ];
  static lists = [{ key: 'items', title: 'Fichas y orden', label: (i) => i.name || CHIPS.find((c) => c[0] === i.type)?.[1] || 'Ficha',
    schema: [sel('type', 'Tipo', CHIPS), text('name', 'Nombre'), iconSel(), ent('entity', 'Entidad (tipo "Otra entidad")')], blank: { type: 'entity' } }];
  static getStubConfig(hass) {
    const first = (d) => Object.keys(hass.states).find((i) => i.startsWith(`${d}.`));
    return { ...this.defaults, persons: Object.keys(hass.states).filter((i) => i.startsWith('person.')), alarm: first('alarm_control_panel'), lock: first('lock') };
  }
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  _chip(item, icon, title, value, tone, id) {
    return `<button class="chip ${tone}" data-act="more" data-id="${ESC(id)}">${ICON(item.icon || icon)}<span><b>${ESC(item.name || title)}</b><small>${ESC(value)}</small></span></button>`;
  }
  // Fichas que cuentan cuántas entidades de un grupo están activas
  _group(item) {
    const c = this._config;
    const pick = (chosen, all) => (chosen?.length ? chosen : all()).filter((id) => this._ok(id));
    const state = (id) => this._st(id).state;
    const on = (id) => state(id) === 'on';
    const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
    const make = (ids, active, icons, title, busy, idle, tone = 'amber') => {
      const hits = ids.filter(active);
      const value = !ids.length ? 'Sin datos' : hits.length ? busy(hits) : idle;
      return this._chip(item, icons[hits.length ? 0 : 1], title, value, hits.length ? tone : '', hits[0] || ids[0] || '');
    };
    switch (item.type) {
      case 'motion':
        return make(pick(c.motion, () => [...this._byClass('motion'), ...this._byClass('occupancy')]), on, ['mdi:motion-sensor', 'mdi:motion-sensor-off'], 'Movimiento',
          (h) => (h.length > 1 ? `${h.length} zonas` : this._name(h[0])), 'Sin movimiento');
      case 'lights':
        return make(pick(c.lights, () => this._domain('light')), on, ['mdi:lightbulb-on', 'mdi:lightbulb-outline'], 'Luces',
          (h) => plural(h.length, 'encendida', 'encendidas'), 'Apagadas');
      case 'climate':
        return make(pick(c.climate, () => this._domain('climate')), (id) => state(id) !== 'off', ['mdi:thermostat', 'mdi:thermostat'], 'Climatización',
          (h) => plural(h.length, 'equipo encendido', 'equipos encendidos'), 'En reposo', 'green');
      case 'smoke':
        return make(pick(c.smoke, () => this._byClass('smoke')), on, ['mdi:smoke-detector-alert', 'mdi:smoke-detector'], 'Humo',
          (h) => `¡Detectado! ${this._name(h[0])}`, 'Sin humo');
      case 'leak':
        return make(pick(c.leak, () => this._byClass('moisture')), on, ['mdi:water-alert', 'mdi:water-check'], 'Fugas de agua',
          (h) => `¡Fuga! ${this._name(h[0])}`, 'Sin fugas');
      case 'covers':
        return make(pick(c.covers, () => this._domain('cover')), (id) => state(id) !== 'closed', ['mdi:window-shutter-open', 'mdi:window-shutter'], 'Persianas',
          (h) => plural(h.length, 'abierta', 'abiertas'), 'Cerradas');
      case 'battery': {
        const min = +c.battery_level || 20;
        const low = (id) => (id.startsWith('binary_sensor.') ? on(id) : +state(id) < min);
        const all = () => [...this._domain('sensor'), ...this._domain('binary_sensor')].filter((id) => this._st(id).attributes.device_class === 'battery');
        return make(pick(c.batteries, all), low, ['mdi:battery-alert', 'mdi:battery'], 'Baterías', (h) => plural(h.length, 'baja', 'bajas'), 'Correctas');
      }
      default:
        return null;
    }
  }
  render() {
    const c = this._config;
    const ALARM = { disarmed: 'Desarmada', armed_home: 'Armada en casa', armed_away: 'Armada', armed_night: 'Armada noche', armed_vacation: 'Armada vacaciones', arming: 'Armando…', pending: 'Pendiente', triggered: '¡Disparada!' };
    const chips = (c.items || []).map((item) => {
      if (item.type === 'people') {
        const home = (c.persons || []).filter((p) => this._st(p)?.state === 'home');
        return this._chip(item, 'mdi:home', home.length ? 'En casa' : 'Fuera', home.map((p) => this._name(p)).join(', ') || 'Nadie en casa', home.length ? 'green' : '', home[0] || c.persons?.[0]);
      }
      if (item.type === 'alarm') {
        const s = this._st(c.alarm)?.state;
        return this._chip(item, 'mdi:shield', 'Alarma', ALARM[s] || 'Sin datos', s === 'disarmed' ? 'green' : 'amber', c.alarm);
      }
      if (item.type === 'doors') {
        const open = (c.doors || []).some((d) => this._st(d)?.state === 'on');
        const unlocked = c.lock && this._ok(c.lock) && this._st(c.lock).state !== 'locked';
        return this._chip(item, open || unlocked ? 'mdi:lock-open-variant' : 'mdi:lock', 'Puertas', open ? 'Abiertas' : unlocked ? 'Sin cerrar con llave' : 'Cerradas', open || unlocked ? 'amber' : '', c.lock || c.doors?.[0]);
      }
      if (item.type === 'windows') {
        const all = c.windows?.length ? c.windows : this._byClass('window');
        const open = all.filter((w) => this._st(w)?.state === 'on');
        return this._chip(item, open.length ? 'mdi:window-open' : 'mdi:window-closed', 'Ventanas', open.length ? `${open.length} abierta${open.length > 1 ? 's' : ''}` : 'Cerradas', open.length ? 'amber' : '', open[0] || all[0]);
      }
      const group = this._group(item);
      if (group) return group;
      const s = this._st(item.entity);
      const value = s ? (this._hass.formatEntityState?.(s) || s.state) : 'Sin datos';
      return this._chip(item, 'mdi:information', s?.attributes.friendly_name || 'Entidad', value, '', item.entity);
    }).join('');
    return `<div class="chips ${c.overlap ? 'overlap' : ''}">${chips}</div>`;
  }
}

/* ---------- clima en casa ---------- */
class S66Indoor extends S66Card {
  static schema = [...LOOK, ent('temperature', 'Temperatura', 'sensor'), ent('humidity', 'Humedad', 'sensor'), ent('pm25', 'Calidad del aire (PM2.5)', 'sensor')];
  static getStubConfig(hass) {
    const find = (cls) => Object.keys(hass.states).find((i) => hass.states[i].attributes.device_class === cls);
    return { temperature: find('temperature'), humidity: find('humidity'), pm25: find('pm25') };
  }
  render() {
    const c = this._config;
    const pm = this._ok(c.pm25) ? +this._st(c.pm25).state : null;
    const air = pm === null ? 'Sin datos' : pm <= 12 ? 'Buena' : pm <= 35 ? 'Regular' : 'Mala';
    return `<section class="card blue indoor" data-act="more" data-id="${ESC(c.temperature)}">${this._head('Clima en casa', 'mdi:thermometer', ICON('mdi:chevron-right'))}
      <div class="big">${NUM(this._st(c.temperature)?.state)}<sup>°C</sup></div>
      <div class="pair"><span class="water">${ICON('mdi:water')}${NUM(this._st(c.humidity)?.state, 0)} %</span><span class="leaf">${ICON('mdi:leaf')}${air}</span></div></section>`;
  }
}

/* ---------- luces ---------- */
class S66Lights extends S66Card {
  static defaults = { auto: true };
  static schema = [...LOOK, bool('auto', 'Añadir automáticamente las luces nuevas'), ent('exclude', 'Luces que no quiero ver', ['light', 'switch'], true),
    num('columns', 'Columnas (vacío = automático)', 1, 8), bool('hide_bar', 'Ocultar barra'), bool('hide_button', 'Ocultar "Apagar todas"')];
  static lists = [{ key: 'entities', title: 'Mis luces y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || i.entity || 'Luz nueva',
    schema: [ent('entity', 'Entidad', ['light', 'switch']), text('name', 'Nombre'), iconSel()], blank: {}, fill: 'light' }];
  render() {
    const c = this._config, items = this._items('light');
    const on = items.filter((i) => this._st(i.entity).state === 'on').length;
    const grid = c.columns ? `grid-template-columns:repeat(${+c.columns},1fr)` : '';
    return `<section class="card lights">${this._head('Luces', 'mdi:lightbulb', `<em>${on} encendida${on === 1 ? '' : 's'} de ${items.length}</em>`)}
      ${c.hide_bar ? '' : `<div class="bar"><i style="width:${items.length ? (100 * on) / items.length : 0}%"></i></div>`}
      <div class="scroll" style="${grid}">${items.map((i) => {
        const s = this._st(i.entity).state, name = i.name || this._name(i.entity);
        return `<button class="lamp ${ESC(s)}" data-act="toggle" data-id="${ESC(i.entity)}" title="${ESC(name)}">${ICON(i.icon || 'mdi:lightbulb')}<b>${ESC(name)}</b><small>${s === 'on' ? 'Encendida' : s === 'off' ? 'Apagada' : 'No disponible'}</small></button>`;
      }).join('')}</div>
      ${c.hide_button ? '' : `<button class="wide" data-act="off">${ICON('mdi:power')}Apagar todas las luces</button>`}</section>`;
  }
  action(act) {
    if (act !== 'off') return;
    const on = this._items('light').map((i) => i.entity).filter((id) => this._st(id).state === 'on');
    if (on.length) this._hass.callService('homeassistant', 'turn_off', { entity_id: on });
  }
}

/* ---------- climatización ---------- */
class S66Climate extends S66Card {
  static defaults = { auto: true };
  static schema = [...LOOK, bool('auto', 'Añadir automáticamente los equipos nuevos'), ent('exclude', 'Equipos que no quiero ver', 'climate', true), bool('hide_mode', 'Ocultar el indicador de modo')];
  static lists = [{ key: 'entities', title: 'Mis equipos y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || i.entity || 'Equipo nuevo',
    schema: [ent('entity', 'Entidad', ['climate', 'fan']), text('name', 'Nombre'), iconSel()], blank: {}, fill: 'climate' }];
  render() {
    const c = this._config, items = this._items('climate');
    const modes = items.map((i) => this._st(i.entity).state);
    const mode = modes.includes('cool') ? ['Modo verano', 'mdi:snowflake'] : modes.includes('heat') ? ['Modo invierno', 'mdi:fire'] : ['Todo en reposo', 'mdi:leaf'];
    return `<section class="card">${this._head('Climatización', 'mdi:fan')}
      <div class="list climate">${items.map((i) => {
        const s = this._st(i.entity), a = s.attributes;
        const icon = i.icon || (s.state === 'heat' ? 'mdi:fire' : s.state === 'off' ? 'mdi:power' : 'mdi:snowflake');
        const target = s.state !== 'off' && a.temperature != null ? ` · ${NUM(a.temperature)}°` : '';
        const label = HVAC[s.state] || (s.state === 'on' ? 'Encendido' : 'No disponible');
        return `<button class="row ${ESC(s.state)}" data-act="more" data-id="${ESC(i.entity)}">${ICON(icon)}<span><b>${ESC(i.name || this._name(i.entity))}</b><small>${label}${target}</small></span>${a.current_temperature != null ? `<em>${NUM(a.current_temperature)} °C</em>` : ''}</button>`;
      }).join('')}</div>
      ${c.hide_mode ? '' : `<div class="wide mode">${ICON(mode[1])}${mode[0]}</div>`}</section>`;
  }
}

/* ---------- aire acondicionado ---------- */
const AC_MODES = [['off', 'mdi:power', '#9aa4b2'], ['fan_only', 'mdi:fan', '#9aa4b2'], ['dry', 'mdi:water-percent', '#4dd0e1'], ['cool', 'mdi:snowflake', '#42a5f5'],
  ['heat', 'mdi:fire', '#ff8a3d'], ['auto', 'mdi:thermostat-auto', '#b39ddb'], ['heat_cool', 'mdi:thermostat-auto', '#b39ddb']];
const AC_LABEL = { off: 'Apagado', heat: 'Calor', cool: 'Frío', auto: 'Auto', heat_cool: 'Auto', dry: 'Seco', fan_only: 'Ventilador' };
const AC_FAN = { auto: 'Automático', low: 'Bajo', medium: 'Medio', middle: 'Medio', high: 'Alto', quiet: 'Silencioso', turbo: 'Turbo', top: 'Máximo', on: 'Encendido', off: 'Apagado' };
const AC_SWING = { off: 'Fijo', both: 'Ambos', vertical: 'Vertical', horizontal: 'Horizontal', on: 'Oscilando' };
const AC_ICONS = [[/echo/i, 'mdi:account-voice'], [/screen|display|pantalla/i, 'mdi:monitor'], [/silent|silenc/i, 'mdi:volume-off'], [/sleep|sue/i, 'mdi:bed'],
  [/rapid|turbo|boost/i, 'mdi:fast-forward'], [/health|salud/i, 'mdi:heart-pulse'], [/heating|10deg/i, 'mdi:fire'], [/eco/i, 'mdi:leaf'], [/mute/i, 'mdi:volume-mute'],
  [/clean|limpi/i, 'mdi:broom'], [/light|luz/i, 'mdi:lightbulb']];
const acPoint = (deg) => [100 + 80 * Math.cos((deg * Math.PI) / 180), 100 + 80 * Math.sin((deg * Math.PI) / 180)];
const acArc = (from, to) => {
  const [x0, y0] = acPoint(from), [x1, y1] = acPoint(to);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A80 80 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

class S66Aircon extends S66Card {
  static defaults = { show_fan: true, show_swing: true, auto: true };
  static schema = [ent('entity', 'Aire acondicionado', 'climate'), text('name', 'Nombre'), text('accent', 'Color de acento (ej. #42a5f5)'), text('background', 'Fondo (color o degradado CSS)'),
    bool('show_fan', 'Mostrar velocidad del ventilador'), bool('show_swing', 'Mostrar oscilación'), bool('auto', 'Mostrar automáticamente los interruptores del equipo'),
    ent('exclude', 'Interruptores que no quiero ver', 'switch', true)];
  static lists = [{ key: 'entities', title: 'Interruptores fijos y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || i.entity || 'Interruptor nuevo',
    schema: [ent('entity', 'Interruptor', ['switch', 'input_boolean']), text('name', 'Nombre'), iconSel()], blank: {} }];
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }

  setConfig(config) {
    super.setConfig(config);
    if (!this._wired) {
      this._wired = true;
      this.shadowRoot.addEventListener('change', (e) => this._change(e));
    }
  }

  disconnectedCallback() { super.disconnectedCallback(); clearTimeout(this._tt); clearTimeout(this._tc); }

  // Interruptores del propio equipo (mismo dispositivo) y los fijados a mano, en su orden
  _switches() {
    const c = this._config, h = this._hass;
    const chosen = (c.entities || []).filter((i) => i?.entity && this._st(i.entity));
    if (c.auto === false) return chosen;
    const device = h.entities?.[c.entity]?.device_id;
    const seen = new Set([...chosen.map((i) => i.entity), ...(c.exclude || [])]);
    const found = device ? Object.keys(h.entities).filter((id) => id.startsWith('switch.') && h.entities[id].device_id === device && !seen.has(id) && !this._hidden(id) && this._st(id)) : [];
    return [...chosen, ...found.map((entity) => ({ entity }))];
  }

  _swName(item) {
    const own = this._name(this._config.entity).toLowerCase();
    let n = item.name || this._name(item.entity);
    if (!item.name && n.toLowerCase().startsWith(own) && n.length > own.length) n = n.slice(own.length).trim();
    return n.charAt(0).toUpperCase() + n.slice(1);
  }

  _select(sel, icon, value, options, labels) {
    const list = (options || []).map((o) => `<option value="${ESC(o)}" ${o === value ? 'selected' : ''}>${ESC(labels[o] || o)}</option>`).join('');
    return `<label class="ac-sel">${ICON(icon)}<select data-sel="${sel}">${list}</select></label>`;
  }

  render() {
    const c = this._config, s = c.entity && this._st(c.entity);
    if (!s) return '<section class="card"><p class="empty">Elige un aire acondicionado en el editor de la tarjeta.</p></section>';
    const a = s.attributes, mode = s.state, gone = BAD.includes(mode), off = mode === 'off';
    const color = gone || off ? '#5b6573' : (AC_MODES.find((m) => m[0] === mode)?.[2] || '#42a5f5');
    const min = +a.min_temp || 16, max = +a.max_temp || 30, step = +a.target_temp_step || 1;
    const t = this._target ?? (a.temperature != null && !isNaN(+a.temperature) ? +a.temperature : null);
    const p = t == null ? 0 : Math.min(1, Math.max(0, (t - min) / (max - min)));
    const end = 135 + 270 * p, [tx, ty] = acPoint(end);
    const digits = step % 1 ? 1 : 0;
    const label = gone ? 'No disponible' : AC_LABEL[mode] || mode;
    const disabled = gone || off || t == null ? 'disabled' : '';
    const modes = AC_MODES.filter(([m]) => (a.hvac_modes || []).includes(m));
    const switches = this._switches();
    const fan = c.show_fan !== false && a.fan_modes?.length ? this._select('fan', 'mdi:speedometer', a.fan_mode, a.fan_modes, AC_FAN) : '';
    const swing = c.show_swing !== false && a.swing_modes?.length ? this._select('swing', 'mdi:arrow-oscillating', a.swing_mode, a.swing_modes, AC_SWING) : '';
    return `<section class="card ac" style="--tone:${color}">
      <header class="ac-head"><span></span><h2>${ESC(c.name || this._name(c.entity))}</h2><button class="ac-more" data-act="more" data-id="${ESC(c.entity)}" title="Más información">${ICON('mdi:dots-vertical')}</button></header>
      <div class="ac-dial">
        <svg viewBox="0 8 200 172" aria-hidden="true"><path class="ac-track" d="${acArc(135, 405)}"/>${p > 0 ? `<path class="ac-value" d="${acArc(135, end)}"/>` : ''}${t == null || gone ? '' : `<circle class="ac-thumb" cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="9"/>`}</svg>
        <div class="ac-center"><small class="ac-mode">${ESC(label)}</small><div class="big ${off || gone ? 'dim' : ''}">${t == null ? '—' : NUM(t, digits)}<sup>°C</sup></div>
          ${a.current_temperature != null ? `<span class="ac-now">${ICON('mdi:thermometer')}${NUM(a.current_temperature)} °C</span>` : ''}</div>
        <button class="ac-step minus" data-act="temp" data-id="-1" ${disabled} title="Bajar">${ICON('mdi:minus')}</button>
        <button class="ac-step plus" data-act="temp" data-id="1" ${disabled} title="Subir">${ICON('mdi:plus')}</button>
      </div>
      <div class="ac-modes">${modes.map(([m, icon, tone]) => `<button class="${m === mode ? 'on' : ''}" style="--tone:${m === 'off' ? '#5b6573' : tone}" data-act="mode" data-id="${m}" title="${ESC(AC_LABEL[m])}">${ICON(icon)}</button>`).join('')}</div>
      ${fan || swing ? `<div class="ac-sels">${fan}${swing}</div>` : ''}
      ${switches.length ? `<div class="ac-sw">${switches.map((i) => {
        const st = this._st(i.entity), on = st.state === 'on';
        const icon = i.icon || AC_ICONS.find(([re]) => re.test(i.entity))?.[1] || st.attributes.icon || (on ? 'mdi:toggle-switch' : 'mdi:toggle-switch-off');
        return `<button class="row ${on ? 'on' : ''}" data-act="toggle" data-id="${ESC(i.entity)}">${ICON(icon)}<span><b>${ESC(this._swName(i))}</b><small>${on ? 'Encendido' : st.state === 'off' ? 'Apagado' : 'No disponible'}</small></span></button>`;
      }).join('')}</div>` : ''}
    </section>`;
  }

  action(act, id) {
    const c = this._config, s = this._st(c.entity);
    if (!s) return;
    if (act === 'mode') {
      this._hass.callService('climate', 'set_hvac_mode', { entity_id: c.entity, hvac_mode: id });
    } else if (act === 'temp') {
      const a = s.attributes, step = +a.target_temp_step || 1, min = +a.min_temp || 16, max = +a.max_temp || 30;
      const now = this._target ?? +a.temperature;
      if (isNaN(now)) return;
      this._target = +Math.min(max, Math.max(min, now + (+id) * step)).toFixed(2);
      this._update();
      clearTimeout(this._tt); clearTimeout(this._tc);
      this._tt = setTimeout(() => {
        this._hass.callService('climate', 'set_temperature', { entity_id: c.entity, temperature: this._target });
        this._tc = setTimeout(() => { this._target = null; this._update(); }, 4000);
      }, 600);
    }
  }

  _change(e) {
    const el = e.target.closest?.('select[data-sel]');
    if (!el || !this._config?.entity) return;
    const [service, field] = el.dataset.sel === 'fan' ? ['set_fan_mode', 'fan_mode'] : ['set_swing_mode', 'swing_mode'];
    this._hass.callService('climate', service, { entity_id: this._config.entity, [field]: el.value });
  }
}

/* ---------- lista de entidades ---------- */
const ENT_TOGGLE = ['light', 'switch', 'input_boolean', 'fan', 'automation', 'siren', 'humidifier', 'cover', 'lock'];
const ENT_PRESS = { scene: ['scene', 'turn_on'], script: ['script', 'turn_on'], button: ['button', 'press'], input_button: ['input_button', 'press'] };
const ENT_ACTIVE = ['on', 'open', 'opening', 'playing', 'home', 'unlocked', 'heat', 'cool', 'cleaning', 'armed_home', 'armed_away'];
const ENT_ICON = { light: 'mdi:lightbulb', switch: 'mdi:toggle-switch', input_boolean: 'mdi:toggle-switch', fan: 'mdi:fan', sensor: 'mdi:eye', binary_sensor: 'mdi:checkbox-blank-circle-outline',
  scene: 'mdi:palette', script: 'mdi:script-text', button: 'mdi:gesture-tap-button', automation: 'mdi:robot', climate: 'mdi:thermostat', cover: 'mdi:window-shutter', lock: 'mdi:lock',
  media_player: 'mdi:play-circle', person: 'mdi:account', weather: 'mdi:weather-partly-cloudy' };

class S66Entities extends S66Card {
  static defaults = { columns: 1, entities: [] };
  static schema = [...LOOK, num('columns', 'Columnas', 1, 4), bool('compact', 'Filas compactas')];
  static lists = [{ key: 'entities', title: 'Entidades y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || i.entity || 'Entidad nueva',
    schema: [ent('entity', 'Entidad'), text('name', 'Nombre'), iconSel(), text('color', 'Color cuando está activa (ej. #ffc42e)'),
      text('subtitle', 'Texto bajo el nombre (sustituye al estado)'), text('attribute', 'Mostrar un atributo en vez del estado (ej. battery)'),
      text('text_on', 'Texto cuando está encendida'), text('text_off', 'Texto cuando está apagada'), text('unit', 'Unidad (sustituye a la original)'),
      sel('tap', 'Al pulsar', [['auto', 'Automático'], ['toggle', 'Alternar'], ['more', 'Más información'], ['none', 'Nada']]), bool('hide_state', 'Ocultar el estado')],
    blank: {} }];

  // Texto del estado: primero lo que haya personalizado el usuario
  _value(i, st) {
    const num = (v) => (isNaN(+v) || v === '' || typeof v === 'boolean' ? String(v) : NUM(v, String(v).includes('.') && !Number.isInteger(+v) ? 1 : 0));
    const unit = i.unit ? ` ${i.unit}` : '';
    if (i.attribute) { const v = st.attributes[i.attribute]; return v == null ? '—' : `${num(v)}${unit}`; }
    if (st.state === 'on' && i.text_on) return i.text_on;
    if (st.state === 'off' && i.text_off) return i.text_off;
    if (BAD.includes(st.state)) return 'No disponible';
    if (i.unit) return `${num(st.state)}${unit}`;
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(st); } catch (e) { /* formato antiguo */ }
    if (st.state === 'on' || st.state === 'off') return st.state === 'on' ? 'Encendido' : 'Apagado';
    return `${st.state}${st.attributes.unit_of_measurement ? ` ${st.attributes.unit_of_measurement}` : ''}`;
  }

  render() {
    const c = this._config;
    const items = (c.entities || []).filter((i) => i?.entity);
    if (!items.length) return `<section class="card">${this._head('Entidades', 'mdi:format-list-bulleted')}<p class="empty">Añade entidades en el editor de la tarjeta.</p></section>`;
    const rows = items.map((i, n) => {
      const st = this._st(i.entity), d = i.entity.split('.')[0];
      const name = i.name || (st ? this._name(i.entity) : i.entity);
      if (!st) return `<div class="row ent gone"><ha-icon icon="mdi:help-circle-outline"></ha-icon><span><b>${ESC(name)}</b><small>No existe</small></span></div>`;
      const act = ENT_ACTIVE.includes(st.state), icon = i.icon || st.attributes.icon || ENT_ICON[d] || 'mdi:eye';
      const value = i.hide_state ? '' : this._value(i, st);
      const side = !i.subtitle && !ENT_TOGGLE.includes(d) && !ENT_PRESS[d] && value;
      const tap = i.tap || 'auto', clickable = tap !== 'none';
      return `<button class="row ent ${act ? 'act' : ''} ${BAD.includes(st.state) ? 'gone' : ''}" ${clickable ? `data-act="tap" data-id="${n}"` : 'tabindex="-1"'}
        style="${i.color ? `--on:${ESC(i.color)};` : ''}${clickable ? '' : 'cursor:default'}">${ICON(icon)}<span><b>${ESC(name)}</b>${i.subtitle ? `<small>${ESC(i.subtitle)}</small>` : !side && value ? `<small>${ESC(value)}</small>` : ''}</span>${side ? `<em>${ESC(value)}</em>` : ''}</button>`;
    }).join('');
    const head = c.title || c.icon ? this._head(c.title || 'Entidades', 'mdi:format-list-bulleted') : '';
    return `<section class="card ents ${c.compact ? 'compact' : ''}">${head}<div class="ent-grid" style="grid-template-columns:repeat(${Math.max(1, +c.columns || 1)},minmax(0,1fr))">${rows}</div></section>`;
  }

  action(act, n) {
    const i = (this._config.entities || []).filter((e) => e?.entity)[+n];
    if (act !== 'tap' || !i || !this._st(i.entity)) return;
    const d = i.entity.split('.')[0], tap = i.tap || 'auto';
    if (tap === 'none') return;
    if (tap === 'toggle' || (tap === 'auto' && ENT_TOGGLE.includes(d))) this._hass.callService('homeassistant', 'toggle', { entity_id: i.entity });
    else if (tap === 'auto' && ENT_PRESS[d]) this._hass.callService(ENT_PRESS[d][0], ENT_PRESS[d][1], { entity_id: i.entity });
    else this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: i.entity } }));
  }
}

/* ---------- tiempo ---------- */
class S66Weather extends S66Card {
  static defaults = { hours: 5, days: 5 };
  static schema = [ent('entity', 'Entidad del tiempo', 'weather'), text('title', 'Ciudad'),
    ent('temperature', 'Sensor de temperatura (opcional, se muestra en grande)', 'sensor'), ent('humidity', 'Sensor de humedad (vacío = el del mismo dispositivo)', 'sensor'),
    num('hours', 'Horas de previsión (0 = ninguna)', 0, 8), num('days', 'Días de previsión (0 = ninguno)', 0, 7), text('accent', 'Color de acento'), text('background', 'Fondo')];
  static getStubConfig(hass) { return { ...this.defaults, entity: Object.keys(hass.states).find((i) => i.startsWith('weather.')) }; }
  load() {
    const id = this._config.entity, h = this._hass;
    if (this._subs || !this.isConnected || !this._ok(id) || !h.connection) return;
    this._forecast = {};
    this._subs = []; // evita suscribirse dos veces si la respuesta llega al instante
    this._subs = ['hourly', 'daily'].map((type) => h.connection.subscribeMessage(
      (m) => { this._forecast[type] = m.forecast || []; this._update(); },
      { type: 'weather/subscribe_forecast', forecast_type: type, entity_id: id }).catch(() => null));
  }
  action(act) {
    if (act !== 'hourly' && act !== 'daily') return;
    this._mode = act;
    this._update();
  }
  // El sensor de humedad elegido o, si no, el del mismo dispositivo que el de temperatura
  _humidity() {
    const c = this._config;
    if (c.humidity) return c.humidity;
    const device = this._hass.entities?.[c.temperature]?.device_id;
    return device && Object.keys(this._hass.entities).find((id) => this._hass.entities[id].device_id === device && this._st(id)?.attributes.device_class === 'humidity');
  }
  _sensors() {
    const t = this._config.temperature, h = this._humidity();
    const value = (id, digits, unit) => `<div class="big" data-act="more" data-id="${ESC(id)}">${NUM(this._st(id)?.state, digits)}<sup>${unit}</sup></div>`;
    return `<div class="sensors">${value(t, 1, ESC(this._st(t)?.attributes.unit_of_measurement || '°C'))}${h ? value(h, 0, '%') : ''}</div>`;
  }
  _strip() {
    const c = this._config, hours = +c.hours || 0, days = +c.days || 0;
    if (!hours && !days) return '';
    const mode = !hours ? 'daily' : !days ? 'hourly' : this._mode || 'hourly';
    const all = this._forecast?.[mode] || [];
    const items = mode === 'hourly' ? all.filter((f) => new Date(f.datetime) > Date.now()).slice(0, hours) : all.slice(0, days);
    const today = new Date().toDateString();
    const cells = items.map((f) => {
      const d = new Date(f.datetime);
      const name = mode === 'hourly' ? `${d.getHours()}:00` : d.toDateString() === today ? 'Hoy' : d.toLocaleDateString('es-ES', { weekday: 'short' });
      const low = mode === 'daily' && f.templow != null ? `<small>${NUM(f.templow, 0)}°</small>` : '';
      return `<div><small>${ESC(name)}</small>${ICON((WEATHER[f.condition] || ['mdi:weather-cloudy'])[0])}<b>${NUM(f.temperature, 0)}°</b>${low}</div>`;
    }).join('');
    const tab = (id, label) => `<button class="${mode === id ? 'on' : ''}" data-act="${id}">${label}</button>`;
    return `<div class="forecast">${hours && days ? `<div class="tabs">${tab('hourly', 'Por horas')}${tab('daily', 'Por días')}</div>` : ''}
      <div class="hours">${cells || '<p class="empty">Sin previsión</p>'}</div></div>`;
  }
  render() {
    const c = this._config, w = this._st(c.entity);
    const down = !w || BAD.includes(w.state);
    if (down && !c.temperature) {
      return `<section class="card blue weather" data-act="more" data-id="${ESC(c.entity)}"><header>${ICON('mdi:weather-cloudy-alert')}<h2>${ESC(c.title || 'El tiempo')}</h2></header><p class="empty">El servicio del tiempo no está disponible ahora mismo.</p></section>`;
    }
    const [icon, label] = down ? ['mdi:weather-cloudy-alert', 'Sin datos del tiempo'] : WEATHER[w.state] || ['mdi:weather-cloudy', w.state];
    const a = w?.attributes || {};
    const day = this._forecast?.daily?.[0];
    const extra = `<li class="water">${ICON('mdi:water')}${NUM(a.humidity, 0)} %</li>${day ? `<li class="hot">${ICON('mdi:arrow-up')}${NUM(day.temperature, 0)} °C</li><li>${ICON('mdi:arrow-down')}${NUM(day.templow, 0)} °C</li>` : ''}`;
    const feels = a.apparent_temperature != null ? `Sensación ${NUM(a.apparent_temperature, 0)} °C` : '';
    const now = c.temperature
      ? `${this._sensors()}<ul class="outside"><li>${ICON(icon)}${NUM(a.temperature, 0)} °C</li>${extra}${feels ? `<li><small>${feels}</small></li>` : ''}</ul>`
      : `<div><div class="big">${NUM(a.temperature, 0)}<sup>°C</sup></div>${feels ? `<small>${feels}</small>` : ''}</div><ul>${extra}</ul>`;
    return `<section class="card blue weather" data-act="more" data-id="${ESC(c.entity)}">
      <header>${ICON(icon)}<h2>${ESC(c.title || a.friendly_name || 'El tiempo')}<small>${ESC(label)}</small></h2></header>
      <div class="now">${now}</div>
      ${this._strip()}</section>`;
  }
}

/* ---------- habitaciones ---------- */
class S66Rooms extends S66Card {
  static defaults = { image_path: '/local/img', rooms: [] };
  static schema = [...LOOK, text('image_path', 'Carpeta de imágenes'), num('height', 'Altura de las fichas (px)', 90, 320)];
  static lists = [{ key: 'rooms', title: 'Habitaciones y su orden', label: (i) => i.name || 'Habitación nueva',
    schema: [text('name', 'Nombre'), iconSel(), text('image', 'Imagen (ej. habitaciones/salon.jpg)'), text('path', 'Ruta al pulsar (ej. /lovelace/salon)'),
      { name: 'area', label: 'Área', selector: { area: {} } }, ent('temperature', 'Sensor de temperatura', 'sensor'),
      ent('lights', 'Luces adicionales de la habitación', ['light', 'switch'], true), ent('status_entity', 'Mostrar el estado de esta entidad (opcional)')],
    blank: { icon: 'mdi:home', name: 'Nueva' } }];
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  _status(r) {
    if (r.status_entity) {
      const s = this._st(r.status_entity);
      if (s?.attributes.device_class === 'connectivity') return `<small><i class="dot ${s.state === 'on' ? 'on' : ''}"></i>${s.state === 'on' ? 'Conectado' : 'Sin conexión'}</small>`;
      return `<small>${ESC(s ? (this._hass.formatEntityState?.(s) || s.state) : '—')}</small>`;
    }
    const lights = [...new Set([...this._domain('light').filter((id) => r.area && this._area(id) === r.area), ...(r.lights || [])])];
    const on = lights.filter((id) => this._st(id)?.state === 'on').length;
    return `${r.temperature ? `<small>${ICON('mdi:thermometer')}${NUM(this._st(r.temperature)?.state)} °C</small>` : ''}
      <small class="${on ? 'lit' : ''}">${ICON('mdi:lightbulb')}${on ? `${on} luz${on > 1 ? 'es' : ''} encendida${on > 1 ? 's' : ''}` : 'Todo apagado'}</small>`;
  }
  render() {
    const h = +this._config.height || 142;
    return `<section class="card">${this._head('Habitaciones', 'mdi:home-circle')}<div class="strip">
      ${(this._config.rooms || []).map((r) => `<button class="room" style="--img:url('${ESC(this._img(r.image))}');min-height:${h}px" data-act="nav" data-id="${ESC(r.path)}">
        <ha-icon class="go" icon="mdi:chevron-right"></ha-icon>${ICON(r.icon || 'mdi:home')}<b>${ESC(r.name)}</b>${this._status(r)}</button>`).join('')}
    </div></section>`;
  }
}

/* ---------- agua ---------- */
class S66Water extends S66Card {
  static defaults = { days: 14 };
  static schema = [...LOOK, { name: 'statistic', label: 'Estadística de consumo', selector: { statistic: {} } },
    ent('last_day', 'Sensor de consumo del último día', 'sensor'), ent('month', 'Sensor de consumo del mes', 'sensor'), num('days', 'Días en la gráfica', 3, 31)];
  async load() {
    const id = this._config.statistic;
    if (!id || Date.now() - (this._slowAt || 0) < 6e5) return;
    this._slowAt = Date.now();
    const days = +this._config.days || 14;
    const start = new Date(Date.now() - (days + 1) * 864e5);
    start.setHours(0, 0, 0, 0);
    try {
      const r = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: start.toISOString(), statistic_ids: [id], period: 'day', types: ['change'] });
      // La estadística puede venir en m³ o en litros
      const unit = (await this._hass.callWS({ type: 'recorder/get_statistics_metadata', statistic_ids: [id] }))[0]?.statistics_unit_of_measurement;
      const factor = unit === 'L' ? 1 : 1000;
      this._water = (r[id] || []).slice(-days).map((x) => ({ date: new Date(x.start), litres: Math.max(0, (x.change || 0) * factor) }));
      this._update();
    } catch (e) { console.warn('seis6seis agua', e); }
  }
  render() {
    const c = this._config, data = this._water || [];
    const last = data[data.length - 1], prev = data[data.length - 2];
    const litres = last ? last.litres : this._st(c.last_day)?.attributes?.litros;
    const diff = last && prev && prev.litres ? Math.round((100 * (last.litres - prev.litres)) / prev.litres) : null;
    const max = Math.max(1, ...data.map((d) => d.litres));
    const when = last ? last.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '';
    return `<section class="card" data-act="more" data-id="${ESC(c.last_day)}">
      <header>${ICON(c.icon || 'mdi:water')}<h2>${ESC(c.title || 'Consumo de agua')}${when ? ` (${when})` : ''}</h2></header>
      <div class="usage"><div><div class="mid">${NUM(litres, 0)} <span>L</span></div>
        ${diff === null ? '' : `<div class="diff ${diff > 0 ? 'up' : 'down'}">${ICON(diff > 0 ? 'mdi:arrow-up' : 'mdi:arrow-down')}${diff > 0 ? '+' : ''}${diff} %<small>vs. día anterior</small></div>`}
        ${c.month ? `<small>Mes: ${NUM(this._st(c.month)?.state)} m³</small>` : ''}</div>
      <div class="chart">${data.map((d) => `<div title="${d.date.toLocaleDateString('es-ES')}: ${Math.round(d.litres)} L"><i style="height:${(100 * d.litres) / max}%"></i><small>${d.date.getDate()}</small></div>`).join('') || '<p class="empty">Sin datos todavía</p>'}</div></div></section>`;
  }
}

/* ---------- próximos eventos ---------- */
class S66Events extends S66Card {
  static defaults = { calendars: [], max: 3, days: 30 };
  static schema = [...LOOK, ent('calendars', 'Calendarios', 'calendar', true), num('max', 'Eventos a mostrar', 1, 10), num('days', 'Días hacia delante', 1, 365)];
  static getStubConfig(hass) { return { ...this.defaults, calendars: Object.keys(hass.states).filter((i) => i.startsWith('calendar.')) }; }
  async load() {
    if (Date.now() - (this._slowAt || 0) < 6e5) return;
    this._slowAt = Date.now();
    const c = this._config, ids = c.calendars || [];
    const from = new Date().toISOString(), to = new Date(Date.now() + (+c.days || 30) * 864e5).toISOString();
    const all = await Promise.all(ids.map((id) => this._hass.callApi('GET', `calendars/${id}?start=${from}&end=${to}`).catch(() => null)));
    this._error = ids.length > 0 && all.every((x) => x === null);
    this._events = all.flatMap((x) => x || []).map((e) => ({
      title: e.summary, allDay: !!e.start.date,
      start: new Date(e.start.dateTime || `${e.start.date}T00:00:00`),
      end: new Date(e.end.dateTime || `${e.end.date}T00:00:00`),
    })).sort((a, b) => a.start - b.start).slice(0, +c.max || 3);
    this._update();
  }
  render() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const hm = (d) => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const rows = (this._events || []).map((e) => {
      const day = new Date(e.start); day.setHours(0, 0, 0, 0);
      const n = Math.round((day - today) / 864e5);
      return `<div class="event">${ICON('mdi:calendar')}<span><b>${ESC(e.title)}</b><small>${e.allDay ? 'Todo el día' : `${hm(e.start)} - ${hm(e.end)}`}</small></span><em>${n <= 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`}</em></div>`;
    }).join('');
    const empty = this._error ? 'El calendario no está disponible.' : this._events ? 'No hay eventos próximos.' : 'Cargando…';
    return `<section class="card events" data-act="nav" data-id="/calendar">${this._head('Próximos eventos', 'mdi:calendar-month')}${rows || `<p class="empty">${empty}</p>`}</section>`;
  }
}

/* ---------- escenas rápidas ---------- */
class S66Scenes extends S66Card {
  static defaults = { columns: 2, scenes: [] };
  static schema = [...LOOK, num('columns', 'Columnas', 1, 6)];
  static lists = [{ key: 'scenes', title: 'Botones y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || 'Botón nuevo',
    schema: [ent('entity', 'Escena, script o botón', ['scene', 'script', 'button', 'input_button', 'automation']), text('name', 'Nombre'), iconSel(), text('color', 'Color (ej. #ffc42e)'), bool('confirm', 'Pedir confirmación')], blank: {} }];
  render() {
    const c = this._config;
    return `<section class="card scenes">${this._head('Escenas rápidas', 'mdi:play-circle')}<div class="grid2" style="grid-template-columns:repeat(${+c.columns || 2},1fr)">
      ${(c.scenes || []).map((s, i) => `<button class="row" style="--tone:${ESC(s.color)}" data-act="run" data-id="${i}">${ICON(s.icon || 'mdi:play')}<span><b>${ESC(s.name || this._name(s.entity))}</b></span>${ICON('mdi:chevron-right')}</button>`).join('')}
    </div></section>`;
  }
  action(act, i) {
    const s = this._config.scenes?.[+i];
    if (act !== 'run' || !s?.entity) return;
    if (s.confirm && !window.confirm(`¿Ejecutar "${s.name || s.entity}"?`)) return;
    const domain = s.entity.split('.')[0];
    const service = domain.endsWith('button') ? 'press' : domain === 'automation' ? 'trigger' : 'turn_on';
    this._hass.callService(domain, service, { entity_id: s.entity });
  }
}

/* ---------- incidencias ---------- */
class S66Status extends S66Card {
  static schema = [ent('persons', 'Personas (para saber si no hay nadie)', 'person', true), ent('doors', 'Puertas a vigilar', 'binary_sensor', true),
    ent('alarm', 'Alarma', 'alarm_control_panel'), ent('watch', 'Equipos que deben estar conectados', 'binary_sensor', true), ent('alerts', 'Avisos (se muestran cuando están activos)', 'binary_sensor', true), bool('only_alerts', 'Ocultar si no hay avisos'), bool('hide_notifications', 'No mostrar las notificaciones')];
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  // Las notificaciones de la campanita de Home Assistant (persistent_notification)
  load() {
    const h = this._hass;
    if (this._subs || !this.isConnected || this._config.hide_notifications || !h.connection) return;
    this._notes = {};
    this._subs = [];
    this._subs = [h.connection.subscribeMessage((m) => {
      if (m.type === 'current') this._notes = { ...m.notifications };
      else if (m.type === 'removed') Object.keys(m.notifications).forEach((id) => delete this._notes[id]);
      else Object.assign(this._notes, m.notifications);
      this._update();
    }, { type: 'persistent_notification/subscribe' }).catch(() => null)];
  }
  action(act, id) {
    if (act === 'dismiss') this._hass.callService('persistent_notification', 'dismiss', { notification_id: id });
  }
  _notifications() {
    if (this._config.hide_notifications) return [];
    return Object.values(this._notes || {}).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  render() {
    const c = this._config, out = [];
    this._byClass('smoke').forEach((id) => this._st(id).state === 'on' && out.push(`Humo detectado: ${this._name(id)}`));
    this._byClass('moisture').forEach((id) => this._st(id).state === 'on' && out.push(`Fuga de agua: ${this._name(id)}`));
    if (c.persons?.length && !c.persons.some((p) => this._st(p)?.state === 'home')) {
      [...(c.doors || []), ...this._byClass('window')].forEach((id) => this._st(id)?.state === 'on' && out.push(`Abierto sin nadie en casa: ${this._name(id)}`));
    }
    (c.alerts || []).forEach((id) => {
      const st = this._st(id);
      if (st?.state !== 'on') return;
      const at = st.attributes;
      out.push(at.headline || at.event || this._name(id));
    });
    (c.watch || []).forEach((id) => this._st(id)?.state !== 'on' && out.push(`Sin conexión: ${this._name(id)}`));
    if (this._st(c.alarm)?.state === 'triggered') out.push('¡Alarma disparada!');
    const notes = this._notifications();
    this.style.display = c.only_alerts && !out.length && !notes.length ? 'none' : '';
    // El texto llega en Markdown: se deja en texto plano
    const plain = (t) => String(t ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`|^#+\s*/gm, '');
    const list = notes.map((n) => {
      const when = n.created_at ? new Date(n.created_at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      return `<div class="status note">${ICON('mdi:bell')}<span><b>${ESC(n.title || 'Notificación')}</b><p>${ESC(plain(n.message))}</p><small>${ESC(when)}</small></span><button data-act="dismiss" data-id="${ESC(n.notification_id)}" title="Descartar">${ICON('mdi:close')}</button></div>`;
    }).join('');
    // Con notificaciones pendientes no se muestra el "Todo está bien"
    const banner = !out.length && notes.length ? '' : `<div class="status ${out.length ? 'warn' : ''}">${ICON(out.length ? 'mdi:alert-circle' : 'mdi:check-circle')}<span><b>${out.length ? 'Atención' : 'Todo está bien'}</b><small>${ESC(out.join(' · ') || 'No hay incidencias en este momento.')}</small></span></div>`;
    return banner + list;
  }
}

/* ---------- todo lo de una habitación ---------- */
class S66Room extends S66Card {
  static defaults = { auto: true };
  static schema = [{ name: 'area', label: 'Área', selector: { area: {} } }, bool('auto', 'Mostrar automáticamente lo que haya en el área'),
    ent('exclude', 'Entidades que no quiero ver', null, true), text('back', 'Ruta del botón volver (vacío = sin botón)'), text('accent', 'Color de acento'), text('background', 'Fondo')];
  static lists = [{ key: 'entities', title: 'Entidades fijas y su orden', label: (i, h) => i.name || h.states[i.entity]?.attributes.friendly_name || i.entity || 'Entidad nueva',
    schema: [ent('entity', 'Entidad'), text('name', 'Nombre'), iconSel()], blank: {} }];
  getGridOptions() { return { columns: 'full', rows: 'auto' }; }
  _auto() {
    const c = this._config;
    if (c.auto === false || !c.area) return [];
    const domains = ['light', 'switch', 'climate', 'fan', 'cover', 'lock', 'vacuum', 'media_player', 'camera', 'sensor', 'binary_sensor'];
    const classes = ['temperature', 'humidity', 'pm25', 'moisture', 'door', 'window', 'motion', 'smoke', 'power', 'energy', 'water', 'connectivity'];
    return Object.keys(this._hass.states).filter((id) => {
      const d = id.split('.')[0], e = this._hass.entities?.[id];
      if (!domains.includes(d) || this._area(id) !== c.area) return false;
      if (NOISE.test(id) || this._hidden(id) || e?.entity_category || !this._ok(id)) return false;
      return !d.endsWith('sensor') || classes.includes(this._st(id).attributes.device_class);
    });
  }
  render() {
    const c = this._config;
    const auto = this._auto();
    // Un interruptor expuesto también como luz solo se muestra como luz
    const lightNames = new Set(auto.filter((i) => i.startsWith('light.')).map((i) => this._name(i)));
    const chosen = (c.entities || []).filter((i) => i.entity && this._st(i.entity));
    const seen = new Set([...chosen.map((i) => i.entity), ...(c.exclude || [])]);
    const items = [...chosen, ...auto.filter((id) => !seen.has(id) && !(id.startsWith('switch.') && lightNames.has(this._name(id)))).map((entity) => ({ entity }))];
    const groups = [
      ['Luces', 'mdi:lightbulb', ['light']], ['Climatización', 'mdi:fan', ['climate', 'fan']],
      ['Dispositivos', 'mdi:power-plug', ['switch', 'input_select', 'input_boolean', 'cover', 'lock', 'vacuum', 'script', 'scene']],
      ['Multimedia y cámaras', 'mdi:play-box', ['media_player', 'camera']], ['Sensores', 'mdi:chart-line', ['sensor', 'binary_sensor']],
    ];
    const icons = { light: 'mdi:lightbulb', switch: 'mdi:power-plug', climate: 'mdi:thermostat', fan: 'mdi:fan', media_player: 'mdi:speaker', camera: 'mdi:cctv', sensor: 'mdi:gauge', binary_sensor: 'mdi:checkbox-marked-circle-outline', lock: 'mdi:lock', vacuum: 'mdi:robot-vacuum', cover: 'mdi:window-shutter' };
    const body = groups.map(([title, icon, ds]) => {
      const list = items.filter((i) => ds.includes(i.entity.split('.')[0]));
      if (!list.length) return '';
      return `<section class="card"><header>${ICON(icon)}<h2>${title}</h2></header><div class="list">${list.map((i) => {
        const id = i.entity, d = id.split('.')[0], s = this._st(id);
        const act = ['light', 'switch', 'fan', 'input_boolean'].includes(d) ? 'toggle' : 'more';
        const value = this._hass.formatEntityState?.(s) || HVAC[s.state] || s.state;
        return `<button class="row ${ESC(s.state)}" data-act="${act}" data-id="${ESC(id)}">${ICON(i.icon || s.attributes.icon || icons[d] || 'mdi:shape')}<span><b>${ESC(i.name || this._name(id))}</b><small>${ESC(value)}</small></span></button>`;
      }).join('')}</div></section>`;
    }).join('');
    return `${c.back ? `<button class="back" data-act="nav" data-id="${ESC(c.back)}">${ICON('mdi:arrow-left')}Volver al resumen</button>` : ''}
      <div class="groups">${body || '<p class="empty">No hay entidades. Elige un área o añade entidades en el editor.</p>'}</div>`;
  }
}

/* ---------- editor visual común ---------- */
class S66Editor extends HTMLElement {
  setConfig(config) {
    const incoming = JSON.stringify(config);
    this._config = JSON.parse(incoming);
    if (incoming !== this._emitted) this._build();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._build();
    else this.shadowRoot?.querySelectorAll('ha-form').forEach((f) => { f.hass = hass; });
  }

  _emit() {
    this._emitted = JSON.stringify(this._config);
    this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: JSON.parse(this._emitted) } }));
  }

  _form(schema, data, onChange) {
    const form = document.createElement('ha-form');
    form.hass = this._hass;
    form.schema = schema;
    form.data = data;
    form.computeLabel = (s) => s.label || s.name;
    form.addEventListener('value-changed', (e) => { e.stopPropagation(); form.data = e.detail.value; onChange(e.detail.value); });
    return form;
  }

  _button(label, onClick, title) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = title || label;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    return b;
  }

  _build() {
    if (!this._hass || !this._config || !this.card) return;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    const root = this.shadowRoot;
    root.innerHTML = `<style>
      h3{margin:20px 0 8px;font-size:15px}
      details{border:1px solid var(--divider-color,#8884);border-radius:10px;margin-bottom:8px}
      summary{display:flex;align-items:center;gap:6px;padding:8px 10px;cursor:pointer}summary span{flex:1}
      details>ha-form{display:block;padding:10px}
      button{font:inherit;background:transparent;color:var(--primary-text-color,inherit);border:1px solid var(--divider-color,#8884);border-radius:8px;padding:4px 10px;cursor:pointer}
      .actions{display:flex;gap:8px;flex-wrap:wrap}
    </style>`;
    const data = { ...this.card.defaults, ...this._config };
    root.append(this._form(this.card.schema, data, (value) => {
      // Conserva tipo y listas, que no forman parte de este formulario
      this.card.schema.forEach(({ name }) => {
        const v = value[name];
        if (v === undefined || v === '' || v === null) delete this._config[name];
        else this._config[name] = v;
      });
      this._emit();
    }));
    this.card.lists.forEach((list) => this._buildList(root, list));
  }

  _buildList(root, list) {
    // Los formularios cambian la configuración sin repintar: hay que leer siempre la lista actual
    const current = () => this._config[list.key] || this.card.defaults[list.key] || [];
    const items = current();
    const open = (this._open ||= {});
    const set = (next) => { this._config[list.key] = next; this._emit(); this._build(); };
    const h = document.createElement('h3');
    h.textContent = list.title;
    root.append(h);
    items.forEach((item, i) => {
      const id = `${list.key}:${i}`;
      const details = document.createElement('details');
      details.open = !!open[id];
      details.addEventListener('toggle', () => { open[id] = details.open; });
      const summary = document.createElement('summary');
      const label = document.createElement('span');
      label.textContent = list.label(item, this._hass);
      const move = (to) => {
        if (to < 0 || to >= items.length) return;
        const next = [...current()];
        [next[i], next[to]] = [next[to], next[i]];
        [open[id], open[`${list.key}:${to}`]] = [open[`${list.key}:${to}`], open[id]];
        set(next);
      };
      summary.append(label, this._button('↑', () => move(i - 1), 'Subir'), this._button('↓', () => move(i + 1), 'Bajar'),
        this._button('✕', () => { Object.keys(open).forEach((k) => delete open[k]); set(current().filter((_, j) => j !== i)); }, 'Quitar'));
      details.append(summary, this._form(list.schema, item, (value) => {
        const next = [...current()];
        next[i] = value;
        this._config[list.key] = next;
        label.textContent = list.label(value, this._hass);
        this._emit();
      }));
      root.append(details);
    });
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(this._button('+ Añadir', () => { open[`${list.key}:${items.length}`] = true; set([...current(), { ...list.blank }]); }));
    if (list.fill) {
      actions.append(this._button('Traer las detectadas para ordenarlas', () => {
        const items = current();
        const have = new Set([...items.map((i) => i.entity), ...(this._config.exclude || [])]);
        const found = Object.keys(this._hass.states).filter((e) => e.startsWith(`${list.fill}.`) && !have.has(e) && !this._hass.entities?.[e]?.hidden);
        set([...items, ...found.map((entity) => ({ entity }))]);
      }));
    }
    root.append(actions);
  }
}

const CSS = `
:host{display:block;height:100%;container-type:inline-size}
*{box-sizing:border-box;margin:0;padding:0}
.root{--line:rgba(255,255,255,.08);--muted:#9aa4b2;--accent:#42a5f5;height:100%;color:#eef2f7;display:flex;flex-direction:column;gap:14px;font-family:var(--paper-font-body1_-_font-family,Roboto,sans-serif)}
button{font:inherit;color:inherit;background:#1b222b;border:1px solid var(--line);border-radius:12px;cursor:pointer;text-align:left}
button:hover{filter:brightness(1.18)}
small{display:block;color:var(--muted);font-size:12px;font-weight:400}
em{font-style:normal;margin-left:auto;font-size:13px;white-space:nowrap}
.empty{color:var(--muted);font-size:13px;padding:12px 0}
.hero{padding:28px 30px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-radius:16px;
  background:linear-gradient(90deg,#0e1319 20%,rgba(14,19,25,.5) 55%,rgba(14,19,25,.05)),linear-gradient(0deg,#0e1319,transparent 45%),var(--img) right center/cover no-repeat}
.hello{display:flex;gap:18px}.hello>ha-icon{--mdc-icon-size:40px;color:var(--muted);margin-top:4px}
h1{font-size:32px;font-weight:600}.hello p{color:#c3cbd6;margin-top:6px}
.clock{text-align:right;text-shadow:0 1px 6px #000}.clock span{font-size:14px}.clock b{display:block;font-size:34px;font-weight:500}
.chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px;max-width:820px}
.chips.overlap{margin-top:-64px;position:relative}
.chip{display:flex;align-items:center;gap:12px;padding:12px;background:rgba(27,34,43,.9);min-width:0}
.chip ha-icon{--mdc-icon-size:26px;padding:8px;border-radius:50%;background:rgba(255,255,255,.07);flex:none}
.chip.green ha-icon{color:#2fd67b;background:rgba(47,214,123,.14)}.chip.amber ha-icon{color:#ffb020;background:rgba(255,176,32,.14)}
.chip b{font-size:14px;font-weight:500;display:block}
.card{flex:1;background:var(--card-bg,#171d25);border:1px solid var(--line);border-radius:16px;padding:16px;min-width:0;display:flex;flex-direction:column;gap:12px}
.card.blue{background:var(--card-bg,linear-gradient(160deg,#1a2d46,#141c28));border-color:rgba(80,160,255,.2)}
.card[data-act]{cursor:pointer}
header{display:flex;align-items:center;gap:12px}header ha-icon{--mdc-icon-size:24px;color:var(--accent)}header>ha-icon:last-child:not(:first-child){margin-left:auto;color:var(--muted)}
h2{font-size:16px;font-weight:500}
.big{font-size:52px;font-weight:300;line-height:1.1}.big sup{font-size:22px;margin-left:4px}
.indoor .big{text-align:center;margin-top:16px}
.pair{display:flex;justify-content:center;gap:30px}.pair span{display:flex;align-items:center;gap:6px}
.water ha-icon{color:#42a5f5}.leaf ha-icon{color:#3ccf6e}.hot ha-icon{color:#ffa726}
.indoor::after{content:"";display:block;height:56px;margin:auto -16px -16px;border-radius:50% 40% 16px 16px/60% 70% 16px 16px;background:linear-gradient(rgba(66,165,245,.22),transparent)}
.bar{height:16px;background:#2a323d;border-radius:8px;overflow:hidden;flex:none}.bar i{display:block;height:100%;background:linear-gradient(90deg,#d99a0b,#ffc42e);transition:width .3s}
.scroll{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:8px;max-height:196px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3a4452 transparent}
.lamp{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:8px 4px;text-align:center;min-height:94px;min-width:0}
.lamp b{font-size:11px;font-weight:500;line-height:1.2}.lamp small{font-size:11px}.lamp ha-icon{color:#8b94a1;--mdc-icon-size:26px}.lamp.on ha-icon{color:#ffc42e}
.lights header ha-icon{color:var(--accent,#ffc42e)}
.wide{display:flex;align-items:center;justify-content:center;gap:10px;padding:11px;margin-top:auto;font-size:14px;text-align:center}
.mode{border-radius:12px;background:#152a31;color:#5fd6e8}
.list{display:flex;flex-direction:column;gap:8px}.list.climate{max-height:196px;overflow-y:auto;scrollbar-width:thin}
.row{display:flex;align-items:center;gap:12px;padding:10px 12px;min-width:0}
.row>ha-icon:first-child{color:var(--tone,#8b94a1);flex:none}.row span{flex:1;min-width:0}.row b{display:block;font-size:14px;font-weight:500}
.row.on>ha-icon:first-child{color:#ffc42e}.row.heat>ha-icon:first-child{color:#ff8a3d}.row.cool>ha-icon:first-child{color:#42a5f5}
.weather h2 small{font-size:13px}.weather header ha-icon{color:#ffc42e;--mdc-icon-size:36px}
.now{display:flex;justify-content:space-between;align-items:center}.now ul{list-style:none;display:flex;flex-direction:column;gap:6px;font-size:14px}.now li{display:flex;gap:6px;align-items:center}.now li ha-icon{--mdc-icon-size:18px}
.sensors{display:flex;flex-direction:column;align-items:flex-start}.sensors .big+.big{color:#8cc8ff;font-size:30px}.sensors .big+.big sup{font-size:16px}
.now .outside{flex:none;gap:4px;font-size:13px;color:#c3cbd6;border-left:1px solid var(--line);padding-left:12px}.now{gap:12px}
.forecast{display:flex;flex-direction:column;gap:10px;margin-top:auto;border-top:1px solid var(--line);padding-top:10px}
.tabs{display:flex;align-self:center;gap:4px}.tabs button{font-size:12px;padding:4px 12px;background:transparent;color:var(--muted)}.tabs button.on{background:var(--accent);border-color:var(--accent);color:#0e1319;font-weight:500}
.hours{display:flex;justify-content:space-between;text-align:center}.hours>div{flex:1;text-transform:capitalize}.hours ha-icon{display:block;margin:6px auto;color:#ffc42e}.hours p{flex:1}
.strip{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(140px,1fr);gap:12px;overflow-x:auto}
.room{position:relative;padding:14px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;
  background:linear-gradient(0deg,rgba(10,14,19,.94),rgba(10,14,19,.3)),var(--img) center/cover no-repeat,#222a35}
.room>ha-icon{--mdc-icon-size:30px;margin-bottom:auto}.room .go{position:absolute;right:10px;top:12px;--mdc-icon-size:22px}
.room small{color:#d5dbe4;display:flex;align-items:center;gap:4px}.room small ha-icon{--mdc-icon-size:14px}.room .lit ha-icon{color:#ffc42e}
.dot{width:9px;height:9px;border-radius:50%;background:#ef5350}.dot.on{background:#3ccf6e}
.usage{display:flex;gap:16px;flex:1}.usage>div:first-child{flex:none;display:flex;flex-direction:column;gap:8px}
.mid{font-size:34px}.mid span{font-size:20px}
.diff{display:flex;flex-wrap:wrap;align-items:center;font-size:15px;max-width:110px}.diff ha-icon{--mdc-icon-size:18px}.diff small{width:100%}.diff.down{color:#3ccf6e}.diff.up{color:#ffa726}
.chart{flex:1;display:flex;align-items:stretch;gap:4px;min-height:110px;min-width:0}
.chart>div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px}.chart i{width:100%;max-width:14px;border-radius:3px 3px 0 0;background:linear-gradient(var(--accent),#1565c0)}.chart small{font-size:10px}
.event{display:flex;align-items:center;gap:12px}.event>ha-icon{padding:6px;border-radius:8px;background:#2b2744;color:#b39ddb;--mdc-icon-size:18px}.event b{font-size:14px;font-weight:500}.event span{min-width:0}
.grid2{display:grid;gap:10px;flex:1}
.status{display:flex;gap:16px;align-items:center;padding:14px 18px;border-radius:14px;background:#152320;border:1px solid var(--line)}
.status>ha-icon{color:#3ccf6e;--mdc-icon-size:32px}.status.warn{background:#2a2115}.status.warn>ha-icon{color:#ffb020}
.status.note{background:#152033}.status.note>ha-icon{color:#42a5f5}.note span{flex:1;min-width:0}.note b{font-weight:500}.note p{font-size:14px;white-space:pre-line;overflow-wrap:anywhere;margin:2px 0}
.note button{flex:none;display:flex;padding:6px;background:transparent}
.back{align-self:flex-start;display:flex;gap:8px;align-items:center;padding:9px 14px}
.groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;align-items:start}
@container (max-width:360px){.sensors .big:first-child{font-size:40px}.sensors .big:first-child sup{font-size:18px}}
@container (max-width:600px){.hero{padding:20px}h1{font-size:24px}.clock b{font-size:24px}.hello>ha-icon{display:none}}
.ac-head{display:grid;grid-template-columns:36px 1fr 36px;align-items:center}.ac-head h2{text-align:center}
.ac-more{display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;background:transparent;border:0;border-radius:50%}
.ac-head .ac-more ha-icon{color:var(--muted)}
.ac-dial{position:relative;width:100%;max-width:280px;margin:0 auto;aspect-ratio:200/172}
.ac-dial svg{width:100%;height:100%;display:block;pointer-events:none}
.ac-track,.ac-value{fill:none;stroke-width:16;stroke-linecap:round}.ac-track{stroke:#262e39}.ac-value{stroke:var(--tone)}
.ac-thumb{fill:#fff;stroke:var(--tone);stroke-width:4}
.ac-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding-top:4%;pointer-events:none}
.ac-mode{color:var(--tone);font-size:14px;font-weight:500}.ac-center .big{font-size:48px}.ac-center .big.dim{color:var(--muted)}
.ac-now{display:flex;align-items:center;gap:4px;color:#c3cbd6;font-size:14px}.ac-now ha-icon{--mdc-icon-size:16px;color:var(--muted)}
.ac-step{position:absolute;bottom:0;width:42px;height:42px;padding:0;border-radius:50%;display:flex;align-items:center;justify-content:center}
.ac-step.minus{left:30%}.ac-step.plus{right:30%}.ac-step:disabled{opacity:.35;cursor:default;filter:none}
.ac-modes{display:flex;gap:4px;padding:4px;border-radius:14px;background:#10151c;border:1px solid var(--line)}
.ac-modes button{flex:1;display:flex;justify-content:center;padding:10px 0;border:0;background:transparent;border-radius:10px;color:var(--muted)}
.ac-modes button.on{background:var(--tone);color:#fff}
.ac-sels{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.ac-sel{display:flex;align-items:center;gap:10px;padding:0 12px;background:#1b222b;border:1px solid var(--line);border-radius:12px;color:var(--muted)}
.ac-sel select{flex:1;min-width:0;padding:11px 0;font:inherit;color:#eef2f7;background:transparent;border:0;outline:0;cursor:pointer;color-scheme:dark}.ac-sel option{background:#1b222b}
.ac-sw{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.ac-sw .row b,.ac-sw .row small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ent-grid{display:grid;gap:8px}
.ent{width:100%;min-width:0}.ent>ha-icon:first-child{--mdc-icon-size:22px;padding:9px;border-radius:50%;background:rgba(255,255,255,.07);color:var(--muted)}
.ent.act>ha-icon:first-child{color:var(--on,#ffc42e);background:color-mix(in srgb,var(--on,#ffc42e) 16%,transparent)}
.ent b,.ent small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ent em{color:#eef2f7;font-weight:500}
.ent.gone{opacity:.55}div.ent{background:#1b222b;border:1px solid var(--line);border-radius:12px}
.ents.compact .ent{padding:6px 10px}.ents.compact .ent>ha-icon:first-child{padding:5px;--mdc-icon-size:18px}
`;

if (!customElements.get('seis6seis-editor')) customElements.define('seis6seis-editor', S66Editor);
window.customCards = window.customCards || [];
[
  ['header', S66Header, 'Cabecera', 'Saludo, reloj e imagen según el momento del día'],
  ['chips', S66Chips, 'Estados', 'En casa, alarma, puertas y ventanas'],
  ['indoor', S66Indoor, 'Clima en casa', 'Temperatura, humedad y calidad del aire'],
  ['lights', S66Lights, 'Luces', 'Luces elegidas y en tu orden'],
  ['climate', S66Climate, 'Climatización', 'Aires, calefacción y ventiladores'],
  ['aircon', S66Aircon, 'Aire acondicionado', 'Dial, modos, ventilador y extras de un aire'],
  ['entities', S66Entities, 'Entidades', 'Lista de entidades con iconos, nombres y textos a tu gusto'],
  ['weather', S66Weather, 'El tiempo', 'Tiempo actual y previsión'],
  ['rooms', S66Rooms, 'Habitaciones', 'Fichas de habitaciones con foto'],
  ['water', S66Water, 'Consumo de agua', 'Litros por día'],
  ['events', S66Events, 'Próximos eventos', 'Eventos del calendario'],
  ['scenes', S66Scenes, 'Escenas rápidas', 'Botones de escenas y scripts'],
  ['status', S66Status, 'Incidencias', 'Avisos de la casa'],
  ['room', S66Room, 'Habitación', 'Todos los dispositivos de una estancia'],
].forEach(([key, cls, name, description]) => {
  const type = `seis6seis-${key}`;
  if (!customElements.get(type)) customElements.define(type, cls);
  if (!window.customCards.some((c) => c.type === type)) window.customCards.push({ type, name: `Seis6seis · ${name}`, description, preview: true });
});
