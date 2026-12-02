# Fitness Wrapped

Spotify Wrapped, but for your workouts. Connect your workout history and get an animated, story-style recap of your year, plus a shareable image.

## Run it

```bash
npm start        # http://localhost:3000  (Node 18+, no dependencies)
npm test
```

Click **Try a demo** to see it without any data.

## Data sources

| Source | How |
|---|---|
| **Strava (live)** | OAuth "Connect Strava" button: see setup below |
| **Apple Health / Apple Watch** | Upload `export.xml` from *Health app → Export All Health Data* (streamed, so large files are fine) |
| **Strava (file)** | Upload `activities.csv` from your Strava account archive |
| **Garmin Connect** | Upload the CSV from *Activities → Export CSV* |
| **Anything else** | CSV with `date,type,duration_min,distance_km,calories` |

Uploaded files are parsed in the browser and never sent to the server.

### Strava setup
1. Create an app at https://www.strava.com/settings/api and set **Authorization Callback Domain** to `localhost`.
2. `cp .env.example .env` and fill in `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`.
3. `npm start` and the Connect button turns on.

## The story
Intro → workouts count → hours → distance and elevation → top activities → biggest month → weekly rhythm → longest streak → biggest effort → calories → fitness personality → summary card (share or download as a PNG).

## Structure
```
server.js          static server + Strava OAuth + activity fetch
public/parsers.js  Strava/Garmin/Apple Health/CSV → normalized workouts
public/stats.js    yearly stats, streaks, personality
public/app.js      import UI, story player, share-image renderer
public/demo.js     sample data generator
test/              node:test suite
```

## Ideas for next steps
- More live integrations: Fitbit, Garmin Health API, Google Health Connect, Oura, Whoop
- A native iOS app that reads HealthKit directly, so there's no export step
- Year-over-year comparisons ("you ran 40% more than 2025")
- Persist sessions and tokens in a database before deploying publicly
