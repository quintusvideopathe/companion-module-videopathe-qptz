/* eslint-disable n/no-unpublished-import -- the tests run against the build in dist/, which `yarn test` creates first. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { PresetThumbnailCache } from '../dist/thumbnails.js'
import { UpdateFeedbacks } from '../dist/feedbacks.js'
import { UpdatePresets } from '../dist/presets.js'
import { UpdateActions } from '../dist/actions.js'
import { GetConfigFields } from '../dist/config.js'

const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
	'base64',
)
const camera = (id = 'a', index = 1, revision = 'a'.repeat(24)) => ({
	id,
	index,
	name: id,
	presetCount: 16,
	presetNames: { 1: 'Wide' },
	presetModes: { 1: 'camera', 2: 'qptz' },
	lastPreset: 1,
	presetThumbnails: { 1: revision, 2: 'c'.repeat(24) },
})
const response = () => new Response(PNG, { headers: { 'content-type': 'image/png' } })

test('cache deduplicates button requests; content revision and camera identity invalidate pictures', async () => {
	const requests = [],
		changed = []
	const cache = new PresetThumbnailCache(
		(ids) => changed.push(ids),
		async (url) => {
			requests.push(url)
			return response()
		},
	)
	const cam = camera()
	assert.equal(cache.get('http://localhost:2234', cam, 1, 'one'), undefined)
	cache.get('http://localhost:2234', cam, 1, 'two')
	await tick()
	assert.equal(requests.length, 1)
	assert.deepEqual(changed, [['one', 'two']])
	assert.equal(cache.get('http://localhost:2234', cam, 1, 'one'), PNG.toString('base64'))
	assert.equal(requests.length, 1)
	cache.get('http://localhost:2234', camera('a', 1, 'b'.repeat(24)), 1, 'one')
	cache.get('http://localhost:2234', camera('b', 1), 1, 'two')
	await tick()
	assert.equal(requests.length, 3)
	assert.equal(new URL(requests[2]).searchParams.get('cameraId'), 'b')
	assert.equal(new URL(requests[1]).searchParams.get('revision'), 'b'.repeat(24))
	cache.reset()
})

test('failed/malformed images are throttled; reset prevents an old connection from updating buttons', async () => {
	let count = 0
	const changed = []
	const bad = new PresetThumbnailCache(
		(ids) => changed.push(ids),
		async () => {
			count++
			return new Response('<html>', { headers: { 'content-type': 'image/png' } })
		},
	)
	bad.get('http://localhost', camera(), 1, 'id')
	await tick()
	for (let i = 0; i < 20; i++) bad.get('http://localhost', camera(), 1, 'id')
	assert.equal(count, 1)
	let finish
	const cache = new PresetThumbnailCache(
		(ids) => changed.push(ids),
		() =>
			new Promise((resolve) => {
				finish = resolve
			}),
	)
	cache.get('http://old', camera(), 1, 'old-feedback')
	cache.reset()
	finish(response())
	await tick()
	assert.equal(
		changed.some((ids) => ids.includes('old-feedback')),
		false,
	)
	bad.reset()
})

test('large button pages fetch at most four images concurrently, and removed feedbacks are not notified', async () => {
	const jobs = [],
		changed = []
	const cache = new PresetThumbnailCache(
		(ids) => changed.push(ids),
		() => new Promise((resolve) => jobs.push(resolve)),
	)
	for (let i = 1; i <= 12; i++) cache.get('http://localhost', camera(`cam-${i}`, i), 1, String(i))
	assert.equal(jobs.length, 4)
	cache.release('1')
	for (let i = 0; i < 12; i++) {
		jobs[i](response())
		await tick()
	}
	assert.equal(changed.flat().includes('1'), false)
	assert.equal(changed.flat().length, 11)
	cache.reset()
})

/** What Companion passes to an action callback: the signal aborts the request. */
const context = { signal: new AbortController().signal }

function instance() {
	const calls = []
	const self = {
		config: { presetThumbnails: false },
		connected: true,
		baseUrl: 'http://localhost:2234',
		cameraSlots: 2,
		sceneSlots: 8,
		state: { cameras: [camera(), camera('b', 2)], activeCamera: { index: 1 } },
		cameraChoices: () => [
			{ id: 'active', label: 'Active' },
			{ id: '1', label: '1' },
			{ id: '2', label: '2' },
		],
		layoutChoices: () => [],
		sceneChoices: () => [],
		findCamera: (value) =>
			self.state.cameras.find(
				(cam) => cam.index === (value === 'active' ? self.state.activeCamera.index : Number(value)),
			),
		resolveCamera: (value) => (value === 'active' ? value : Number(value)),
		resolveNumber: (value) => Number(value),
		thumbnails: {
			get: (...args) => {
				calls.push(args)
				return PNG.toString('base64')
			},
			release: () => {},
		},
		send: async (path) => calls.push(path),
		setFeedbackDefinitions: (value) => {
			self.feedbacks = value
		},
		setPresetDefinitions: (_structure, value) => {
			self.presets = value
		},
		setActionDefinitions: (value) => {
			self.actions = value
		},
	}
	UpdateFeedbacks(self)
	UpdatePresets(self)
	UpdateActions(self)
	return { self, calls }
}

test('thumbnail feedback is optional, follows CAM/QPTZ and active/last presets, and preserves recall actions', async () => {
	const { self, calls } = instance()
	const feedback = self.feedbacks.preset_thumbnail
	const event = { id: 'image', options: { camera: 'active', preset: '1', enabled: true, label: true } }
	assert.equal(GetConfigFields().find((field) => field.id === 'presetThumbnails').default, false)
	assert.deepEqual(await feedback.callback(event), {})
	assert.equal(calls.length, 0)
	self.config.presetThumbnails = true
	assert.match((await feedback.callback(event)).text, /^1 · CAM\nWide$/)
	self.state.cameras[0].lastPreset = 2
	assert.match((await feedback.callback({ ...event, options: { ...event.options, preset: '0' } })).text, /^2 · QPTZ$/)
	self.state.activeCamera.index = 2
	await feedback.callback(event)
	assert.equal(calls.at(-1)[1].id, 'b')
	await feedback.callback({ ...event, options: { ...event.options, camera: '1' } })
	assert.equal(calls.at(-1)[1].id, 'a')
	const before = calls.length
	assert.deepEqual(await feedback.callback({ ...event, options: { ...event.options, enabled: false } }), {})
	self.connected = false
	assert.deepEqual(await feedback.callback(event), {})
	assert.equal(calls.length, before)
	await self.actions.recall_preset.callback({ options: { camera: '2', preset: '2' } }, context)
	assert.equal(calls.at(-1), '/api/camera/2/preset/2')
	for (const id of ['preset_1', 'camera_2_preset_2', 'last_preset_image']) {
		assert(flat(self.presets[id]).feedbacks.some((item) => item.feedbackId === 'preset_thumbnail'))
	}
	assert(flat(self.presets.preset_1).feedbacks.some((item) => item.feedbackId === 'last_preset'))
	assert(flat(self.presets.preset_1).feedbacks.some((item) => item.feedbackId === 'preset_locked'))
})

function flat(preset) {
	return preset.type === 'alternatives' ? preset.variants.at(-1) : preset
}
