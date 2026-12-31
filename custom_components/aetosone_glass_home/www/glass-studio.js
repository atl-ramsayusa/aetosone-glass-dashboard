/*
 * The Glass Studio page: lists the dashboards and opens one in Dashboard Studio, the editor
 * inside Glass Cards. It opens it the documented way, with ?glass-studio=<dashboard> in the
 * dashboard's own address, so nothing here depends on the inside of Glass Cards.
 *
 * The dashboard is opened with a full page load. Home Assistant loads the card files once per
 * page load, so a tab that was open before Glass Cards was installed or updated, or that failed
 * to load it once, has no editor: moving inside the open page would show the dashboard and
 * nothing else.
 */

const STYLE = `
  :host { display: block; min-height: 100vh; background: var(--primary-background-color); color: var(--primary-text-color); }
  header { display: flex; align-items: center; gap: 8px; height: var(--header-height, 56px); padding: 0 12px;
    background: var(--app-header-background-color); color: var(--app-header-text-color, var(--text-primary-color));
    border-bottom: var(--app-header-border-bottom, none); font-size: 20px; }
  h1 { margin: 0; font: inherit; }
  main { max-width: 640px; margin: 0 auto; padding: 16px; }
  p { color: var(--secondary-text-color); line-height: 1.5; margin: 0 0 16px; }
  a { color: var(--primary-color); }
  ul { list-style: none; margin: 0; padding: 0; background: var(--ha-card-background, var(--card-background-color));
    border: 1px solid var(--divider-color); border-radius: var(--ha-card-border-radius, 12px); overflow: hidden; }
  li { display: flex; align-items: center; gap: 12px; padding: 12px 16px; }
  li + li { border-top: 1px solid var(--divider-color); }
  .text { flex: 1; min-width: 0; }
  .name { overflow-wrap: anywhere; }
  .note { color: var(--secondary-text-color); font-size: 14px; }
  ha-icon { color: var(--state-icon-color, var(--secondary-text-color)); }
  button { flex: none; min-height: 40px; padding: 0 20px; border: 0; border-radius: 20px; font: inherit; font-weight: 500;
    cursor: pointer; background: var(--primary-color); color: var(--text-primary-color, #fff); }
  button:disabled { opacity: 0.6; cursor: progress; }
  button:focus-visible, a:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  footer { line-height: 1.8; padding: 0 16px 24px; text-align: center; font-size: 14px; color: var(--secondary-text-color); }
  .alert { padding: 12px 16px; margin-bottom: 16px; border-radius: 12px; color: var(--primary-text-color);
    border: 1px solid var(--warning-color, #ffa600); }
`;

const INSPIRED_BY = "https://www.youtube.com/@martinargalas1";
const POWERED_BY = "https://www.aetostechlabs.com";

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

/** A link to another site, in a new tab. */
const outside = (href, text) => el("a", { href, target: "_blank", rel: "noreferrer", textContent: text });

const go = (path) => {
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
};

/** A link that stays inside the open Home Assistant page. */
const link = (path, text) => {
  const a = el("a", { href: path, textContent: text });
  a.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go(path);
  });
  return a;
};

/**
 * Makes sure the browser can load the editor, and says why when it can't. `cache: "reload"` also
 * replaces an old copy the browser kept.
 */
const checkGlassCards = async (resourceUrl) => {
  const cards = new URL(resourceUrl, location.origin);
  // glass-cards-loader.js, the other way to install, loads glass-cards.js from its own folder
  const files = [cards, new URL("glass-editor.js", cards)];
  for (const file of files) {
    let status;
    try {
      const response = await fetch(file, { cache: "reload" });
      await response.arrayBuffer(); // the copy is kept only once it is read
      if (response.ok) continue;
      status = `error ${response.status}`;
    } catch {
      status = "no answer";
    }
    throw new Error(`${file.pathname.split("/").pop()} could not be loaded (${status})`);
  }
};

const hasGlass = (node) =>
  Array.isArray(node)
    ? node.some(hasGlass)
    : !!node && typeof node === "object" && (node.type === "custom:glass-dashboard" || Object.values(node).some(hasGlass));

class AetosOneGlassStudio extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._menu = document.createElement("ha-menu-button");
    this._main = el("main");
    this.shadowRoot.append(
      el("style", { textContent: STYLE }),
      el("header", {}, this._menu, el("h1", { textContent: "Glass Studio" })),
      this._main,
      el("footer", {},
        el("div", {}, "Inspired by ", outside(INSPIRED_BY, "Martin Argalaš's videos")),
        el("div", {}, "Powered by ", outside(POWERED_BY, "www.aetostechlabs.com")),
      ),
    );
  }

  set hass(hass) {
    this._hass = hass;
    this._menu.hass = hass;
    this._start();
  }

  set narrow(narrow) {
    this._menu.narrow = narrow;
  }

  set panel(panel) {
    this._config = panel.config;
    this._start();
  }

  connectedCallback() {
    this._started = false; // back on the page: dashboards may have changed
    this._start();
  }

  _start() {
    if (this._started || !this._hass || !this._config || !this.isConnected) return;
    this._started = true;
    this._load().catch((err) => {
      this._main.replaceChildren(el("div", { className: "alert", textContent: `The dashboards could not be loaded: ${err?.message ?? err}` }));
    });
  }

  async _load() {
    const [resources, dashboards] = await Promise.all([
      this._hass.callWS({ type: "lovelace/resources" }),
      this._hass.callWS({ type: "lovelace/dashboards/list" }),
    ]);
    this._resource = resources.find((r) => r.url.includes("glass-cards"))?.url;
    const installed = !!this._resource;
    const rows = await Promise.all(
      dashboards.map(async (d) => {
        // a new dashboard has no content yet
        const config = await this._hass.callWS({ type: "lovelace/config", url_path: d.url_path }).catch(() => ({}));
        return { ...d, glass: hasGlass(config), automatic: !!config.strategy };
      }),
    );
    rows.sort((a, b) => b.glass - a.glass || a.title.localeCompare(b.title));

    const parts = [];
    if (!installed) parts.push(this._missing());
    if (rows.length) {
      parts.push(
        el("p", { textContent: "Pick a dashboard to edit. The editor can also make new ones: use the buttons beside the dashboard's name at the top." }),
        el("ul", {}, ...rows.map((d) => this._row(d, installed))),
      );
    } else {
      parts.push(el("p", {}, "There are no dashboards to edit yet. Add one in ", link("/config/lovelace/dashboards", "Settings > Dashboards"), ", then come back."));
    }
    this._main.replaceChildren(...parts);
  }

  _missing() {
    const url = this._config.glass_cards_url;
    return el(
      "div",
      { className: "alert", role: "alert" },
      "The editor comes with Glass Cards, which is not installed. Open ",
      link("/marketplace", "Settings > Marketplace"),
      ", choose Add from link, paste ",
      outside(url, url),
      ", install Glass Cards and reload this page.",
    );
  }

  _row(d, installed) {
    const yaml = d.mode === "yaml";
    const text = el(
      "div",
      { className: "text" },
      el("div", { className: "name" }, link(`/${d.url_path}`, d.title)),
      el("div", { className: "note", textContent: yaml ? "Kept in a YAML file, so it can't be edited here" : d.automatic ? "Builds itself. To change its settings, open it and use its pencil button" : d.glass ? "Glass dashboard" : "No glass dashboard in it yet" }),
    );
    const row = el("li", {}, el("ha-icon", { icon: d.icon || "mdi:view-dashboard" }), text);
    if (installed && !yaml && !d.automatic) {
      const edit = el("button", { type: "button", textContent: "Edit" });
      edit.setAttribute("aria-label", `Edit ${d.title}`);
      edit.addEventListener("click", () => this._edit(d, edit));
      row.append(edit);
    }
    return row;
  }

  async _edit(d, button) {
    this._problem?.remove();
    button.disabled = true;
    button.textContent = "Opening…";
    try {
      await checkGlassCards(this._resource);
      location.assign(`/${d.url_path}/0?glass-studio=${encodeURIComponent(d.url_path)}`);
    } catch (err) {
      this._problem = el(
        "div",
        { className: "alert", role: "alert" },
        `The editor could not be opened: ${err.message}. Open `,
        link("/marketplace", "Settings > Marketplace"),
        ", choose Glass Cards, download it again, then press Edit once more.",
      );
      this._main.prepend(this._problem);
      this._problem.scrollIntoView({ block: "center" });
      button.disabled = false;
      button.textContent = "Edit";
    }
  }
}

if (!customElements.get("aetosone-glass-studio")) customElements.define("aetosone-glass-studio", AetosOneGlassStudio);
