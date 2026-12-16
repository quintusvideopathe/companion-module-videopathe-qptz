/* eslint-disable n/no-unpublished-import -- the tests run against the build in dist/, which `yarn test` creates first. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { UpdateFeedbacks } from '../dist/feedbacks.js'
import { UpdatePresets } from '../dist/presets.js'
import { UpdateActions } from '../dist/actions.js'
import { UpdateVariableDefinitions, UpdateVariableValues } from '../dist/variables.js'

// DeckLink output from Companion: actions reach the QPTZ API, the state drives
// the feedback, the variables and the presets. No QPTZ, no card.
/** What Companion passes to an action callback: the signal aborts the request. */
const context = { signal: new AbortController().signal }

function instance(decklink) {
	const sent = []
	const self = {
		config: {},
		connected: true,
		cameraSlots: 1,
		sceneSlots: 1,
		state: {
			cameras: [],
			gamepads: [],
			output: {
				open: false,
				display: null,
				mode: 'multi',
				layout: 'same',
				camera: 'active',
				compare: { left: 1, right: 2, split: 50 },
				displays: 1,
				decklink,
			},
		},
		cameraChoices: () => [{ id: 'active', label: 'Active' }],
		layoutChoices: () => [],
		sceneChoices: () => [],
		findCamera: () => undefined,
		resolveCamera: (value) => value,
		resolveNumber: (value) => Number(value),
		thumbnails: { get: () => '', release: () => {} },
		send: async (path) => sent.push(path),
		setFeedbackDefinitions: (value) => (self.feedbacks = value),
		setPresetDefinitions: (_structure, value) => (self.presets = value),
		setActionDefinitions: (value) => (self.actions = value),
		setVariableDefinitions: (value) => (self.definitions = value),
		setVariableValues: (value) => (self.values = value),
	}
	UpdateFeedbacks(self)
	UpdatePresets(self)
	UpdateActions(self)
	UpdateVariableDefinitions(self)
	UpdateVariableValues(self)
	return { self, sent }
}

const CARDS = [
	{ index: 1, name: 'DeckLink Duo (1)', open: true, format: '1080i50', busy: false },
	{ index: 2, name: 'DeckLink Duo (2)', open: false, format: '1080p5994', busy: true },
]

test('DeckLink actions call the QPTZ API with the card number', async () => {
	const { self, sent } = instance(CARDS)
	await self.actions.decklink_output.callback({ options: { card: 2, value: 'toggle' } }, context)
	await self.actions.decklink_output.callback({ options: { card: 1, value: 'close' } }, context)
	await self.actions.decklink_format.callback({ options: { card: 1, format: '720p50' } }, context)
	assert.deepEqual(sent, [
		'/api/output/decklink/toggle/2',
		'/api/output/decklink/close/1',
		'/api/output/decklink/format/720p50/1',
	])
	assert.ok(
		self.actions.decklink_format.options[1].choices.some(
			(choice) => choice.id === '1080i50' && choice.label === '1080i 50',
		),
	)
})

test('feedback, variables and presets follow each card', () => {
	const { self } = instance(CARDS)
	assert.equal(self.feedbacks.decklink_output.callback({ options: { card: 1 } }), true)
	assert.equal(self.feedbacks.decklink_output.callback({ options: { card: 2 } }), false)
	assert.equal(self.feedbacks.decklink_output.callback({ options: { card: 3 } }), false)
	assert.equal(self.values.decklink_count, 2)
	assert.deepEqual(
		[self.values.decklink_1_name, self.values.decklink_1_status, self.values.decklink_1_format],
		['DeckLink Duo (1)', 'playing', '1080i 50'],
	)
	assert.deepEqual(
		[self.values.decklink_2_status, self.values.decklink_2_format, self.values.decklink_3_status],
		['busy', '1080p 59.94', ''],
	)
	assert.ok('decklink_4_format' in self.definitions)
	const preset = self.presets.decklink_1
	assert.equal(preset.steps[0].down[0].actionId, 'decklink_output')
	assert.ok(self.actions[preset.steps[0].down[0].actionId])
	assert.equal(preset.feedbacks[0].feedbackId, 'decklink_output')
})

test('an older QPTZ without DeckLink outputs leaves everything empty', () => {
	const { self } = instance(undefined)
	assert.equal(self.values.decklink_count, '')
	assert.equal(self.values.decklink_1_status, '')
	assert.equal(self.feedbacks.decklink_output.callback({ options: { card: 1 } }), false)
})
