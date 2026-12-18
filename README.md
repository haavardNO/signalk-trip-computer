![Trip Computer](./icon.png)

# Signal K Trip Computer

**0.1.0 · Beta** — A local, single-engine trip computer for Signal K Server. It detects departures and arrivals, measures distance from GPS and calculates engine and fuel statistics. It runs without Node-RED, Auto-state, Triplogger or an internet connection.

## First run

1. Install **signalk-trip-computer** from the Signal K App Store and restart the server. For a local build, run `npm pack` in this repository and `npm install /absolute/path/to/signalk-trip-computer-0.1.0.tgz` in the server configuration directory as the server user.
2. Enable the plugin in **Server → Plugin Config**. Set the engine ID to the key under `propulsion` (default `port`). Keep **Parallel test mode** enabled.
3. Open **Data Browser → navigation → tripComputerTest**. Check the values against your instruments during a trial trip. The plugin publishes data for existing dashboards such as KIP. It has no separate web app.
4. Between trips, disable any other writer to `navigation.tripComputer`, then turn off parallel mode. Test and production use separate state files.

This beta has not been sea-trialled. Check measurements against independent instruments. Fuel totals are estimates and may be incomplete when sensors drop out.

## Inputs and trip rules

Supply regular updates on the vessel's own context. Use `navigation.position` and `navigation.speedOverGround` (m/s). For the selected engine supply `propulsion.port.revolutions` (revolutions/s), `propulsion.port.fuel.rate` (m³/s) and `propulsion.port.load` (0–1). Select the preferred source in Signal K. Default sensor timeout is 10 seconds.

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
