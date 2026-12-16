import {
	ButtonGraphicsDecorationType,
	combineRgb,
	type CompanionLayeredButtonPresetDefinition,
	type CompanionFeedbackLocalVariable,
	type CompanionPresetDefinitions,
	type CompanionPresetGroup,
	type CompanionPresetSection,
	type CompanionSimplePresetDefinition,
	type SomeButtonGraphicsElement,
	type SomePresetActionEntry,
} from '@companion-module/base'
import { DIRECTIONS, PARAMS, type Direction } from './actions.js'
import type ModuleInstance from './main.js'
import type { ModuleSchema } from './main.js'
import type { FeedbacksSchema } from './feedbacks.js'
import { DECKLINK_SLOTS, hexToRgb } from './state.js'

const WHITE = combineRgb(255, 255, 255)
const BLACK = combineRgb(0, 0, 0)
const DARK = combineRgb(31, 41, 55)
const BLUE = combineRgb(30, 64, 175)
const RED = combineRgb(185, 28, 28)
const AMBER = combineRgb(180, 83, 9)
const VIOLET = combineRgb(91, 33, 182)
const EMERALD = combineRgb(16, 185, 129)
const SKY = combineRgb(3, 105, 161)
const TEAL = combineRgb(15, 118, 110)
const RED_DARK = combineRgb(127, 29, 29)
const GREEN_DARK = combineRgb(21, 128, 61)
const YELLOW = combineRgb(253, 224, 71)

type PresetActions = SomePresetActionEntry<ModuleSchema>[]
type PresetFeedbacks = CompanionSimplePresetDefinition<ModuleSchema>['feedbacks']

/**
 * Where each preset is shown: "Section" or "Section/Group". Module API 2.x describes the
 * preset list as sections (and groups) separately from the presets themselves.
 */
const placement = new WeakMap<object, string>()

function placed<T extends object>(category: string, preset: T): T {
	placement.set(preset, category)
	return preset
}

const slug = (text: string): string =>
	text
		.normalize('NFD')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.toLowerCase()

/** Sections in order of first use; a "Section/Group" category becomes a group inside its section. */
function presetStructure(presets: CompanionPresetDefinitions<ModuleSchema>): CompanionPresetSection<ModuleSchema>[] {
	const sections = new Map<string, { direct: string[]; groups: Map<string, string[]> }>()
	for (const [id, preset] of Object.entries(presets)) {
		const category = preset ? placement.get(preset) : undefined
		if (!category) continue
		const [sectionName, groupName] = category.split('/')
		let section = sections.get(sectionName)
		if (!section) sections.set(sectionName, (section = { direct: [], groups: new Map() }))
		if (!groupName) {
			section.direct.push(id)
			continue
		}
		const group = section.groups.get(groupName) ?? []
		group.push(id)
		section.groups.set(groupName, group)
	}
	return [...sections].map(([name, { direct, groups }]) => {
		const definitions: CompanionPresetGroup<ModuleSchema>[] = [...groups].map(([groupName, ids]) => ({
			// Group ids stay stable when a camera is renamed ("Camera 2 · Desk" → camera-2).
			id: slug(`${name}-${groupName.split(' · ')[0]}`),
			type: 'simple',
			name: groupName,
			presets: ids,
		}))
		if (direct.length && definitions.length)
			definitions.unshift({ id: slug(`${name}-main`), type: 'simple', name, presets: direct })
		return { id: slug(name), name, definitions: definitions.length ? definitions : direct }
	})
}

const ARROWS: Record<Direction, string> = {
	up: '⬆',
	down: '⬇',
	left: '⬅',
	right: '➡',
	'up-left': '⬉',
	'up-right': '⬈',
	'down-left': '⬋',
	'down-right': '⬊',
}

function button(
	category: string,
	name: string,
	text: string,
	bgcolor: number,
	down: PresetActions,
	up: PresetActions = [],
	feedbacks: PresetFeedbacks = [],
	color = WHITE,
): CompanionSimplePresetDefinition<ModuleSchema> {
	return placed(category, {
		type: 'simple',
		name,
		style: { text, size: 'auto', color, bgcolor },
		steps: [{ down, up }],
		feedbacks,
	})
}

/** Stream Deck + dial: rotation runs the left / right actions, pressing runs the press actions. */
function dial(
	category: string,
	name: string,
	text: string,
	bgcolor: number,
	rotateLeft: PresetActions,
	rotateRight: PresetActions,
	press: PresetActions = [],
	feedbacks: PresetFeedbacks = [],
): CompanionSimplePresetDefinition<ModuleSchema> {
	// Companion turns rotary actions on by itself when a step has rotate_left / rotate_right.
	return placed(category, {
		type: 'simple',
		name,
		style: { text, size: 'auto', color: WHITE, bgcolor },
		steps: [{ down: press, up: [], rotate_left: rotateLeft, rotate_right: rotateRight }],
		feedbacks,
	})
}

/** Feedback values shown by a gauge dial: a local variable computed from a module value feedback. */
/** A value feedback driving a gauge: its id and options, typed together. */
type GaugeFeedback =
	CompanionFeedbackLocalVariable<FeedbacksSchema> extends infer Entry
		? Entry extends unknown
			? Omit<Entry, 'variableType' | 'variableName' | 'headline'>
			: never
		: never

interface GaugeSource {
	level: GaugeFeedback
	min: number
	max: number
	/** Draw from the middle (pedestal, wipe…) rather than from the minimum. */
	centred?: boolean
}

/**
 * Companion 5 dial: name, live value, and a gauge of the setting under the text. The original
 * flat dial stays as the alternative, for anything that cannot draw layered buttons.
 */
function gaugeDial(
	fallback: CompanionSimplePresetDefinition<ModuleSchema>,
	label: string,
	readout: string,
	bgcolor: number,
	gauge: GaugeSource,
	gaugeColor: number,
	feedbacks: CompanionLayeredButtonPresetDefinition<ModuleSchema>['feedbacks'] = [],
): CompanionPresetDefinitions<ModuleSchema>[string] {
	const elements: SomeButtonGraphicsElement<undefined>[] = [
		{ type: 'box', id: 'background', name: 'Background', x: 0, y: 0, width: 100, height: 100, color: bgcolor },
		{
			type: 'text',
			id: 'label',
			name: 'Label',
			x: 4,
			y: 4,
			width: 92,
			height: 30,
			text: label,
			fontsize: 100,
			fontsizeAllowShrink: true,
			weight: 'bold',
			color: WHITE,
			halign: 'center',
			valign: 'center',
		},
		{
			type: 'text',
			id: 'readout',
			name: 'Value',
			x: 4,
			y: 36,
			width: 92,
			height: 34,
			text: readout,
			fontsize: 100,
			fontsizeAllowShrink: true,
			color: WHITE,
			halign: 'center',
			valign: 'center',
		},
		{
			type: 'gauge',
			id: 'gauge',
			name: 'Gauge',
			x: 8,
			y: 76,
			width: 84,
			height: 16,
			orientation: 'horizontal',
			value: { isExpression: true, value: '$(local:level)' },
			min: gauge.min,
			max: gauge.max,
			...(gauge.centred ? { origin: (gauge.min + gauge.max) / 2 } : {}),
			fillEnabled: true,
			trackStyle: 'dimmed',
			trackAmount: 33,
			markerEnabled: true,
			markerColor: WHITE,
			stops: [{ value: gauge.min, color: gaugeColor, gradient: false }],
		},
	]
	const layered: CompanionLayeredButtonPresetDefinition<ModuleSchema> = {
		type: 'layered',
		name: fallback.name,
		keywords: ['gauge', 'dial', 'encoder', 'rotary'],
		canvas: { decoration: ButtonGraphicsDecorationType.None },
		localVariables: [{ variableType: 'feedback', variableName: 'level', headline: 'Gauge value', ...gauge.level }],
		elements,
		steps: fallback.steps,
		feedbacks,
	}
	return placed(placement.get(fallback) ?? 'Other', { type: 'alternatives' as const, variants: [layered, fallback] })
}

/**
 * Companion 5 preset recall: the saved thumbnail as an image element with the number under it, or
 * the plain title when there is no image (thumbnails off, nothing saved). Fallback: the flat button.
 */
function thumbnailButton(
	fallback: CompanionSimplePresetDefinition<ModuleSchema>,
	camera: string,
	preset: number,
	title: string,
	caption: string,
): CompanionPresetDefinitions<ModuleSchema>[string] {
	const textColour = (id: string) => [override(id, 'color', YELLOW)]
	// Preset 0 (last recalled) only shows the image.
	const recallFeedbacks: CompanionLayeredButtonPresetDefinition<ModuleSchema>['feedbacks'] =
		preset > 0
			? [
					{
						feedbackId: 'last_preset',
						options: { camera, preset },
						styleOverrides: [override('background', 'color', BLUE)],
					},
					{ feedbackId: 'store_mode', options: {}, styleOverrides: [override('background', 'color', RED)] },
					{
						// Locked in QPTZ: store mode has no effect on this preset.
						feedbackId: 'preset_locked',
						options: { camera, preset },
						styleOverrides: [...textColour('title'), ...textColour('caption')],
					},
				]
			: []
	const layered: CompanionLayeredButtonPresetDefinition<ModuleSchema> = {
		type: 'layered',
		name: fallback.name,
		keywords: ['thumbnail', 'image', 'preset', 'recall'],
		canvas: { decoration: ButtonGraphicsDecorationType.None },
		localVariables: [
			{
				variableType: 'feedback',
				variableName: 'image',
				feedbackId: 'preset_image',
				options: { camera, preset: String(preset) },
				headline: 'Saved preset thumbnail',
			},
		],
		elements: [
			{ type: 'box', id: 'background', name: 'Background', x: 0, y: 0, width: 100, height: 100, color: DARK },
			{
				type: 'image',
				id: 'thumbnail',
				name: 'Thumbnail',
				x: 0,
				y: 0,
				width: 100,
				height: 74,
				base64Image: { isExpression: true, value: '$(local:image)' },
				fillMode: 'fit',
			},
			{
				type: 'text',
				id: 'title',
				name: 'Title (no image)',
				enabled: { isExpression: true, value: '!$(local:image)' },
				x: 4,
				y: 4,
				width: 92,
				height: 92,
				text: title,
				fontsize: 100,
				fontsizeAllowShrink: true,
				weight: 'bold',
				color: WHITE,
				halign: 'center',
				valign: 'center',
			},
			{
				type: 'text',
				id: 'caption',
				name: 'Caption (under the image)',
				enabled: { isExpression: true, value: '!!$(local:image)' },
				x: 2,
				y: 75,
				width: 96,
				height: 24,
				text: caption,
				fontsize: 100,
				fontsizeAllowShrink: true,
				weight: 'bold',
				color: WHITE,
				halign: 'center',
				valign: 'center',
			},
		],
		steps: fallback.steps,
		feedbacks: recallFeedbacks,
	}
	return placed(placement.get(fallback) ?? 'Other', { type: 'alternatives' as const, variants: [layered, fallback] })
}

/** Override of a layered element property, while a boolean feedback is true. */
const override = (elementId: string, elementProperty: string, value: number | boolean | string) => ({
	elementId,
	elementProperty,
	override: { isExpression: false as const, value },
})

export function UpdatePresets(self: ModuleInstance): void {
	const v = (name: string) => `$(videopathe-qptz:${name})`
	const presets: CompanionPresetDefinitions<ModuleSchema> = {}

	// ---------------------------------------------------------------- cameras
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		const camera = self.state?.cameras.find((item) => item.index === index)
		presets[`camera_${index}`] = button(
			'Cameras',
			`Select camera ${index}`,
			`${index}\n${v(`cam_${index}_name`)}`,
			DARK,
			[{ actionId: 'select_camera', options: { camera: String(index) } }],
			[],
			[
				{
					feedbackId: 'camera_selected',
					options: { camera: String(index) },
					style: { bgcolor: hexToRgb(camera?.color, combineRgb(22, 163, 74)), color: WHITE },
				},
				{ feedbackId: 'camera_standby', options: { camera: String(index) }, style: { bgcolor: AMBER, color: BLACK } },
			],
		)
	}
	presets.camera_previous = button('Cameras', 'Previous camera', '◀ CAM', DARK, [
		{ actionId: 'previous_camera', options: {} },
	])
	presets.camera_next = button('Cameras', 'Next camera', 'CAM ▶', DARK, [{ actionId: 'next_camera', options: {} }])
	presets.active_camera = button(
		'Cameras',
		'Active camera (display)',
		`CAM ${v('active_camera')}\n${v('active_camera_name')}`,
		BLACK,
		[],
		[],
		[{ feedbackId: 'connected', options: {}, isInverted: true, style: { bgcolor: RED, color: WHITE } }],
	)

	// ---------------------------------------------------------------- presets
	for (let preset = 1; preset <= 16; preset += 1) {
		presets[`preset_${preset}`] = thumbnailButton(
			button(
				'Presets (active camera)',
				`Recall preset ${preset}`,
				`PRESET\n${preset}`,
				DARK,
				[{ actionId: 'recall_preset', options: { camera: 'active', preset: String(preset) } }],
				[],
				[
					{ feedbackId: 'last_preset', options: { camera: 'active', preset }, style: { bgcolor: BLUE, color: WHITE } },
					{
						feedbackId: 'preset_thumbnail',
						options: { camera: 'active', preset: String(preset), enabled: true, label: true },
					},
					{ feedbackId: 'store_mode', options: {}, style: { bgcolor: RED, color: WHITE } },
					// Locked in QPTZ: store mode has no effect on this preset.
					{
						feedbackId: 'preset_locked',
						options: { camera: 'active', preset },
						style: { color: combineRgb(253, 224, 71) },
					},
				],
			),
			'active',
			preset,
			`PRESET\n${preset}`,
			`PRESET ${preset}`,
		)
	}
	presets.last_preset_image = thumbnailButton(
		button(
			'Presets (active camera)',
			'Last recalled preset (image)',
			`LAST PRESET\n${v('active_last_preset')}`,
			DARK,
			[],
			[],
			[{ feedbackId: 'preset_thumbnail', options: { camera: 'active', preset: '0', enabled: true, label: true } }],
		),
		'active',
		0,
		`LAST PRESET\n${v('active_last_preset')}`,
		`LAST ${v('active_last_preset')}`,
	)
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		const camera = self.state?.cameras.find((item) => item.index === index)
		const count = Math.min(255, Math.max(16, camera?.presetCount ?? 16))
		for (let preset = 1; preset <= count; preset += 1) {
			const target = String(index)
			presets[`camera_${index}_preset_${preset}`] = button(
				`Presets per camera/Camera ${index}${camera?.name ? ` · ${camera.name.replaceAll('/', '∕')}` : ''}`,
				`Camera ${index}: recall preset ${preset}`,
				`${index} · PRESET\n${preset}`,
				DARK,
				[{ actionId: 'recall_preset', options: { camera: target, preset: String(preset) } }],
				[],
				[
					{ feedbackId: 'last_preset', options: { camera: target, preset }, style: { bgcolor: BLUE, color: WHITE } },
					{
						feedbackId: 'preset_thumbnail',
						options: { camera: target, preset: String(preset), enabled: true, label: true },
					},
					{ feedbackId: 'store_mode', options: {}, style: { bgcolor: RED, color: WHITE } },
					{
						feedbackId: 'preset_locked',
						options: { camera: target, preset },
						style: { color: combineRgb(253, 224, 71) },
					},
				],
			)
		}
	}
	presets.undo_preset_store = button(
		'Presets (active camera)',
		'Undo the last preset store',
		`UNDO\n${v('preset_undo')}`,
		DARK,
		[{ actionId: 'undo_preset_store', options: { camera: 'active' } }],
		[],
		[{ feedbackId: 'preset_undo_available', options: { camera: 'active' }, style: { bgcolor: AMBER, color: WHITE } }],
	)
	presets.store_mode = button(
		'Presets (active camera)',
		'Store mode (toggle)',
		'STORE\nMODE',
		DARK,
		[{ actionId: 'store_mode', options: { value: 'toggle' } }],
		[],
		[{ feedbackId: 'store_mode', options: {}, style: { bgcolor: RED, color: WHITE } }],
	)
	presets.preset_prev = button('Presets (active camera)', 'Previous preset', '◀ PRESET', DARK, [
		{ actionId: 'camera_action', options: { camera: 'active', action: 'presetPrev' } },
	])
	presets.preset_next = button('Presets (active camera)', 'Next preset', 'PRESET ▶', DARK, [
		{ actionId: 'camera_action', options: { camera: 'active', action: 'presetNext' } },
	])

	// ---------------------------------------------------------------- PTZ (hold)
	for (const [direction, info] of Object.entries(DIRECTIONS) as [Direction, (typeof DIRECTIONS)[Direction]][]) {
		presets[`move_${direction}`] = button(
			'PTZ (hold)',
			`Move ${info.label.toLowerCase()} (hold)`,
			ARROWS[direction],
			BLUE,
			[{ actionId: 'move', options: { camera: 'active', direction, speed: 50 } }],
			[{ actionId: 'stop', options: { camera: 'active' } }],
		)
	}
	const lens = [
		['zoom-in', 'ZOOM\nIN'],
		['zoom-out', 'ZOOM\nOUT'],
		['focus-far', 'FOCUS\nFAR'],
		['focus-near', 'FOCUS\nNEAR'],
	] as const
	for (const [control, text] of lens) {
		presets[`lens_${control}`] = button(
			'PTZ (hold)',
			`${control} (hold)`,
			text,
			VIOLET,
			[{ actionId: 'lens', options: { camera: 'active', control, speed: 50 } }],
			[{ actionId: 'stop', options: { camera: 'active' } }],
		)
	}
	presets.home = button('PTZ (hold)', 'Home', 'HOME', DARK, [
		{ actionId: 'camera_action', options: { camera: 'active', action: 'home' } },
	])
	presets.stop_all = button('PTZ (hold)', 'STOP all cameras', 'STOP', RED, [{ actionId: 'stop_all', options: {} }])

	// ---------------------------------------------------------------- dials (Stream Deck +)
	const nudge = (axis: string, sign: number): PresetActions => [
		{ actionId: 'nudge', options: { camera: 'active', axis, sign: String(sign), speed: 40, duration: 150 } },
	]
	const cam = (action: string): PresetActions => [{ actionId: 'camera_action', options: { camera: 'active', action } }]

	presets.dial_pan = dial(
		'Dials (Stream Deck +)',
		'Pan dial (press = home)',
		'PAN',
		BLUE,
		nudge('pan', -1),
		nudge('pan', 1),
		cam('home'),
	)
	presets.dial_tilt = dial('Dials (Stream Deck +)', 'Tilt dial', 'TILT', BLUE, nudge('tilt', -1), nudge('tilt', 1))
	presets.dial_zoom = dial('Dials (Stream Deck +)', 'Zoom dial', 'ZOOM', VIOLET, nudge('zoom', -1), nudge('zoom', 1))
	presets.dial_focus = dial(
		'Dials (Stream Deck +)',
		'Focus dial (press = one-push AF)',
		'FOCUS',
		VIOLET,
		nudge('focus', -1),
		nudge('focus', 1),
		cam('afOnePush'),
	)
	presets.dial_iris = dial(
		'Dials (Stream Deck +)',
		'Iris dial (press = auto / manual)',
		'IRIS',
		AMBER,
		cam('irisDown'),
		cam('irisUp'),
		cam('irisAutoToggle'),
	)
	presets.dial_speed = gaugeDial(
		dial(
			'Dials (Stream Deck +)',
			'Speed dial (press = precision)',
			`SPEED\n${v('speed')} %`,
			DARK,
			[{ actionId: 'speed_step', options: { direction: 'down' } }],
			[{ actionId: 'speed_step', options: { direction: 'up' } }],
			[{ actionId: 'precision', options: { value: 'toggle' } }],
			[{ feedbackId: 'precision_mode', options: {}, style: { bgcolor: AMBER, color: BLACK } }],
		),
		'SPEED',
		`${v('speed')} %`,
		DARK,
		{ level: { feedbackId: 'speed_level', options: { axis: 'pt' } }, min: 0, max: 100 },
		SKY,
		[
			{
				feedbackId: 'precision_mode',
				options: {},
				styleOverrides: [override('background', 'color', AMBER), override('label', 'text', 'PRECISION')],
			},
		],
	)
	presets.dial_camera = dial(
		'Dials (Stream Deck +)',
		'Camera dial',
		`CAM ${v('active_camera')}\n${v('active_camera_name')}`,
		DARK,
		[{ actionId: 'previous_camera', options: {} }],
		[{ actionId: 'next_camera', options: {} }],
	)

	// ---------------------------------------------------------------- lens & exposure
	presets.af_toggle = button(
		'Lens & exposure',
		'AF auto / manual',
		'AF\nAUTO/MAN',
		DARK,
		cam('afToggle'),
		[],
		[{ feedbackId: 'auto_focus', options: { camera: 'active' }, style: { bgcolor: BLUE, color: WHITE } }],
	)
	presets.af_one_push = button('Lens & exposure', 'One-push AF', 'ONE\nPUSH AF', DARK, cam('afOnePush'))
	presets.iris_up = button('Lens & exposure', 'Iris +', 'IRIS +', DARK, cam('irisUp'))
	presets.iris_down = button('Lens & exposure', 'Iris −', 'IRIS −', DARK, cam('irisDown'))
	presets.iris_auto = button('Lens & exposure', 'Iris auto / manual', 'IRIS\nAUTO/MAN', DARK, cam('irisAutoToggle'))
	presets.gain_up = button('Lens & exposure', 'Gain +', 'GAIN +', DARK, cam('gainUp'))
	presets.gain_down = button('Lens & exposure', 'Gain −', 'GAIN −', DARK, cam('gainDown'))
	presets.awb = button('Lens & exposure', 'One-push white balance', 'AWB', DARK, cam('awbOnePush'))
	presets.tally = button('Lens & exposure', 'Red tally toggle', 'TALLY', RED, cam('tallyToggle'))

	// ---------------------------------------------------------------- speed
	presets.speed_down = button('Speed', 'Speed −10 %', 'SPEED −', DARK, [
		{ actionId: 'speed_step', options: { direction: 'down' } },
	])
	presets.speed_up = button('Speed', 'Speed +10 %', 'SPEED +', DARK, [
		{ actionId: 'speed_step', options: { direction: 'up' } },
	])
	presets.speed_show = button('Speed', 'Speed (display)', `SPEED\n${v('speed')} %`, BLACK, [])
	presets.precision = button(
		'Speed',
		'Precision mode (toggle)',
		'PRECISION',
		DARK,
		[{ actionId: 'precision', options: { value: 'toggle' } }],
		[],
		[{ feedbackId: 'precision_mode', options: {}, style: { bgcolor: AMBER, color: BLACK } }],
	)
	for (const speed of [25, 50, 75, 100]) {
		presets[`speed_${speed}`] = button('Speed', `Speed ${speed} %`, `SPEED\n${speed} %`, DARK, [
			{ actionId: 'speed_set', options: { speed } },
		])
	}
	const speedDial = (axis: string, label: string, variable: string) =>
		gaugeDial(
			dial(
				'Speed',
				`${label} speed dial`,
				`${label.toUpperCase()}\n${v(variable)} %`,
				DARK,
				[{ actionId: 'speed_axis', options: { axis, mode: 'down', speed: 70 } }],
				[{ actionId: 'speed_axis', options: { axis, mode: 'up', speed: 70 } }],
			),
			label.toUpperCase(),
			`${v(variable)} %`,
			DARK,
			// Pan + tilt dial: the gauge follows pan, as its value text does.
			{ level: { feedbackId: 'speed_level', options: { axis: axis === 'pt' ? 'pan' : axis } }, min: 0, max: 100 },
			SKY,
		)
	presets.dial_speed_pt = speedDial('pt', 'Pan/tilt', 'speed_pan')
	presets.dial_speed_zoom = speedDial('zoom', 'Zoom', 'speed_zoom')
	presets.dial_speed_focus = speedDial('focus', 'Focus', 'speed_focus')

	// ---------------------------------------------------------------- tally
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		presets[`tally_${index}`] = button(
			'Tally',
			`Camera ${index}: program on / off`,
			`TALLY ${index}\n${v(`cam_${index}_name`)}`,
			DARK,
			[{ actionId: 'tally', options: { camera: String(index), state: 'toggle' } }],
			[],
			[{ feedbackId: 'tally_color', options: { camera: String(index) } }],
		)
	}
	presets.tally_active = button(
		'Tally',
		'Active camera: program on / off',
		`TALLY\n${v('active_camera_name')}`,
		DARK,
		[{ actionId: 'tally', options: { camera: 'active', state: 'toggle' } }],
		[],
		[{ feedbackId: 'tally_color', options: { camera: 'active' } }],
	)
	presets.tally_release = button('Tally', 'Active camera: back to the mixer', 'TALLY\nMIXER', DARK, [
		{ actionId: 'tally', options: { camera: 'active', state: 'release' } },
	])

	// ---------------------------------------------------------------- trajectories
	for (let trajectory = 1; trajectory <= 8; trajectory += 1) {
		presets[`trajectory_${trajectory}`] = button(
			'Trajectories (active camera)',
			`Trajectory ${trajectory}: play / stop`,
			`TRAJ\n${trajectory}`,
			DARK,
			[{ actionId: 'trajectory', options: { camera: 'active', trajectory: String(trajectory) } }],
			[],
			[
				{
					feedbackId: 'trajectory_playing',
					options: { camera: 'active', trajectory },
					style: { bgcolor: EMERALD, color: BLACK },
				},
			],
		)
	}
	presets.trajectory_stop = button('Trajectories (active camera)', 'Stop the trajectory', 'TRAJ\nSTOP', RED, [
		{ actionId: 'trajectory_stop', options: { camera: 'active' } },
	])

	// ---------------------------------------------------------------- views
	type ViewFeedback =
		{ feedbackId: 'main_view'; options: { view: string } } | { feedbackId: 'monitor_view'; options: { mode: string } }
	const viewButton = (name: string, text: string, action: PresetActions[number], feedback: ViewFeedback) =>
		button('Views', name, text, DARK, [action], [], [{ ...feedback, style: { bgcolor: SKY, color: WHITE } }])
	presets.view_pilot = viewButton(
		'Control screen',
		'CONTROL',
		{ actionId: 'main_view', options: { view: 'pilot' } },
		{ feedbackId: 'main_view', options: { view: 'pilot' } },
	)
	presets.view_vision = viewButton(
		'Vision screen',
		'VISION',
		{ actionId: 'main_view', options: { view: 'vision' } },
		{ feedbackId: 'main_view', options: { view: 'vision' } },
	)
	presets.view_dashboard = viewButton(
		'Dashboard screen',
		'DASHBOARD',
		{ actionId: 'main_view', options: { view: 'dashboard' } },
		{ feedbackId: 'main_view', options: { view: 'dashboard' } },
	)
	presets.monitor_single = viewButton(
		'Monitor: camera full size',
		'MONITOR\nSINGLE',
		{ actionId: 'monitor_view', options: { mode: 'single' } },
		{ feedbackId: 'monitor_view', options: { mode: 'single' } },
	)
	presets.monitor_multi = viewButton(
		'Monitor: multiview',
		'MONITOR\nMULTI',
		{ actionId: 'monitor_view', options: { mode: 'multi' } },
		{ feedbackId: 'monitor_view', options: { mode: 'multi' } },
	)
	presets.monitor_side = viewButton(
		'Monitor: side by side',
		'MONITOR\nSIDE BY SIDE',
		{ actionId: 'monitor_view', options: { mode: 'side' } },
		{ feedbackId: 'monitor_view', options: { mode: 'side' } },
	)
	presets.monitor_split = viewButton(
		'Monitor: wipe',
		'MONITOR\nWIPE',
		{ actionId: 'monitor_view', options: { mode: 'split' } },
		{ feedbackId: 'monitor_view', options: { mode: 'split' } },
	)
	for (const layout of self.layoutChoices(false)) {
		presets[`layout_${layout.id}`] = button(
			'Views',
			`Multiview layout: ${layout.label}`,
			`LAYOUT\n${layout.id === 'auto' ? 'AUTO' : layout.label}`,
			DARK,
			[{ actionId: 'multiview_layout', options: { layout: layout.id } }],
			[],
			[{ feedbackId: 'multiview_layout', options: { layout: layout.id }, style: { bgcolor: SKY, color: WHITE } }],
		)
	}

	// ---------------------------------------------------------------- display output
	presets.output_toggle = button(
		'Display output',
		'Open / close the display output',
		`OUTPUT\n${v('output_status')}`,
		DARK,
		[{ actionId: 'output', options: { value: 'toggle' } }],
		[],
		[{ feedbackId: 'output_open', options: {}, style: { bgcolor: combineRgb(22, 163, 74), color: WHITE } }],
	)
	const outputModes = [
		['same', 'SAME AS\nUI'],
		['single', 'SINGLE'],
		['multi', 'MULTI'],
		['side', 'SIDE BY\nSIDE'],
		['split', 'WIPE'],
	] as const
	for (const [mode, text] of outputModes) {
		presets[`output_${mode}`] = button(
			'Display output',
			`Output shows: ${mode}`,
			`OUT\n${text}`,
			DARK,
			[{ actionId: 'output_view', options: { mode } }],
			[],
			[{ feedbackId: 'output_view', options: { mode }, style: { bgcolor: SKY, color: WHITE } }],
		)
	}

	// ---------------------------------------------------------------- DeckLink output
	for (let index = 1; index <= DECKLINK_SLOTS; index += 1) {
		presets[`decklink_${index}`] = button(
			'DeckLink output',
			`Start / stop the DeckLink output on card ${index}`,
			`DECKLINK ${index}\n${v(`decklink_${index}_format`)}`,
			DARK,
			[{ actionId: 'decklink_output', options: { card: index, value: 'toggle' } }],
			[],
			[
				{
					feedbackId: 'decklink_output',
					options: { card: index },
					style: { bgcolor: combineRgb(22, 163, 74), color: WHITE },
				},
			],
		)
	}

	// ---------------------------------------------------------------- colour matching
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		presets[`reference_${index}`] = button(
			'Colour matching',
			`Camera ${index} as the reference (right)`,
			`REF ${index}\n${v(`cam_${index}_name`)}`,
			DARK,
			[{ actionId: 'compare_cameras', options: { target: 'monitor', left: 'active', right: String(index) } }],
			[],
			[
				{
					feedbackId: 'compare_camera',
					options: { target: 'monitor', side: 'right', camera: String(index) },
					style: { bgcolor: TEAL, color: WHITE },
				},
			],
		)
	}
	presets.split_dial = gaugeDial(
		dial(
			'Colour matching',
			'Wipe position dial (press = middle)',
			`WIPE\n${v('compare_split')} %`,
			TEAL,
			[{ actionId: 'compare_split', options: { target: 'monitor', mode: 'step', value: -5 } }],
			[{ actionId: 'compare_split', options: { target: 'monitor', mode: 'step', value: 5 } }],
			[{ actionId: 'compare_split', options: { target: 'monitor', mode: 'set', value: 50 } }],
		),
		'WIPE',
		`${v('compare_split')} %`,
		TEAL,
		{ level: { feedbackId: 'compare_split_level', options: { target: 'monitor' } }, min: 0, max: 100, centred: true },
		WHITE,
	)

	// ---------------------------------------------------------------- vision (image settings)
	const VISION_DIALS = ['iris', 'masterPed', 'rGain', 'bGain', 'rPed', 'bPed', 'gain', 'shutter'] as const
	const step = (camera: string, param: string, direction: 'up' | 'down'): PresetActions => [
		{ actionId: 'param_step', options: { camera, param, direction, steps: 1 } },
	]
	for (const id of VISION_DIALS) {
		const param = PARAMS.find((item) => item.id === id)!
		const colour =
			id === 'iris' || id === 'gain' || id === 'shutter'
				? AMBER
				: id === 'masterPed'
					? DARK
					: id.startsWith('r')
						? RED_DARK
						: BLUE
		presets[`vision_dial_${id}`] = gaugeDial(
			dial(
				'Vision (active camera)',
				`${param.label} dial`,
				`${param.short}\n${v(`active_${param.variable}`)}`,
				colour,
				step('active', id, 'down'),
				step('active', id, 'up'),
				id === 'iris'
					? [{ actionId: 'param_switch', options: { camera: 'active', param: 'irisAuto', value: 'toggle' } }]
					: [],
				id === 'iris'
					? [
							{
								feedbackId: 'param_on',
								options: { camera: 'active', param: 'irisAuto' },
								style: { bgcolor: BLUE, color: WHITE },
							},
						]
					: [],
			),
			param.short,
			v(`active_${param.variable}`),
			colour,
			// Pedestals and colour gains move either side of their middle.
			{
				level: { feedbackId: 'param_level', options: { camera: 'active', param: id } },
				min: 0,
				max: 100,
				centred: /Ped|Gain/.test(id),
			},
			WHITE,
			id === 'iris'
				? [
						{
							feedbackId: 'param_on',
							options: { camera: 'active', param: 'irisAuto' },
							styleOverrides: [override('background', 'color', BLUE), override('label', 'text', 'IRIS AUTO')],
						},
					]
				: [],
		)
	}
	presets.vision_awb = button('Vision (active camera)', 'Auto white balance', 'AWB', DARK, [
		{ actionId: 'param_trigger', options: { camera: 'active', param: 'awb' } },
	])
	presets.vision_abb = button('Vision (active camera)', 'Auto black balance', 'ABB', DARK, [
		{ actionId: 'param_trigger', options: { camera: 'active', param: 'abb' } },
	])
	presets.vision_iris_auto = button(
		'Vision (active camera)',
		'Auto iris on / off',
		'IRIS\nAUTO',
		DARK,
		[{ actionId: 'param_switch', options: { camera: 'active', param: 'irisAuto', value: 'toggle' } }],
		[],
		[
			{
				feedbackId: 'param_on',
				options: { camera: 'active', param: 'irisAuto' },
				style: { bgcolor: BLUE, color: WHITE },
			},
		],
	)
	presets.vision_screen = button(
		'Vision (active camera)',
		'Vision screen on / off',
		'VISION',
		DARK,
		[{ actionId: 'main_view', options: { view: 'toggle' } }],
		[],
		[{ feedbackId: 'main_view', options: { view: 'vision' }, style: { bgcolor: SKY, color: WHITE } }],
	)
	// One pair of dials per camera: iris and pedestal (like a camera remote control panel).
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		const camera = String(index)
		presets[`vision_${index}_iris`] = gaugeDial(
			dial(
				'Vision dials (per camera)',
				`Camera ${index} iris dial (press = auto iris)`,
				`${index} IRIS\n${v(`cam_${index}_iris`)}`,
				AMBER,
				step(camera, 'iris', 'down'),
				step(camera, 'iris', 'up'),
				[{ actionId: 'param_switch', options: { camera, param: 'irisAuto', value: 'toggle' } }],
				[
					{ feedbackId: 'tally_color', options: { camera } },
					{ feedbackId: 'param_on', options: { camera, param: 'irisAuto' }, style: { bgcolor: BLUE, color: WHITE } },
				],
			),
			`${index} IRIS`,
			v(`cam_${index}_iris`),
			AMBER,
			{ level: { feedbackId: 'param_level', options: { camera, param: 'iris' } }, min: 0, max: 100 },
			WHITE,
			[
				{
					feedbackId: 'tally',
					options: { camera, state: 'preview' },
					styleOverrides: [override('background', 'color', GREEN_DARK)],
				},
				{
					feedbackId: 'tally',
					options: { camera, state: 'program' },
					styleOverrides: [override('background', 'color', RED)],
				},
				{
					feedbackId: 'param_on',
					options: { camera, param: 'irisAuto' },
					styleOverrides: [override('label', 'text', `${index} IRIS AUTO`)],
				},
			],
		)
		presets[`vision_${index}_ped`] = gaugeDial(
			dial(
				'Vision dials (per camera)',
				`Camera ${index} master pedestal dial (press = select)`,
				`${index} M.PED\n${v(`cam_${index}_master_ped`)}`,
				DARK,
				step(camera, 'masterPed', 'down'),
				step(camera, 'masterPed', 'up'),
				[{ actionId: 'select_camera', options: { camera } }],
				[{ feedbackId: 'tally_color', options: { camera } }],
			),
			`${index} M.PED`,
			v(`cam_${index}_master_ped`),
			DARK,
			{
				level: { feedbackId: 'param_level', options: { camera, param: 'masterPed' } },
				min: 0,
				max: 100,
				centred: true,
			},
			WHITE,
			[
				{
					feedbackId: 'tally',
					options: { camera, state: 'preview' },
					styleOverrides: [override('background', 'color', GREEN_DARK)],
				},
				{
					feedbackId: 'tally',
					options: { camera, state: 'program' },
					styleOverrides: [override('background', 'color', RED)],
				},
			],
		)
	}

	// ---------------------------------------------------------------- show: scenes, rundown, on air, health
	for (let index = 1; index <= self.sceneSlots; index += 1) {
		presets[`scene_${index}`] = button(
			'Show: scenes',
			`Recall scene ${index}`,
			`SCENE ${index}\n${v(`scene_${index}_name`)}`,
			VIOLET,
			[{ actionId: 'scene_recall', options: { scene: String(index) } }],
		)
	}
	presets.cue_go = button(
		'Show: rundown',
		'GO (next cue)',
		`GO ▶\n${v('cue_next')}`,
		combineRgb(21, 128, 61),
		[{ actionId: 'rundown', options: { command: 'next' } }],
		[],
		[{ feedbackId: 'rundown_end', options: {}, style: { bgcolor: DARK, color: combineRgb(156, 163, 175) } }],
	)
	presets.cue_previous = button('Show: rundown', 'Previous cue', '◀ PREV\nCUE', DARK, [
		{ actionId: 'rundown', options: { command: 'previous' } },
	])
	presets.cue_replay = button('Show: rundown', 'Replay the current cue', '⟲ REPLAY\nCUE', DARK, [
		{ actionId: 'rundown', options: { command: 'replay' } },
	])
	presets.cue_reset = button('Show: rundown', 'Back to the start', '⏮ RESET\nRUNDOWN', DARK, [
		{ actionId: 'rundown', options: { command: 'reset' } },
	])
	presets.cue_display = button(
		'Show: rundown',
		'Current cue (display)',
		`CUE ${v('cue_current')}/${v('cue_count')}\n${v('cue_title')}`,
		BLACK,
		[],
	)
	for (let cue = 1; cue <= 12; cue += 1) {
		presets[`cue_${cue}`] = button(
			'Show: rundown',
			`Play cue ${cue}`,
			`CUE\n${cue}`,
			DARK,
			[{ actionId: 'rundown_jump', options: { cue: String(cue) } }],
			[],
			[{ feedbackId: 'cue_current', options: { cue }, style: { bgcolor: RED, color: WHITE } }],
		)
	}
	const onAirStyles = { off: EMERALD, gentle: AMBER, defer: SKY, lock: RED }
	for (const [mode, label, text] of [
		['off', 'Protection off', 'ON AIR\nFREE'],
		['gentle', 'Protection gentle', 'ON AIR\nGENTLE'],
		['defer', 'Protection defer', 'ON AIR\nDEFER'],
		['lock', 'Protection locked', 'ON AIR\nLOCKED'],
	] as const) {
		presets[`on_air_${mode}`] = button(
			'Show: on-air protection',
			label,
			text,
			DARK,
			[{ actionId: 'on_air_protection', options: { mode } }],
			[],
			[{ feedbackId: 'on_air_protection', options: { mode }, style: { bgcolor: onAirStyles[mode], color: WHITE } }],
		)
	}
	presets.on_air_cycle = button(
		'Show: on-air protection',
		'Protection: cycle off / gentle / defer / locked',
		`ON AIR\n${v('on_air_protection')}`,
		DARK,
		[{ actionId: 'on_air_protection', options: { mode: 'cycle' } }],
		[],
		[
			{ feedbackId: 'on_air_protection', options: { mode: 'gentle' }, style: { bgcolor: AMBER, color: WHITE } },
			{ feedbackId: 'on_air_protection', options: { mode: 'defer' }, style: { bgcolor: SKY, color: WHITE } },
			{ feedbackId: 'on_air_protection', options: { mode: 'lock' }, style: { bgcolor: RED, color: WHITE } },
		],
	)
	presets.health = button(
		'Health',
		'Cameras offline / in fault (display)',
		`HEALTH\n${v('cameras_offline')} off · ${v('camera_faults')} err`,
		combineRgb(21, 128, 61),
		[],
		[],
		[{ feedbackId: 'health_issue', options: {}, style: { bgcolor: RED, color: WHITE } }],
	)
	for (let index = 1; index <= self.cameraSlots; index += 1) {
		const camera = String(index)
		presets[`health_${index}`] = button(
			'Health',
			`Camera ${index} state (display)`,
			`${index} ${v(`cam_${index}_name`)}\n${v(`cam_${index}_status`)} ${v(`cam_${index}_latency`)}ms`,
			DARK,
			[{ actionId: 'select_camera', options: { camera } }],
			[],
			[
				{ feedbackId: 'camera_online', options: { camera }, style: { bgcolor: combineRgb(21, 128, 61), color: WHITE } },
				{ feedbackId: 'camera_fault', options: { camera }, style: { bgcolor: RED, color: WHITE } },
			],
		)
	}

	self.setPresetDefinitions(presetStructure(presets), presets)
}
