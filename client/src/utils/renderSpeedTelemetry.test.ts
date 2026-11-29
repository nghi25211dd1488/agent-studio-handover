import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RENDER_HISTORY_POINTS,
  appendRenderSpeedSample,
  build24hRenderSpeedTrend,
  computeLinearTrendValues,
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
  assert.equal(last.baselineSpeedup, 1);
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
  assert.equal(latest.baselineSpeedup, 1);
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

test('computeLinearTrendValues fits exact OLS line and handles edge cases', () => {
  assert.deepEqual(computeLinearTrendValues([]), {
    fitted: [],
    slope: 0,
    intercept: 0,
  });

  assert.deepEqual(computeLinearTrendValues([2.4]), {
    fitted: [2.4],
    slope: 0,
    intercept: 2.4,
  });

  // Exact y = 1.0 + 0.5x
  const exact = computeLinearTrendValues([1.0, 1.5, 2.0, 2.5, 3.0]);
  assert.equal(exact.slope, 0.5);
  assert.equal(exact.intercept, 1);
  assert.deepEqual(exact.fitted, [1, 1.5, 2, 2.5, 3]);
});

test('build24hRenderSpeedTrend builds 25 hourly points with OLS trend line above 1.0x baseline', () => {
  const fixedNow = Date.parse('2026-11-28T18:00:00.000Z');
  const turbo = build24hRenderSpeedTrend({
    profile: 'turbo_parallel',
    activeProductionLanes: 3,
    backendMetrics: null,
    nowMs: fixedNow,
  });

  assert.equal(turbo.points.length, 25);
  assert.equal(turbo.points[0]!.hourIndex, 0);
  assert.equal(turbo.points[24]!.hourIndex, 24);
  assert.equal(turbo.points[24]!.hourLabel, 'Hiện tại');
  assert.equal(turbo.points[24]!.renderSpeedup, 3.45);
  assert.equal(turbo.summary.baselineSpeedup, 1);
  assert.equal(turbo.summary.currentSpeedup, 3.45);
  assert.equal(turbo.summary.improvementVsBaselinePercent, 245);
  assert.ok(turbo.summary.deltaSpeedup24h > 2);
  assert.ok(turbo.summary.trendSlopePerHour > 0);
  assert.ok(turbo.summary.minutesSavedPerEpVsBaseline > 12);

  // Trend line is monotonically rising and all points carry baselineSpeedup === 1
  for (let i = 0; i < turbo.points.length; i += 1) {
    assert.equal(turbo.points[i]!.baselineSpeedup, 1);
    if (i > 0) {
      assert.ok(
        turbo.points[i]!.trendLineSpeedup >= turbo.points[i - 1]!.trendLineSpeedup
      );
      assert.ok(turbo.points[i]!.timestamp > turbo.points[i - 1]!.timestamp);
    }
  }

  // Switching to standard profile recalculates lower current speedup & trend
  const standard = build24hRenderSpeedTrend({
    profile: 'standard',
    activeProductionLanes: 2,
    backendMetrics: null,
    nowMs: fixedNow,
  });
  assert.equal(standard.summary.currentSpeedup, 2);
  assert.equal(standard.summary.improvementVsBaselinePercent, 100);
  assert.ok(standard.summary.trendSlopePerHour < turbo.summary.trendSlopePerHour);
});
