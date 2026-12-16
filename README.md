

Admin-only live view of one site (site 14, Office Testing) in the Feriv Enterprise v14 design.
The styles and icons are copied verbatim from `Feriv_Enterprise_v14.html` (`src/styles/feriv.css`, `src/ui/sprite.svg`).

```sh
npm install
cp .env.example .env
npm run dev        # http://localhost:5180
```

## Sign-in

`POST /api/auth/login`, the same call as feriv-enterprise, proxied by Vite to `API_PROXY_TARGET`.
Only accounts whose role is `Admin` get in. This check only controls what the UI shows; it is not a security boundary,
because live readings come straight from the MQTT brokers.

## Data

| What | Broker | Topic |
| --- | --- | --- |
| Door, room temperature, water level, water pressure | `LOGGER_MQTT_URL` (staging) | `logger/signals/L6O26JT6` |
| Power right now, appliances | `METER_MQTT_URL` (EMC) | `raw/13408`, `meter/eltagData/13408` |
| Power source (aux1 = 1 → battery, else grid) | EMC | `auxData/13408` |
| Kettle (runs on the DG, own meter) | EMC | `raw/9752` |
| User alerts: AR arcing, SC short circuit, EL earth leakage | EMC | `test/event/9752` |
| Contactor commands | EMC | `stmUpdateTopic/13408` |

The site, assets and signal IDs are hard-coded in `src/config.ts` (what was inserted on stage).
The meter channel map and contactor protocol come from `emc/meter-live`.

**Door Open Sensor:** the backend counts 1 → 0 as a door opening, so `0` = open. Change `DOOR_OPEN_VALUE` in
`src/config.ts` if the PLC input is wired the other way.

## Pages

- **Sites**: one site card.
- **Site · Overview**: Power right now (meter 13408), site at a glance, appliances, the four PLC signals.
- **Site · Deep dive**: signal cards, live trends since the page opened (not stored), signal register, last raw message.
- **Site · Controls**: contactors 5–7 (AC Conditioner, Office light & fan, Pump backside office). Each switch is reviewed,
  published with QoS 1, and checked against the channel's power. PLC inputs are read-only.

No history, DG fuel, support or digital twin.

