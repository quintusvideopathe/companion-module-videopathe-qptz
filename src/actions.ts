import type {
	CompanionActionDefinitions,
	CompanionInputFieldDropdown,
	CompanionInputFieldNumber,
} from '@companion-module/base'
import type ModuleInstance from './main.js'
import { cameraPrefix, DECKLINK_FORMATS, formatLabel, movePath, optionString, presetPath } from './state.js'

export const DIRECTIONS = {
	up: { label: 'Up', pan: 0, tilt: 1 },
	down: { label: 'Down', pan: 0, tilt: -1 },
	left: { label: 'Left', pan: -1, tilt: 0 },
	right: { label: 'Right', pan: 1, tilt: 0 },
	'up-left': { label: 'Up left', pan: -1, tilt: 1 },
	'up-right': { label: 'Up right', pan: 1, tilt: 1 },
	'down-left': { label: 'Down left', pan: -1, tilt: -1 },
	'down-right': { label: 'Down right', pan: 1, tilt: -1 },
} as const

export type Direction = keyof typeof DIRECTIONS

/** Direction from an option value (`up` when unknown). */
function directionOf(value: unknown): (typeof DIRECTIONS)[Direction] {
	for (const [id, direction] of Object.entries(DIRECTIONS)) if (id === value) return direction
	return DIRECTIONS.up
}

const AXES = ['pan', 'tilt', 'zoom', 'focus'] as const

/** `active`, or a camera number (a string from the list, a number from an expression). */
type CameraValue = string | number
type CameraOptions = { camera: CameraValue }
type NoOptions = Record<string, never>

export type ActionsSchema = {
	select_camera: { options: CameraOptions }
	next_camera: { options: NoOptions }
	previous_camera: { options: NoOptions }
	recall_preset: { options: { camera: CameraValue; preset: string } }
	store_preset: { options: { camera: CameraValue; preset: string } }
	undo_preset_store: { options: CameraOptions }
	store_mode: { options: { value: string } }
	move: { options: { camera: CameraValue; direction: string; speed: number } }
	lens: { options: { camera: CameraValue; control: string; speed: number } }
	stop: { options: CameraOptions }
	nudge: { options: { camera: CameraValue; axis: string; sign: string; speed: number; duration: number } }
	camera_action: { options: { camera: CameraValue; action: string } }
	speed_set: { options: { speed: number } }
	speed_step: { options: { direction: string } }
	precision: { options: { value: string } }
	stop_all: { options: NoOptions }
	speed_axis: { options: { axis: string; mode: string; speed: number } }
	tally: { options: { camera: CameraValue; state: string } }
	trajectory: { options: { camera: CameraValue; trajectory: string } }
	trajectory_stop: { options: CameraOptions }
	main_view: { options: { view: string } }
	monitor_view: { options: { mode: string } }
	multiview_layout: { options: { layout: string | number } }
	compare_cameras: { options: { target: string; left: CameraValue; right: CameraValue } }
	compare_split: { options: { target: string; mode: string; value: number } }
	output: { options: { value: string } }
	decklink_output: { options: { card: number; value: string } }
	decklink_format: { options: { card: number; format: string } }
	output_view: { options: { mode: string } }
	output_layout: { options: { layout: string | number } }
	output_camera: { options: CameraOptions }
	param_step: { options: { camera: CameraValue; param: string; direction: string; steps: number } }
	param_set: { options: { camera: CameraValue; param: string; value: string } }
	param_switch: { options: { camera: CameraValue; param: string; value: string } }
	scene_recall: { options: { scene: string | number } }
	rundown: { options: { command: string } }
	rundown_jump: { options: { cue: string } }
	on_air_protection: { options: { mode: string } }
	param_trigger: { options: { camera: CameraValue; param: string } }
}

const CAMERA_ACTIONS = [
	{ id: 'home', label: 'Home position' },
	{ id: 'afToggle', label: 'Focus: auto / manual toggle' },
	{ id: 'afAuto', label: 'Focus: auto' },
	{ id: 'afManual', label: 'Focus: manual' },
	{ id: 'afOnePush', label: 'Focus: one-push AF' },
	{ id: 'irisUp', label: 'Iris: open (+)' },
	{ id: 'irisDown', label: 'Iris: close (−)' },
	{ id: 'irisAutoToggle', label: 'Iris: auto / manual toggle' },
	{ id: 'irisAuto', label: 'Iris: auto' },
	{ id: 'irisManual', label: 'Iris: manual' },
	{ id: 'gainUp', label: 'Gain +' },
	{ id: 'gainDown', label: 'Gain −' },
	{ id: 'awbOnePush', label: 'White balance: one-push' },
	{ id: 'tallyToggle', label: 'Red tally toggle' },
	{ id: 'presetNext', label: 'Next preset' },
	{ id: 'presetPrev', label: 'Previous preset' },
	{ id: 'powerOn', label: 'Power on' },
	{ id: 'powerOff', label: 'Standby' },
]

const SWITCH_CHOICES = [
	{ id: 'toggle', label: 'Toggle' },
	{ id: 'on', label: 'On' },
	{ id: 'off', label: 'Off' },
]

/** Image settings with a value (iris, pedestals, gains…). `shutter` works on Panasonic and VISCA. */
export const PARAMS = [
	{ id: 'iris', label: 'Iris', short: 'IRIS', variable: 'iris' },
	{ id: 'masterPed', label: 'Master pedestal', short: 'M.PED', variable: 'master_ped' },
	{ id: 'rGain', label: 'R gain', short: 'R GAIN', variable: 'r_gain' },
	{ id: 'bGain', label: 'B gain', short: 'B GAIN', variable: 'b_gain' },
	{ id: 'rPed', label: 'R pedestal', short: 'R PED', variable: 'r_ped' },
	{ id: 'gPed', label: 'G pedestal', short: 'G PED', variable: 'g_ped' },
	{ id: 'bPed', label: 'B pedestal', short: 'B PED', variable: 'b_ped' },
	{ id: 'gain', label: 'Gain', short: 'GAIN', variable: 'gain' },
	{ id: 'shutter', label: 'Shutter speed', short: 'SHUTTER', variable: 'shutter' },
	{ id: 'nd', label: 'ND filter', short: 'ND', variable: 'nd' },
	{ id: 'colorTemp', label: 'Colour temperature', short: 'TEMP', variable: 'color_temp' },
	{ id: 'pictureLevel', label: 'Picture level (auto iris)', short: 'LEVEL', variable: 'picture_level' },
	{ id: 'chroma', label: 'Chroma level', short: 'CHROMA', variable: 'chroma' },
	{ id: 'masterDetail', label: 'Master detail', short: 'DETAIL', variable: 'master_detail' },
	{ id: 'gamma', label: 'Gamma', short: 'GAMMA', variable: 'gamma' },
	{ id: 'kneePoint', label: 'Knee point', short: 'KNEE', variable: 'knee_point' },
	{ id: 'whiteClipLevel', label: 'White clip level', short: 'W.CLIP', variable: 'white_clip' },
] as const

/** On / off image settings. */
export const PARAM_SWITCHES = [
	{ id: 'irisAuto', label: 'Auto iris' },
	{ id: 'detail', label: 'Detail' },
	{ id: 'whiteClip', label: 'White clip' },
	{ id: 'backlight', label: 'Backlight compensation (VISCA)' },
	{ id: 'expCompOn', label: 'Exposure compensation (VISCA)' },
]

/** One-shot image actions. */
export const PARAM_TRIGGERS = [
	{ id: 'awb', label: 'Auto white balance (AWB)' },
	{ id: 'abb', label: 'Auto black balance (ABB)' },
]

export const MONITOR_MODES = [
	{ id: 'single', label: 'Controlled camera full size' },
	{ id: 'multi', label: 'Multiview' },
	{ id: 'side', label: 'Two cameras side by side' },
	{ id: 'split', label: 'Wipe (split screen)' },
]

/** API name of a monitor mode (`side`) ↔ state name (`sideBySide`). */
export const viewState = (mode: string): string => (mode === 'side' ? 'sideBySide' : mode)

export const ON_AIR_MODES = [
	{ id: 'off', label: 'Off (cameras on air move freely)' },
	{ id: 'gentle', label: 'Gentle (slowed down, presets need a second press)' },
	{ id: 'defer', label: 'Defer (slowed down, presets start when the camera leaves air)' },
	{ id: 'lock', label: 'Locked (cameras on air do not move)' },
]

const TARGET_CHOICES = [
	{ id: 'monitor', label: 'Interface monitor' },
	{ id: 'output', label: 'Display output' },
]

export function UpdateActions(self: ModuleInstance): void {
	const cameraOption = (includeActive = true): CompanionInputFieldDropdown<'camera'> => ({
		type: 'dropdown',
		id: 'camera',
		label: 'Camera',
		default: includeActive ? 'active' : '1',
		choices: self.cameraChoices(includeActive),
		allowCustom: true,
		tooltip: 'Camera number, or a Companion variable',
	})
	const speedOption = (defaultValue = 50): CompanionInputFieldNumber<'speed'> => ({
		type: 'number',
		id: 'speed',
		label: 'Speed (%)',
		default: defaultValue,
		min: 1,
		max: 100,
		range: true,
	})

	const actions: CompanionActionDefinitions<ActionsSchema> = {
		select_camera: {
			name: 'Camera: select',
			options: [cameraOption(false)],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				if (camera !== 'active') await self.send(`/api/camera/select/${camera}`, context.signal)
			},
		},
		next_camera: {
			name: 'Camera: next',
			options: [],
			callback: async (_action, context) => self.send('/api/camera/next', context.signal),
		},
		previous_camera: {
			name: 'Camera: previous',
			options: [],
			callback: async (_action, context) => self.send('/api/camera/previous', context.signal),
		},
		recall_preset: {
			name: 'Preset: recall',
			options: [
				cameraOption(),
				{ type: 'textinput', id: 'preset', label: 'Preset number', default: '1', useVariables: true },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const preset = Math.max(1, Math.round(self.resolveNumber(action.options.preset, 1)))
				await self.send(presetPath(camera, preset), context.signal)
			},
		},
		store_preset: {
			name: 'Preset: store current position',
			options: [
				cameraOption(),
				{ type: 'textinput', id: 'preset', label: 'Preset number', default: '1', useVariables: true },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const preset = Math.max(1, Math.round(self.resolveNumber(action.options.preset, 1)))
				await self.send(presetPath(camera, preset, true), context.signal)
			},
		},
		undo_preset_store: {
			name: 'Preset: undo the last store (QPTZ moves back, stores again, returns)',
			description:
				'Within a minute of overwriting a known preset. "Active camera" undoes the last overwrite on any camera.',
			options: [cameraOption()],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(camera === 'active' ? '/api/preset/undo' : `/api/camera/${camera}/preset/undo`, context.signal)
			},
		},
		store_mode: {
			name: 'Preset: store mode (next recall stores instead)',
			options: [{ type: 'dropdown', id: 'value', label: 'Store mode', default: 'toggle', choices: SWITCH_CHOICES }],
			callback: async (action, context) =>
				self.send(`/api/store-mode/${optionString(action.options.value)}`, context.signal),
		},
		move: {
			name: 'PTZ: move (hold) — stop on release with "PTZ: stop"',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'direction',
					label: 'Direction',
					default: 'up',
					choices: Object.entries(DIRECTIONS).map(([id, value]) => ({ id, label: value.label })),
				},
				speedOption(),
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const direction = directionOf(action.options.direction)
				const speed = Number(action.options.speed) || 50
				await self.send(movePath(camera, { pan: direction.pan * speed, tilt: direction.tilt * speed }), context.signal)
			},
		},
		lens: {
			name: 'Lens: zoom / focus (hold) — stop on release with "PTZ: stop"',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'control',
					label: 'Control',
					default: 'zoom-in',
					choices: [
						{ id: 'zoom-in', label: 'Zoom in (tele)' },
						{ id: 'zoom-out', label: 'Zoom out (wide)' },
						{ id: 'focus-far', label: 'Focus far' },
						{ id: 'focus-near', label: 'Focus near' },
					],
				},
				speedOption(),
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const speed = Number(action.options.speed) || 50
				const control = optionString(action.options.control)
				const motion = control.startsWith('zoom')
					? { zoom: control === 'zoom-in' ? speed : -speed }
					: { focus: control === 'focus-far' ? speed : -speed }
				await self.send(movePath(camera, motion), context.signal)
			},
		},
		stop: {
			name: 'PTZ: stop movement',
			options: [cameraOption()],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`${cameraPrefix(camera)}/move/stop`, context.signal)
			},
		},
		nudge: {
			name: 'PTZ: nudge (short move — for rotary encoders)',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'axis',
					label: 'Axis',
					default: 'pan',
					choices: [
						{ id: 'pan', label: 'Pan' },
						{ id: 'tilt', label: 'Tilt' },
						{ id: 'zoom', label: 'Zoom' },
						{ id: 'focus', label: 'Focus' },
					],
				},
				{
					type: 'dropdown',
					id: 'sign',
					label: 'Direction',
					default: '1',
					choices: [
						{ id: '1', label: 'Positive (right / up / tele / far)' },
						{ id: '-1', label: 'Negative (left / down / wide / near)' },
					],
				},
				speedOption(40),
				{ type: 'number', id: 'duration', label: 'Duration (ms)', default: 150, min: 30, max: 2000 },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const axis = AXES.find((item) => item === action.options.axis) ?? 'pan'
				const value = (Number(action.options.sign) || 1) * (Number(action.options.speed) || 40)
				await self.send(movePath(camera, { [axis]: value }, Number(action.options.duration) || 150), context.signal)
			},
		},
		camera_action: {
			name: 'Camera: lens / exposure / system action',
			options: [
				cameraOption(),
				{ type: 'dropdown', id: 'action', label: 'Action', default: 'home', choices: CAMERA_ACTIONS },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`${cameraPrefix(camera)}/action/${optionString(action.options.action)}`, context.signal)
			},
		},
		speed_set: {
			name: 'Speed: set global pan / tilt speed',
			options: [speedOption(70)],
			callback: async (action, context) =>
				self.send(`/api/speed/${Math.round(Number(action.options.speed) || 70)}`, context.signal),
		},
		speed_step: {
			name: 'Speed: up / down',
			options: [
				{
					type: 'dropdown',
					id: 'direction',
					label: 'Direction',
					default: 'up',
					choices: [
						{ id: 'up', label: 'Faster (+10 %)' },
						{ id: 'down', label: 'Slower (−10 %)' },
					],
				},
			],
			callback: async (action, context) =>
				self.send(`/api/speed/${action.options.direction === 'down' ? 'down' : 'up'}`, context.signal),
		},
		precision: {
			name: 'Speed: precision mode',
			options: [{ type: 'dropdown', id: 'value', label: 'Precision mode', default: 'toggle', choices: SWITCH_CHOICES }],
			callback: async (action, context) =>
				self.send(`/api/precision/${optionString(action.options.value)}`, context.signal),
		},
		stop_all: {
			name: 'STOP all cameras',
			options: [],
			callback: async (_action, context) => self.send('/api/stop', context.signal),
		},
		speed_axis: {
			name: 'Speed: set / raise / lower one axis',
			options: [
				{
					type: 'dropdown',
					id: 'axis',
					label: 'Axis',
					default: 'pt',
					choices: [
						{ id: 'pt', label: 'Pan + tilt' },
						{ id: 'pan', label: 'Pan' },
						{ id: 'tilt', label: 'Tilt' },
						{ id: 'zoom', label: 'Zoom' },
						{ id: 'focus', label: 'Focus' },
						{ id: 'all', label: 'All axes' },
					],
				},
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Change',
					default: 'set',
					// Read by the speed field visibility: never an expression.
					disableAutoExpression: true,
					choices: [
						{ id: 'set', label: 'Set to' },
						{ id: 'up', label: 'Faster (+10 %)' },
						{ id: 'down', label: 'Slower (−10 %)' },
					],
				},
				{ ...speedOption(70), isVisibleExpression: `$(options:mode) == 'set'` },
			],
			callback: async (action, context) => {
				const mode = optionString(action.options.mode)
				const value = mode === 'set' ? String(Math.round(Number(action.options.speed) || 70)) : mode
				await self.send(`/api/speed/${optionString(action.options.axis)}/${value}`, context.signal)
			},
		},
		tally: {
			name: 'Tally: force program / preview (or back to the mixer)',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'state',
					label: 'Tally',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Program on / off (toggle)' },
						{ id: 'program', label: 'Program (red)' },
						{ id: 'preview', label: 'Preview (green)' },
						{ id: 'off', label: 'Off' },
						{ id: 'release', label: 'Back to the mixer (release)' },
					],
				},
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`${cameraPrefix(camera)}/tally/${optionString(action.options.state)}`, context.signal)
			},
		},
		trajectory: {
			name: 'Trajectory: play / stop',
			options: [
				cameraOption(),
				{ type: 'textinput', id: 'trajectory', label: 'Trajectory number', default: '1', useVariables: true },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const trajectory = Math.max(1, Math.round(self.resolveNumber(action.options.trajectory, 1)))
				await self.send(`${cameraPrefix(camera)}/trajectory/${trajectory}`, context.signal)
			},
		},
		trajectory_stop: {
			name: 'Trajectory: stop',
			options: [cameraOption()],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`${cameraPrefix(camera)}/trajectory/stop`, context.signal)
			},
		},
		main_view: {
			name: 'View: Control / Vision / Dashboard screen',
			options: [
				{
					type: 'dropdown',
					id: 'view',
					label: 'Screen',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'pilot', label: 'Control (PTZ)' },
						{ id: 'vision', label: 'Vision (image settings of every camera)' },
						{ id: 'dashboard', label: 'Dashboard (custom control pages)' },
					],
				},
			],
			callback: async (action, context) => self.send(`/api/main/${optionString(action.options.view)}`, context.signal),
		},
		monitor_view: {
			name: 'View: monitor mode',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Monitor',
					default: 'multi',
					choices: [...MONITOR_MODES, { id: 'toggle', label: 'Multiview / single camera (toggle)' }],
				},
			],
			callback: async (action, context) => self.send(`/api/view/${optionString(action.options.mode)}`, context.signal),
		},
		multiview_layout: {
			name: 'View: multiview layout',
			options: [
				{
					type: 'dropdown',
					id: 'layout',
					label: 'Layout',
					default: 'auto',
					choices: self.layoutChoices(false),
					allowCustom: true,
					tooltip: '"auto" or the number of a custom layout (1, 2…)',
				},
			],
			callback: async (action, context) =>
				self.send(`/api/multiview/layout/${optionString(action.options.layout).trim()}`, context.signal),
		},
		compare_cameras: {
			name: 'Colour matching: compared cameras (side by side / wipe)',
			options: [
				{ type: 'dropdown', id: 'target', label: 'On', default: 'monitor', choices: TARGET_CHOICES },
				{
					...cameraOption(),
					id: 'left',
					label: 'Left camera',
					tooltip: '"Active camera" follows the controlled camera',
				},
				{ ...cameraOption(false), id: 'right', label: 'Right camera (reference)', default: '1' },
			],
			callback: async (action, context) => {
				const left = self.resolveCamera(action.options.left)
				const right = self.resolveCamera(action.options.right)
				const base = action.options.target === 'output' ? '/api/output/compare' : '/api/compare'
				await self.send(`${base}/${left}/${right === 'active' ? '' : right}`, context.signal)
			},
		},
		compare_split: {
			name: 'Colour matching: wipe position',
			options: [
				{ type: 'dropdown', id: 'target', label: 'On', default: 'monitor', choices: TARGET_CHOICES },
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Change',
					default: 'set',
					choices: [
						{ id: 'set', label: 'Set to' },
						{ id: 'step', label: 'Move by' },
					],
				},
				{ type: 'number', id: 'value', label: 'Position / step (%)', default: 50, min: -100, max: 100 },
			],
			callback: async (action, context) => {
				const output = action.options.target === 'output'
				const current = (output ? self.state?.output?.compare.split : self.state?.compare?.split) ?? 50
				const value = Number(action.options.value) || 0
				const split = Math.max(0, Math.min(100, action.options.mode === 'step' ? current + value : value))
				await self.send(`${output ? '/api/output/compare' : '/api/compare'}/split/${split}`, context.signal)
			},
		},
		output: {
			name: 'Display output: open / close',
			options: [
				{
					type: 'dropdown',
					id: 'value',
					label: 'Output',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'open', label: 'Open (last display used)' },
						{ id: 'close', label: 'Close' },
					],
				},
			],
			callback: async (action, context) =>
				self.send(`/api/output/${optionString(action.options.value)}`, context.signal),
		},
		decklink_output: {
			name: 'DeckLink output: start / stop',
			description: 'Plays the output view on a DeckLink card, set like a display in the QPTZ Output panel.',
			options: [
				{
					type: 'number',
					id: 'card',
					label: 'DeckLink card (1 = first card able to play out)',
					default: 1,
					min: 1,
					max: 16,
				},
				{
					type: 'dropdown',
					id: 'value',
					label: 'Output',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'open', label: 'Start' },
						{ id: 'close', label: 'Stop' },
					],
				},
			],
			callback: async (action, context) =>
				self.send(
					`/api/output/decklink/${optionString(action.options.value)}/${Math.max(1, Math.round(Number(action.options.card) || 1))}`,
					context.signal,
				),
		},
		decklink_format: {
			name: 'DeckLink output: format',
			description: 'Picture size and rate of the card; the card must accept the format.',
			options: [
				{
					type: 'number',
					id: 'card',
					label: 'DeckLink card (1 = first card able to play out)',
					default: 1,
					min: 1,
					max: 16,
				},
				{
					type: 'dropdown',
					id: 'format',
					label: 'Format',
					default: '1080i50',
					choices: DECKLINK_FORMATS.map((id) => ({ id, label: formatLabel(id) })),
				},
			],
			callback: async (action, context) =>
				self.send(
					`/api/output/decklink/format/${optionString(action.options.format)}/${Math.max(1, Math.round(Number(action.options.card) || 1))}`,
					context.signal,
				),
		},
		output_view: {
			name: 'Display output: what it shows',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Output shows',
					default: 'multi',
					choices: [{ id: 'same', label: 'Same as the interface monitor' }, ...MONITOR_MODES],
				},
			],
			callback: async (action, context) =>
				self.send(`/api/output/view/${optionString(action.options.mode)}`, context.signal),
		},
		output_layout: {
			name: 'Display output: multiview layout',
			options: [
				{
					type: 'dropdown',
					id: 'layout',
					label: 'Layout',
					default: 'same',
					choices: self.layoutChoices(true),
					allowCustom: true,
					tooltip: '"same", "auto" or the number of a custom layout (1, 2…)',
				},
			],
			callback: async (action, context) =>
				self.send(`/api/output/layout/${optionString(action.options.layout).trim()}`, context.signal),
		},
		output_camera: {
			name: 'Display output: camera shown alone',
			options: [cameraOption()],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`/api/output/camera/${camera}`, context.signal)
			},
		},
		param_step: {
			name: 'Image: raise / lower a setting (iris, pedestal, gains…)',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'iris',
					choices: PARAMS.map(({ id, label }) => ({ id, label })),
					allowCustom: true,
					tooltip: 'QPTZ setting id (see QPTZ → image settings)',
				},
				{
					type: 'dropdown',
					id: 'direction',
					label: 'Direction',
					default: 'up',
					choices: [
						{ id: 'up', label: 'Up (+)' },
						{ id: 'down', label: 'Down (−)' },
					],
				},
				{ type: 'number', id: 'steps', label: 'Steps', default: 1, min: 1, max: 50 },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const steps = Math.max(1, Math.round(Number(action.options.steps) || 1))
				const direction = action.options.direction === 'down' ? 'down' : 'up'
				await self.send(
					`${cameraPrefix(camera)}/param/${optionString(action.options.param).trim()}/${direction}${steps > 1 ? `?steps=${steps}` : ''}`,
					context.signal,
				)
			},
		},
		param_set: {
			name: 'Image: set a setting to a value',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'masterPed',
					choices: PARAMS.map(({ id, label }) => ({ id, label })),
					allowCustom: true,
				},
				{
					type: 'textinput',
					id: 'value',
					label: 'Value',
					default: '0',
					useVariables: true,
					tooltip: 'In the unit shown by QPTZ (iris %, pedestal −200…200, K for temperature…)',
				},
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				const value = self.resolveNumber(action.options.value, Number.NaN)
				if (!Number.isFinite(value)) return
				await self.send(
					`${cameraPrefix(camera)}/param/${optionString(action.options.param).trim()}/set/${value}`,
					context.signal,
				)
			},
		},
		param_switch: {
			name: 'Image: switch a setting on / off (auto iris, detail…)',
			options: [
				cameraOption(),
				{
					type: 'dropdown',
					id: 'param',
					label: 'Setting',
					default: 'irisAuto',
					choices: PARAM_SWITCHES,
					allowCustom: true,
				},
				{ type: 'dropdown', id: 'value', label: 'State', default: 'toggle', choices: SWITCH_CHOICES },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(
					`${cameraPrefix(camera)}/param/${optionString(action.options.param).trim()}/${optionString(action.options.value)}`,
					context.signal,
				)
			},
		},
		scene_recall: {
			name: 'Show: recall a scene (several cameras at once)',
			options: [
				{
					type: 'dropdown',
					id: 'scene',
					label: 'Scene',
					default: '1',
					choices: self.sceneChoices(),
					allowCustom: true,
					tooltip: 'Scene number, or a Companion variable',
				},
			],
			callback: async (action, context) => {
				const scene = Math.max(1, Math.round(self.resolveNumber(action.options.scene, 1)))
				await self.send(`/api/scene/${scene}`, context.signal)
			},
		},
		rundown: {
			name: 'Show: rundown (GO, previous, replay, back to start)',
			options: [
				{
					type: 'dropdown',
					id: 'command',
					label: 'Command',
					default: 'next',
					choices: [
						{ id: 'next', label: 'GO (next cue)' },
						{ id: 'previous', label: 'Previous cue' },
						{ id: 'replay', label: 'Replay the current cue' },
						{ id: 'reset', label: 'Back to the start (nothing played)' },
					],
				},
			],
			callback: async (action, context) =>
				self.send(`/api/cue/${optionString(action.options.command)}`, context.signal),
		},
		rundown_jump: {
			name: 'Show: play a given cue of the rundown',
			options: [{ type: 'textinput', id: 'cue', label: 'Cue number', default: '1', useVariables: true }],
			callback: async (action, context) => {
				const cue = Math.max(1, Math.round(self.resolveNumber(action.options.cue, 1)))
				await self.send(`/api/cue/${cue}`, context.signal)
			},
		},
		on_air_protection: {
			name: 'Show: protection of the cameras on air',
			options: [
				{
					type: 'dropdown',
					id: 'mode',
					label: 'Protection',
					default: 'lock',
					choices: [...ON_AIR_MODES, { id: 'cycle', label: 'Cycle off → gentle → defer → locked' }],
				},
			],
			callback: async (action, context) => {
				let mode = optionString(action.options.mode)
				if (mode === 'cycle') {
					const order = ['off', 'gentle', 'defer', 'lock']
					mode = order[(order.indexOf(self.state?.onAir ?? 'off') + 1) % order.length]
				}
				await self.send(`/api/onair/${mode}`, context.signal)
			},
		},
		param_trigger: {
			name: 'Image: auto white / black balance',
			options: [
				cameraOption(),
				{ type: 'dropdown', id: 'param', label: 'Action', default: 'awb', choices: PARAM_TRIGGERS },
			],
			callback: async (action, context) => {
				const camera = self.resolveCamera(action.options.camera)
				await self.send(`${cameraPrefix(camera)}/param/${optionString(action.options.param)}`, context.signal)
			},
		},
	}

	self.setActionDefinitions(actions)
}
