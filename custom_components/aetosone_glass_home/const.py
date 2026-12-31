"""Constants for Aetosone-Glass-dashboard."""

DOMAIN = "aetosone_glass_home"

# The dashboard's address. Home Assistant wants a hyphen in it.
URL_PATH = "glass-home"
TITLE = "Glass Home"
ICON = "mdi:home-variant"

# Whether this entry made the Glass Home dashboard. Entries from 0.1 have no value: they did.
CONF_DASHBOARD = "dashboard"

# The sidebar page that opens Dashboard Studio, the editor inside Glass Cards.
STUDIO_URL_PATH = "glass-studio"
STUDIO_TITLE = "Glass Studio"
STUDIO_ICON = "mdi:palette-outline"
STATIC_URL = f"/{DOMAIN}"

GLASS_CARDS_URL = "https://github.com/martinargalas/glass-cards"
ISSUE_NO_GLASS_CARDS = "glass_cards_missing"
