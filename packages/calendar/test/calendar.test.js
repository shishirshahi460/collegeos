'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const cal = require('../dist/index');
const { BS_FIRST_YEAR, BS_MONTH_DAYS } = require('../dist/data');

const DAY_MS = 86400000;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

describe('calendar table', () => {
  it('has the expected shape', () => {
    assert.equal(BS_FIRST_YEAR, 2000);
    assert.equal(BS_MONTH_DAYS.length, 91);
    assert.equal(cal.BS_MIN_YEAR, 2000);
    assert.equal(cal.BS_MAX_YEAR, 2090);
    for (const [i, row] of BS_MONTH_DAYS.entries()) {
      assert.equal(row.length, 12, `year ${2000 + i}`);
      for (const days of row) assert.ok(days >= 29 && days <= 32, `year ${2000 + i} month length ${days}`);
      const total = row.reduce((a, b) => a + b, 0);
      assert.ok(total >= 364 && total <= 367, `year ${2000 + i} total ${total}`);
    }
  });

  it('is exactly the validated data (catches any typo)', () => {
    let checksum = 0;
    let total = 0;
    BS_MONTH_DAYS.forEach((row, yi) =>
      row.forEach((days, mi) => {
        checksum += (yi * 12 + mi + 1) * days;
        total += days;
      }),
    );
    assert.equal(total, 33238);
    assert.equal(checksum, 18162443);
  });

  it('covers the documented AD range', () => {
    assert.equal(cal.AD_MIN, '1943-04-14');
    assert.equal(cal.AD_MAX, '2034-04-13');
  });
});

describe('known dates', () => {
  const pairs = [
    [[2000, 1, 1], '1943-04-14'],
    [[2081, 1, 1], '2024-04-13'],
    [[2082, 1, 1], '2025-04-14'],
    [[2083, 1, 1], '2026-04-14'],
    [[2081, 4, 15], '2024-07-30'],
    [[2083, 4, 26], '2026-08-11'],
    [[2090, 12, 30], '2034-04-13'],
  ];
  for (const [[y, m, d], ad] of pairs) {
    it(`BS ${y}-${m}-${d} is AD ${ad}`, () => {
      assert.equal(cal.bsToAd(y, m, d), ad);
      assert.deepEqual(cal.adToBs(ad), { year: y, month: m, day: d });
    });
  }

  it('converts a date in the current period', () => {
    assert.deepEqual(cal.adToBs('2026-12-24'), { year: 2083, month: 9, day: 9 });
  });
});

describe('every day in the range', () => {
  it('round-trips and counts up one day at a time', () => {
    let iso = cal.AD_MIN;
    let previous = null;
    let count = 0;
    while (iso <= cal.AD_MAX) {
      const bs = cal.adToBs(iso);
      assert.equal(cal.bsToAd(bs.year, bs.month, bs.day), iso, `round trip ${iso}`);
      assert.ok(cal.isValidBsDate(bs.year, bs.month, bs.day));
      if (previous) {
        const nextDay = previous.day + 1 <= cal.daysInBsMonth(previous.year, previous.month);
        if (nextDay) {
          assert.deepEqual(bs, { year: previous.year, month: previous.month, day: previous.day + 1 }, iso);
        } else if (previous.month < 12) {
          assert.deepEqual(bs, { year: previous.year, month: previous.month + 1, day: 1 }, iso);
        } else {
          assert.deepEqual(bs, { year: previous.year + 1, month: 1, day: 1 }, iso);
        }
      }
      previous = bs;
      count += 1;
      iso = addDays(iso, 1);
    }
    assert.equal(count, 33238);
  });
});

describe('validation', () => {
  it('knows which BS dates exist', () => {
    assert.equal(cal.daysInBsMonth(2083, 1), 31);
    assert.equal(cal.isValidBsDate(2083, 1, 31), true);
    assert.equal(cal.isValidBsDate(2083, 1, 32), false);
    assert.equal(cal.isValidBsDate(2082, 1, 31), false, 'Baisakh 2082 has 30 days');
    assert.equal(cal.isValidBsDate(2083, 13, 1), false);
    assert.equal(cal.isValidBsDate(2083, 0, 1), false);
    assert.equal(cal.isValidBsDate(2083, 1, 0), false);
    assert.equal(cal.isValidBsDate(2083.5, 1, 1), false);
    assert.equal(cal.isValidBsDate(1999, 12, 30), false);
    assert.equal(cal.isValidBsDate(2091, 1, 1), false);
    assert.equal(cal.isValidBsDate(Number.NaN, 1, 1), false);
  });

  it('refuses dates outside the range instead of guessing', () => {
    assert.throws(() => cal.adToBs('1943-04-13'), RangeError);
    assert.throws(() => cal.adToBs('2034-04-14'), RangeError);
    assert.throws(() => cal.bsToAd(1999, 12, 30), RangeError);
    assert.throws(() => cal.bsToAd(2091, 1, 1), RangeError);
    assert.throws(() => cal.bsToAd(2083, 1, 32), RangeError);
    assert.throws(() => cal.daysInBsMonth(2091, 1), RangeError);
    assert.throws(() => cal.daysInBsMonth(2083, 13), RangeError);
  });

  it('rejects text that is not a real AD date', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '26-1-1', '2026/01/01', '', 'abc', '2026-1-1']) {
      assert.throws(() => cal.adToBs(bad), RangeError, bad);
      assert.equal(cal.isIsoDate(bad), false, bad);
    }
    assert.equal(cal.isIsoDate('2024-02-29'), true);
    assert.equal(cal.isIsoDate('2023-02-29'), false);
    assert.equal(cal.isIsoDate(20260101), false);
  });

  it('knows the supported AD range', () => {
    assert.equal(cal.isInSupportedAdRange('1943-04-14'), true);
    assert.equal(cal.isInSupportedAdRange('2034-04-13'), true);
    assert.equal(cal.isInSupportedAdRange('1943-04-13'), false);
    assert.equal(cal.isInSupportedAdRange('2034-04-14'), false);
    assert.equal(cal.isInSupportedAdRange('nope'), false);
  });
});

describe('formatting', () => {
  it('follows the college setting', () => {
    assert.equal(cal.formatDate('2026-04-14', 'AD'), '14 Apr 2026');
    assert.equal(cal.formatDate('2026-04-14', 'BS'), '1 Baisakh 2083 BS');
    assert.equal(cal.formatDate('2026-04-14', 'BOTH'), '1 Baisakh 2083 BS (14 Apr 2026)');
    assert.equal(cal.formatDate('2026-12-24', 'BS'), '9 Poush 2083 BS');
  });

  it('falls back safely', () => {
    assert.equal(cal.formatDate('1900-01-05', 'BS'), '5 Jan 1900', 'outside the BS range shows AD');
    assert.equal(cal.formatDate('not a date', 'BS'), 'not a date');
    assert.equal(cal.formatDate('2026-02-30', 'BOTH'), '2026-02-30');
  });

  it('writes BS as text', () => {
    assert.equal(cal.bsToText({ year: 2083, month: 4, day: 5 }), '2083-04-05');
    assert.equal(cal.formatBs({ year: 2083, month: 12, day: 30 }), '30 Chaitra 2083');
    assert.equal(cal.BS_MONTH_NAMES.length, 12);
  });
});

describe('timezones', () => {
  it('never shifts a date-only value, whatever the computer timezone is', () => {
    const code = `
      const c = require(${JSON.stringify(require.resolve('../dist/index'))});
      console.log(JSON.stringify([c.adToBs('2026-04-14'), c.bsToAd(2083, 1, 1), c.formatDate('2026-04-14','BS')]));
    `;
    const outputs = new Set();
    for (const TZ of ['Pacific/Auckland', 'America/Los_Angeles', 'Asia/Kathmandu', 'UTC', 'Pacific/Kiritimati']) {
      const r = spawnSync(process.execPath, ['-e', code], { env: { ...process.env, TZ }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      outputs.add(r.stdout.trim());
    }
    assert.equal(outputs.size, 1);
    assert.deepEqual(JSON.parse([...outputs][0]), [{ year: 2083, month: 1, day: 1 }, '2026-04-14', '1 Baisakh 2083 BS']);
  });

  it("finds today's date in a college timezone", () => {
    const moment = new Date('2026-12-23T20:30:00Z');
    assert.equal(cal.todayInTimezone('Asia/Kathmandu', moment), '2026-12-24');
    assert.equal(cal.todayInTimezone('America/New_York', moment), '2026-12-23');
    assert.equal(cal.todayInTimezone('UTC', moment), '2026-12-23');
  });
});