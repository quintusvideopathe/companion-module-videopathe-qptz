import { combineRgb, type CompanionFeedbackDefinitions, type CompanionInputFieldDropdown } from '@companion-module/base'
import { MONITOR_MODES, ON_AIR_MODES, PARAM_SWITCHES, PARAMS, viewState } from './actions.js'
import type ModuleInstance from './main.js'
import { cameraParam, optionString, paramLevel, type QptzState } from './state.js'

const RED = combineRgb(220, 38, 38)
const GREEN = combineRgb(22, 163, 74)
const WHITE = combineRgb(255, 255, 255)

/** `active`, or a camera number (a string from the list, a number from an expression). */
type CameraValue = string | number
type CameraOptions = { camera: CameraValue }

export type FeedbacksSchema = {
	preset_thumbnail: {
		type: 'advanced'
		options: { camera: CameraValue; preset: string; enabled: boolean; label: boolean }
	}
	preset_image: { type: 'value'; options: { camera: CameraValue; preset: string } }
	param_level: { type: 'value'; options: { camera: CameraValue; param: string } }
	param_value: { type: 'value'; options: { camera: CameraValue; param: string } }
	speed_level: { type: 'value'; options: { axis: string } }
	compare_split_level: { type: 'value'; options: { target: string } }
	tally_state: { type: 'value'; options: CameraOptions }
	trajectory_progress: { type: 'value'; options: CameraOptions }
	connected: { type: 'boolean'; options: Record<string, never> }
	camera_selected: { type: 'boolean'; options: CameraOptions }
	camera_online: { type: 'boolean'; options: CameraOptions }
	camera_standby: { type: 'boolean'; options: CameraOptions }
	last_preset: { type: 'boolean'; options: { camera: CameraValue; preset: number } }
	preset_undo_available: { type: 'boolean'; options: CameraOptions }
	preset_locked: { type: 'boolean'; options: { camera: CameraValue; preset: number } }
	camera_deferred: { type: 'boolean'; options: CameraOptions }
	auto_focus: { type: 'boolean'; options: CameraOptions }
	precision_mode: { type: 'boolean'; options: Record<string, never> }
	store_mode: { type: 'boolean'; options: Record<string, never> }
	tally: { type: 'boolean'; options: { camera: CameraValue; state: string } }
	tally_color: { type: 'advanced'; options: CameraOptions }
	tally_forced: { type: 'boolean'; options: CameraOptions }
	trajectory_playing: { type: 'boolean'; options: { camera: CameraValue; trajectory: number } }
	main_view: { type: 'boolean'; options: { view: string } }
	monitor_view: { type: 'boolean'; options: { mode: string } }
	multiview_layout: { type: 'boolean'; options: { layout: string | number } }
	compare_camera: { type: 'boolean'; options: { target: string; side: string; camera: CameraValue } }
	output_open: { type: 'boolean'; options: Record<string, never> }
	decklink_output: { type: 'boolean'; options: { card: number } }
	output_view: { type: 'boolean'; options: { mode: string } }
	on_air_protection: { type: 'boolean'; options: { mode: string } }
	cue_current: { type: 'boolean'; options: { cue: number } }
	rundown_end: { type: 'boolean'; options: Record<string, never> }
	health_issue: { type: 'boolean'; options: Record<string, never> }
	camera_fault: { type: 'boolean'; options: CameraOptions }
	param_on: { type: 'boolean'; options: { camera: CameraValue; param: string } }
}

/**
 * Which part of the QPTZ state each feedback reads. QPTZ pushes its state up to 10 times a second
 * (camera latency, trajectory progress…), so a push only re-checks the groups whose inputs changed.
 * Every feedback must be listed: the Record type makes a missing one a compile error.
 */
export type FeedbackGroup = 'core' | 'params' | 'progress' | 'thumbnails'
export const FEEDBACK_GROUP: Record<keyof FeedbacksSchema, FeedbackGroup> = {
	preset_thumbnail: 'thumbnails',
	preset_image: 'thumbnails',
	param_level: 'params',
	param_value: 'params',
	param_on: 'params',
	trajectory_progress: 'progress',
	speed_level: 'core',
	compare_split_level: 'core',
	tally_state: 'core',
	connected: 'core',
	camera_selected: 'core',
	camera_online: 'core',
	camera_standby: 'core',
	last_preset: 'core',
	preset_undo_available: 'core',
	preset_locked: 'core',
	camera_deferred: 'core',
	auto_focus: 'core',
	precision_mode: 'core',
	store_mode: 'core',
	tally: 'core',
	tally_color: 'core',
	tally_forced: 'core',
	trajectory_playing: 'core',
	main_view: 'core',
	monitor_view: 'core',
	multiview_layout: 'core',
	compare_camera: 'core',
	output_open: 'core',
	decklink_output: 'core',
	output_view: 'core',
	on_air_protection: 'core',
	cue_current: 'core',
	rundown_end: 'core',
	health_issue: 'core',
	camera_fault: 'core',
}

/** State fields that change often and that no 'core' feedback reads. */
const VOLATILE_KEYS = new Set([
	'latency',
	'params',
	'trajectoryProgress',
	'trajectoryPoint',
	'presetThumbnails',
	'remoteCaps',
	'remoteRanges',
	'stopTick',
	'remote',
	'dashboard',
])

/** The inputs of a feedback group, as a string to compare with the previous push. */
export function feedbackSignature(group: FeedbackGroup, state: QptzState | null, connected: boolean): string {
	const active = state?.activeCamera?.index ?? null
	const cameras = state?.cameras ?? []
	switch (group) {
		case 'params':
			return JSON.stringify([active, cameras.map((camera) => [camera.index, camera.params ?? null])])
		case 'progress':
			return JSON.stringify([
				active,
				cameras.map((camera) => [camera.index, camera.trajectory ?? 0, camera.trajectoryProgress ?? null]),
			])
		case 'thumbnails':
			return JSON.stringify([
				connected,
				active,
				cameras.map((camera) => [
					camera.index,
					camera.id,
					camera.lastPreset,
					camera.presetThumbnails ?? null,
					camera.presetModes ?? null,
					camera.presetNames,
				]),
			])
		case 'core':
			return JSON.stringify([connected, state], (key, value: unknown) => (VOLATILE_KEYS.has(key) ? undefined : value))
	}
}

export function UpdateFeedbacks(self: ModuleInstance): void {
	const cameraOption = (includeActive: boolean): CompanionInputFieldDropdown<'camera'> => ({
		type: 'dropdown',
		id: 'camera',
		label: 'Camera',
		default: includeActive ? 'active' : '1',
		choices: self.cameraChoices(includeActive),
		allowCustom: true,
		tooltip: 'Camera number, or an expression giving one',
	})
	const findCamera = (value: unknown) => self.findCamera(value)
	const targetOption: CompanionInputFieldDropdown<'target'> = {
		type: 'dropdown',
		id: 'target',
		label: 'On',
		default: 'monitor',
		choices: [
			{ id: 'monitor', label: 'Interface monitor' },
			{ id: 'output', label: 'Display output' },
		],
	}

	const feedbacks: CompanionFeedbackDefinitions<FeedbacksSchema> = {
		preset_thumbnail: {
			type: 'advanced',
			name: 'Preset: saved thumbnail',
			description:
				'Enable preset thumbnails in the connection settings. Uses the saved capture for CAM or QPTZ recalls; 0 follows the last recalled preset. No live camera capture.',
			options: [
				cameraOption(true),
				{
					type: 'textinput',
					id: 'preset',
					label: 'Preset number (0 = last recalled)',
					default: '1',
					useVariables: true,
				},
				{ type: 'checkbox', id: 'enabled', label: 'Show image on this button', default: true },
				{ type: 'checkbox', id: 'label', label: 'Show preset number, CAM / QPTZ and name below image', default: false },
			],
			affectedProperties: ['png64', 'pngalignment', 'text', 'alignment', 'size', 'color'],
			unsubscribe: (feedback) => self.thumbnails.release(feedback.id),
			callback: async (feedback) => {
				if (!self.connected || self.config.presetThumbnails !== true || feedback.options.enabled === false) return {}
				const target = self.resolveCamera(feedback.options.camera)
				const number = self.resolveNumber(feedback.options.preset, 1)
				const camera = self.findCamera(target)
				const preset = number === 0 ? camera?.lastPreset : number
				if (!camera || !preset || !Number.isInteger(preset) || preset < 1 || preset > 255) return {}
				const baseUrl = self.baseUrl
				const png64 = baseUrl ? self.thumbnails.get(baseUrl, camera, preset, feedback.id) : undefined
				if (!png64) return {}
				const mode = camera.presetModes?.[String(preset)] === 'qptz' ? 'QPTZ' : 'CAM'
				return {
					png64,
					pngalignment: 'center:top',
					...(feedback.options.label === true
						? {
								text: `${preset} · ${mode}${camera.presetNames[String(preset)] ? `\n${camera.presetNames[String(preset)]}` : ''}`,
								alignment: 'center:bottom' as const,
								size: 14,
								color: WHITE,
							}
						: {}),
				}
			},
		},
		// ------------------------------------------------ value feedbacks (Companion 5)
		// Values for button elements (gauges, images, text) and feedback local variables.
		preset_image: {
			type: 'value',
			name: 'Value: saved preset thumbnail (image)',
			description:
				'PNG of the saved capture, for an image element ($(local:…) in expression mode). Empty when thumbnails are off in the connection settings or none is saved. 0 follows the last recalled preset.',
			options: [
				cameraOption(true),
				{
					type: 'textinput',
					id: 'preset',
					label: 'Preset number (0 = last recalled)',
					default: '1',
					useVariables: true,
				},
			],
			unsubscribe: (feedback) => self.thumbnails.release(feedback.id),
			callback: (feedback) => {
				if (!self.connected || self.config.presetThumbnails !== true) return ''
				const camera = self.findCamera(self.resolveCamera(feedback.options.camera))
				const number = self.resolveNumber(feedback.options.preset, 1)
				const preset = number === 0 ? camera?.lastPreset : number
				if (!camera || !preset || !Number.isInteger(preset) || preset < 1 || preset > 255) return ''
				const baseUrl = self.baseUrl
				const png64 = baseUrl ? self.thumbnails.get(baseUrl, camera, preset, feedback.id) : undefined
				return png64 ? `data:image/png;base64,${png64}` : ''
			},
		},
		param_level: {
			type: 'value',
			name: 'Value: image setting level (0–100 %, for gauges)',
			description:
				'Position of iris, pedestal, gain… in the range of the camera. Empty until QPTZ has read the setting.',
			options: [
				cameraOption(true),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'iris',
					choices: PARAMS.map(({ id, label }) => ({ id, label })),
					allowCustom: true,
				},
			],
			callback: (feedback) =>
				paramLevel(cameraParam(findCamera(feedback.options.camera), optionString(feedback.options.param).trim())),
		},
		param_value: {
			type: 'value',
			name: 'Value: image setting (raw value)',
			description: 'Value as QPTZ knows it (number, on / off as true / false, or a mode). Empty when unknown.',
			options: [
				cameraOption(true),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'iris',
					choices: [...PARAMS.map(({ id, label }) => ({ id, label })), ...PARAM_SWITCHES],
					allowCustom: true,
				},
			],
			callback: (feedback) =>
				cameraParam(findCamera(feedback.options.camera), optionString(feedback.options.param).trim())?.value ?? null,
		},
		speed_level: {
			type: 'value',
			name: 'Value: speed (%)',
			options: [
				{
					type: 'dropdown',
					id: 'axis',
					label: 'Axis',
					default: 'pt',
					choices: [
						{ id: 'pt', label: 'Global pan / tilt' },
						{ id: 'pan', label: 'Pan' },
						{ id: 'tilt', label: 'Tilt' },
						{ id: 'zoom', label: 'Zoom' },
						{ id: 'focus', label: 'Focus' },
					],
				},
			],
			callback: (feedback) => {
				const axis = optionString(feedback.options.axis)
				if (axis === 'pan' || axis === 'tilt' || axis === 'zoom' || axis === 'focus')
					return self.state?.speeds?.[axis] ?? null
				return self.state?.speed ?? null
			},
		},
		compare_split_level: {
			type: 'value',
			name: 'Value: colour matching wipe position (%)',
			options: [targetOption],
			callback: (feedback) =>
				(feedback.options.target === 'output' ? self.state?.output?.compare.split : self.state?.compare?.split) ?? null,
		},
		tally_state: {
			type: 'value',
			name: 'Value: tally of a camera (program / preview / off)',
			options: [cameraOption(true)],
			callback: (feedback) => findCamera(feedback.options.camera)?.tally ?? 'off',
		},
		trajectory_progress: {
			type: 'value',
			name: 'Value: trajectory progress (0–100 %, for gauges)',
			description: 'Progress of the trajectory playing on the camera. Empty when no trajectory plays.',
			options: [cameraOption(true)],
			callback: (feedback) => {
				const camera = findCamera(feedback.options.camera)
				const progress = camera?.trajectory ? camera.trajectoryProgress : null
				return typeof progress === 'number' && Number.isFinite(progress)
					? Math.round(Math.max(0, Math.min(1, progress)) * 100)
					: null
			},
		},
		connected: {
			type: 'boolean',
			name: 'Connected to QPTZ',
			defaultStyle: { bgcolor: combineRgb(21, 128, 61), color: combineRgb(255, 255, 255) },
			options: [],
			callback: () => self.connected,
		},
		camera_selected: {
			type: 'boolean',
			name: 'Camera is the selected one',
			defaultStyle: { bgcolor: combineRgb(22, 163, 74), color: combineRgb(255, 255, 255) },
			options: [cameraOption(false)],
			callback: (feedback) =>
				self.state?.activeCamera?.index === Number.parseInt(optionString(feedback.options.camera), 10),
		},
		camera_online: {
			type: 'boolean',
			name: 'Camera is online',
			defaultStyle: { color: combineRgb(74, 222, 128) },
			options: [cameraOption(true)],
			callback: (feedback) => !!findCamera(feedback.options.camera)?.connected,
		},
		camera_standby: {
			type: 'boolean',
			name: 'Camera is in standby',
			defaultStyle: { bgcolor: combineRgb(180, 83, 9), color: combineRgb(0, 0, 0) },
			options: [cameraOption(true)],
			callback: (feedback) => findCamera(feedback.options.camera)?.power === 'standby',
		},
		last_preset: {
			type: 'boolean',
			name: 'Preset was the last one recalled',
			defaultStyle: { bgcolor: combineRgb(37, 99, 235), color: combineRgb(255, 255, 255) },
			options: [
				cameraOption(true),
				{ type: 'number', id: 'preset', label: 'Preset number', default: 1, min: 1, max: 255 },
			],
			callback: (feedback) => findCamera(feedback.options.camera)?.lastPreset === Number(feedback.options.preset),
		},
		preset_undo_available: {
			type: 'boolean',
			name: 'Preset: an overwritten preset can be undone',
			defaultStyle: { bgcolor: combineRgb(217, 119, 6), color: combineRgb(255, 255, 255) },
			options: [cameraOption(true)],
			callback: (feedback) => {
				const undo = self.state?.presetUndo
				if (!undo) return false
				// "Active camera": an overwrite that can be undone on any camera.
				return feedback.options.camera === 'active' || findCamera(feedback.options.camera)?.index === undo.camera
			},
		},
		preset_locked: {
			type: 'boolean',
			name: 'Preset is locked in QPTZ',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: combineRgb(253, 224, 71) },
			options: [
				cameraOption(true),
				{ type: 'number', id: 'preset', label: 'Preset number', default: 1, min: 1, max: 255 },
			],
			callback: (feedback) =>
				!!findCamera(feedback.options.camera)?.lockedPresets?.includes(Number(feedback.options.preset)),
		},
		camera_deferred: {
			type: 'boolean',
			name: 'Show: a move waits for the camera to leave air (protection "defer")',
			defaultStyle: { bgcolor: combineRgb(217, 119, 6), color: combineRgb(0, 0, 0) },
			options: [cameraOption(true)],
			callback: (feedback) => !!findCamera(feedback.options.camera)?.deferred,
		},
		auto_focus: {
			type: 'boolean',
			name: 'Camera is in auto focus',
			defaultStyle: { bgcolor: combineRgb(37, 99, 235), color: combineRgb(255, 255, 255) },
			options: [cameraOption(true)],
			callback: (feedback) => findCamera(feedback.options.camera)?.autoFocus === true,
		},
		precision_mode: {
			type: 'boolean',
			name: 'Precision mode is on',
			defaultStyle: { bgcolor: combineRgb(245, 158, 11), color: combineRgb(0, 0, 0) },
			options: [],
			callback: () => !!self.state?.precision,
		},
		store_mode: {
			type: 'boolean',
			name: 'Store mode is on',
			defaultStyle: { bgcolor: combineRgb(220, 38, 38), color: combineRgb(255, 255, 255) },
			options: [],
			callback: () => !!self.state?.storeMode,
		},
		tally: {
			type: 'boolean',
			name: 'Tally: camera is on program / preview',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [
				cameraOption(true),
				{
					type: 'dropdown',
					id: 'state',
					label: 'Tally',
					default: 'program',
					choices: [
						{ id: 'program', label: 'Program (red)' },
						{ id: 'preview', label: 'Preview (green)' },
					],
				},
			],
			callback: (feedback) => findCamera(feedback.options.camera)?.tally === feedback.options.state,
		},
		tally_color: {
			type: 'advanced',
			name: 'Tally: colour the button (red on program, green on preview)',
			affectedProperties: ['bgcolor', 'color'],
			options: [cameraOption(true)],
			callback: (feedback) => {
				const tally = findCamera(feedback.options.camera)?.tally
				if (tally === 'program') return { bgcolor: RED, color: WHITE }
				if (tally === 'preview') return { bgcolor: GREEN, color: WHITE }
				return {}
			},
		},
		tally_forced: {
			type: 'boolean',
			name: 'Tally: forced from QPTZ (not from the mixer)',
			defaultStyle: { color: combineRgb(252, 211, 77) },
			options: [cameraOption(true)],
			callback: (feedback) => !!findCamera(feedback.options.camera)?.tallyForced,
		},
		trajectory_playing: {
			type: 'boolean',
			name: 'Trajectory is playing',
			defaultStyle: { bgcolor: combineRgb(16, 185, 129), color: combineRgb(0, 0, 0) },
			options: [
				cameraOption(true),
				{ type: 'number', id: 'trajectory', label: 'Trajectory number (0 = any)', default: 0, min: 0, max: 255 },
			],
			callback: (feedback) => {
				const playing = findCamera(feedback.options.camera)?.trajectory ?? 0
				const wanted = Number(feedback.options.trajectory) || 0
				return wanted === 0 ? playing > 0 : playing === wanted
			},
		},
		main_view: {
			type: 'boolean',
			name: 'View: Control / Vision screen shown',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'view',
					label: 'Screen',
					default: 'vision',
					choices: [
						{ id: 'pilot', label: 'Control' },
						{ id: 'vision', label: 'Vision' },
						{ id: 'dashboard', label: 'Dashboard' },
					],
				},
			],
			callback: (feedback) => (self.state?.mainView ?? 'pilot') === feedback.options.view,
		},
		monitor_view: {
			type: 'boolean',
			name: 'View: monitor mode is',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: WHITE },
			options: [{ type: 'dropdown', id: 'mode', label: 'Monitor', default: 'multi', choices: MONITOR_MODES }],
			callback: (feedback) => self.state?.view === viewState(optionString(feedback.options.mode)),
		},
		multiview_layout: {
			type: 'boolean',
			name: 'View: multiview layout is',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'layout',
					label: 'Layout',
					default: 'auto',
					choices: self.layoutChoices(false),
					allowCustom: true,
				},
			],
			callback: (feedback) => {
				const wanted = optionString(feedback.options.layout) === 'auto' ? 0 : Number(feedback.options.layout)
				return self.state?.layout?.index === wanted
			},
		},
		compare_camera: {
			type: 'boolean',
			name: 'Colour matching: camera is compared',
			defaultStyle: { bgcolor: combineRgb(14, 116, 144), color: WHITE },
			options: [
				targetOption,
				{
					type: 'dropdown',
					id: 'side',
					label: 'Side',
					default: 'right',
					choices: [
						{ id: 'left', label: 'Left' },
						{ id: 'right', label: 'Right (reference)' },
						{ id: 'any', label: 'Either side' },
					],
				},
				cameraOption(false),
			],
			callback: (feedback) => {
				const compare = feedback.options.target === 'output' ? self.state?.output?.compare : self.state?.compare
				const index = Number.parseInt(optionString(feedback.options.camera), 10)
				if (!compare) return false
				if (feedback.options.side === 'left') return compare.left === index
				if (feedback.options.side === 'right') return compare.right === index
				return compare.left === index || compare.right === index
			},
		},
		output_open: {
			type: 'boolean',
			name: 'Display output is open',
			defaultStyle: { bgcolor: GREEN, color: WHITE },
			options: [],
			callback: () => !!self.state?.output?.open,
		},
		decklink_output: {
			type: 'boolean',
			name: 'DeckLink output is playing',
			defaultStyle: { bgcolor: GREEN, color: WHITE },
			options: [
				{
					type: 'number',
					id: 'card',
					label: 'DeckLink card (1 = first card able to play out)',
					default: 1,
					min: 1,
					max: 16,
				},
			],
			callback: (feedback) =>
				!!self.state?.output?.decklink?.find((card) => card.index === Number(feedback.options.card))?.open,
		},
		output_view: {
			type: 'boolean',
			name: 'Display output shows',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Output shows',
					default: 'multi',
					choices: [{ id: 'same', label: 'Same as the interface monitor' }, ...MONITOR_MODES],
				},
			],
			callback: (feedback) => self.state?.output?.mode === viewState(optionString(feedback.options.mode)),
		},
		on_air_protection: {
			type: 'boolean',
			name: 'Show: protection of the cameras on air is',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [{ type: 'dropdown', id: 'mode', label: 'Protection', default: 'lock', choices: ON_AIR_MODES }],
			callback: (feedback) => (self.state?.onAir ?? 'off') === feedback.options.mode,
		},
		cue_current: {
			type: 'boolean',
			name: 'Show: cue is the current one of the rundown',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [{ type: 'number', id: 'cue', label: 'Cue number', default: 1, min: 1, max: 999 }],
			callback: (feedback) => self.state?.rundown?.current === Number(feedback.options.cue),
		},
		rundown_end: {
			type: 'boolean',
			name: 'Show: rundown finished (no next cue)',
			defaultStyle: { bgcolor: combineRgb(55, 65, 81), color: combineRgb(156, 163, 175) },
			options: [],
			callback: () => {
				const rundown = self.state?.rundown
				return !!rundown && rundown.count > 0 && rundown.current >= rundown.count
			},
		},
		health_issue: {
			type: 'boolean',
			name: 'Health: a camera is offline or reports a fault',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [],
			callback: () => {
				const health = self.state?.health
				return !!health && health.offline + health.errors > 0
			},
		},
		camera_fault: {
			type: 'boolean',
			name: 'Health: camera reports a hardware fault',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [cameraOption(true)],
			callback: (feedback) => !!findCamera(feedback.options.camera)?.hwError,
		},
		param_on: {
			type: 'boolean',
			name: 'Image: setting is on (auto iris, detail…)',
			defaultStyle: { bgcolor: combineRgb(37, 99, 235), color: WHITE },
			options: [
				cameraOption(true),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'irisAuto',
					choices: PARAM_SWITCHES,
					allowCustom: true,
				},
			],
			callback: (feedback) =>
				findCamera(feedback.options.camera)?.params?.[optionString(feedback.options.param)]?.value === true,
		},
	}

	self.setFeedbackDefinitions(feedbacks)
}
