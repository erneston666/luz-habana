import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, intervals, refreshFeed, summarize } from '../src/data/model.ts';

const now = Date.UTC(2026, 11, 8, 18);
const coverage = { from: now - 10 * DAY, to: now };
const evidence = (id, rev, state, code = 'L317', at = now - DAY) => ({
  id, rev, posted: at, evidence: [{ code, at, state }],
});
const page = (overrides = {}) => ({
  format: 1, seq: 11, epoch: 'epoch1', more: false, reset: false, fresh: true, coverage,
  notices: [evidence(80, 1, 'off')], ...overrides,
});

test('advances the cursor and applies a correction from a later page', async () => {
  const supplied = [];
  const pages = [
    page({ more: true }),
    page({ seq: 21, notices: [evidence(80, 2, 'on')], dafPlan: { post: 94, weeks: [{ from: now, to: now + DAY, group: 'A', codes: ['L317'] }] } }),
  ];
  const complete = await refreshFeed(null, async cursor => {
    supplied.push(cursor);
    return pages.shift();
  });
  assert.deepEqual(supplied, [{ since: undefined, epoch: undefined }, { since: 11, epoch: 'epoch1' }]);
  assert.equal(complete.notices[0].rev, 2);
  assert.equal(summarize(complete).L317.at(-1).state, 'on');
  assert.equal(complete.daf[0].post, 94);
});

test('uses the last complete record after an interrupted refresh', async () => {
  const previous = await refreshFeed(null, async () => page());
  let calls = 0;
  await assert.rejects(refreshFeed(previous, async () => {
    calls += 1;
    if (calls === 2) throw new Error('sin conexión');
    return page({ seq: 20, more: true, notices: [evidence(80, 2, 'on')] });
  }), /sin conexión/);
  assert.equal(previous.seq, 11);
  assert.equal(previous.notices[0].rev, 1);
  assert.equal(summarize(previous).L317.at(-1).state, 'off');
});

test('rebuilds from a reset and treats withdrawal from a report as unknown', async () => {
  const previous = await refreshFeed(null, async () => page());
  const complete = await refreshFeed(previous, async () => page({
    reset: true, epoch: 'epoch2', seq: 5, notices: [evidence(91, 1, 'dropped', 'A1203')],
  }));
  const series = summarize(complete);
  assert.equal(complete.seq, 5);
  assert.equal(series.L317, undefined);
  assert.equal(series.A1203[0].state, 'unknown');
});

test('the timeline labels uncovered time without extending the last reported state', () => {
  const end = now + 10_000;
  const changes = [{ at: now - 10_000, state: 'off', post: 1, why: '', seen: now - 10_000 }];
  assert.deepEqual(intervals(changes, now - 20_000, end, now), [
    { from: now - 20_000, to: now - 10_000, state: 'unknown' },
    { from: now - 10_000, to: now, state: 'off' },
    { from: now, to: end, state: 'unknown' },
  ]);
});
