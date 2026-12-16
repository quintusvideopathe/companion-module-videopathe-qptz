import type { CompanionVariableValues } from '@companion-module/base'
import { PARAMS } from './actions.js'
import type ModuleInstance from './main.js'
import { DECKLINK_SLOTS, formatLabel, type QptzCamera } from './state.js'

/** Variable ids depend on the number of cameras, scenes and image settings: any id, string values. */
export type VariablesSchema = CompanionVariableValues

/** Last value sent for each variable, per connection: only changed values are sent to Companion. */
const sentValues = new WeakMap<object, Map<string, string>>()

/** Forget what was sent, so the next update sends every value (after new definitions). */
export function ResetVariableCache(self: object): void {
	sentValues.delete(self)
}

/** Trajectory progress in % (0–100), or '' when no trajectory plays. */
function progressText(camera: QptzCamera | undefined): number | '' {
	const progress = camera?.trajectory ? camera.trajectoryProgress : null
	return typeof progress === 'number' && Number.isFinite(progress)
		? Math.round(Math.max(0, Math.min(1, progress)) * 100)
		: ''
}

const VIEW_NAMES: Record<string, string> = {
	single: 'single',
	multi: 'multiview',
	sideBySide: 'side by side',
	split: 'wipe',
	same: 'same as interface',
}

/** Display text of an image setting (`shutter` is `shutterStep` on Panasonic). */
function paramText(camera: QptzCamera | undefined, id: string): string {
	const params = camera?.params
	if (!params) return ''
	return (params[id] ?? (id === 'shutter' ? params.shutterStep : undefined))?.text ?? ''
}

export function UpdateVariableDefinitions(self: ModuleInstance): void {
	const definitions = [
		{ variableId: 'connection_status', name: 'Connection status' },
		{ variableId: 'active_camera', name: 'Active camera number' },
		{ variableId: 'active_camera_name', name: 'Active camera name' },
		{ variableId: 'active_last_preset', name: 'Last preset recalled on the active camera' },
		{ variableId: 'active_tally', name: 'Active camera tally (program / preview / off)' },
		{ variableId: 'active_trajectory', name: 'Trajectory playing on the active camera (0 = none)' },
		{ variableId: 'active_trajectory_progress', name: 'Progress of the trajectory playing on the active camera (%)' },
		{ variableId: 'camera_count', name: 'Number of cameras' },
		{ variableId: 'speed', name: 'Global pan / tilt speed (%)' },
		{ variableId: 'speed_pan', name: 'Pan speed (%)' },
		{ variableId: 'speed_tilt', name: 'Tilt speed (%)' },
		{ variableId: 'speed_zoom', name: 'Zoom speed (%)' },
		{ variableId: 'speed_focus', name: 'Focus speed (%)' },
		{ variableId: 'precision', name: 'Precision mode (on / off)' },
		{ variableId: 'store_mode', name: 'Store mode (on / off)' },
		{ variableId: 'gamepads', name: 'Connected game controllers' },
		{ variableId: 'main_view', name: 'Main screen (control / vision / dashboard)' },
		{ variableId: 'monitor', name: 'Monitor mode (single / multiview / side by side / wipe)' },
		{ variableId: 'layout', name: 'Multiview layout name' },
		{ variableId: 'compare_left', name: 'Compared camera, left (number)' },
		{ variableId: 'compare_right', name: 'Compared camera, right / reference (number)' },
		{ variableId: 'compare_split', name: 'Wipe position (%)' },
		{ variableId: 'mixer_status', name: 'Tally mixer connection status' },
		{ variableId: 'output_status', name: 'Display output (open / closed)' },
		{ variableId: 'output_display', name: 'Display used by the output' },
		{ variableId: 'output_mode', name: 'What the output shows' },
		{ variableId: 'output_layout', name: 'Output multiview layout' },
		{ variableId: 'output_compare_left', name: 'Output compared camera, left' },
		{ variableId: 'output_compare_right', name: 'Output compared camera, right' },
		{ variableId: 'output_compare_split', name: 'Output wipe position (%)' },
		{ variableId: 'decklink_count', name: 'DeckLink cards able to play out' },
		{ variableId: 'scene_count', name: 'Number of scenes' },
		{ variableId: 'cue_current', name: 'Rundown: current cue number (0 = not started)' },
		{ variableId: 'cue_count', name: 'Rundown: number of cues' },
		{ variableId: 'cue_title', name: 'Rundown: current cue title' },
		{ variableId: 'cue_next', name: 'Rundown: next cue title (played by GO)' },
		{ variableId: 'on_air_protection', name: 'Protection of the cameras on air (off / gentle / defer / lock)' },
		{
			variableId: 'preset_undo',
			name: 'Preset store that can be undone (e.g. "2·5": camera 2, preset 5), empty if none',
		},
		{ variableId: 'cameras_offline', name: 'Health: number of cameras offline' },
		{ variableId: 'camera_faults', name: 'Health: number of cameras reporting a fault' },
	]
	for (let index = 1; index <= self.sceneSlots; index += 1) {
		definitions.push({ variableId: `scene_${index}_name`, name: `Scene ${index} name` })
	}
	for (let index = 1; index <= DECKLINK_SLOTS; index += 1) {
		definitions.push(
			{ variableId: `decklink_${index}_name`, name: `DeckLink card ${index} name` },
			{ variableId: `decklink_${index}_status`, name: `DeckLink card ${index} output (playing / stopped / busy)` },
			{ variableId: `decklink_${index}_format`, name: `DeckLink card ${index} format (1080i 50…)` },
		)
	}
	for (const param of PARAMS) {
		definitions.push({ variableId: `active_${param.variable}`, name: `Active camera ${param.label.toLowerCase()}` })
	}
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		definitions.push(
			{ variableId: `cam_${index}_name`, name: `Camera ${index} name` },
			{ variableId: `cam_${index}_status`, name: `Camera ${index} status` },
			{ variableId: `cam_${index}_last_preset`, name: `Camera ${index} last preset recalled` },
			{ variableId: `cam_${index}_tally`, name: `Camera ${index} tally (program / preview / off)` },
			{ variableId: `cam_${index}_trajectory`, name: `Camera ${index} trajectory playing (0 = none)` },
			{ variableId: `cam_${index}_trajectory_progress`, name: `Camera ${index} trajectory progress (%)` },
			{ variableId: `cam_${index}_fault`, name: `Camera ${index} hardware fault (empty when fine)` },
			{ variableId: `cam_${index}_latency`, name: `Camera ${index} response time (ms)` },
		)
		for (const param of PARAMS) {
			definitions.push({
				variableId: `cam_${index}_${param.variable}`,
				name: `Camera ${index} ${param.label.toLowerCase()}`,
			})
		}
	}
	// Module API 2.x: definitions keyed by variable id.
	self.setVariableDefinitions(Object.fromEntries(definitions.map(({ variableId, name }) => [variableId, { name }])))
}

export function UpdateVariableValues(self: ModuleInstance): void {
	const state = self.state
	const active = state?.cameras.find((camera) => camera.index === state.activeCamera?.index)
	const values: CompanionVariableValues = {
		connection_status: self.connected ? 'connected' : 'disconnected',
		active_camera: state?.activeCamera?.index ?? '',
		active_camera_name: state?.activeCamera?.name ?? '',
		active_last_preset: active?.lastPreset ?? '',
		active_tally: active?.tally ?? '',
		active_trajectory: active?.trajectory ?? '',
		active_trajectory_progress: progressText(active),
		camera_count: state?.cameras.length ?? 0,
		speed: state?.speed ?? '',
		speed_pan: state?.speeds?.pan ?? '',
		speed_tilt: state?.speeds?.tilt ?? '',
		speed_zoom: state?.speeds?.zoom ?? '',
		speed_focus: state?.speeds?.focus ?? '',
		precision: state?.precision ? 'on' : 'off',
		store_mode: state?.storeMode ? 'on' : 'off',
		gamepads: state?.gamepads.join(', ') ?? '',
		main_view:
			state?.mainView === 'vision' || state?.mainView === 'dashboard' ? state.mainView : state ? 'control' : '',
		monitor: state?.view ? (VIEW_NAMES[state.view] ?? state.view) : '',
		layout: state?.layout?.name ?? '',
		compare_left: state?.compare?.left ?? '',
		compare_right: state?.compare?.right ?? '',
		compare_split: state?.compare?.split ?? '',
		mixer_status: state?.mixer ? (state.mixer.kind === 'none' ? 'off' : state.mixer.status) : '',
		output_status: state?.output ? (state.output.open ? 'open' : 'closed') : '',
		output_display: state?.output?.display ?? '',
		output_mode: state?.output ? (VIEW_NAMES[state.output.mode] ?? state.output.mode) : '',
		output_layout: state?.output?.layout ?? '',
		output_compare_left: state?.output?.compare.left ?? '',
		output_compare_right: state?.output?.compare.right ?? '',
		output_compare_split: state?.output?.compare.split ?? '',
		decklink_count: state?.output?.decklink?.length ?? '',
		scene_count: state?.scenes?.length ?? '',
		cue_current: state?.rundown?.current ?? '',
		cue_count: state?.rundown?.count ?? '',
		cue_title: state?.rundown?.title ?? '',
		cue_next: state?.rundown?.next ?? '',
		on_air_protection: state?.onAir ?? '',
		preset_undo: state?.presetUndo ? `${state.presetUndo.camera ?? ''}·${state.presetUndo.preset}` : '',
		cameras_offline: state?.health?.offline ?? '',
		camera_faults: state?.health?.errors ?? '',
	}
	for (let index = 1; index <= self.sceneSlots; index += 1) {
		values[`scene_${index}_name`] = state?.scenes?.find((scene) => scene.index === index)?.name ?? ''
	}
	for (let index = 1; index <= DECKLINK_SLOTS; index += 1) {
		const card = state?.output?.decklink?.find((item) => item.index === index)
		values[`decklink_${index}_name`] = card?.name ?? ''
		values[`decklink_${index}_status`] = !card ? '' : card.open ? 'playing' : card.busy ? 'busy' : 'stopped'
		values[`decklink_${index}_format`] = card ? formatLabel(card.format) : ''
	}
	for (const param of PARAMS) values[`active_${param.variable}`] = paramText(active, param.id)
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		const camera = state?.cameras.find((item) => item.index === index)
		values[`cam_${index}_name`] = camera?.name ?? ''
		values[`cam_${index}_status`] = !camera
			? ''
			: camera.power === 'standby'
				? 'standby'
				: camera.connected
					? 'online'
					: 'offline'
		values[`cam_${index}_last_preset`] = camera?.lastPreset ?? ''
		values[`cam_${index}_tally`] = camera?.tally ?? ''
		values[`cam_${index}_trajectory`] = camera?.trajectory ?? ''
		values[`cam_${index}_trajectory_progress`] = progressText(camera)
		values[`cam_${index}_fault`] = camera?.hwError ?? ''
		values[`cam_${index}_latency`] = camera?.latency ?? ''
		for (const param of PARAMS) values[`cam_${index}_${param.variable}`] = paramText(camera, param.id)
	}
	let sent = sentValues.get(self)
	if (!sent) {
		sent = new Map()
		sentValues.set(self, sent)
	}
	const changed: CompanionVariableValues = {}
	let count = 0
	for (const [id, value] of Object.entries(values)) {
		const text = JSON.stringify(value ?? null)
		if (sent.get(id) === text) continue
		sent.set(id, text)
		changed[id] = value
		count += 1
	}
	if (count) self.setVariableValues(changed)
}
