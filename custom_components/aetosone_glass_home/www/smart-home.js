/*
 * Smart Home: a dashboard that builds itself from Home Assistant.
 *
 * It is a dashboard strategy (custom:aetosone-smart-home): Home Assistant stores only its
 * settings and asks it for the dashboard whenever areas, devices or entities change. So a new,
 * renamed, moved or removed device is followed without anyone editing the dashboard. What it
 * returns is made of Glass Cards, plus two cards of its own for what Glass Cards has no card for:
 *
 *   custom:aetosone-badges    live counts per category or per room
 *   custom:aetosone-devices   every device, by room, with all its information in a pop-up
 */

const DAY = 86_400_000;
const LOW_BATTERY = 20;
const NO_ROOM = "none";
const SYSTEM = "system";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
};
const domainOf = (id) => id.split(".")[0];
const classOf = (st) => st?.attributes.device_class;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fire = (node, type, detail) => node.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
const go = (path) => {
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
};

/* ── what the home has ──────────────────────────────────────────────────── */

const ALERT_CLASSES = ["battery", "carbon_monoxide", "gas", "heat", "moisture", "problem", "safety", "smoke", "tamper"];
const OPENINGS = ["door", "garage_door", "opening", "window"];
const ON = {
  light: ["on"],
  switch: ["on"],
  fan: ["on"],
  humidifier: ["on"],
  siren: ["on"],
  input_boolean: ["on"],
  binary_sensor: ["on"],
  cover: ["open", "opening", "closing"],
  valve: ["open", "opening", "closing"],
  lock: ["unlocked", "unlocking", "open", "opening", "jammed"],
  media_player: ["on", "playing", "paused", "buffering"],
  climate: ["heat", "cool", "heat_cool", "auto", "dry", "fan_only"],
  water_heater: ["eco", "electric", "performance", "high_demand", "heat_pump", "gas"],
  vacuum: ["cleaning", "returning"],
  lawn_mower: ["mowing", "returning"],
  camera: ["recording", "streaming"],
  alarm_control_panel: ["triggered", "pending", "arming", "armed_home", "armed_away", "armed_night", "armed_vacation", "armed_custom_bypass"],
};
const isOn = (st) => !!st && (ON[domainOf(st.entity_id)] ?? []).includes(st.state);
const isOffline = (st) => st?.state === "unavailable";

/** The badges by category. `word` is what is counted: "2 on", "1 open". */
export const CATEGORIES = [
  { id: "lights", name: "Lights", icon: "mdi:lightbulb-group", color: "#ffb340", word: "on", has: (d) => d === "light" },
  { id: "switches", name: "Switches", icon: "mdi:light-switch", color: "#0a84ff", word: "on", has: (d) => d === "switch" || d === "input_boolean" || d === "siren" },
  { id: "climate", name: "Climate", icon: "mdi:thermostat", color: "#ff7a45", word: "on", has: (d) => ["climate", "fan", "humidifier", "water_heater"].includes(d) },
  { id: "covers", name: "Blinds", icon: "mdi:blinds", color: "#64b5c6", word: "open", has: (d, c) => (d === "cover" && !["door", "garage", "gate"].includes(c)) || d === "valve" },
  { id: "security", name: "Security", icon: "mdi:shield-home", color: "#ff9f0a", word: "open", has: (d, c) => d === "lock" || d === "alarm_control_panel" || (d === "cover" && ["door", "garage", "gate"].includes(c)) || (d === "binary_sensor" && OPENINGS.includes(c)) },
  { id: "media", name: "Media", icon: "mdi:play-box-multiple", color: "#bf5af2", word: "on", has: (d) => d === "media_player" },
  { id: "cameras", name: "Cameras", icon: "mdi:cctv", color: "#5ac8fa", word: "live", has: (d) => d === "camera" },
  { id: "motion", name: "Motion", icon: "mdi:motion-sensor", color: "#ffd60a", word: "active", has: (d, c) => d === "binary_sensor" && ["motion", "occupancy", "presence", "moving"].includes(c) },
  { id: "cleaning", name: "Cleaning", icon: "mdi:robot-vacuum", color: "#66d4cf", word: "running", has: (d) => d === "vacuum" || d === "lawn_mower" },
];
/** Shown as badges as well, but made of conditions rather than kinds of device. */
const CONDITIONS = [
  { id: "attention", name: "Needs attention", icon: "mdi:alert-circle", color: "#ff453a" },
  { id: "new", name: "New", icon: "mdi:new-box", color: "#30d158" },
];
const categoryOf = (st) => CATEGORIES.find((c) => c.has(domainOf(st.entity_id), classOf(st)))?.id;

// what gets a tile of its own; the first is a device's most telling one
const CONTROLS = ["light", "climate", "cover", "lock", "alarm_control_panel", "media_player", "camera", "vacuum", "lawn_mower", "fan", "humidifier", "water_heater", "valve", "siren", "switch"];
const READINGS = ["binary_sensor", "sensor", "device_tracker", "weather", "event", "select", "number", "button"];
// software rather than devices: Home Assistant's own parts, its apps and the Marketplace
const SYSTEM_PLATFORMS = ["hassio", "backup", "marketplace", "hacs", "sun", "cloud"];

const roomOf = (hass, entry) => entry.area_id || (entry.device_id && hass.devices[entry.device_id]?.area_id) || NO_ROOM;

/**
 * Every device with all its entities. Entities that belong to no device but do something (a
 * camera, a helper, a group) count as a device of their own.
 */
export function readHome(hass, config = {}) {
  const hidden = new Set(config.hidden_devices ?? []);
  const hiddenEntities = new Set(config.hidden_entities ?? []);
  const byDevice = new Map();
  const loose = [];
  for (const entry of Object.values(hass.entities)) {
    if (entry.hidden || hiddenEntities.has(entry.entity_id)) continue;
    if (entry.device_id && hass.devices[entry.device_id]) {
      byDevice.set(entry.device_id, [...(byDevice.get(entry.device_id) ?? []), entry]);
    } else if (hass.states[entry.entity_id] && !entry.entity_category) loose.push(entry);
  }
  for (const id of Object.keys(hass.states)) {
    if (!hass.entities[id] && !hiddenEntities.has(id)) loose.push({ entity_id: id });
  }

  const devices = [];
  for (const device of Object.values(hass.devices)) {
    if (device.disabled_by || hidden.has(device.id)) continue;
    const entries = byDevice.get(device.id) ?? [];
    const plain = entries.filter((e) => !e.entity_category);
    const system = device.entry_type === "service" || (entries.length > 0 && entries.every((e) => SYSTEM_PLATFORMS.includes(e.platform)));
    const controls = plain.filter((e) => CONTROLS.includes(domainOf(e.entity_id)));
    const readings = READINGS.flatMap((d) => plain.filter((e) => domainOf(e.entity_id) === d));
    const shown = controls.length ? controls : (readings.length ? readings : entries).slice(0, 1);
    devices.push({
      id: device.id,
      device,
      name: device.name_by_user || device.name || "Unnamed device",
      room: system ? SYSTEM : device.area_id || roomOf(hass, controls[0] ?? {}),
      system,
      entries,
      tiles: shown.map((e) => e.entity_id),
      created: (device.created_at ?? 0) * 1000,
    });
  }
  for (const entry of loose) {
    const id = entry.entity_id;
    if (!CONTROLS.includes(domainOf(id)) && domainOf(id) !== "input_boolean") continue;
    devices.push({
      id,
      device: null,
      name: hass.states[id].attributes.friendly_name || id,
      room: roomOf(hass, entry),
      system: false,
      entries: [entry],
      tiles: [id],
      created: 0,
    });
  }
  const first = Math.min(...devices.map((d) => d.created).filter(Boolean));
  for (const d of devices) d.fresh = d.created > first + DAY;
  devices.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return devices;
}

const batteryOf = (hass, d) => {
  const levels = d.entries
    .map((e) => hass.states[e.entity_id])
    .filter((st) => st && domainOf(st.entity_id) === "sensor" && classOf(st) === "battery" && !Number.isNaN(parseFloat(st.state)))
    .map((st) => parseFloat(st.state));
  return levels.length ? Math.min(...levels) : undefined;
};

/** What is wrong with a device, in words; empty when nothing is. */
const troubles = (hass, d) => {
  const out = [];
  const states = d.entries.map((e) => hass.states[e.entity_id]).filter(Boolean);
  if (d.tiles.length && d.tiles.every((id) => isOffline(hass.states[id]))) out.push("Offline");
  const battery = batteryOf(hass, d);
  if (battery !== undefined && battery <= LOW_BATTERY) out.push(`Battery ${Math.round(battery)}%`);
  for (const st of states) {
    if (domainOf(st.entity_id) === "binary_sensor" && st.state === "on" && ALERT_CLASSES.includes(classOf(st))) {
      out.push(classOf(st) === "battery" ? "Battery low" : hass.formatEntityState(st) === "On" ? st.attributes.friendly_name : `${st.attributes.friendly_name}: ${hass.formatEntityState(st)}`);
    }
  }
  return [...new Set(out)];
};
/** Added this week, but not on the day the home was set up: then everything would be new. */
const isNew = (d) => d.created > Date.now() - 7 * DAY && d.fresh;

/** Whether a device belongs to a filter: a category's id, "attention", "new" or "all". */
const matches = (hass, d, filter) => {
  if (!filter || filter === "all") return true;
  if (filter === "attention") return !d.system && troubles(hass, d).length > 0;
  if (filter === "new") return !d.system && isNew(d);
  return d.entries.some((e) => !e.entity_category && hass.states[e.entity_id] && categoryOf(hass.states[e.entity_id]) === filter);
};

const roomsOf = (hass, devices, config = {}) => {
  const order = config.rooms_first ?? [];
  const rank = (a) => (order.includes(a.area_id) ? order.indexOf(a.area_id) : order.length);
  return Object.values(hass.areas)
    .filter((a) => !(config.hidden_rooms ?? []).includes(a.area_id))
    .map((a) => ({ ...a, devices: devices.filter((d) => d.room === a.area_id) }))
    .filter((a) => a.devices.length || config.show_empty_rooms)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
};

/* ── the dashboard ──────────────────────────────────────────────────────── */

const WALLPAPERS = {
  room: ["Warm room", "glass:room-brown-day", "glass:room-brown-night"],
  hills: ["Blue hills", "glass:hills-day", "glass:hills-night-blue-soft"],
  dunes: ["Dunes", "glass:dunes-day", "glass:dunes-night"],
  steel: ["Steel waves", "glass:steel-waves-day", "glass:steel-waves-night"],
  grey: ["Grey waves", "glass:grey-waves-day", "glass:grey-waves-night"],
  pastel: ["Pastel waves", "glass:pastel-waves-day", "glass:pastel-waves-night"],
};
const DEFAULTS = {
  title: "Smart Home",
  show_clock: true,
  show_weather: true,
  show_calendar: true,
  show_people: true,
  show_categories: true,
  show_room_badges: true,
  show_rooms: true,
  show_no_room: true,
  show_system: true,
  show_empty_rooms: false,
  appearance: "sun",
  accent: "teal",
  wallpaper: "room",
};

const ofDomain = (hass, domain) =>
  Object.keys(hass.states).filter((id) => domainOf(id) === domain && !hass.entities[id]?.hidden).sort();

const popup = (hash, name, icon, cards) => ({
  type: "custom:glass-popup",
  hash,
  name,
  icon,
  fit: "dashboard",
  header: false,
  cards: [{ type: "custom:glass-popup-header", name, icon }, ...cards],
});

const roomCard = (hass, room) => {
  const ids = room.devices.flatMap((d) => d.entries.filter((e) => !e.entity_category && hass.states[e.entity_id]).map((e) => e.entity_id));
  const pick = (domains) => ids.filter((id) => domains.includes(domainOf(id)));
  const entities = [...pick(["light"]), ...pick(["switch"]), ...pick(["fan", "climate"]), ...pick(["cover"]), ...pick(["media_player"])].slice(0, 4);
  const sensors = (cls) => [room[`${cls}_entity_id`], ...ids.filter((id) => domainOf(id) === "sensor" && classOf(hass.states[id]) === cls)].find((id) => id && hass.states[id] && !isOffline(hass.states[id]));
  return {
    type: "custom:glass-room-card",
    name: room.name,
    icon: room.icon || "mdi:home-outline",
    show_name: true,
    entities: entities.map((entity) => ({ entity })),
    max_entities: 4,
    info: [sensors("temperature"), sensors("humidity")].filter(Boolean).map((entity) => ({ entity, precision: 0 })),
    ...(room.picture ? { layout: "image-full", image: room.picture, image_color: "active", bar: "split", bar_radius: 32, max_entities: 2 } : {}),
    tap_action: { action: "navigate", navigation_path: `#room-${room.area_id}` },
  };
};

export function buildDashboard(settings, hass) {
  const c = { ...DEFAULTS, ...settings };
  const devices = readHome(hass, c);
  const rooms = roomsOf(hass, devices, c);
  const options = { hidden_devices: c.hidden_devices, hidden_entities: c.hidden_entities };

  const people = (c.people?.length ? c.people : ofDomain(hass, "person")).filter((id) => hass.states[id]).map((entity) => ({ entity }));
  const weather = c.show_weather && (hass.states[c.weather] ? c.weather : ofDomain(hass, "weather")[0]);
  const calendars = c.show_calendar ? (c.calendars?.length ? c.calendars : ofDomain(hass, "calendar")).filter((id) => hass.states[id]) : [];
  const cameras = ofDomain(hass, "camera").filter((id) => !(c.hidden_entities ?? []).includes(id) && !(c.hidden_devices ?? []).includes(hass.entities[id]?.device_id));
  const favorites = (c.favorites ?? []).filter((id) => hass.states[id]);
  const noRoom = devices.filter((d) => d.room === NO_ROOM);

  const divider = (name) => ({ type: "custom:glass-divider", name, line: false });
  const plainPanel = (cards, more = {}) => ({ type: "custom:glass-panel", glass: "none", padding: 0, cards, ...more });

  const peopleCard = (size) => c.show_people && people.length > 0 && { type: "custom:glass-people", people, size, show_name: people.length < 4, show_location: "always", align: "start", view_layout: { shrink: 0 } };
  const left = [
    c.show_clock && { type: "custom:glass-date-header", align: "start", greeting: true },
    c.show_clock && { type: "custom:glass-clock-weather", show_weather: false, clock_align: "start", ...(weather ? { weather } : {}) },
    peopleCard(44),
    weather && { type: "custom:glass-clock-weather", weather, show_clock: false, show_condition: true, hourly_forecast: 5, daily_forecast: 4, dividers: true, icon_style: "realistic", tap_action: { action: "navigate", navigation_path: "#weather" } },
    calendars.length > 0 && { type: "custom:glass-divider" },
    calendars.length > 0 && { type: "custom:glass-calendar", calendars, days: 14, max_events: 6, fit: true },
  ].filter(Boolean);

  const roomGrid = (columns) => ({
    ...plainPanel(rooms.map((r) => roomCard(hass, r))),
    layout: "grid",
    columns,
    row_height: 190,
    gap: 14,
  });
  const main = (phone) =>
    [
      c.show_categories && { type: "custom:aetosone-badges", by: "category", categories: c.categories, ...options },
      c.show_room_badges && rooms.length > 0 && { type: "custom:aetosone-badges", by: "room", rooms_first: c.rooms_first, hidden_rooms: c.hidden_rooms, show_empty_rooms: c.show_empty_rooms, ...options },
      ...(favorites.length ? [divider("Favourites"), { ...plainPanel(favorites.map((entity) => ({ type: "custom:glass-tile", entity, size: "small" }))), layout: "grid", min_column_width: 150, row_height: 120, gap: 12 }] : []),
      ...(c.show_rooms && rooms.length ? [divider("Rooms"), roomGrid(phone ? 2 : (c.columns ?? 3))] : []),
      ...((c.show_no_room && noRoom.length) || !devices.some((d) => !d.system) ? [divider(rooms.length ? "Not in a room yet" : "Devices"), { type: "custom:aetosone-devices", room: NO_ROOM, header: false, ...options }] : []),
      { type: "heading", heading: "Powered by www.aetostechlabs.com", heading_style: "subtitle", tap_action: { action: "url", url_path: "https://www.aetostechlabs.com" } },
    ].filter(Boolean);

  const popups = [
    popup("#devices", "All devices", "mdi:devices", [{ type: "custom:aetosone-devices", show_system: c.show_system, linked: true, rooms_first: c.rooms_first, ...options }]),
    ...rooms.map((r) => popup(`#room-${r.area_id}`, r.name, r.icon || "mdi:home-outline", [{ type: "custom:aetosone-devices", room: r.area_id, header: false, ...options }])),
    weather &&
      popup("#weather", "Weather", "mdi:weather-partly-cloudy", [
        { type: "custom:glass-clock-weather", weather, show_clock: false, show_condition: true, hourly_forecast: 8, daily_forecast: 7, dividers: true, icon_style: "realistic", details: ["humidity", "pressure", "wind", "apparent_temperature", "cloud_coverage", "precipitation", "sunrise", "sunset"], details_columns: 2, tap_action: { action: "none" } },
      ]),
    calendars.length > 0 && popup("#calendar", "Calendar", "mdi:calendar", [{ type: "custom:glass-calendar-view", calendars, view: "month" }]),
    cameras.length > 0 &&
      popup("#cameras", "Cameras", "mdi:cctv", [
        { ...plainPanel(cameras.map((entity) => ({ type: "picture-entity", entity, camera_view: "live", show_state: false }))), layout: "grid", min_column_width: 320, gap: 14 },
      ]),
  ].filter(Boolean);

  const dock = {
    type: "custom:glass-dock",
    side: "left",
    indicator: "accent",
    items: [
      { icon: "mdi:home-variant-outline", name: "Home", home: true },
      { icon: "mdi:devices", name: "Devices", link: "#devices" },
      cameras.length > 0 && { icon: "mdi:cctv", name: "Cameras", link: "#cameras" },
      calendars.length > 0 && { icon: "mdi:calendar", name: "Calendar", link: "#calendar" },
      weather && { icon: "mdi:weather-partly-cloudy", name: "Weather", link: "#weather" },
    ].filter(Boolean),
    responsive: { mobile: { side: "bottom", compact: true, labels: true } },
  };

  const [, day, night] = WALLPAPERS[c.wallpaper] ?? WALLPAPERS.room;
  const panel = (cards) => [{ type: "custom:glass-panel", layout: "column", gap: 18, padding: 20, cards }];
  // a phone has one column: the badges come right after the time, the weather is one line
  const phoneMain = [
    {
      ...plainPanel(
        [
          c.show_clock && { type: "custom:glass-date-header", align: "start", greeting: true },
          c.show_clock && { type: "custom:glass-clock-weather", show_weather: false, clock_align: "center", ...(weather ? { weather } : {}) },
          weather && { type: "custom:glass-clock-weather", variant: "compact", weather, tap_action: { action: "navigate", navigation_path: "#weather" } },
          peopleCard(44),
          ...main(true),
          calendars.length > 0 && { type: "custom:glass-calendar", calendars, days: 14, max_events: 4 },
        ].filter(Boolean),
      ),
      layout: "column",
      gap: 16,
    },
  ];
  return {
    title: c.title,
    views: [
      {
        title: c.title,
        path: "home",
        type: "panel",
        cards: [
          {
            type: "custom:glass-dashboard",
            preset: left.length ? "sidebar" : "single",
            left_width: "minmax(300px, 0.34fr)",
            look: "apple-home",
            appearance: c.appearance,
            accent: c.accent,
            wallpaper: day,
            dark: { wallpaper: night },
            time_tint: false,
            ...(left.length ? { left: [{ type: "custom:glass-panel", padding: 24, gap: 20, justify: "start", cards: left }] } : {}),
            main: panel(main(false)),
            overlay: [...popups, dock],
            responsive: { mobile: { padding: "12px 14px 16px", left: null, main: phoneMain } },
          },
        ],
      },
    ],
  };
}

const REGISTRIES = ["areas", "devices", "entities", "floors"];

class SmartHomeStrategy extends HTMLElement {
  static registryDependencies = REGISTRIES;

  static async generate(config, hass) {
    if (hass.config.state === "NOT_RUNNING") return { views: [{ cards: [{ type: "starting" }] }] };
    return buildDashboard(config, hass);
  }

  /** A new entity's state arrives a moment after its registry entry, so states count too. */
  static shouldRegenerate(_config, before, now) {
    if (REGISTRIES.some((key) => before[key] !== now[key]) || before.config.state !== now.config.state) return true;
    return before.states !== now.states && Object.keys(before.states).length !== Object.keys(now.states).length;
  }

  static async getConfigElement() {
    await loadForm();
    return document.createElement("aetosone-smart-home-editor");
  }

  static getCreateSuggestions() {
    return { title: "Smart Home", icon: "mdi:home-automation" };
  }
}

/* ── its settings, in Home Assistant's own form ─────────────────────────── */

/** ha-form comes with the editors of Home Assistant's cards. */
async function loadForm() {
  if (customElements.get("ha-form")) return;
  const helpers = await window.loadCardHelpers();
  const card = await helpers.createCardElement({ type: "button" });
  await card.constructor.getConfigElement();
  await customElements.whenDefined("ha-form");
}

const toggle = (name) => ({ name, selector: { boolean: {} } });
const section = (name, icon, schema, expanded = false) => ({ type: "expandable", flatten: true, name, icon, expanded, schema });
const choose = (options, more = {}) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })), ...more } });
const SCHEMA = [
  { name: "title", selector: { text: {} } },
  section("_look", "mdi:palette", [
    { name: "wallpaper", selector: choose(Object.entries(WALLPAPERS).map(([id, [name]]) => [id, name])) },
    { name: "appearance", selector: choose([["sun", "Light by day, dark at night"], ["auto", "As Home Assistant's theme"], ["light", "Always light"], ["dark", "Always dark"]]) },
    { name: "accent", selector: choose([["teal", "Teal"], ["blue", "Blue"], ["rust", "Rust"], ["green", "Green"], ["slate", "Slate"]], { custom_value: true }) },
    { name: "columns", selector: { number: { min: 1, max: 6, mode: "slider" } } },
  ]),
  section("_info", "mdi:clock-outline", [
    toggle("show_clock"),
    toggle("show_weather"),
    { name: "weather", selector: { entity: { filter: { domain: "weather" } } } },
    toggle("show_calendar"),
    { name: "calendars", selector: { entity: { multiple: true, filter: { domain: "calendar" } } } },
  ]),
  section("_people", "mdi:account-group", [toggle("show_people"), { name: "people", selector: { entity: { multiple: true, reorder: true, filter: { domain: "person" } } } }]),
  section("_badges", "mdi:label-multiple", [
    toggle("show_categories"),
    { name: "categories", selector: { select: { multiple: true, mode: "list", options: [...CATEGORIES, ...CONDITIONS].map((c) => ({ value: c.id, label: c.name })) } } },
    toggle("show_room_badges"),
  ]),
  section("_rooms", "mdi:floor-plan", [
    toggle("show_rooms"),
    { name: "rooms_first", selector: { area: { multiple: true, reorder: true } } },
    { name: "hidden_rooms", selector: { area: { multiple: true } } },
    toggle("show_empty_rooms"),
  ]),
  section("_devices", "mdi:devices", [
    { name: "favorites", selector: { entity: { multiple: true, reorder: true } } },
    toggle("show_no_room"),
    toggle("show_system"),
    { name: "hidden_devices", selector: { device: { multiple: true } } },
    { name: "hidden_entities", selector: { entity: { multiple: true } } },
  ]),
];
const LABELS = {
  title: "Name",
  _look: "Look",
  _info: "Clock, weather and calendar",
  _people: "People",
  _badges: "Badges",
  _rooms: "Rooms",
  _devices: "Devices",
  wallpaper: "Wallpaper",
  appearance: "Light or dark",
  accent: "Accent colour",
  columns: "Rooms side by side",
  show_clock: "Clock",
  show_weather: "Weather",
  weather: "Weather from",
  show_calendar: "Calendar",
  calendars: "Calendars",
  show_people: "People",
  people: "Who to show",
  show_categories: "Badges by category",
  categories: "Categories",
  show_room_badges: "Badges by room",
  show_rooms: "Room cards",
  rooms_first: "Rooms to show first, in this order",
  hidden_rooms: "Rooms to leave out",
  show_empty_rooms: "Rooms without devices",
  favorites: "Favourites",
  show_no_room: "Devices without a room",
  show_system: "Apps and services under All devices",
  hidden_devices: "Devices to leave out",
  hidden_entities: "Entities to leave out",
};
const HELP = {
  weather: "Empty: the first weather service found",
  calendars: "Empty: every calendar",
  people: "Empty: everyone",
  categories: "Empty: all of them. One without devices is never shown.",
  favorites: "Shown first on the page",
};

class SmartHomeEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  connectedCallback() {
    this._update();
  }

  _update() {
    if (!this._config || !this._hass || !this.isConnected) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.schema = SCHEMA;
      this._form.computeLabel = (s) => LABELS[s.name] ?? s.title ?? s.name;
      this._form.computeHelper = (s) => HELP[s.name];
      this._form.addEventListener("value-changed", (e) => {
        e.stopPropagation();
        const config = { type: this._config.type };
        for (const [key, value] of Object.entries(e.detail.value)) {
          const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length);
          if (key !== "type" && !empty && DEFAULTS[key] !== value) config[key] = value;
        }
        this._config = config;
        fire(this, "config-changed", { config });
      });
      this.append(this._form);
    }
    this._form.hass = this._hass;
    this._form.data = { ...DEFAULTS, ...this._config };
  }
}

/* ── its two cards ──────────────────────────────────────────────────────── */

/** What a badge asked the All devices pop-up to show; it may not be drawn yet. */
let wanted = "all";

function defineCards({ GlassElement, lit, createCard, styles, registerCard }) {
  const { html, css, nothing } = lit;

  /** Redraws on any change to the devices themselves, and to the states it shows. */
  class HomeCard extends GlassElement {
    static backgroundCapable = false;
    static popupCapable = false;

    watchedEntities() {
      return [];
    }

    forwardHass(hass) {
      const registries = REGISTRIES.map((k) => hass[k]);
      const count = Object.keys(hass.states).length;
      if (!this._home || count !== this._count || registries.some((r, i) => r !== this._registries[i])) {
        this._registries = registries;
        this._count = count;
        this._home = readHome(hass, this._config ?? {});
        this._watched = [...new Set(this._home.flatMap((d) => d.entries.map((e) => e.entity_id)))];
        this.requestUpdate();
      }
    }

    validateConfig(config) {
      this._home = undefined;
      return config;
    }

    willUpdate() {
      if (!this._home && this.hass) this.forwardHass(this.hass);
    }
  }

  class Badges extends HomeCard {
    getCardSize() {
      return 1;
    }

    render() {
      if (!this.hass || !this._home) return nothing;
      const items = this._config.by === "room" ? this._rooms() : this._categories();
      if (!items.length) return nothing;
      return html`<div class="row" role="list">
        ${items.map(
          (b) => html`<button role="listitem" class="badge ${b.lit ? "lit" : ""} ${b.alarm ? "alarm" : ""}" style=${`--c:${b.color}`} @click=${b.open}>
            <span class="icon"><ha-icon .icon=${b.icon}></ha-icon></span>
            <span class="text"><b>${b.name}</b><small>${b.note}</small></span>
          </button>`,
        )}
      </div>`;
    }

    _categories() {
      const hass = this.hass;
      const wantedOnes = this._config.categories?.length ? this._config.categories : undefined;
      const home = this._home.filter((d) => !d.system);
      const open = (id) => () => {
        wanted = id;
        window.dispatchEvent(new CustomEvent("aetosone-devices-filter"));
        go("#devices");
      };
      const out = [];
      for (const c of [CONDITIONS[0], ...CATEGORIES, CONDITIONS[1]]) {
        if (wantedOnes && !wantedOnes.includes(c.id)) continue;
        const found = home.filter((d) => matches(hass, d, c.id));
        if (!found.length) continue;
        if (!c.has) {
          out.push({ ...c, note: plural(found.length, "device"), lit: true, alarm: c.id === "attention", open: open(c.id) });
          continue;
        }
        const states = found.flatMap((d) => d.entries.filter((e) => !e.entity_category).map((e) => hass.states[e.entity_id])).filter((st) => st && categoryOf(st) === c.id);
        const active = c.id === "security" ? states.filter((st) => (domainOf(st.entity_id) === "alarm_control_panel" ? st.state === "triggered" : isOn(st))) : states.filter(isOn);
        const offline = states.filter(isOffline).length;
        const note = active.length ? `${active.length} ${c.word}` : offline === states.length ? "Offline" : c.id === "security" ? "All closed" : c.id === "cameras" ? plural(states.length, "camera") : c.id === "covers" ? "All closed" : c.id === "motion" ? "Quiet" : "All off";
        // something offline is not known to be closed
        out.push({ ...c, note: offline && offline < states.length ? `${note === "All closed" || note === "All off" ? `${states.length - offline} ${note === "All off" ? "off" : "closed"}` : note} · ${offline} offline` : note, lit: active.length > 0, open: open(c.id) });
      }
      return out;
    }

    _rooms() {
      const hass = this.hass;
      return roomsOf(hass, this._home, this._config).map((r) => {
        const states = r.devices.flatMap((d) => d.tiles.map((id) => hass.states[id])).filter(Boolean);
        const active = states.filter((st) => isOn(st) && domainOf(st.entity_id) !== "camera").length;
        const temp = [hass.states[r.temperature_entity_id], ...r.devices.flatMap((d) => d.entries.map((e) => hass.states[e.entity_id]))].find((st) => st && classOf(st) === "temperature" && !Number.isNaN(parseFloat(st.state)));
        const bad = r.devices.some((d) => troubles(hass, d).length);
        return {
          name: r.name,
          icon: r.icon || "mdi:home-outline",
          color: bad ? "#ff453a" : "var(--glass-accent, #0a84ff)",
          note: [temp && `${Math.round(parseFloat(temp.state))}°`, !r.devices.length ? "No devices" : active ? `${active} on` : "All off", bad && "check"].filter(Boolean).join(" · "),
          lit: active > 0 || bad,
          open: () => go(`#room-${r.area_id}`),
        };
      });
    }

    static styles = [
      styles.tokens,
      css`
        :host { display: block; }
        .row { display: flex; flex-wrap: wrap; gap: 10px; }
        .badge { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 5px 16px 5px 6px; border: 0; border-radius: 999px; font: inherit; text-align: start; cursor: pointer;
          color: var(--glass-room-fg, var(--g-text)); background: var(--glass-room-bg, var(--g-surface)); box-shadow: var(--glass-room-shadow, none); transition: transform 0.15s; }
        .badge:active { transform: scale(0.96); }
        .badge:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
        .icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); --mdc-icon-size: 22px; }
        .lit .icon { color: #fff; background: var(--c); }
        .text { display: grid; line-height: 1.25; }
        b { font-size: 14px; font-weight: 600; }
        small { font-size: 12px; color: var(--glass-room-fg-2, var(--g-text-2)); }
        .alarm .icon { animation: pulse 2s ease-in-out infinite; }
        @keyframes pulse { 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--c) 30%, transparent); } }
        @media (max-width: 700px) {
          .row { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -14px; padding: 4px 14px; }
          .badge { flex: none; }
        }
        @media (prefers-reduced-motion: reduce) { .badge, .alarm .icon { animation: none; transition: none; } }
      `,
    ];
  }

  class Devices extends HomeCard {
    static properties = { ...HomeCard.properties, _filter: { state: true }, _query: { state: true }, _open: { state: true } };

    constructor() {
      super();
      this._filter = "all";
      this._query = "";
      this._cards = new Map();
      this._onFilter = () => {
        if (this._config?.linked) this._filter = wanted;
      };
    }

    connectedCallback() {
      super.connectedCallback();
      this._onFilter();
      window.addEventListener("aetosone-devices-filter", this._onFilter);
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      window.removeEventListener("aetosone-devices-filter", this._onFilter);
    }

    getCardSize() {
      return 8;
    }

    forwardHass(hass) {
      super.forwardHass(hass);
      for (const { card } of this._cards.values()) card.hass = hass;
      for (const row of this._rows ?? []) row.hass = hass;
    }

    _tile(id) {
      let kept = this._cards.get(id);
      if (!kept) {
        const camera = domainOf(id) === "camera";
        const card = createCard(camera ? { type: "picture-entity", entity: id, show_name: false, show_state: false } : { type: "custom:glass-tile", entity: id, size: "small", show_state: true, glass: "home", color: CATEGORIES.find((c) => c.id === categoryOf(this.hass.states[id]))?.color }, this.hass);
        kept = { card };
        this._cards.set(id, kept);
      }
      return kept.card;
    }

    render() {
      if (!this.hass || !this._home) return nothing;
      const c = this._config;
      const hass = this.hass;
      const scope = this._home.filter((d) => (c.room ? d.room === c.room : c.show_system !== false || !d.system));
      const query = this._query.trim().toLowerCase();
      const roomName = (id) => (id === NO_ROOM ? "Not in a room yet" : id === SYSTEM ? "Apps and services" : hass.areas[id]?.name ?? "");
      const found = scope.filter(
        (d) => matches(hass, d, this._filter) && (!query || [d.name, roomName(d.room), d.device?.manufacturer, d.device?.model, ...d.entries.map((e) => e.entity_id)].some((t) => t?.toLowerCase().includes(query))),
      );
      const order = c.rooms_first ?? [];
      const rank = (id) => (id === SYSTEM ? 1e6 : id === NO_ROOM ? 1e5 : order.includes(id) ? order.indexOf(id) : 1e3);
      const groups = [...new Set(found.map((d) => d.room))].sort((a, b) => rank(a) - rank(b) || roomName(a).localeCompare(roomName(b)));
      const filters = [{ id: "all", name: "All" }, ...CONDITIONS, ...CATEGORIES].filter((f) => f.id === "all" || f.id === this._filter || scope.some((d) => matches(hass, d, f.id)));
      return html`
        ${c.header === false
          ? nothing
          : html`<div class="tools">
              <input type="search" placeholder="Search devices" aria-label="Search devices" .value=${this._query} @input=${(e) => (this._query = e.target.value)} />
              <div class="chips">
                ${filters.map((f) => html`<button class="chip" aria-pressed=${String(f.id === this._filter)} @click=${() => (this._filter = f.id)}>${f.name}<i>${scope.filter((d) => matches(hass, d, f.id)).length}</i></button>`)}
              </div>
            </div>`}
        ${found.length ? nothing : html`<p class="empty">${scope.length ? "No device matches." : "No devices here yet. A device you add to Home Assistant shows up by itself."}</p>`}
        ${groups.map((g) => {
          const list = found.filter((d) => d.room === g);
          return html`<section>
            ${c.room ? nothing : html`<h3>${roomName(g)} <span>${list.length}</span></h3>`}
            ${c.room === NO_ROOM || (!c.room && g === NO_ROOM) ? html`<p class="hint">Open a device's details to put it in a room.</p>` : nothing}
            <div class="grid">${list.map((d) => this._device(d))}</div>
          </section>`;
        })}
        ${this._open ? this._details() : nothing}
      `;
    }

    _device(d) {
      const hass = this.hass;
      const trouble = troubles(hass, d);
      const battery = batteryOf(hass, d);
      const live = d.tiles.filter((id) => hass.states[id]);
      const facts = trouble.length ? trouble.join(" · ") : battery !== undefined ? `Battery ${Math.round(battery)}%` : d.device?.model || d.device?.manufacturer || "";
      // the tile above says the name already when it is the device's only one
      const named = live.length === 1 && !d.system && hass.states[live[0]].attributes.friendly_name === d.name;
      const note = named ? facts || "Details" : facts;
      return html`<article class=${live.length > 1 ? "wide" : ""} style=${`--n:${Math.max(1, live.length)}`}>
        ${live.length && !d.system ? html`<div class="tiles">${live.map((id) => html`<div class="tile">${this._tile(id)}</div>`)}</div>` : nothing}
        <button class="about" @click=${() => (this._open = d.id)} aria-label=${`Details of ${d.name}`}>
          <span class="dot ${trouble.length ? "bad" : ""}"></span>
          <span class="who">${named ? nothing : html`<b>${d.name}</b>`}${note ? html`<small class=${trouble.length ? "bad" : ""}>${note}</small>` : nothing}</span>
          ${isNew(d) && !d.system ? html`<em>New</em>` : nothing}
          <ha-icon icon="mdi:information-outline"></ha-icon>
        </button>
      </article>`;
    }

    /* everything known about one device */
    _details() {
      const hass = this.hass;
      const d = this._home.find((x) => x.id === this._open);
      if (!d) return nothing;
      const v = d.device;
      const trouble = troubles(hass, d);
      const battery = batteryOf(hass, d);
      const facts = [
        ["Status", trouble.length ? trouble.join(", ") : "Working"],
        ["Room", d.room === NO_ROOM ? "None yet" : d.system ? "" : hass.areas[d.room]?.name],
        ["Battery", battery !== undefined ? `${Math.round(battery)}%` : ""],
        ["Maker", v?.manufacturer],
        ["Model", [v?.model, v?.model_id].filter(Boolean).join(" · ")],
        ["Software", v?.sw_version],
        ["Hardware", v?.hw_version],
        ["Serial number", v?.serial_number],
        ["Comes from", [...new Set(d.entries.map((e) => e.platform).filter(Boolean))].map((p) => hass.localize(`component.${p}.title`) || p).join(", ")],
        ["Reached through", v?.via_device_id && (hass.devices[v.via_device_id]?.name_by_user || hass.devices[v.via_device_id]?.name)],
        ["Address", (v?.connections ?? []).map(([, a]) => a).join(", ")],
        ["Added", d.created ? new Date(d.created).toLocaleDateString(hass.locale?.language, { dateStyle: "medium" }) : ""],
      ].filter(([, value]) => value);
      return html`<dialog @close=${() => this._closed()} @click=${(e) => e.target.tagName === "DIALOG" && e.target.close()} aria-label=${d.name}>
        <div class="sheet">
          <header>
            <h2>${d.name}</h2>
            <button class="round" aria-label="Close" @click=${() => this.renderRoot.querySelector("dialog").close()}><ha-icon icon="mdi:close"></ha-icon></button>
          </header>
          <dl>${facts.map(([k, value]) => html`<div><dt>${k}</dt><dd>${value}</dd></div>`)}</dl>
          <div class="rows"></div>
          ${v && hass.user?.is_admin
            ? html`<footer>
                <button class="link" @click=${() => this._leave(`/config/devices/device/${v.id}`)}>${d.room === NO_ROOM ? "Choose a room, rename or automate" : "Rename, move or automate"}</button>
              </footer>`
            : nothing}
        </div>
      </dialog>`;
    }

    _leave(path) {
      this.renderRoot.querySelector("dialog").close();
      go(path);
    }

    _closed() {
      this._open = undefined;
      this._rows = undefined;
    }

    updated(changed) {
      super.updated?.(changed);
      const dialog = this.renderRoot.querySelector("dialog");
      if (!dialog || dialog.open) return;
      dialog.showModal();
      void this._fillRows(dialog.querySelector(".rows"), this._open);
    }

    /** Home Assistant's own rows: they have the right control for every kind of entity. */
    async _fillRows(box, id) {
      const d = this._home.find((x) => x.id === id);
      const helpers = await window.loadCardHelpers?.();
      if (!d || !helpers || this._open !== id) return;
      const groups = [
        ["Controls and readings", (e) => !e.entity_category],
        ["Settings", (e) => e.entity_category === "config"],
        ["Diagnostics", (e) => e.entity_category === "diagnostic"],
      ];
      this._rows = [];
      box.replaceChildren(
        ...groups.flatMap(([title, belongs]) => {
          const rows = d.entries.filter((e) => belongs(e) && this.hass.states[e.entity_id]).map((e) => {
            const name = this.hass.states[e.entity_id].attributes.friendly_name ?? e.entity_id;
            const row = helpers.createRowElement({ entity: e.entity_id, name: name.startsWith(`${d.name} `) ? name.slice(d.name.length + 1) : name });
            row.hass = this.hass;
            this._rows.push(row);
            return row;
          });
          return rows.length ? [el("h4", { textContent: title }), ...rows] : [];
        }),
      );
    }

    static styles = [
      styles.tokens,
      css`
        :host { display: block; --ink: var(--glass-room-fg, var(--g-text)); --ink-2: var(--glass-room-fg-2, var(--g-text-2)); }
        button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--glass-accent, #0a84ff); outline-offset: 2px; }
        .tools { display: grid; gap: 12px; margin-bottom: 18px; }
        input { box-sizing: border-box; width: 100%; height: 44px; padding: 0 18px; border: 0; border-radius: 22px; font: inherit; font-size: 16px; color: var(--ink); background: var(--glass-room-bg, var(--g-surface)); }
        input::placeholder { color: var(--ink-2); }
        .chips { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px; }
        .chip { flex: none; min-height: 40px; padding: 0 14px; border-radius: 20px; font-size: 14px; color: var(--ink); background: var(--glass-room-bg, var(--g-surface)); }
        .chip i { font-style: normal; margin-inline-start: 6px; opacity: 0.65; }
        .chip[aria-pressed="true"] { color: #fff; background: var(--glass-accent, #0a84ff); }
        section + section { margin-top: 26px; }
        h3 { margin: 0 4px 10px; font-size: 18px; font-weight: 600; }
        h3 span { font-size: 14px; font-weight: 400; color: var(--g-text-2); }
        .hint, .empty { margin: 0 4px 12px; font-size: 14px; color: var(--g-text-2); }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 168px), 1fr)); gap: 14px; align-items: start; }
        article { min-width: 0; }
        .wide { grid-column: span min(var(--n), 3); }
        .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
        .tile { height: 136px; overflow: hidden; border-radius: var(--g-radius); }
        .tile > * { display: block; height: 100%; }
        .about { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; margin-top: 6px; padding: 6px 12px; text-align: start; border-radius: 16px; color: var(--ink); background: var(--glass-room-bg, var(--g-surface)); --mdc-icon-size: 20px; }
        .about ha-icon { color: var(--ink-2); flex: none; }
        .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #30d158; }
        .dot.bad { background: #ff453a; }
        .who { flex: 1; min-width: 0; display: grid; line-height: 1.3; }
        .who b, .who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .who b { font-size: 14px; font-weight: 600; }
        .who small { font-size: 12px; color: var(--ink-2); }
        .who small.bad { color: #d70015; }
        :host([dark]) .who small.bad { color: #ff6961; }
        em { flex: none; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-style: normal; font-weight: 600; color: #fff; background: #248a3d; }
        dialog { width: min(560px, 100vw); max-width: none; max-height: none; height: fit-content; margin: auto; padding: 0; border: 0; border-radius: 28px; color: var(--primary-text-color); background: none; overflow: visible; }
        dialog::backdrop { background: rgba(0, 0, 0, 0.45); backdrop-filter: blur(6px); }
        .sheet { box-sizing: border-box; max-height: min(86dvh, 900px); overflow-y: auto; padding: 20px 24px 24px; border-radius: 28px; background: var(--card-background-color, #fff); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35); text-shadow: none; }
        header { position: sticky; top: -20px; z-index: 1; display: flex; align-items: center; gap: 12px; margin: -20px -24px 8px; padding: 16px 16px 12px 24px; background: inherit; background: var(--card-background-color, #fff); }
        h2 { flex: 1; margin: 0; font-size: 22px; font-weight: 600; overflow-wrap: anywhere; }
        .round { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: var(--secondary-background-color); }
        dl { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 20px; margin: 0; }
        dl div { min-width: 0; }
        dt { font-size: 12px; color: var(--secondary-text-color); }
        dd { margin: 2px 0 0; font-size: 15px; overflow-wrap: anywhere; }
        h4 { margin: 22px 0 6px; font-size: 14px; font-weight: 600; color: var(--secondary-text-color); }
        .rows > :not(h4) { display: block; margin: 8px 0; }
        footer { margin-top: 20px; }
        .link { width: 100%; min-height: 48px; padding: 0 16px; border-radius: 24px; font-weight: 600; color: var(--text-primary-color, #fff); background: var(--primary-color); }
        @media (max-width: 700px) {
          .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
          .wide { grid-column: 1 / -1; }
          dialog { margin: auto auto 0; border-radius: 28px 28px 0 0; }
          .sheet { border-radius: 28px 28px 0 0; }
        }
      `,
    ];
  }

  registerCard("aetosone-badges", Badges, { name: "Home badges", description: "Live counts for each category or room." });
  registerCard("aetosone-devices", Devices, { name: "All devices", description: "Every device by room, kept up to date by itself." });
}

if (!customElements.get("ll-strategy-dashboard-aetosone-smart-home")) {
  customElements.define("ll-strategy-dashboard-aetosone-smart-home", SmartHomeStrategy);
  customElements.define("aetosone-smart-home-editor", SmartHomeEditor);
  window.customStrategies = window.customStrategies || [];
  window.customStrategies.push({
    type: "aetosone-smart-home",
    strategyType: "dashboard",
    name: "Smart Home",
    description: "Clock, weather, calendars, people, rooms and every device. It builds itself and follows your home.",
    documentationURL: "https://github.com/atl-ramsayusa/aetosone-glass-dashboard",
  });
  // Glass Cards may load before or after this file
  if (window.GlassCards) defineCards(window.GlassCards);
  else window.addEventListener("glass-cards-ready", () => defineCards(window.GlassCards), { once: true });
}
