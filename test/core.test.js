import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsvWorkouts, createAppleHealthParser, normalizeType } from '../public/parsers.js';
import { computeStats } from '../public/stats.js';
import { demoWorkouts } from '../public/demo.js';
import { normalizeWorkouts } from '../public/parsers.js';

test('normalizes activity types', () => {
  assert.equal(normalizeType('HKWorkoutActivityTypeTraditionalStrengthTraining'), 'Strength');
  assert.equal(normalizeType('Run'), 'Running');
  assert.equal(normalizeType('TableTennis'), 'Table Tennis');
});

test('parses Strava activities.csv (duplicate columns, quoted dates)', () => {
  const csv = [
    'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Elapsed Time,Moving Time,Distance,Elevation Gain,Calories',
    '1,"Jan 2, 2025, 7:00:00 AM",Morning Run,Run,,1900,5.21,170,40,false,1900,1800,5210.0,42,410',
    '2,"Mar 9, 2025, 3:15:00 PM","Ride, with friends",Ride,,7200,50.5,160,80,false,7200,6900,50500.0,600,1200',
  ].join('\n');
  const ws = parseCsvWorkouts(csv);
  assert.equal(ws.length, 2);
  assert.equal(ws[0].type, 'Running');
  assert.equal(ws[0].durationSec, 1800);
  assert.equal(ws[0].distanceM, 5210);
  assert.equal(ws[1].calories, 1200);
  assert.equal(ws[0].start.toISOString(), '2025-01-02T07:00:00.000Z');
});

test('parses generic CSV', () => {
  const ws = parseCsvWorkouts('date,type,duration_min,distance_km,calories\n2025-05-01T18:00:00,Yoga,60,,200\n2025-05-02T07:00:00,run,30,5,300\n');
  assert.equal(ws.length, 2);
  assert.equal(ws[0].durationSec, 3600);
  assert.equal(ws[1].type, 'Running');
  assert.equal(ws[1].distanceM, 5000);
});

test('streams Apple Health XML split across arbitrary chunks', () => {
  const xml = `<?xml version="1.0"?><!DOCTYPE HealthData [<!ATTLIST Workout duration CDATA #IMPLIED>]><HealthData>
 <Record type="HKQuantityTypeIdentifierStepCount" value="10"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30.5" durationUnit="min" totalDistance="3.1" totalDistanceUnit="mi" totalEnergyBurned="320" totalEnergyBurnedUnit="kcal" startDate="2025-04-01 06:30:00 -0500" endDate="2025-04-01 07:00:30 -0500">
  <MetadataEntry key="HKElevationAscended" value="4200 cm"/>
  <WorkoutEvent type="HKWorkoutEventTypeSegment"/>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="45" durationUnit="min" startDate="2025-04-02 18:00:00 -0500" endDate="2025-04-02 18:45:00 -0500">
  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceCycling" startDate="x" endDate="y" sum="20" unit="km"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="x" endDate="y" sum="500" unit="kcal"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="x" endDate="y" average="141.2" unit="count/min"/>
 </Workout>
</HealthData>`;
  for (const size of [7, 50, 1000, xml.length]) {
    const p = createAppleHealthParser();
    for (let i = 0; i < xml.length; i += size) p.push(xml.slice(i, i + size));
    const ws = p.end();
    assert.equal(ws.length, 2, `chunk size ${size}`);
    assert.equal(ws[0].type, 'Running');
    assert.equal(ws[0].durationSec, 1830);
    assert.ok(Math.abs(ws[0].distanceM - 4988.97) < 1);
    assert.equal(ws[0].elevationM, 42);
    assert.equal(ws[0].start.toISOString(), '2025-04-01T11:30:00.000Z');
    assert.equal(ws[1].distanceM, 20000);
    assert.equal(ws[1].calories, 500);
    assert.equal(ws[1].avgHr, 141);
  }
});

test('computes streaks and totals', () => {
  const mk = (iso, type = 'Run') => ({ type, start: new Date(iso), durationSec: 1800, distanceM: 5000, calories: 300 });
  const ws = normalizeWorkouts([
    mk('2025-03-01T07:00'), mk('2025-03-02T07:00'), mk('2025-03-03T07:00'), mk('2025-03-03T18:00', 'Yoga'),
    mk('2025-03-10T07:00'), mk('2024-12-31T07:00'),
  ]);
  const s = computeStats(ws, 2025);
  assert.equal(s.count, 5);
  assert.equal(s.activeDays, 4);
  assert.equal(s.dayStreak.length, 3);
  assert.equal(s.topType.type, 'Running');
  assert.equal(s.topMonth.name, 'March');
  assert.equal(s.weekStreak, 3); // Mar 1-2 (wk of Feb 24), Mar 3 (wk of Mar 3), Mar 10
});

test('demo data produces a full Wrapped', () => {
  const ws = normalizeWorkouts(demoWorkouts());
  const s = computeStats(ws, new Date().getFullYear());
  assert.ok(s.count > 100);
  assert.ok(s.personality.title);
});
