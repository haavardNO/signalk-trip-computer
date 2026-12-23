# Signal K Trip Computer

A trip computer and tablet dashboard for single- and twin-engine boats. The Signal K plugin detects trips, records distance and fuel use, and keeps the current and last completed trip on your server. No Node-RED flow is required.

## Get started

1. Install **signalk-trip-computer** from the Signal K App Store and restart Signal K.
2. In **Server → Plugin Config**, enable Trip Computer. Choose the engine ID under `propulsion` (default `port`). Leave **Parallel test mode** on for your first trip.
3. Open **Webapps → Signal K Trip Computer**. Compare readings with your instruments and check `navigation.tripComputerTest` in Data Browser.
4. Between trips, disable any other writer to `navigation.tripComputer`, then turn off parallel mode. Test and production keep separate trip files.

Automatic detection uses GPS position and speed over ground. Engine RPM, fuel flow, load, battery and tank readings depend on the sensors available. Configure the boat manually or use a Loggbok profile and confirm the engine mapping between trips.

## On the water

- **Overview** shows speed, RPM, fuel, tank levels and battery charge. Tap the gauges to switch readings.
- **Dock** brings together low-speed instruments, steering, depth and voltage trends.
- **Trip data and Charts** show trip totals and history.
- **Electrical** shows bank SOC, individual batteries, solar, charger and shore readings. Configure optional paths in **Energy sources**.
- **Buddy Radar** compares your boat with selected Signal K P2P vessels.
- **Map** offers optional AIS and P2P overlays, a trip track and indicative Norwegian speed zones. Enable it under **Settings → Map and traffic**.

Open **Status → Performance and storage** for diagnostics. Swipe down to reveal the toolbar on touchscreens.

## Coverage and privacy

The experimental map and traffic overlays are for orientation only. Do not use them for navigation or collision avoidance. Positions may be delayed and speed limits incomplete. Check local signs and regulations.

The server stores GPS track points until the trip ends, even when hidden. Optional map downloads reveal the approximate area and server IP to Kartverket and, for speed zones, Kystverket. The local cache can reveal visited areas. Weather forecasts send rounded coordinates to MET Norway.

Map data adapted from [Kartverket](https://wfs.geonorge.no/skwms1/wfs.dybdedata?service=WFS&request=GetCapabilities) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and [Kystverket](https://kartkatalog.geonorge.no/api/getdata/c228a752-f1ca-4ab3-8cae-867a4a5cb434) ([NLOD 2.0](https://data.norge.no/nlod/no/2.0)).

[Full guide, sensor paths, trip rules and integrations](https://github.com/haavardNO/signalk-trip-computer/blob/main/GUIDE.md)
