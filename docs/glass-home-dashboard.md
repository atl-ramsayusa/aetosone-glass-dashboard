# Glass Home dashboard: all the steps

A wall-tablet dashboard in the style of Martin Argalaš's video
[I Let AI Build My Home Assistant Dashboard](https://www.youtube.com/watch?v=S6bDWcQ_xgU).
It uses his free [Glass Cards](https://github.com/martinargalas/glass-cards).

![The dashboard at night](images/night.jpg)

*Preview: the camera picture is a sample from Glass Cards and the weather is made up. The switches are the real ones.*

Once it is built, open **Glass Home** in the sidebar.

> The video could not be played while this was made. The layout follows the "AI" examples in the
> Glass Cards project, which may differ from the video in details.

## What is on it

| Where | What |
| --- | --- |
| Bottom: **Overview** | Clock, weather, front door camera, switches 1 to 6 |
| Bottom: **Office** | Office speaker, weather |
| Bottom: **TVs** | Samsung The Frame 50, Hisense TV |
| Side: **Security** | Front door camera, large |
| Side: **Devices** | Every switch and player, with filters |
| Side: **Activity** | What was on and off in the last 24 hours |
| Side: **Alerts** | Camera offline, switch board offline |

On a phone the page buttons move to the top and the side buttons to the bottom.

## 1. Install Glass Cards

1. Open **Settings > Marketplace** and choose to add a repository from a link.
2. Paste `https://github.com/martinargalas/glass-cards`, type **Dashboard**.
3. Open Glass Cards and select **Download**. Version 1.12.5 was used here.
4. Reload the browser page.

## 2. Add the devices

In **Settings > Devices & services**, devices found on the network wait under **Discovered**. Select **Add**:

- **WS-WP-6CH-RELAY** (ESPHome): the six switches.
- **Samsung The Frame 50** (DLNA).

The dashboard also uses an Office speaker and a Hisense TV. Your devices will differ: change the entity
names in the dashboard to yours. Then create an area **Office** under
**Settings > Areas**.

## 3. Add the front door camera

Frigate already has the camera, and Home Assistant can show Frigate's picture without the camera's password.

1. **Settings > Devices & services > Add integration > Generic Camera**.
2. Still image address: `http://core-frigate:5000/api/front_door/latest.jpg`
3. Stream address: `rtsp://core-frigate:8554/front_door`, transport **TCP**.
4. Leave user name and password empty. Confirm the preview.
   Replace `front_door` in both addresses with the camera's name in Frigate.
5. Rename the entity to **Front door**, with the ID `camera.front_door`.

These addresses only work inside the Home Assistant machine. This gives the live picture only.
Recordings and events need the Frigate integration, which needs an MQTT broker.

## 4. Make the dashboard

Choose one way.

### A. With the integration in this repository

It adds the finished dashboard to the sidebar. Use it on a new machine, or to start over.

1. **Settings > Marketplace**, add `https://github.com/atl-ramsayusa/aetosone-glass-dashboard`, type **Integration**, then download **Aetosone-Glass-dashboard**.
2. Restart Home Assistant.
3. **Settings > Devices & services > Add integration > Aetosone-Glass-dashboard**.

It never replaces a dashboard that already uses the address `/glass-home`. If you made Glass Home by hand,
turn **Add the Glass Home dashboard** off: you get the Glass Studio page and keep your dashboard.
Removing the integration deletes the dashboard it added, including your changes. It leaves yours alone.

### B. By hand

1. **Settings > Dashboards > Add dashboard > New dashboard from scratch**. Name it **Glass Home**, address `glass-home`.
2. Open it, select the pencil, then the menu > **Raw configuration editor**.
3. Paste [`dashboard.yaml`](../custom_components/aetosone_glass_home/dashboard.yaml) and save.

### C. With an AI, as in the video

1. Make a backup.
2. Connect the AI to Home Assistant with [HA-MCP](https://github.com/homeassistant-ai/ha-mcp). It can then also switch devices, so read what it asks to do.
3. Start with this, then ask for one change at a time:

```text
Read https://raw.githubusercontent.com/martinargalas/glass-cards/main/llms.txt
and the reference it links to.

Then build a new Glass Cards dashboard called "Glass Home" for my wall tablet.
Look at my areas and devices first. One room at a time, picked in a dock
at the bottom. Don't change my other dashboards and don't switch anything.
```

The Glass Cards project has the full series:
[A whole dashboard in eleven prompts](https://github.com/martinargalas/glass-cards/blob/main/docs/build-with-ai.md#a-whole-dashboard-in-eleven-prompts).

## 5. Change it

- **By sight:** open **Glass Studio** in the sidebar and select **Edit** beside the dashboard. Without the integration, add `?glass-studio` to the address, so it ends in `/glass-home/home?glass-studio`. Either way Dashboard Studio opens. **Save** stores your changes in Home Assistant.
- **As text:** pencil > menu > **Raw configuration editor**.
- **Name a switch:** change `name: Switch 1` to what it controls. It appears in Overview, Devices and Activity.
- **Add a room:** add its button to the bottom dock and a panel with its cards, as Office has.

Keep the changes in this repository too: copy the raw configuration into `dashboard.yaml`.

## If something looks wrong

- **"Configuration error" on the whole page:** the browser or app was opened before Glass Cards was installed and has not loaded it. In a browser press Ctrl+F5. In the phone app: **Settings > Companion app > Debugging > Reset frontend cache**, then close and open the app.
- **"Custom element doesn't exist" or an empty error box:** the card is not in the installed Glass Cards version. The Glass Cards documentation describes its newest code, which can be ahead of the release. The Activity card (`custom:glass-activity`) is one: 1.12.5 does not have it, so Activity uses the built-in **History graph** card.
- **A built-in card is white with white text:** give the panel around it `glass: frosted`.
- **A TV says Unavailable:** it is switched off or not on the network.

## Undo it

1. **Settings > Dashboards**: delete **Glass Home**. If the integration made it, delete the integration instead; that also removes the Glass Studio page.
2. **Settings > Devices & services**: delete the entries from steps 2 and 3 that you do not want.
3. **Settings > Marketplace**: remove Glass Cards.

No other dashboard uses any of this.

## Credit

Glass Cards is by Martin Argalaš, under the
[MIT licence](https://github.com/martinargalas/glass-cards/blob/main/LICENSE). It is installed from his
repository, not copied into this one. The background and sample camera picture in the preview come from it.
