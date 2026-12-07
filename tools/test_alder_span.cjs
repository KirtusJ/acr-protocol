'use strict';

// Run with node --test tools/test_alder_span.cjs from the repository.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { assess } = require('../docs/alder-span/engineering-model.js');
const baseline = require('../docs/alder-span/packets/as-01/record.json');

const cases = [
  ['AS-01', 'meets', 'SUPPORTED_IN_SCOPE', ['W', 'M', 'E']],
  ['AS-02', 'boundary', 'UNRESOLVED', ['M']],
  ['AS-03', 'below', 'REFUTED_IN_SCOPE', ['M']],
  ['AS-04', 'unavailable', 'UNRESOLVED', ['M']],
];

test('the public browser model returns the commissioned findings and stations', () => {
  for (const [id, middle, finding, decisive] of cases) {
    const packet = require('../docs/alder-span/packets/' + id.toLowerCase() + '/record.json');
    const result = assess(packet);
    assert.deepEqual(result.statuses.map(row => row.status), ['meets', middle, 'meets'], id);
    assert.equal(result.finding, finding, id);
    assert.deepEqual(result.decisive, decisive, id);
  }
});

// Each opening is in tenths of a millimetre. The commissioned allowance is five.
const controls = [
  { opening: 205, configuration: 'B', status: 'meets' },       // lower endpoint equals minimum
  { opening: 195, configuration: 'B', status: 'boundary' },    // upper endpoint equals minimum
  { opening: 194, configuration: 'B', status: 'below' },       // upper endpoint below minimum
  { opening: 205, configuration: 'A', status: 'unavailable' },
  { opening: 194, configuration: 'A', status: 'unavailable' },
];

test('configuration and interval endpoints at all three stations', () => {
  for (const west of controls) for (const middle of controls) for (const east of controls) {
    const chosen = [west, middle, east];
    const packet = structuredClone(baseline);
    packet.rows.forEach((row, i) => {
      row.opening_tenths_mm = chosen[i].opening;
      row.configuration = chosen[i].configuration;
    });
    const expected = chosen.map((control, i) => ({
      id: baseline.required_stations[i], status: control.status,
    }));
    const below = expected.filter(row => row.status === 'below');
    const unresolved = expected.filter(row => ['boundary', 'unavailable'].includes(row.status));
    const decisive = below.length ? below : unresolved.length ? unresolved : expected;
    const finding = below.length ? 'REFUTED_IN_SCOPE' : unresolved.length ? 'UNRESOLVED' : 'SUPPORTED_IN_SCOPE';
    packet.rows.reverse(); // evidence order cannot change station identity
    assert.deepEqual(assess(packet), { finding, decisive: decisive.map(row => row.id), statuses: expected });
  }
});

test('an absent or ambiguous station leaves a gap while a separate definite failure still refutes', () => {
  for (const gap of ['absent', 'duplicate']) {
    for (const eastOpening of [194, 195, 205]) {
      const packet = structuredClone(baseline);
      const middle = packet.rows.find(row => row.station === 'M');
      if (gap === 'absent') packet.rows = packet.rows.filter(row => row !== middle);
      else packet.rows.push({ ...middle, opening_tenths_mm: 190 });
      packet.rows.find(row => row.station === 'E').opening_tenths_mm = eastOpening;
      const expected = eastOpening === 194
        ? ['REFUTED_IN_SCOPE', ['E']]
        : ['UNRESOLVED', eastOpening === 195 ? ['M', 'E'] : ['M']];
      for (const rows of [packet.rows, [...packet.rows].reverse()]) {
        const result = assess({ ...packet, rows });
        assert.equal(result.statuses.find(row => row.id === 'M').status, 'unavailable');
        assert.deepEqual([result.finding, result.decisive], expected);
      }
    }
  }
});
