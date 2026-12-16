/* eslint-disable n/no-unpublished-import -- the tests run against the build in dist/, which `yarn test` creates first. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocketServer } from 'ws'
import ModuleInstance, { UpgradeScripts } from '../dist/main.js'
import { configuredHost, configuredPort } from '../dist/config.js'
import { FEEDBACK_GROUP } from '../dist/feedbacks.js'

// The module against a local stand-in for QPTZ (HTTP commands + WebSocket state), without Companion.

const logs = []
globalThis.COMPANION_LOGGER = (_source, level, message) => logs.push({ level, message })

/** What Companion passes to an action callback: the signal aborts the request. */
const context = { signal: new AbortController().signal }

/** A module instance with a fake Companion context that records what the module reports. */
function createInstance() {
	const calls = { status: [], values: [], checked: [], actions: undefined, feedbacks: undefined }
	const companion = {
		_isInstanceContext: true,
		id: 'test',
		label: 'qptz',
		upgradeScripts: UpgradeScripts,
		updateStatus: (status, message) => calls.status.push({ status, message }),
		setActionDefinitions: (actions) => (calls.actions = actions),
		setFeedbackDefinitions: (feedbacks) => (calls.feedbacks = feedbacks),
		setPresetDefinitions: () => undefined,
		setVariableDefinitions: () => undefined,
		setVariableValues: (values) => calls.values.push(values),
		checkFeedbacks: (ids) => calls.checked.push(ids),
		checkAllFeedbacks: () => calls.checked.push('all'),
		checkFeedbacksById: () => undefined,
		saveConfig: () => undefined,
	}
	return { instance: new ModuleInstance(companion), calls }
}

const lastStatus = (calls) => calls.status.at(-1)?.status

async function until(condition, what) {
	for (let i = 0; i < 1000; i += 1) {
		if (condition()) return
		await delay(10)
	}
	assert.fail(`Timed out waiting for ${what}`)
}

function state(overrides = {}) {
	return {
		app: 'QPTZ',
		activeCamera: { index: 1, id: 'cam-a', name: 'Desk' },
		cameras: [
			{
				index: 1,
				id: 'cam-a',
				name: 'Desk',
				protocol: 'panasonic',
				host: '10.0.0.10',
				connected: true,
				power: 'on',
				autoFocus: true,
				lastPreset: 1,
				presetCount: 16,
				presetNames: {},
				tally: 'off',
				latency: 12,
				...overrides,
			},
		],
		speed: 0.5,
		precision: false,
		storeMode: false,
		gamepads: [],
	}
}

/** Local QPTZ: records each HTTP command, answers 400 to /api/refused, never answers /api/slow, pushes state on /ws. */
async function startQptz() {
	const commands = []
	const server = createServer((req, res) => {
		commands.push(req.url)
		if (req.url === '/api/slow') return
		res.writeHead(req.url === '/api/refused' ? 400 : 200, { 'content-type': 'application/json' })
		res.end('{}')
	})
	const wss = new WebSocketServer({ server, path: '/ws' })
	const clients = new Set()
	wss.on('connection', (socket) => {
		clients.add(socket)
		socket.on('close', () => clients.delete(socket))
		socket.send(JSON.stringify({ type: 'state', state: state() }))
	})
	server.listen(0, '127.0.0.1')
	await once(server, 'listening')
	return {
		port: server.address().port,
		commands,
		clients,
		push: (value) => {
			for (const socket of clients) socket.send(JSON.stringify({ type: 'state', state: value }))
		},
		close: async () => {
			for (const socket of clients) socket.terminate()
			wss.close()
			server.closeAllConnections()
			server.close()
			await once(server, 'close')
		},
	}
}

test('a blank or invalid host is a configuration error: no socket, no timer, no request', async () => {
	const { instance, calls } = createInstance()
	const requests = []
	const realFetch = globalThis.fetch
	globalThis.fetch = async (...args) => {
		requests.push(args)
		return new Response('{}')
	}
	try {
		await instance.init({ host: '', port: 2234, presetThumbnails: false })
		assert.equal(lastStatus(calls), 'bad_config')
		assert.match(calls.status.at(-1).message, /127\.0\.0\.1/)
		assert.equal(instance.websocket, undefined)
		assert.equal(instance.reconnectTimer, undefined)
		await calls.actions.recall_preset.callback({ options: { camera: 'active', preset: '1' } }, context)
		assert.equal(requests.length, 0)

		await instance.configUpdated({ host: 'not a host!', port: 2234, presetThumbnails: false })
		assert.equal(lastStatus(calls), 'bad_config')
		assert.equal(instance.websocket, undefined)
		assert.equal(instance.reconnectTimer, undefined)
		await instance.destroy()
	} finally {
		globalThis.fetch = realFetch
	}
})

test('host and port validation', () => {
	assert.equal(configuredHost({ host: '' }), undefined)
	assert.equal(configuredHost({ host: '   ' }), undefined)
	assert.equal(configuredHost({ host: ' 192.168.1.20 ' }), '192.168.1.20')
	assert.equal(configuredHost({ host: 'control-pc.local' }), 'control-pc.local')
	assert.equal(configuredHost({ host: '::1' }), '[::1]')
	assert.equal(configuredHost({ host: '[::1' }), undefined)
	assert.equal(configuredHost({ host: ':::1' }), undefined)
	assert.equal(configuredHost({ host: '192.168.1.999' }), undefined)
	assert.equal(configuredHost({ host: '192.168.1.20:2234' }), undefined)
	assert.equal(configuredHost({ host: 'http://pc' }), undefined)
	assert.equal(configuredPort({ port: 2234 }), 2234)
	assert.equal(configuredPort({ port: 0 }), undefined)
	assert.equal(configuredPort({ port: 70000 }), undefined)
})

test('connects, sends only changed variables and feedbacks, keeps going after a refused command, and destroy stops everything', async () => {
	const qptz = await startQptz()
	const { instance, calls } = createInstance()
	try {
		await instance.init({ host: '127.0.0.1', port: qptz.port, presetThumbnails: false })
		await until(() => lastStatus(calls) === 'ok' && instance.state, 'the first state')
		await until(() => calls.values.some((values) => values.cam_1_name === 'Desk'), 'the camera variables')

		// The same state again: nothing to send.
		let sent = calls.values.length
		let checked = calls.checked.length
		qptz.push(state())
		await delay(50)
		assert.equal(calls.values.length, sent)
		assert.equal(calls.checked.length, checked)

		// Only the latency moved: one variable, and no feedback reads it.
		qptz.push(state({ latency: 30 }))
		await until(() => calls.values.length > sent, 'the latency variable')
		assert.deepEqual(calls.values.at(-1), { cam_1_latency: 30 })
		assert.equal(calls.checked.length, checked)

		// The tally changed: the state feedbacks are checked, the image setting ones are not.
		sent = calls.values.length
		checked = calls.checked.length
		qptz.push(state({ latency: 30, tally: 'program' }))
		await until(() => calls.checked.length > checked, 'the feedback check')
		const ids = calls.checked.at(-1)
		assert.ok(ids.includes('tally') && ids.includes('tally_color'))
		assert.ok(!ids.includes('param_level') && !ids.includes('preset_thumbnail'))
		assert.equal(calls.values.at(-1).cam_1_tally, 'program')

		// Commands reach QPTZ; a refused one is logged and leaves the connection OK.
		await calls.actions.recall_preset.callback({ options: { camera: '1', preset: '3' } }, context)
		assert.equal(qptz.commands.at(-1), '/api/camera/1/preset/3')
		await instance.send('/api/refused')
		assert.equal(lastStatus(calls), 'ok')
		assert.ok(logs.some((log) => log.level === 'warn' && log.message.includes('HTTP 400')))

		await instance.destroy()
		assert.equal(instance.websocket, undefined)
		assert.equal(instance.reconnectTimer, undefined)
		await until(() => qptz.clients.size === 0, 'the socket to close')
	} finally {
		await instance.destroy()
		await qptz.close()
	}
})

test('an unreachable QPTZ is logged once per outage and retried; destroy cancels the retry', async (t) => {
	const qptz = await startQptz()
	const port = qptz.port
	await qptz.close()
	const { instance, calls } = createInstance()
	t.after(() => instance.destroy())
	logs.length = 0
	await instance.init({ host: '127.0.0.1', port, presetThumbnails: false })
	await until(() => lastStatus(calls) === 'connection_failure', 'the failure status')
	assert.ok(instance.reconnectTimer, 'a retry is scheduled')
	await until(() => instance.reconnectAttempts >= 2, 'a retry')
	assert.equal(calls.status.filter((item) => item.status === 'connection_failure').length, 1)
	assert.equal(logs.filter((log) => log.level === 'warn').length, 1)
	await instance.destroy()
	assert.equal(instance.reconnectTimer, undefined)
	assert.equal(instance.websocket, undefined)
})

test('destroy aborts a command still waiting for QPTZ, without logging an error', async () => {
	const qptz = await startQptz()
	const { instance, calls } = createInstance()
	try {
		await instance.init({ host: '127.0.0.1', port: qptz.port, presetThumbnails: false })
		await until(() => lastStatus(calls) === 'ok', 'the connection')
		logs.length = 0
		const started = Date.now()
		const pending = instance.send('/api/slow')
		await until(() => qptz.commands.includes('/api/slow'), 'the slow command to reach QPTZ')
		await instance.destroy()
		await pending
		assert.ok(Date.now() - started < 2_000, 'the request ends with destroy, not with its timeout')
		assert.equal(logs.filter((log) => log.level === 'warn' || log.level === 'error').length, 0)
	} finally {
		await instance.destroy()
		await qptz.close()
	}
})

test('saving a blank host closes the previous connection', async () => {
	const qptz = await startQptz()
	const { instance, calls } = createInstance()
	try {
		await instance.init({ host: '127.0.0.1', port: qptz.port, presetThumbnails: false })
		await until(() => lastStatus(calls) === 'ok', 'the connection')
		await instance.configUpdated({ host: '', port: qptz.port, presetThumbnails: false })
		assert.equal(lastStatus(calls), 'bad_config')
		assert.equal(instance.websocket, undefined)
		assert.equal(instance.reconnectTimer, undefined)
		await until(() => qptz.clients.size === 0, 'the old socket to close')
	} finally {
		await instance.destroy()
		await qptz.close()
	}
})

test('every feedback belongs to a change group', () => {
	const { instance, calls } = createInstance()
	instance.config = { host: '', port: 2234, presetThumbnails: false }
	instance.refreshDefinitions(true)
	assert.deepEqual(Object.keys(FEEDBACK_GROUP).sort(), Object.keys(calls.feedbacks).sort())
})

test('upgrade: preserves the former loopback default and explicitly configured hosts', () => {
	const upgrade = UpgradeScripts.at(-1)
	const run = (config) => upgrade({}, { config, secrets: null, actions: [], feedbacks: [] }).updatedConfig
	assert.deepEqual(run({ host: '', port: 2234, presetThumbnails: false }), {
		host: '127.0.0.1',
		port: 2234,
		presetThumbnails: false,
	})
	assert.equal(run({ host: '192.168.1.20', port: 2234, presetThumbnails: false }), null)
	assert.equal(run(null), null)
})
