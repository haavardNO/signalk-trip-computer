![Trip Computer](./icon.png)

# Signal K Trip Computer

A local, single- or twin-engine trip computer for Signal K Server. It detects departures and arrivals, measures distance from GPS and calculates engine and fuel statistics. It runs without Node-RED, Auto-state, Triplogger or an internet connection.

On touch displays the toolbar starts collapsed. Swipe down from the top of a page to open it, or tap the centre handle. Swipe left and right between pages. Overview uses live readings even after stopping a trip. Missing readings are shown as dashes.

## Display settings and Buddy Radar

Under Settings choose Auto (one gauge up to 560 CSS pixels), one gauge for split screen or phone, or two for tablet. Gauge fields configure the bottom arc, the two side arcs in single mode and the fuel arc. Auto on the bottom arc retains the 5 kn rudder/load switch. Choose RPM or load for a fixed reading. Preferences apply per browser.

Plugin Config keeps the existing option keys. Selecting Loggbok hides manual vessel details. The legacy speed bands remain available to stored configurations.

Configure [signalk-p2p-plugin](https://www.npmjs.com/package/signalk-p2p-plugin) separately to receive navigation.position, navigation.speedOverGround and navigation.courseOverGroundTrue. In Plugin Config → Buddy Radar, add up to 16 boats. Select a P2P vessel with a position received within 60 seconds or enter a nine-digit MMSI or full Signal K ID manually. Reopen configuration to refresh the list. Saved selections stay available offline. Names and icons are optional. Use the remote Signal K vessel ID, separate from the Loggbok boat ID. No coordinates are included in the radar dashboard response.

Buddy Radar is tuned for 0.5 Hz P2P reports. The card shows the measured rate over up to five recent reception intervals per vessel. Duplicate timestamps do not count. The display compensates for up to three seconds of own GPS lag, including animation between two-second dashboard updates. Small position corrections blend over 1.8 seconds. Differences of 20 m or more appear immediately. Reduced motion disables animation. Heading filtering affects only the radar view. Range history and trend use paired observations.

Open Buddy and tap a vessel card to highlight its bearing. Heading up is the default, using true heading when available, then COG while moving, then north. Tap the orientation control to switch to north up. Arrows indicate course over ground above 0.5 kn. The outer ring shows range in metres. Between reports, the marker, range and bearing are estimated for up to 30 seconds at constant speed and course over ground. Both motion timestamps must be within five seconds of the fix. A hollow dot marks the reported position. An ≈ marks estimated range. The prediction freezes after 30 seconds and the marker disappears after 60 seconds. Trend compares reported samples over up to 60 seconds, requiring at least two samples paired with own GPS at the reported times spanning at least 10 seconds. Changes smaller than 8 m are considered stable. Trend is hidden after 30 seconds without a paired update.

The selected boat shows up to two minutes of paired distance observations and RPM by engine when the P2P peer shares propulsion.<id>.revolutions.

The selected card compares the buddy’s SOG and true COG with yours. Differences are buddy minus own, with the shortest signed angle (positive clockwise). Green indicates speeds within 0.2 kn or courses within 5°. Range trend is independent. Green with a downward arrow means closing and red with an upward arrow means opening. Map and Buddy use the same two rates in metres per minute. Estimated now projects relative velocity along the bearing between the boats. Measured uses paired position fixes over the displayed interval of 10 to 60 seconds. A recent turn can make the two rates disagree. The measured rate requires a configured Buddy with enough history. Range requires own GPS within 10 seconds and a buddy position within 60 seconds. These are asynchronous reports and may be delayed. Do not use for collision avoidance.

## Dock weather

Open the MET wind panel in Dock to replay a day of wind and hourly precipitation. Auto uses true compass heading. Manual locks the bow to the selected angle while you scrub through the forecast. The active boat profile selects the Scand Baltic or NordWest illustration. Other boat profiles use a generic silhouette.

Dock uses the separate [MET Nowcast](https://api.met.no/weatherapi/nowcast/2.0/documentation) feed for current precipitation. Dock shows a compact indicator only when the nowcast reports precipitation now. Signal K sends rounded GPS coordinates to MET and caches forecasts on the server. Indicators stay hidden when the relevant nowcast data is unavailable.

## Estimated engine load

Trip Computer prefers valid engineLoad, then the legacy load path, for each engine. With neither available, it estimates running engine load as fuel flow divided by the configured maximum L/h. A known rating and fresh RPM and fuel flow are required. Loggbok ratings take precedence. The ≈ marker identifies estimated readings, averages that include estimates, and peaks recorded from an estimate.

## Baltic temperatures

Trip data shows a compact temperature panel when the active boat model contains Baltic. Enter Scand Baltic in the manual boat model field or use the Loggbok profile. These are current readings, including when reviewing a past trip. Configure the five temperature paths in Plugin Config. Defaults are environment.inside.{aftCabin,cockpit,cabin,refrigerator,coolBox}.temperature in kelvin. Missing readings and readings older than three minutes display a dash.

Version 0.6.1 also supports engine mapping and profile writes on the standard Express router used by Signal K 2.30. Confirm engine mappings between trips.

## Overview and electrical instruments

The status button shows trip and Loggbok status, active boat and engine mappings, revision and sync time. Pending changes are identified separately from the profile used during a trip. Select one full-width dial or two dials in Settings. Narrow windows up to 560 CSS pixels automatically use one dial unless disabled. Tap SOG for live RPM with history and the same auxiliary arcs. Speed uses 0–12 kn, then 0–26 kn or 0–35 kn for a planing hull. The high range starts above 12 kn and stays active until 10.5 kn or below. The orange mark at 5 kn is a fixed reference. Select “Follow Signal K” to use the configured limits without changing the dial design. The standard SOG and fuel graphs can be enabled independently. Tap the bottom SOG arc for rudder or load, and the battery for SOC or trip change. These preferences are stored on the display device.

The dashboard subscribes to both tanks at `tanks.fuel.bb.currentLevel` and `tanks.fuel.stb.currentLevel` (fractions). A single tank displays BB. Electrical uses the SOC bank for voltage and net current, the configured starter battery, `electrical.alternators.port.current`, and `electrical.loads.house.current`. The two configurable solar prefixes default to `electrical.solar.fixed` and `electrical.solar.mobile`. Each provides `power` (W), `current` (A), and the simulator-specific `energyToday` (J). Totals require all displayed controllers to have a reading for that field. Positive bank current means charging.

### Electrical setup

Under **Plugin Config → Electrical**, set the bank ID to the shunt source and the starter ID to the auxiliary voltage source. **Energy sources** provides optional full Signal K paths. The Victron / Shelly setting changes equipment labels and enables the two solar panels. Configure the sensors separately in Signal K. Trip Computer reads existing values and cannot control the charger.

| Source | Input | Dashboard |
| --- | --- | --- |
| BMV-712 | Battery bank ID under `electrical.batteries` | Bank SOC, trip change, voltage and net current |
| ESP32 | Up to three individual SOC paths, fraction 0–1 | Individual percentages and highest minus lowest in percentage points |
| SmartSolar, roof and mobile | Solar prefix or individual power (W), charge current (A), daily energy (J) paths | Separate 60-minute power graphs and totals |
| Phoenix IP43 | Optional DC current (A), voltage (V), stage (text) | Charger output |
| Shelly EM | Optional active power (W), voltage (V), current (A) | Shore AC input |

The ESP32 measurements expire after 120 seconds. The spread is hidden if any configured battery is missing. They never replace the shunt, even if it stops reporting. AC input and DC output are shown independently. Verify the energy units upstream before using the daily totals.

Speed and fuel history (10 minutes) and solar history (60 minutes) are kept in memory and reset on plugin restart. The time base is real server time even when simulation is accelerated. The local Fomle GPX simulator is excluded from the public repository. For that simulator select the port engine, Semi-displacement hull and default battery IDs. Avoid mixing simulated data with real vessel sources.


## First run

1. Install **signalk-trip-computer** from the Signal K App Store and restart the server. For a local build, run `npm pack` in this repository and `npm install /absolute/path/to/signalk-trip-computer-0.7.4.tgz` in the server configuration directory as the server user.
2. Enable the plugin in **Server → Plugin Config**. Set the engine ID to the key under `propulsion` (default `port`). Keep **Parallel test mode** enabled.
3. Open **Data Browser → navigation → tripComputerTest**. Check the values against your instruments during a trial trip. Open **Webapps → Signal K Trip Computer** or visit `/signalk-trip-computer/` on your server. Existing dashboards such as KIP can still read Signal K paths.
4. Between trips, disable any other writer to `navigation.tripComputer`, then turn off parallel mode. Test and production use separate state files.

This beta has not been sea-trialled. Check measurements against independent instruments. Fuel totals are estimates and may be incomplete when sensors drop out.

## Optional Loggbok profile

**Boat profile source** defaults to **Manual**. Select **Loggbok** for signalk-loggbok 0.6.1 or newer on the same Signal K server. Edit the vessel and its propulsion engines in Loggbok. Keep local sensor identifiers, display preferences, speed thresholds and fallback settings in Trip Computer.

1. Set the actual propulsion IDs in Plugin Config. For one engine use the first ID. For twins use port then starboard for custom IDs. Explicit starboard first or port second reverses that order. An optional Loggbok boat ID pins the expected vessel.
2. Between trips open **Boat and engines** in the web app as a Signal K administrator. Check the proposed links, for example e1 (port) → propulsion.port and e2 (starboard) → propulsion.starboard. Select **Confirm engine mapping**. Correct any wrong positions in Loggbok or sensor IDs in Plugin Config before confirming.
3. The confirmed mapping is stored in local trip state. A different vessel, engine ID, position or sensor assignment requires confirmation again. Reordering the list has no effect. Changes wait until the trip and pre-roll have ended. Imported trips preserve the departure profile across restarts. Parallel and production state are separate.

Trip Computer checks the version 1 profile at startup and every minute. It tries the local Signal K PropertyValues provider first, then the local /profile endpoint and, on 404, /status. It never needs a Loggbok device code. The settings dialog shows the source, sync time and local recording status when available. Access errors are reported. Missing or unsupported profiles use the manual configuration between trips. Loggbok manages its own offline cache.

One or two confirmed propulsion engines remain visible without RPM. Missing ratings use local scales. A known boat with no engines uses the local engine setup. An unknown hull disables hull-specific statistics. More than two engines require manual mode.

## Boat settings

In Plugin Config, select the hull, logo, engine count and gauge scale independently. Existing installations default to Planing, Trip Computer and Dynamic. Change hull settings between trips. Display settings apply on the next dashboard refresh after configuration is loaded.

- **Planing** keeps the configurable planing estimate. Zero disables both planing rows.
- Speed bands remain available for internal statistics and are hidden from Trip data.
- **Dashboard logo** selects Trip Computer, Scand, NordWest or None. The app launcher icon stays unchanged.
- **Dynamic** retains the 24 kn scale that doubles as needed. **Fixed** uses the specified full scale. **Automatic** switches above the low limit and returns at or below the low limit minus the margin. The default 15/35 kn with a 2 kn margin returns at 13 kn. For a semi-displacement boat reaching 26 kn, try 10/30 kn with a 2 kn margin. These controls do not change GPS filtering.

Open the sliders button in the header for Boat and engines. The demo stores its settings separately. On a connected dashboard with admin profile support, saving a changed hull type updates Signal K for all displays independently of the sharing checkbox. The next trip uses the new hull type. Existing trips retain their original calculations. Engine count stays in Plugin Config because it changes sensor subscriptions. On older servers, use Plugin Config for both settings. Logo and model can follow server settings or be overridden in this browser. Choose Yanmar 6LPA-STP2, Volvo Penta D4, Volvo Penta D6 or Unspecified. The second engine can follow the first. These are labels in Trip data, independent of RPM limits, fuel limits and Signal K engine IDs.

## Split screen and Trip data

Tap the left gauge to switch between speed and engine RPM. With two detected engines, both RPM values are shown on a common scale using the larger configured maximum. Tap the right gauge to switch total L/h and L/nm. The other consumption metric remains in the trip readout. Missing values appear as a dash. Last trip uses averages. These display choices are saved per browser and do not affect Signal K or Loggbok.

Under the settings icon choose Automatic, Always show engine data, or Focus. Automatic hides the engine section at widths up to 740 CSS pixels when the available height is 680 pixels or less. Focus keeps the gauges and trip readout and leaves graphs accessible on the Charts tab.

In narrow windows and portrait tablets up to 900 CSS pixels wide, Overview combines speed and diesel gauges with up to 30 minutes of engine load, fuel flow and RPM traces. Open Charts for the whole trip. Trip data shows one or two columns depending on available width. Select Last trip inside Trip data to review a completed trip while underway.

Set the following values in Server → Plugin Config before departure. The trip retains its settings across restarts.

- Estimated planing threshold defaults to 12 kn. Set it to 0 to disable. This estimate uses valid speed over ground at or above the threshold. The share divides measured planing time by total elapsed trip time, including stops and missing data.
- Idle upper limit defaults to 900 RPM. The fastest engine must be between the running threshold (default 300 RPM) and this upper limit, inclusive. Both RPM readings must be fresh on twin installations. Idling in gear can count. Speed and RPM coverage indicate how much of the trip had valid data.
- Diesel price in NOK per litre defaults to 0, which hides the cost values. Estimated cost uses recorded litres. Missing fuel data can make the estimate too low. Cost per nautical mile requires positive distance.

Peaks use fresh readings before chart downsampling. Twin total peak flow uses simultaneous readings. SOC is net change in percentage points. New statistics are available for trips started on 0.3.0 or later. Missing measurements appear as a dash. Dashboard-only fields live in the dashboard response under `details` and per-engine `peakRPM`, `peakLoadPercent` and `peakLPH`. The Loggbok paths are unchanged.

## Battery bank SOC change

Choose **Battery bank ID** in Plugin Config. The default is `fomleMonitor`. Set the ID to the actual bank under `electrical.batteries`, or leave it blank to disable this feature. The input is `electrical.batteries.<id>.capacity.stateOfCharge` (0–1).

The dashboard shows net change from trip start in percentage points (pp). From 60% to 73% is +13 pp. Discharge reduces the result. The plugin publishes `socChange` as a signed ratio and `display.socChangePercentagePoints` in points under the selected trip prefix. It uses a reading up to 60 seconds old at departure or the first valid reading within the next minute. Without a baseline, or if live SOC is older than 60 seconds, the value is unavailable. A completed trip retains the last measured change even if the battery monitor stopped sending before automatic closure. Change banks between trips.

## Instrument scales

Under **Server → Plugin Config → Signal K Trip Computer**, set **Theoretical maximum engine speed (RPM)** and **Theoretical maximum fuel flow per engine (L/h)** to match your engine. Defaults of 3,800 RPM and 65 L/h are example scales. For twin installations, leave the second limits at zero to reuse the first engine’s values or enter separate ratings.

The RPM and flow bars use each engine’s limits. The boat fuel gauge uses their sum. Time charts share the larger individual scale and expand for higher readings. The gauge stops at full scale and highlights over-range numbers in red. These settings do not filter measurements or change trip totals, load readings or distribution bands.

## Tablet dashboard

The bundled web app polls the local plugin every two seconds. Use the NO/EN, day/night and fullscreen controls. The overview shows boat speed, total fuel flow, elapsed time and distance. Each configured engine has its own RPM, load, L/h, L/nm, litres and running time. Per-engine economy uses the same boat distance and speed for both engines. Totals use unrounded measurements.

**Keep trip open** disables automatic stopping until you resume it. Manual start and end require confirmation. **Trip data → Last trip** shows the previous completed trip with averages, including while a new trip is running. Time stamps use the tablet's clock zone. Missing readings appear as dashes. If disconnected, verify the plugin is enabled and sign in to Signal K on the same origin.

**Charts → Over time** plots engine load, fuel flow and RPM on the same elapsed-time axis. Tap to inspect all three values. Samples are collected every 10 seconds and at trip end. See Recovery for disk save intervals. After 3,600 points the interval doubles, retaining alternate points. Gaps indicate missing data. No time series can be reconstructed for trips saved before this feature.

**Charts → Distribution** shows per-engine time distributions for load (%), fuel flow (L/h) and engine speed (RPM). Choose percentage or elapsed time and switch between current and last trip. Time counts only while the engine is running and the relevant reading is fresh. Each chart uses its own measured time as denominator. Boundaries belong to the higher band, with 100% included in the final load band. Saved trips from older versions have no historical samples.

Append `?demo` for sample data with one engine or `?demo&twin` for two. The demo selector only changes the preview. Opening public/index.html from disk also runs the isolated demo. Demo mode cannot control a trip.

## Readable values and twin engines

In Data Browser, filter on `tripComputerTest.display` (or `tripComputer.display` in production). Numeric fields include their units in their names. Original machine-readable SI paths are unchanged.

| Display fields | Units |
| --- | --- |
| currentSpeedKnots, averageSpeedKnots, maximumSpeedKnots | knots |
| distanceNM, fallbackDistanceNM | nautical miles |
| currentLitresPerHour, averageLitresPerHour | L/h |
| currentLitresPerNM, averageLitresPerNM, fuelUsedLitres | L/nm, L/nm, L |
| currentRPM, averageRPM, currentLoadPercent, averageLoadPercent, fuelCoveragePercent | RPM or percent |
| tripTime, runningTime | HH:MM:SS, hours can exceed 24 |
| startTime, endTime | ISO 8601 UTC |

One engine is the default. Use the alphanumeric identifier already present under `propulsion`, e.g. `port` or `main`. A single engine appears as Engine regardless of ID. The plugin-specific `navigation.tripComputer` paths are extensions, not standard Signal K paths. For two, set **Number of engines** to **2** in Plugin Config and set distinct engine IDs matching the keys under `propulsion`, usually `port` and `starboard`. Change engines between trips. The dashboard shows the second row once RPM data has confirmed the second engine. Temporary sensor loss leaves the row visible with missing values. Twin configurations use a separate state file per ordered ID pair. Existing single-engine saves are retained.

- For Loggbok, read `navigation.tripComputer.engines.port` and `navigation.tripComputer.engines.starboard` (substitute configured IDs). Each publishes numeric currentRevolutions, averageRevolutions, currentLoad, averageLoad, runningTime, fuelUsed, fuelCoverage, currentFuelRate and averageFuelRate in the original units below, plus its own display subtree. Trip runningTime is not the lifetime engine counter. No propulsion paths are overwritten.
- Top-level RPM and load describe the primary engine. Either engine can trigger departure. Running time counts seconds with at least one engine running, once. The short stop delay requires both engines to report stopped.
- Top-level fuelUsed sums measured volumes. Do not add it to individual readings. Current total flow and economy are null if either flow is missing. Average flow and coverage use the time when both sensors were fresh. Total litres and trip economy may be understated when coverage is below 100%. A stopped engine should report zero flow and zero RPM.

## Inputs and trip rules

Supply regular updates on the vessel's own context. Use `navigation.position` and `navigation.speedOverGround` (m/s). For the selected engine supply `propulsion.port.revolutions` (revolutions/s), `propulsion.port.fuel.rate` (m³/s) and `propulsion.port.engineLoad` (0–1, legacy `load` accepted if the standard reading is absent or stale). Select the preferred source in Signal K. Default sensor timeout is 10 seconds.

- **Departure** — At least 1.5 knots for 30 seconds, or 100 m displacement with engine speed at or above 300 RPM. Includes up to three minutes of engine pre-roll. Continuous slow departures can extend further back.
- **Stop** — At or below 0.5 knots within a 50 m radius, the trip stays active for 15 minutes with confirmed engine stop, or 30 minutes with running engine or unknown RPM. This time counts towards trip duration. Automatic closure requires fresh position and speed.
- **Distance** — GPS segments of at least 5 m, filtered at low speed when speed is known. If position expires, available speed is integrated from the last position. GPS noise, tight turns and missing signals can affect distance.
- **Recovery** — The current and last completed trips are saved locally on state changes and approximately every ten seconds for the first ten minutes, then once per minute. A clean shutdown also saves state. A sudden power loss can lose the most recent minute. On restart, elapsed time includes downtime. Engine hours and fuel are not estimated for the outage. The stop timer restarts and unconfirmed pre-roll is discarded.

## Loggbok integration contract

Subscribe to `navigation.tripComputer.active` on the vessel's own context. Boolean true opens or continues one trip. False closes an open trip. Ignore duplicate transitions. The plugin publishes on changes and approximately every ten seconds for the first ten minutes, then once per minute. A clean shutdown also saves state. A sudden power loss can lose the most recent minute. At startup it omits unknown status and immediately resumes a saved active trip.

Treat data older than 30 seconds as unknown. A receiver can fall back to speed detection while keeping the same trip ID. To align departure times, buffer earlier track points and use `startTime` (Unix milliseconds), which can precede the first true message. `endTime` is Unix milliseconds or null. The receiver must implement this contract. Only Loggbok uploads tracks and manages history. This plugin does not contact Loggbok directly.

## Output fields

| Fields | Meaning |
| --- | --- |
| state | idle, ready, active, paused, held or finished. Paused and held remain active. |
| tripTime, runningTime | Elapsed and engine-running seconds |
| distance, fallbackDistance | Total metres and the portion derived from speed |
| currentSpeed, averageSpeed, maximumSpeed | m/s. Average includes stops. |
| fuelUsed, fuelCoverage | m³ and fraction of elapsed time with valid fuel data |
| currentFuelRate, averageFuelRate | m³/s. Average uses measured time. |
| currentFuelPerDistance, averageFuelPerDistance | m³/m. Multiply by 1,852,000 for L/nm. Missing readings can understate consumption. |
| currentRevolutions, averageRevolutions, averageLoad | Revolutions/s and load fraction. Averages are time-weighted while running. |

## Manual control

Use an access-controlled server. GET `/plugins/signalk-trip-computer/status` returns the latest values. POST an empty JSON object with Content-Type application/json to `/plugins/signalk-trip-computer/control/start`. Replace start with stop, hold or resume. Hold prevents automatic closure. After manual stop, speed must drop before automatic restart.

## Performance and storage

Open **Status → Performance and storage** and press **Refresh** to update the snapshot. The server reads map cache sizes on demand, at most once per minute. Memory reflects the full Signal K process. Trip saves count successful state file replacements and their JSON bytes. Dashboard requests include all clients since plugin start. Processing time covers building and sending the response to the HTTP layer, excluding network transit. Byte counts use the response Content-Length when available and exclude other routes, headers and WebSocket traffic.

Map clients retain the active track and request only newer points. A new trip, plugin restart or track thinning triggers a complete refresh. Map geometry stays in the browser between GPS fixes. The information card for a selected vessel estimates range change from both velocities. A matching configured buddy can be opened in Buddy Radar.

## Development

Run `node --test` on Node.js 18 or newer. No runtime dependencies. Licensed under [MIT](./LICENSE).

## Shared vessel profile

Except for hull type, dashboard settings are local by default. On servers supporting admin plugin routes and saved plugin configuration, select the sharing checkbox to save the chosen logo and engine models plus optional boat name and model to the server. Shared fields are readable by Signal K clients. Plugin Config can also set hull type, engine count and shared fields. Demo settings stay local.

GET `/plugins/signalk-trip-computer/profile` returns the current profile, including in parallel mode. Only in manual mode do the same fields appear under `navigation.tripComputer.profile` or `navigation.tripComputerTest.profile` with trip updates. Version 1 includes boatName, boatModel, hull, logo, engineCount and engine1/engine2 with id and model. Use engineCount to ignore unused slots. Missing values are null.

## Dock mode

Open **Dock** beside Overview for speed over ground (kn), rudder angle (negative to port), net battery current (A), starter voltage (V) and depth below the transducer (m). Voltage and depth charts show the last 90 seconds and the lowest observed reading. History is held in memory even when no trip is running and resets on plugin restart. Dock uses Signal K directly and requires neither Triplogger nor Loggbok.

Check the battery IDs in Plugin Config. Current uses the SOC bank unless you set a separate Dock DC battery ID. Positive means charging. Reverse the sign if your monitor reports the opposite. Verify that the default starter ID `fomleMonitor-second` actually measures your starter battery. Depth is measured from the transducer, without a keel correction.

The web app reads `GET /plugins/signalk-trip-computer/dock`. Speed and rudder readings expire after 3 seconds, other readings after 5 seconds. Missing readings appear as dashes and gaps in the charts. Use `?demo` for three simulated docking situations.

### Dock steering

The speed dial uses 0–5 kn at low speed, expanding in 10 kn steps above 5 kn. A single horizontal bar beneath it shows the common steering angle for both rudder and twin IPS installations. Set **Dock · steering** in Plugin Config or override the label on this display in Boat and engines. Auto recognises the NordWest 375 and twin IPS model names.

**Dock · common rudder / IPS angle path** defaults to `steering.rudderAngle`. If needed enter the measured common angle path relative to vessels.self, in radians with positive readings to starboard. Verify centre and direction against the instruments. The old separate IPS paths and boat illustration preference are ignored. No individual drive angles are inferred.

### Diesel tanks (0.6.7)

In Signal K plugin configuration under Fuel, select Auto, 1 or 2. Auto follows the active Loggbok profile's optional fuelTanks list, falling back to Settings → Fuel on each display. Selecting 1 or 2 forces manual metadata. Tank 1 is single or port, tank 2 is starboard. Set local level paths (0–1), optional names and capacities in litres (0 means unknown). Defaults are tanks.fuel.bb.currentLevel and tanks.fuel.stb.currentLevel. Remaining litres are estimates from level × capacity. Missing or stale readings show a dash.

### Kart / Map (experimental)

On displays up to 560 CSS pixels wide, Map shows one SOG dial without a graph. Tap a vessel to see its details. For a linked boat, open Buddy Radar and use the return button to keep your map view within the same loaded area. Tap the optional speed sign to inspect the source and coverage. Status shows download and retry information. A failed or expired lookup without valid data shows a dash.

Version 0.7.2 adds day colours, zoom to the available tile bounds, vessel artwork and one or two tank levels in the fuel dial. Numeric soundings above 20 m are hidden. The optional ten-minute vector assumes constant speed and course over ground. AIS and P2P overlays use reported positions from recognised Signal K sources and merge matching MMSIs. Targets can be missing or delayed. Do not use these overlays for collision avoidance.

The Track button toggles visibility on this device. Trip Computer records GPS points locally in the active trip state even when the track is hidden. It keeps up to 4096 points, thinning older segments, and clears the track at trip end. Showing the track requests those points through the dashboard API.

Opening Map with a fresh GPS fix requests approximate areas around the boat from Kartverket. Signal K stores processed land in `buddy-coast-v1` and six separate layers in `chart-v1` under the plugin data directory. The map requests nearby cells as you approach a boundary while this tab is open. Downloaded layers survive restarts and work without internet. The tablet still needs the local Signal K connection and live GPS. Unvisited areas may be missing offshore. Enable the Map tab and Buddy background per browser in Settings → Map and traffic. Both are off by default. Disabling stops new requests from this display, without deleting stored data. Other clients may still request maps. Remote services see the requested area and public IP. Local cache filenames may reveal areas visited. The pending request may finish after leaving Map.

The server refreshes visited cells after 30 days and retains stale layers offline, with the oldest download date and a warning. After writes it trims map files (including speed zones) to 512 MiB, oldest first. The plugin starts at most one new map request per second and backs off on HTTP 429/503/504. This is an application limit, not an official quota. Speed limits use a separate 24-hour cache.

Derived from [Kartverket, Sjøkart – Dybdedata](https://wfs.geonorge.no/skwms1/wfs.dybdedata?service=WFS&request=GetCapabilities), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Coordinates are projected locally, clipped and styled. Chart depths are not live soundings. This experimental display is not for navigation.


Optional speed data © Kystverket, [For fritidsfartøy – alle fartsgrenser på sjøen (layer_754)](https://kartkatalog.geonorge.no/api/getdata/c228a752-f1ca-4ab3-8cae-867a4a5cb434), [NLOD 2.0](https://data.norge.no/nlod/no/2.0). Filtered by date and location. This experimental feature is off by default. A dash means unknown. Positive shore buffers remain unresolved outside the supported Arendal rules. In Arendal the app uses the mapped polygons for the [municipal regulations](https://lovdata.no/dokument/LF/forskrift/2022-01-27-146) and [state regulations, § 9-1](https://lovdata.no/dokument/SF/forskrift/2021-12-16-3622), including 1 May through 31 August in Oslo time. It cross-checks the summer 100 m rule against cached land. Small exposed rocks may be absent. The shoreline alone never sets the limit. Amber indicates uncertainty near a boundary (15 m allowance) or conflicting data. A higher limit is withheld when a lower one may apply.

The optional Map advisory follows the GPS position even when panning. It previews a lower mapped limit up to 500 m ahead along a straight COG with fresh GPS, COG and SOG above 0.5 kn. Distances are approximate, rounded to 10 m. The preview stops at mapped land, unknown zones and the coverage edge. These are experimental indications, not clearance to travel at the displayed speed. No direct comparison with the Båtfart app has been completed. Check the applicable regulations and local signs.


### Optional land background in 0.7.4

Enable **Land** on the map or under **Settings → Map and traffic**. The choice is stored on each device and defaults to off. When zooming or panning beyond the central 4 km square, the map requests a 12 × 12 km N50 water layer for the coastline even with Land disabled. With Land enabled, Signal K downloads N50 land cover, roads, buildings, place names, water and hillshade from [Kartverket WMS](https://wms.geonorge.no/skwms1/wms.topo?SERVICE=WMS&REQUEST=GetCapabilities). © Kartverket. Colours and opacity are adapted for day and night. The service sees the requested area and server IP.

The server stores four PNGs and one JSON file per area in the plugin's land-v1 directory. It prepares the closest neighbouring area near a grid boundary, refreshes after 30 days and shares the 512 MiB limit with other maps. An in-flight download may finish after switching off. Turning Land off retains saved areas and leaves the basic coastline enabled. A network outage can leave gaps outside previously visited areas.

The overview switches to topography above 4.1 km when available. Depths are hidden in this view. At closer scales, marine detail is confined to the central 4 km square. With Land enabled, Kartverket SSR names within 5 km of the cache centre are drawn as upright text. Small features appear below 1.8 km. Names may be omitted to prevent overlap. This experimental view is for orientation only.

### Map and Buddy Radar in 0.7.5

Tap the upper-right menu to expand it for 5.5 seconds. A dashed violet line points to a fresh Signal K nextPoint.position (course, courseGreatCircle or courseRhumbline, up to 120 seconds old). The line represents direction to the destination, not a checked route. The map shows generic markers for fresh Signal K atons navigation positions (up to 10 minutes old). No complete buoy inventory or official light sectors are included. The Arendal demo uses fictional marks, sectors and waypoint.

With two gauges and a Buddy contact, tap the Overview fuel gauge to cycle through hourly consumption, consumption per distance and mini radar. The outer scale in radar mode shows hourly consumption. The radar uses the Buddy orientation and highlights the selected contact. Positions can be delayed or estimated.
