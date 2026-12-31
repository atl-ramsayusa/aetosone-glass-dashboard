# glassdoor-dashboard

**AetosOne Glass Home**: a glass-style wall-tablet dashboard, installed as a Home Assistant integration.

![The dashboard at night](docs/images/night.jpg)

## Install

1. Install [Glass Cards](https://github.com/martinargalas/glass-cards) from the Marketplace (HACS): add its link, type **Dashboard**.
2. Add `https://github.com/atl-ramsayusa/glassdoor-dashboard` the same way, type **Integration**, and download **AetosOne Glass Home**.
3. Restart Home Assistant.
4. **Settings > Devices & services > Add integration > AetosOne Glass Home**.

**Glass Home** appears in the sidebar. You can edit it like any other dashboard.

The dashboard lists the devices of one home. Cards for devices you do not have show as unavailable or missing until you change them to yours.

- [All the steps](docs/glass-home-dashboard.md): devices, camera, building it by hand or with AI, changing it, undoing it
- [The dashboard](custom_components/aetosone_glass_home/dashboard.yaml)

## Tests

With Python 3.14:

```sh
pip install -r tests/requirements.txt
pytest
```

## Credit

The cards are [Glass Cards](https://github.com/martinargalas/glass-cards) by Martin Argalaš (MIT). They are installed from his repository, not copied here.

---

Powered by [www.aetostechlabs.com](https://www.aetostechlabs.com)
