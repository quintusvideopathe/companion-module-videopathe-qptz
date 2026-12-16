import type { QptzCamera } from './state.js'

const MAX_ENTRIES = 256
const MAX_PENDING = 256
const MAX_BYTES = 100_000
const RETRY_MS = 30_000
const PNG_HEADER = Buffer.from('89504e470d0a1a0a', 'hex')

interface Entry {
	url: string
	png?: string
	retryAt?: number
	waiters: Set<string>
}

/** Fetch only saved images used by button feedbacks. Never poll camera previews. */
export class PresetThumbnailCache {
	private entries = new Map<string, Entry>()
	private pending: [string, Entry][] = []
	private running = new Map<string, AbortController>()
	private generation = 0

	constructor(
		private readonly changed: (feedbackIds: string[]) => void,
		private readonly request: typeof fetch = fetch,
	) {}

	reset(): void {
		this.generation += 1
		for (const controller of this.running.values()) controller.abort()
		this.running.clear()
		this.pending = []
		this.entries.clear()
	}

	release(feedbackId: string): void {
		for (const entry of this.entries.values()) entry.waiters.delete(feedbackId)
	}

	get(baseUrl: string, camera: QptzCamera, preset: number, feedbackId: string): string | undefined {
		const revision = camera.presetThumbnails?.[String(preset)]
		if (
			revision === undefined ||
			!/^[a-f0-9]{24}$/.test(revision) ||
			!camera.id ||
			!Number.isInteger(camera.index) ||
			camera.index < 1
		)
			return undefined
		const key = JSON.stringify([baseUrl, camera.id, camera.index, preset, revision])
		let entry = this.entries.get(key)
		if (entry) {
			this.entries.delete(key)
			this.entries.set(key, entry)
			if (entry.png) return entry.png
			if (entry.retryAt && Date.now() < entry.retryAt) return undefined
			entry.waiters.add(feedbackId)
			if (!entry.retryAt) return undefined
		} else {
			if (this.pending.length + this.running.size >= MAX_PENDING) return undefined
			const query = new URLSearchParams({ cameraId: camera.id, revision })
			entry = {
				url: `${baseUrl}/api/camera/${camera.index}/preset/${preset}/thumbnail.png?${query}`,
				waiters: new Set([feedbackId]),
			}
			this.entries.set(key, entry)
		}
		entry.retryAt = undefined
		this.pending.push([key, entry])
		this.trim()
		this.pump()
		return undefined
	}

	private trim(): void {
		for (const [key, entry] of this.entries) {
			if (this.entries.size <= MAX_ENTRIES) break
			if (entry.png || entry.retryAt) this.entries.delete(key)
		}
	}

	private pump(): void {
		while (this.running.size < 4) {
			const next = this.pending.shift()
			if (!next) break
			const [key, entry] = next
			const controller = new AbortController()
			this.running.set(key, controller)
			const generation = this.generation
			void this.load(entry, controller).finally(() => {
				if (generation !== this.generation) return
				this.running.delete(key)
				this.trim()
				const waiters = [...entry.waiters]
				entry.waiters.clear()
				if (waiters.length) this.changed(waiters)
				this.pump()
			})
		}
	}

	private async load(entry: Entry, controller: AbortController): Promise<void> {
		const timer = setTimeout(() => controller.abort(), 3_000)
		try {
			const response = await this.request(entry.url, { signal: controller.signal, redirect: 'error' })
			if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png') || !response.body)
				throw new Error('No preset image')
			const chunks: Uint8Array[] = []
			const reader = response.body.getReader()
			let length = 0
			try {
				while (true) {
					const { done, value } = await reader.read()
					if (done) break
					length += value.length
					if (length > MAX_BYTES) {
						await reader.cancel()
						throw new Error('Preset image too large')
					}
					chunks.push(value)
				}
			} finally {
				reader.releaseLock()
			}
			const png = Buffer.concat(chunks)
			if (
				png.length < 24 ||
				!png.subarray(0, 8).equals(PNG_HEADER) ||
				png.readUInt32BE(16) < 1 ||
				png.readUInt32BE(16) > 72 ||
				png.readUInt32BE(20) < 1 ||
				png.readUInt32BE(20) > 72
			)
				throw new Error('Invalid button PNG')
			if (!controller.signal.aborted) entry.png = png.toString('base64')
		} catch {
			entry.retryAt = Date.now() + RETRY_MS
		} finally {
			clearTimeout(timer)
		}
	}
}
