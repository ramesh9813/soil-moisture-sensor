# Smart Moisture Alert Frontend

This project is a React + Vite frontend for an ESP32-based soil moisture monitoring system. It reads sensor data from Firebase Realtime Database and shows it in a dashboard with a live chart, latest sensor status, watering statistics, and duration summaries.

The frontend is designed to work in two modes:

1. When the ESP32 is online and actively sending readings, the web app displays real Firebase data.
2. When the ESP32 is offline, the graph falls back to generated dummy data so the chart area still shows a plotted series instead of staying empty.

## Project Purpose

The goal of this frontend is to make it easy to monitor the moisture state of a plant or soil probe from a browser. The dashboard helps a user:

- see the latest moisture reading
- know whether the ESP32 appears online or offline
- view moisture trends over time
- estimate watering events from sensor behavior
- review dry-time and no-probe durations

## Tech Stack

- React 18
- Vite 5
- Firebase Web SDK
- Firebase Realtime Database

## Project Structure

```text
frontend/
├─ index.html
├─ package.json
├─ vite.config.js
├─ src/
│  ├─ main.jsx
│  ├─ App.jsx
│  ├─ index.css
│  ├─ Firebase.jsx
│  ├─ lib/
│  │  └─ firebase.js
│  └─ components/
│     ├─ SensorGraph.jsx
│     ├─ SensorView.jsx
│     ├─ WateringStats.jsx
│     └─ EventDurations.jsx
```

## Main Files Explained

### `src/main.jsx`

This is the application entry point. It mounts the React app into the `#root` element in `index.html`.

### `src/App.jsx`

This is the main page layout. It renders:

- the page header
- the online/offline indicator
- the theme toggle
- the graph card
- the latest sensor card
- the duration summary card
- the watering statistics card
- the footer

It also calculates whether the ESP32 is online by checking the timestamp of the latest reading in Firebase. If the newest reading is less than about `3500 ms` old, the app marks the device as online.

### `src/lib/firebase.js`

This file initializes Firebase and exports the Realtime Database instance used by the rest of the app.

### `src/components/SensorGraph.jsx`

This is the most important visual part of the dashboard. It:

- fetches moisture readings from Firebase
- plots them on an SVG line graph
- supports point counts of `20`, `50`, `100`, `200`, and `lifetime`
- colors lines and points based on reading status
- shows generated dummy data when the ESP32 is offline
- automatically switches back to Firebase data when the ESP32 becomes active again

### `src/components/SensorView.jsx`

This component shows the latest sensor reading in a small status card. It displays:

- moisture value
- status
- percentage converted from the raw moisture reading
- updated timestamp

It also caches the latest reading in `localStorage` so that the user can still see the last known value after refresh.

### `src/components/WateringStats.jsx`

This component estimates watering events from stored readings. It does not read an explicit watering event from Firebase. Instead, it infers watering from the sensor data using simple rules.

It shows:

- watering events today
- watering events this week
- watering events this month

### `src/components/EventDurations.jsx`

This component calculates:

- longest dry duration
- longest no-probe duration
- last detected watering time

These values are computed from status changes and moisture history.

### `src/index.css`

This file contains all dashboard styling including:

- layout
- theme colors
- cards
- graph grid appearance
- header and footer styles
- responsive behavior

### `src/Firebase.jsx`

This file appears to be an older Firebase setup example and is not used by the main app flow.

## Firebase Data Model Expected By The Frontend

The frontend expects data under this database path:

```text
devices/esp32-01/readings
```

Each reading should look like this:

```json
{
  "moisture": 2450,
  "status": "moist",
  "ts": 1760000000000
}
```

### Field Meaning

- `moisture`: raw analog-style moisture value
- `status`: a string status such as `dry`, `moist`, or `no_probe`
- `ts`: timestamp in milliseconds

The app assumes that:

- `ts` is a numeric timestamp
- higher moisture values mean drier soil
- lower moisture values mean wetter soil

## Dashboard Behavior

## 1. Online And Offline Detection

The app checks the newest reading timestamp and compares it with the Firebase server time offset.

Current logic:

- if the newest reading is newer than about `3.5 seconds`, the ESP32 is treated as online
- otherwise it is treated as offline

This behavior is used in:

- the top header status dot in `App.jsx`
- the graph data switching logic in `SensorGraph.jsx`

## 2. Graph Behavior

The graph is rendered with SVG and uses timestamps for the x-axis and moisture values for the y-axis.

### When ESP32 Is Online

The graph shows real Firebase readings from:

```text
devices/esp32-01/readings
```

The user can select how many points to show:

- `20`
- `50`
- `100`
- `200`
- `lifetime`

For non-lifetime modes, the graph queries the last N points from Firebase.

For lifetime mode, it loads all readings ordered by timestamp.

### When ESP32 Is Offline

The graph does not stay empty. Instead, it generates and plots dummy data.

Dummy data behavior:

- total dummy points generated: `300`
- moisture range: `0` to `4092`
- timestamps are spaced by about `1 minute`
- statuses are assigned from the generated moisture values

If the user selects:

- `20`, only the last 20 dummy points are shown
- `50`, only the last 50 dummy points are shown
- `100`, only the last 100 dummy points are shown
- `200`, only the last 200 dummy points are shown
- `lifetime`, all 300 dummy points are shown

### Automatic Switch Back To Real Data

As soon as the ESP32 starts sending fresh readings again, the graph stops using dummy data and immediately switches back to Firebase readings.

This means:

- offline state -> dummy graph
- online state -> real graph

No manual refresh is required.

## 3. Latest Sensor Card

The latest sensor card listens to the most recent reading from Firebase and displays:

- current moisture value
- status text
- percent conversion based on a `0-4095` scale
- last updated time

The card background color changes by status:

- `dry` -> red
- `no_probe` -> yellow
- other values such as `moist` -> green

## 4. Watering Statistics Logic

The app estimates watering events instead of reading them directly from Firebase.

It currently treats a watering event as detected when either:

- moisture drops sharply by at least `500`
- status changes from `dry` or `no_probe` to `moist`

To avoid double counting, the app enforces a gap of:

```text
2 minutes
```

between detected watering events.

The app then counts how many detected events occurred:

- today
- this week
- this month

## 5. Duration Summary Logic

The duration card calculates how long the system stayed in specific states.

It reports:

- the largest continuous `dry` duration
- the longest continuous `no_probe` duration
- the last inferred watering timestamp

These are based on the sequence of stored readings.

## Moisture Value Interpretation

The app assumes a raw reading scale close to `0-4095`.

General interpretation used in the frontend:

- larger values -> drier soil
- smaller values -> wetter soil

Some places in the app also use thresholds:

- `>= 3000` often behaves like dry
- `<= 700` is treated as no-probe in dummy graph generation

The graph itself dynamically scales its y-axis based on the current displayed dataset.

## Theme Support

The app supports:

- light theme
- dark theme

Theme behavior:

- user can toggle the theme from the header
- selected theme is saved in `localStorage`
- on first load, the app respects the browser's preferred color scheme if available

## Local Storage Usage

The frontend currently stores two pieces of data in `localStorage`:

- `theme`
- `latestReading`

### `theme`

Stores the last selected theme:

- `light`
- `dark`

### `latestReading`

Stores the last valid sensor reading shown in the latest sensor card. This helps preserve the last known value across reloads.

## How To Run The Project

### Install Dependencies

```bash
npm install
```

### Start Development Server

```bash
npm run dev
```

### Build For Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Scripts

The following scripts are defined in `package.json`:

- `npm run dev` -> starts Vite development server
- `npm run build` -> creates production build
- `npm run preview` -> previews production build

## Dependencies

### Runtime Dependencies

- `react`
- `react-dom`
- `firebase`

### Development Dependencies

- `vite`
- `@vitejs/plugin-react-swc`

## Important Notes

### 1. Firebase Configuration Is In The Frontend

Firebase config is stored in `src/lib/firebase.js`. This is normal for many Firebase web apps, but security must be enforced through Firebase rules, not by hiding frontend config.

### 2. The App Uses Direct Firebase Reads

There is no custom backend layer in this frontend. The browser connects directly to Firebase Realtime Database.

### 3. Watering Stats Are Heuristic

The watering statistics are inferred from sensor behavior, not confirmed by a dedicated watering-event record. If the ESP32 firmware changes its data pattern, the inference rules may need updating.

### 4. `src/Firebase.jsx` Appears Unused

This file is currently not part of the app's live flow. The actual Firebase connection used by the app comes from `src/lib/firebase.js`.

### 5. Footer Text

The current footer text in the app is:

```text
Ac {year}Test-project
```

This appears to be placeholder or accidental text in the existing UI.

## Recommended Firebase Reading Example

If you want the frontend to work correctly, make sure the ESP32 writes records that follow the same field names and types.

Example reading entry:

```json
{
  "moisture": 3120,
  "status": "dry",
  "ts": 1760000012345
}
```

Example possible database layout:

```text
devices
└─ esp32-01
   └─ readings
      ├─ -Oabc123
      │  ├─ moisture: 3120
      │  ├─ status: "dry"
      │  └─ ts: 1760000012345
      ├─ -Oabc124
      │  ├─ moisture: 2510
      │  ├─ status: "moist"
      │  └─ ts: 1760000023456
      └─ ...
```

## Current Functional Summary

At the time of writing, the frontend behavior is:

- React single-page dashboard
- Firebase Realtime Database integration
- online/offline ESP32 detection
- live graph with selectable point count
- dummy fallback graph with 300 points when ESP32 is offline
- latest reading card with local cache
- inferred watering event counts
- duration summaries for dry and no-probe states
- theme persistence with localStorage

## If You Want To Extend This Project Later

Good future improvements could include:

- add explicit device selection instead of hardcoded `esp32-01`
- store actual watering events from firmware instead of inferring them
- show a visible label when the graph is using dummy data
- move repeated online-detection logic into a shared hook
- remove the unused `src/Firebase.jsx`
- add tests for event-detection logic
- add loading and error states for Firebase requests

## Conclusion

This frontend is a monitoring dashboard for soil moisture data stored in Firebase. Its current design is simple and direct: it reads sensor history, visualizes the trend, estimates watering-related insights, and now keeps the graph visible even when the ESP32 is offline by using generated dummy data until real readings resume.
# soil-moisture-sensor
"# soil-moisture-sensor" 
