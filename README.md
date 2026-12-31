# glassdoor-dashboard

**AetosOne Glass Home**: a Home Assistant integration with two parts.

- **Glass Studio**, a sidebar page that opens your dashboards in the visual editor of Glass Cards.
- **Glass Home**, a ready-made glass-style wall-tablet dashboard. Optional.

![The dashboard at night](docs/images/night.jpg)

## Install

1. Install [Glass Cards](https://github.com/martinargalas/glass-cards) from the Marketplace (HACS): add its link, type **Dashboard**.
2. Add `https://github.com/atl-ramsayusa/glassdoor-dashboard` the same way, type **Integration**, and download **AetosOne Glass Home**.
3. Restart Home Assistant.
4. **Settings > Devices & services > Add integration > AetosOne Glass Home**.

   Leave **Add the Glass Home dashboard** off if you already have a dashboard at `/glass-home`. Yours stays as it is.

**Glass Studio** appears in the sidebar for administrators. Select **Edit** beside a dashboard to open it in the editor.

![The Glass Studio page](docs/images/glass-studio.png)

Glass Home lists the devices of one home. Cards for devices you do not have show as unavailable or missing until you change them to yours.

- [All the steps](docs/glass-home-dashboard.md): devices, camera, building it by hand or with AI, changing it, undoing it
- [The dashboard](custom_components/aetosone_glass_home/dashboard.yaml)

## Tests

With Python 3.14:

```sh
pip install -r tests/requirements.txt
pytest
```

## Credit

Inspired by [Martin Argalaš's videos](https://www.youtube.com/@martinargalas1).

The cards and the editor (Dashboard Studio) are [Glass Cards](https://github.com/martinargalas/glass-cards) by Martin Argalaš (MIT). They are installed from his repository, not copied here.

---

Powered by [www.aetostechlabs.com](https://www.aetostechlabs.com)

## Tests and releases

GitHub Actions checks every pull request: the integration's tests, Home Assistant's own validation, and a real Home Assistant with Glass Cards where a browser presses **Edit** at PC, tablet and phone size.

To release, raise `version` in `custom_components/aetosone_glass_home/manifest.json` and merge. Once the tests on `main` pass, a GitHub release with that version is made, and the Marketplace offers it as an update.
