/** State pushed by QPTZ on its WebSocket (`/ws`) and returned by `GET /api/state`. */

export type TallyState = 'program' | 'preview' | 'off'
export type MonitorMode = 'single' | 'multi' | 'sideBySide' | 'split'
export type OutputMode = MonitorMode | 'same'

/** Image setting value as last read from (or sent to) the camera, with a display text. */
export interface QptzParam {
	value: number | string | boolean
	text: string
	/** Range of a continuous setting (QPTZ 2026.11 with the Companion 5 module), for gauges. */
	min?: number
	max?: number
}

/** Image setting of a camera (`shutter` is `shutterStep` on Panasonic). */
export function cameraParam(camera: QptzCamera | undefined, id: string): QptzParam | undefined {
	const params = camera?.params
	if (!params) return undefined
	return params[id] ?? (id === 'shutter' ? params.shutterStep : undefined)
}

/** Position of a continuous setting in its range, 0–100 %, or null when unknown. */
export function paramLevel(param: QptzParam | undefined): number | null {
	if (!param || typeof param.value !== 'number' || typeof param.min !== 'number' || typeof param.max !== 'number')
		return null
	if (param.max <= param.min) return null
	const level = ((param.value - param.min) / (param.max - param.min)) * 100
	return Math.round(Math.max(0, Math.min(100, level)) * 10) / 10
}

/** Two compared cameras (camera numbers) and the wipe position (%). */
export interface QptzCompare {
	left: number | null
	right: number | null
	followActive: boolean
	split: number
}

export interface QptzCamera {
	index: number
	id: string
	name: string
	protocol: string
	host: string
	color?: string
	connected: boolean
	power: 'on' | 'standby' | null
	autoFocus: boolean | null
	lastPreset: number | null
	presetCount: number
	presetNames: Record<string, string>
	/** Saved image revisions only; actual small PNGs are fetched on demand. */
	presetThumbnails?: Record<string, string>
	presetModes?: Record<string, 'camera' | 'qptz'>
	/** Fields below come from QPTZ 2026.11 (V2 / V3): optional for older versions. */
	tally?: TallyState
	tallyForced?: boolean
	/** Number of the trajectory being played (0 = none). */
	trajectory?: number
	/** Progress of the trajectory being played, 0–1 (QPTZ 2026.12), null when none plays. */
	trajectoryProgress?: number | null
	/** Last point reached by the trajectory being played (QPTZ 2026.12), null when none plays. */
	trajectoryPoint?: number | null
	trajectories?: { number: number; name: string }[]
	/** Image settings known by QPTZ (read while shown in QPTZ, or after a change). */
	params?: Record<string, QptzParam>
	/** Fault reported by the camera itself (Panasonic: fan, temperature, motor…), null when fine. */
	hwError?: string | null
	/** Presets locked in QPTZ (no store, no delete). */
	lockedPresets?: number[]
	/** On-air protection "defer": move waiting for the camera to leave air (label), else null. */
	deferred?: string | null
	/** Round trip of the last poll (ms), null when offline. */
	latency?: number | null
}

export type OnAirProtection = 'off' | 'gentle' | 'defer' | 'lock'

/** Rundown position: `current` is 1-based (0 = not started). */
export interface QptzRundown {
	current: number
	count: number
	title: string
	next: string
}

export interface QptzState {
	app: 'QPTZ'
	activeCamera: { index: number; id: string; name: string } | null
	cameras: QptzCamera[]
	speed: number
	precision: boolean
	storeMode: boolean
	gamepads: string[]
	speeds?: Record<'pan' | 'tilt' | 'zoom' | 'focus', number>
	view?: MonitorMode
	mainView?: 'pilot' | 'vision' | 'dashboard'
	mixer?: { kind: string; status: string }
	/** Interface multiview layout: index 0 = automatic layout. */
	layout?: { index: number; name: string }
	layouts?: { index: number; name: string }[]
	compare?: QptzCompare
	/** Multi-camera scenes (QPTZ 2026.11 V4). */
	scenes?: { index: number; name: string }[]
	rundown?: QptzRundown
	onAir?: OnAirProtection
	/** Last overwritten preset that can still be undone (camera 1.., preset), else null. */
	presetUndo?: { camera: number | null; preset: number } | null
	health?: { offline: number; errors: number }
	output?: {
		open: boolean
		display: number | null
		mode: OutputMode
		layout: string
		camera: 'active' | number | null
		compare: QptzCompare
		displays: number
		/** DeckLink cards able to play out, in the order of /api/output/decklink/…/n. */
		decklink?: QptzDeckLinkOutput[]
	}
}

export interface QptzDeckLinkOutput {
	index: number
	name: string
	open: boolean
	/** Format played by the card: 1080i50, 1080p25, 720p50, 2160p25… */
	format: string
	/** Held by another output. */
	busy: boolean
}

/** Variables and presets exist for the first cards; actions accept any number. */
export const DECKLINK_SLOTS = 4

/** "1080i 50", "1080p 59.94": how operators name these formats. */
export function formatLabel(format: string): string {
	const match = /^(720|1080|2160)([pi])(\d+)$/.exec(format)
	if (!match) return format
	const rate = ({ '2398': '23.98', '2997': '29.97', '5994': '59.94' } as Record<string, string>)[match[3]] ?? match[3]
	return `${match[1]}${match[2]} ${rate}`
}

/** DeckLink output formats, as QPTZ names them (HD and UHD). */
export const DECKLINK_FORMATS = [
	'720p50',
	'720p5994',
	'720p60',
	'1080i50',
	'1080i5994',
	'1080i60',
	'1080p2398',
	'1080p24',
	'1080p25',
	'1080p2997',
	'1080p30',
	'1080p50',
	'1080p5994',
	'1080p60',
	'2160p2398',
	'2160p24',
	'2160p25',
	'2160p2997',
	'2160p30',
	'2160p50',
	'2160p5994',
	'2160p60',
]

export type CameraTarget = 'active' | number

/** Text of an option value: options are JSON values in module API 2.x, objects fall back. */
export function optionString(value: unknown, fallback = ''): string {
	if (typeof value === 'string') return value
	if (typeof value === 'number' || typeof value === 'boolean') return String(value)
	return fallback
}

export function isQptzState(value: unknown): value is QptzState {
	return (
		!!value &&
		typeof value === 'object' &&
		(value as { app?: unknown }).app === 'QPTZ' &&
		Array.isArray((value as { cameras?: unknown }).cameras)
	)
}

/** Converts a `#rrggbb` color into Companion's packed RGB number. */
export function hexToRgb(hex: string | undefined, fallback: number): number {
	const match = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')
	return match ? Number.parseInt(match[1], 16) : fallback
}

/** API path prefix for a camera (`/api` for the active one, `/api/camera/n` otherwise). */
export function cameraPrefix(target: CameraTarget): string {
	return target === 'active' ? '/api' : `/api/camera/${target}`
}

export function presetPath(target: CameraTarget, preset: number, store = false): string {
	const base = target === 'active' ? `/api/preset/${preset}` : `/api/camera/${target}/preset/${preset}`
	return store ? `${base}/store` : base
}

export function movePath(
	target: CameraTarget,
	motion: Partial<Record<'pan' | 'tilt' | 'zoom' | 'focus', number>>,
	duration?: number,
): string {
	const query = new URLSearchParams()
	for (const [axis, value] of Object.entries(motion)) {
		if (value !== undefined) query.set(axis, String(Math.round(Math.max(-100, Math.min(100, value)))))
	}
	if (duration && duration > 0) query.set('duration', String(Math.round(duration)))
	return `${cameraPrefix(target)}/move?${query.toString()}`
}
