import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstRunOpens } from '../src/deviceState';

test('the calendar opens on the first run on each device, even when data.json synced from another said it was opened', () => {
	assert.equal(firstRunOpens(null, false), true, 'a phone whose vault synced from a desktop');
	assert.equal(firstRunOpens(true, false), false, 'opened here before, then closed by the user');
	assert.equal(firstRunOpens(null, true), false, 'this device already has it in its layout, as after the update');
	assert.equal(firstRunOpens('true', false), true, 'anything else stored counts as never opened');
});
