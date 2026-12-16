import { InstanceBase, InstanceStatus, type SomeCompanionConfigField } from '@companion-module/base'
import WebSocket, { type RawData } from 'ws'
import { UpdateActions, type ActionsSchema } from './actions.js'
import { configuredHost, configuredPort, GetConfigFields, type ModuleConfig } from './config.js'
import {
	FEEDBACK_GROUP,
	feedbackSignature,
	UpdateFeedbacks,
	type FeedbackGroup,
	type FeedbacksSchema,
} from './feedbacks.js'
import { UpdatePresets } from './presets.js'
import { type CameraTarget, type QptzCamera, type QptzState, isQptzState } from './state.js'
import { PresetThumbnailCache } from './thumbnails.js'
import { UpgradeScripts } from './upgrades.js'
import {
	ResetVariableCache,
	UpdateVariableDefinitions,
	UpdateVariableValues,
	type VariablesSchema,
} from './variables.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: undefined
	actions: ActionsSchema
	feedbacks: FeedbacksSchema
	variables: VariablesSchema
}

export { UpgradeScripts }

/** Option values are strings, numbers or booleans; anything else falls back. */
function optionText(value: unknown, fallback: string): string {
	if (typeof value === 'string') return value.trim()
	if (typeof value === 'number' || typeof value === 'boolean') return String(value)
	return fallback
}

const RECONNECT_BASE_MS = 1_000
const RECONNECT_MAX_MS = 30_000
const REQUEST_TIMEOUT_MS = 3_000

export default class ModuleInstance extends InstanceBase<ModuleSchema> {
	config!: ModuleConfig // Setup in init()
	state: QptzState | null = null
	connected = false
	readonly thumbnails = new PresetThumbnailCache((ids) => this.checkFeedbacksById(...ids))

	private websocket: WebSocket | undefined
	private reconnectTimer: NodeJS.Timeout | undefined
	private reconnectAttempts = 0
	private generation = 0
	private definitionSignature = ''
	/** Last state slice each feedback group was checked against (see FEEDBACK_GROUP). */
	private feedbackSignatures = new Map<FeedbackGroup, string>()
	/** An outage is logged once, then silence until QPTZ answers again. */
	private outageLogged = false
	/** Aborts the HTTP commands still in flight when the connection is rebuilt or destroyed. */
	private requests = new AbortController()
	/** A malformed state update is logged once per connection. */
	private badStateLogged = false

	constructor(internal: unknown) {
		super(internal)
	}

	async init(config: ModuleConfig): Promise<void> {
		this.config = config
		this.refreshDefinitions(true)
		this.connect()
	}

	// When the connection is disabled or deleted
	async destroy(): Promise<void> {
		this.generation += 1
		this.disconnect()
	}

	async configUpdated(config: ModuleConfig): Promise<void> {
		this.generation += 1
		this.disconnect()
		this.config = config
		this.state = null
		this.connected = false
		this.reconnectAttempts = 0
		this.outageLogged = false
		this.refreshDefinitions(true)
		this.connect()
	}

	// Return config fields for web config
	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}

	/** `http://host:port`, or undefined while the host or port is not set. */
	get baseUrl(): string | undefined {
		const host = configuredHost(this.config)
		const port = configuredPort(this.config)
		return host && port ? `http://${host}:${port}` : undefined
	}

	/** Number of cameras to declare (at least 4, so presets exist before QPTZ answers). */
	get cameraSlots(): number {
		return Math.max(4, this.state?.cameras.length ?? 0)
	}

	/** Dropdown of cameras: the active one, then each camera by number. */
	cameraChoices(includeActive = true): { id: string; label: string }[] {
		const choices = includeActive ? [{ id: 'active', label: 'Active camera' }] : []
		for (let index = 1; index <= this.cameraSlots; index += 1) {
			const camera = this.state?.cameras.find((item) => item.index === index)
			choices.push({ id: String(index), label: camera ? `${index} · ${camera.name}` : `Camera ${index}` })
		}
		return choices
	}

	/** Number of scenes to declare (at least 8, so presets exist before QPTZ answers). */
	get sceneSlots(): number {
		return Math.max(8, this.state?.scenes?.length ?? 0)
	}

	/** Dropdown of QPTZ's scenes by number. */
	sceneChoices(): { id: string; label: string }[] {
		const choices: { id: string; label: string }[] = []
		for (let index = 1; index <= this.sceneSlots; index += 1) {
			const scene = this.state?.scenes?.find((item) => item.index === index)
			choices.push({ id: String(index), label: scene ? `${index} · ${scene.name}` : `Scene ${index}` })
		}
		return choices
	}

	/** Multiview layouts: automatic, then QPTZ's custom layouts by number (and "same" for the output). */
	layoutChoices(includeSame: boolean): { id: string; label: string }[] {
		const choices = includeSame ? [{ id: 'same', label: 'Same as the interface' }] : []
		choices.push({ id: 'auto', label: 'Auto (every visible camera)' })
		for (const layout of this.state?.layouts ?? [])
			choices.push({ id: String(layout.index), label: `${layout.index} · ${layout.name}` })
		return choices
	}

	/** Camera from a dropdown value (`active` or a number). */
	findCamera(value: unknown): QptzCamera | undefined {
		const state = this.state
		if (!state) return undefined
		const index = value === 'active' ? state.activeCamera?.index : Number.parseInt(String(value), 10)
		return state.cameras.find((camera) => camera.index === index)
	}

	/**
	 * Accepts `active` or a camera number. Companion has already computed variables and expressions
	 * (module API 2.x), so the value arrives as a number or a string.
	 */
	resolveCamera(value: unknown): CameraTarget {
		const raw = optionText(value, 'active')
		const index = Number.parseInt(raw, 10)
		return Number.isFinite(index) && index > 0 ? index : 'active'
	}

	resolveNumber(value: unknown, fallback: number): number {
		const raw = optionText(value, '')
		const number = Number(raw)
		return Number.isFinite(number) ? number : fallback
	}

	/**
	 * Sends a command to QPTZ (every route accepts GET). A refused command is logged and leaves the
	 * connection status alone: only the WebSocket decides whether QPTZ is reachable.
	 */
	async send(path: string, signal?: AbortSignal): Promise<void> {
		const baseUrl = this.baseUrl
		if (!baseUrl) {
			this.log('debug', `QPTZ host not set, ${path} not sent`)
			return
		}
		const connection = this.requests.signal
		const signals = [connection, AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(signal ? [signal] : [])]
		try {
			const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.any(signals) })
			if (!response.ok) {
				const body = (await response.text()).slice(0, 200)
				this.log('warn', `QPTZ refused ${path}: HTTP ${response.status} ${body}`)
			}
		} catch (error) {
			if (signal?.aborted || connection.aborted) return
			this.log('warn', `QPTZ ${path} not sent: ${error instanceof Error ? error.message : String(error)}`)
		}
	}

	private connect(): void {
		const host = configuredHost(this.config)
		const port = configuredPort(this.config)
		if (!host || !port) {
			const blank = !String(this.config?.host ?? '').trim()
			this.updateStatus(
				InstanceStatus.BadConfig,
				blank
					? 'Enter the address of the computer running QPTZ (127.0.0.1 on this computer)'
					: 'Invalid QPTZ host or port',
			)
			return
		}
		const generation = this.generation
		const url = `ws://${host}:${port}/ws`
		if (!this.outageLogged) this.updateStatus(InstanceStatus.Connecting)
		let socket: WebSocket
		try {
			socket = new WebSocket(url, { handshakeTimeout: REQUEST_TIMEOUT_MS, maxPayload: 8 * 1024 * 1024 })
		} catch (error) {
			this.onDisconnected(generation, error instanceof Error ? error.message : String(error))
			return
		}
		this.websocket = socket

		socket.on('open', () => {
			if (generation !== this.generation) return
			this.log('info', `Connected to QPTZ (${url})`)
			this.reconnectAttempts = 0
			this.outageLogged = false
			this.connected = true
			this.updateStatus(InstanceStatus.Ok)
			this.updateFeedbacksFromState()
			UpdateVariableValues(this)
		})
		socket.on('message', (data: RawData) => {
			if (generation !== this.generation) return
			let message: { type?: string; state?: unknown }
			try {
				const text = Array.isArray(data)
					? Buffer.concat(data).toString('utf8')
					: Buffer.isBuffer(data)
						? data.toString('utf8')
						: Buffer.from(new Uint8Array(data)).toString('utf8')
				message = JSON.parse(text) as { type?: string; state?: unknown }
			} catch {
				return // Not JSON: not a QPTZ state frame
			}
			if (message?.type !== 'state' || !isQptzState(message.state)) return
			try {
				this.applyState(message.state)
			} catch (error) {
				if (this.badStateLogged) return
				this.badStateLogged = true
				this.log('warn', `Ignored a QPTZ state update: ${error instanceof Error ? error.message : String(error)}`)
			}
		})
		socket.on('error', (error) => this.onDisconnected(generation, error.message))
		socket.on('close', () => this.onDisconnected(generation, 'Connection closed'))
	}

	private onDisconnected(generation: number, reason: string): void {
		if (generation !== this.generation || this.reconnectTimer) return
		const wasConnected = this.connected
		this.connected = false
		this.thumbnails.reset()
		this.closeSocket()
		const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** Math.min(this.reconnectAttempts, 5))
		this.reconnectAttempts += 1
		if (!this.outageLogged) {
			this.outageLogged = true
			this.log(
				'warn',
				`${wasConnected ? 'Lost connection to' : 'Cannot reach'} QPTZ at ${this.baseUrl ?? '?'}: ${reason}. Retrying every ${RECONNECT_MAX_MS / 1000} s at most; no further log until QPTZ answers.`,
			)
			this.updateStatus(InstanceStatus.ConnectionFailure, reason)
		}
		this.updateFeedbacksFromState()
		UpdateVariableValues(this)
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = undefined
			if (generation === this.generation) this.connect()
		}, delay)
	}

	private closeSocket(): void {
		const socket = this.websocket
		this.websocket = undefined
		if (!socket) return
		socket.removeAllListeners()
		// terminate() on a socket still connecting emits an error: keep a listener so it is not thrown.
		socket.on('error', () => undefined)
		socket.terminate()
	}

	private disconnect(): void {
		this.requests.abort()
		this.requests = new AbortController()
		this.badStateLogged = false
		this.thumbnails.reset()
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
		this.reconnectTimer = undefined
		this.closeSocket()
	}

	private applyState(state: QptzState): void {
		this.state = state
		this.refreshDefinitions(false)
		UpdateVariableValues(this)
		this.updateFeedbacksFromState()
	}

	/**
	 * QPTZ pushes its state up to 10 times a second (latency, trajectory progress…): only the
	 * feedbacks whose inputs changed are checked again.
	 */
	private updateFeedbacksFromState(): void {
		const changed = this.updateFeedbackSignatures()
		const ids = (Object.keys(FEEDBACK_GROUP) as (keyof FeedbacksSchema)[]).filter((id) =>
			changed.has(FEEDBACK_GROUP[id]),
		)
		if (ids.length) this.checkFeedbacks(ids[0], ...ids.slice(1))
	}

	/** Records the inputs of every feedback group and returns the groups whose inputs changed. */
	private updateFeedbackSignatures(): Set<FeedbackGroup> {
		const changed = new Set<FeedbackGroup>()
		for (const group of new Set(Object.values(FEEDBACK_GROUP))) {
			const signature = feedbackSignature(group, this.state, this.connected)
			if (this.feedbackSignatures.get(group) === signature) continue
			this.feedbackSignatures.set(group, signature)
			changed.add(group)
		}
		return changed
	}

	/** Rebuilds actions / feedbacks / presets / variables when the camera, layout or scene list changes. */
	private refreshDefinitions(force: boolean): void {
		const signature = JSON.stringify([
			(this.state?.cameras ?? []).map((camera) => [camera.index, camera.name, camera.color, camera.presetCount]),
			(this.state?.layouts ?? []).map((layout) => layout.name),
			(this.state?.scenes ?? []).map((scene) => scene.name),
		])
		if (!force && signature === this.definitionSignature) return
		this.definitionSignature = signature
		UpdateActions(this)
		UpdateFeedbacks(this)
		UpdateVariableDefinitions(this)
		UpdatePresets(this)
		ResetVariableCache(this)
		UpdateVariableValues(this)
		this.updateFeedbackSignatures()
		this.checkAllFeedbacks()
	}
}
