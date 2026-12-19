![Trip Computer](./icon.png)

# Signal K Trip Computer

**0.5.0** — A local, single- or twin-engine trip computer for Signal K Server. It detects departures and arrivals, measures distance from GPS and calculates engine and fuel statistics. It runs without Node-RED, Auto-state, Triplogger or an internet connection.

## First run

1. Install **signalk-trip-computer** from the Signal K App Store and restart the server. For a local build, run `npm pack` in this repository and `npm install /absolute/path/to/signalk-trip-computer-0.5.0.tgz` in the server configuration directory as the server user.
2. Enable the plugin in **Server → Plugin Config**. Set the engine ID to the key under `propulsion` (default `port`). Keep **Parallel test mode** enabled.
3. Open **Data Browser → navigation → tripComputerTest**. Check the values against your instruments during a trial trip. Open **Webapps → Signal K Trip Computer** or visit `/signalk-trip-computer/` on your server. Existing dashboards such as KIP can still read Signal K paths.
4. Between trips, disable any other writer to `navigation.tripComputer`, then turn off parallel mode. Test and production use separate state files.

This beta has not been sea-trialled. Check measurements against independent instruments. Fuel totals are estimates and may be incomplete when sensors drop out.

## Optional Loggbok profile (beta)

**Boat profile source** in Plugin Config defaults to **Manual**. This mode works independently and never queries Loggbok. Select **Loggbok** to use the proposed version 1 profile. Current signalk-loggbok 0.5.1 does not supply it. See [integration proposal](Loggbok-som-master.md).

Trip Computer checks every minute. It prefers the optional in-process provider, then uses local HTTP on the Signal K port without credentials. A protected route may return 401 or 403. Keep access controls enabled. The settings dialog shows source, sync time when supplied, and conflicts. Trip Computer does not write to Loggbok. Manual settings remain intact and serve as fallback until a valid profile arrives. After an outage the current profile stays in memory. Loggbok is responsible for offline caching across restarts. An active trip retains its snapshot across restarts.

Set engine count and propulsion IDs locally, first port then starboard for custom twin IDs. An explicitly named starboard first or port second reverses this order. Match the engine count before importing. Optionally pin the expected Loggbok boat ID. On a boat or engine mismatch check the connection and mapping before restarting the plugin between trips. Changes wait until no trip or pre-roll is in progress. Local gauge preferences remain independent.

## Boat settings

In Plugin Config, select the hull, logo, engine count and gauge scale independently. Existing installations default to Planing, Trip Computer and Dynamic. Change hull and band settings between trips. Display settings apply on the next dashboard refresh after configuration is loaded.

- **Planing** keeps the configurable planing estimate. Zero disables both planing rows.
- **Semi-displacement** and **Displacement** replace planing with speed bands. Enter increasing limits in knots, e.g. `3,6,9,15,23`. A boundary belongs to the higher band. Time and distance integrate valid speed over ground, including drift. They can differ from the GPS track total. Fuel requires simultaneous fresh speed and fuel readings from all configured engines. An asterisk indicates partial coverage.
- **Dashboard logo** selects Trip Computer, Scand, Nord West or None. The app launcher icon stays unchanged.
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

**Keep trip open** disables automatic stopping until you resume it. Manual start and end require confirmation. **Last trip** shows the previous completed trip with averages, including while a new trip is running. Time stamps use the tablet's clock zone. Missing readings appear as dashes. If disconnected, verify the plugin is enabled and sign in to Signal K on the same origin.

**Charts → Over time** plots engine load, fuel flow and RPM on the same elapsed-time axis. Tap to inspect all three values. Samples are saved locally every 10 seconds and at trip end. After 3,600 points the interval doubles, retaining alternate points. Gaps indicate missing data. No time series can be reconstructed for trips saved before this feature.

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
- **Recovery** — The current and last completed trips are saved locally on state changes and approximately every ten seconds. On restart, elapsed time includes downtime. Engine hours and fuel are not estimated for the outage. The stop timer restarts and unconfirmed pre-roll is discarded.

## Loggbok integration contract

Subscribe to `navigation.tripComputer.active` on the vessel's own context. Boolean true opens or continues one trip. False closes an open trip. Ignore duplicate transitions. The plugin publishes on changes and approximately every ten seconds. At startup it omits unknown status and immediately resumes a saved active trip.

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

## Development

Run `node --test` on Node.js 18 or newer. No runtime dependencies. Licensed under [MIT](./LICENSE).

## Shared vessel profile

Except for hull type, dashboard settings are local by default. On servers supporting admin plugin routes and saved plugin configuration, select the sharing checkbox to save the chosen logo and engine models plus optional boat name and model to the server. Shared fields are readable by Signal K clients. Plugin Config can also set hull type, engine count and shared fields. Demo settings stay local.

GET `/plugins/signalk-trip-computer/profile` returns the current profile, including in parallel mode. The same fields appear under `navigation.tripComputer.profile` or `navigation.tripComputerTest.profile` with trip updates. Version 1 includes boatName, boatModel, hull, logo, engineCount and engine1/engine2 with id and model. Use engineCount to ignore unused slots. Missing values are null. Loggbok must implement the receiving side.

## Dock mode

Open **Dock** beside Overview for speed over ground (kn), rudder angle (negative to port), net battery current (A), starter voltage (V) and depth below the transducer (m). Voltage and depth charts show the last 90 seconds and the lowest observed reading. History is held in memory even when no trip is running and resets on plugin restart. Dock uses Signal K directly and requires neither Triplogger nor Loggbok.

Check the battery IDs in Plugin Config. Current uses the SOC bank unless you set a separate Dock DC battery ID. Positive means charging. Reverse the sign if your monitor reports the opposite. Verify that the default starter ID `fomleMonitor-second` actually measures your starter battery. Depth is measured from the transducer, without a keel correction.

The web app reads `GET /plugins/signalk-trip-computer/dock`. Speed and rudder readings expire after 3 seconds, other readings after 5 seconds. Missing readings appear as dashes and gaps in the charts. Use `?demo` for three simulated docking situations.

### Dock boat and steering settings

Set **Dock · boat illustration** and **Dock · steering** in Signal K Plugin Config for all displays. Each web app can override these two settings locally under Boat and engines. Select **Use Signal K** to remove the local overrides. These display settings never change the engine count, trip calculations or the Loggbok profile.

* **Auto** recognises Scand 29 Baltic and Nord West 375 Coupé from the active boat model (manual or Loggbok). With a blank model, the Scand or Nord West dashboard logo selects the corresponding illustration. Other models get a generic boat.
* Automatic steering uses **Twin IPS** for the Nord West illustration and **Rudder** otherwise. Override it if the installation differs. Two engines alone do not identify IPS.
* Rudder reads `steering.rudderAngle`. For **Twin IPS**, set **port IPS angle path** and **starboard IPS angle path** to two distinct measured angle paths relative to vessels.self in the Signal K Data Browser. Both must supply radians with positive angles towards starboard. Check side, centre and sign against the actual drives before use. No specific gateway paths are assumed. The arrows indicate orientation only. They do not show thrust, gear or predicted motion.
* Missing or stale angles display a dash and hide the corresponding pointer after three seconds. An unconfigured drive never inherits the rudder or the other drive's reading.
* Tap the instrument to enlarge the boat. The speed dial uses 0–5 kn at low speed, expanding in 10 kn steps above 5 kn. The demo includes three simulated manoeuvres.
