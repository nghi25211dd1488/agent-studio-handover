import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RENDER_HISTORY_POINTS,
  appendRenderSpeedSample,
  computeProfileComparisonData,
  computeProfileSpeedup,
  createInitialRenderHistory,
  summarizeRenderSpeed,
} from './renderSpeedTelemetry';

test('computeProfileSpeedup matches backend orchestrator formulas for 1..3 lanes', () => {
  assert.deepEqual(computeProfileSpeedup('standard', 1), {
    speedupFactor: 1,
    minutesPerEp: 18.5,
  });
  assert.deepEqual(computeProfileSpeedup('standard', 3), {
    speedupFactor: 3,
    minutesPerEp: 6.2,
  });

  const turbo1 = computeProfileSpeedup('turbo_parallel', 1);
  const turbo2 = computeProfileSpeedup('turbo_parallel', 2);
  const turbo3 = computeProfileSpeedup('turbo_parallel', 3);
  assert.equal(turbo1.speedupFactor, 1.65);
  assert.equal(turbo2.speedupFactor, 2.65);
  assert.equal(turbo3.speedupFactor, 3.45);
  assert.equal(turbo3.minutesPerEp, 5.4);

  const prec3 = computeProfileSpeedup('precision_max', 3);
  assert.equal(prec3.speedupFactor, 3.1);
  assert.equal(prec3.minutesPerEp, 6);
});

test('computeProfileComparisonData returns all 3 profiles with active flag and throughput', () => {
  const rows = computeProfileComparisonData(3, 'turbo_parallel');
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => r.profile),
    ['standard', 'precision_max', 'turbo_parallel']
  );

  const turbo = rows.find((r) => r.profile === 'turbo_parallel')!;
  const standard = rows.find((r) => r.profile === 'standard')!;
  assert.equal(turbo.isActive, true);
  assert.equal(standard.isActive, false);
  assert.ok(turbo.speedupFactor > standard.speedupFactor);
  assert.ok(turbo.minutesPerEp < standard.minutesPerEp);
  assert.ok(turbo.episodesPerHour > standard.episodesPerHour);
  assert.ok(turbo.minutesSavedPer100Pack > 1000);
});

test('createInitialRenderHistory seeds bounded chronological points anchored to live profile', () => {
  const fixedNow = Date.parse('2026-11-28T10:00:00.000Z');
  const history = createInitialRenderHistory({
    profile: 'turbo_parallel',
    activeProductionLanes: 3,
    backendMetrics: null,
    nowMs: fixedNow,
    sampleCount: 10,
  });

  assert.equal(history.length, 10);
  const last = history[history.length - 1]!;
  assert.equal(last.activeSpeedup, 3.45);
  assert.equal(last.turboSpeedup, 3.45);
  assert.equal(last.standardSpeedup, 3);
  assert.equal(last.precisionSpeedup, 3.1);
  // Chronological ordering
  for (let i = 1; i < history.length; i += 1) {
    assert.ok(history[i]!.timestamp > history[i - 1]!.timestamp);
  }
});

test('appendRenderSpeedSample tracks mode switches and enforces rolling window cap', () => {
  let history = createInitialRenderHistory({
    profile: 'standard',
    activeProductionLanes: 2,
    backendMetrics: null,
    nowMs: Date.parse('2026-11-28T10:00:00.000Z'),
    sampleCount: MAX_RENDER_HISTORY_POINTS,
  });

  assert.equal(history.length, MAX_RENDER_HISTORY_POINTS);

  history = appendRenderSpeedSample(history, {
    profile: 'turbo_parallel',
    activeProductionLanes: 2,
    backendMetrics: null,
    tickIndex: 1,
    exactModeSwitch: true,
    nowMs: Date.parse('2026-11-28T10:00:03.000Z'),
  });

  assert.equal(history.length, MAX_RENDER_HISTORY_POINTS);
  const latest = history[history.length - 1]!;
  assert.equal(latest.profile, 'turbo_parallel');
  assert.equal(latest.activeSpeedup, 2.65);
  assert.equal(latest.activeMinutesPerEp, 7);
});

test('summarizeRenderSpeed computes positive time savings and gain vs standard', () => {
  const summary = summarizeRenderSpeed({
    activeProfile: 'turbo_parallel',
    activeProductionLanes: 3,
    backendMetrics: null,
  });

  assert.equal(summary.activeSpeedup, 3.45);
  assert.equal(summary.activeMinutesPerEp, 5.4);
  assert.equal(summary.speedGainVsStandardPercent, 15);
  assert.ok(summary.hoursSavedPer100Pack > 20);
  assert.ok(summary.episodesPerHour > 10);
});
