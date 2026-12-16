import { Regex, type SomeCompanionConfigField } from '@companion-module/base'

export const DEFAULT_PORT = 2234

export type ModuleConfig = {
	host: string
	port: number
	/** Absent from configs saved before 1.4: read it as `=== true`. */
	presetThumbnails: boolean
}

const HOSTNAME = Regex.HOSTNAME.slice(2, -2)
const IPV6 = '[a-fA-F0-9.]*:[a-fA-F0-9:.]+'
const HOST_REGEX = `/^(?:${HOSTNAME}\\.?|${IPV6}|\\[${IPV6}\\])?$/`
const HOST_PATTERN = new RegExp(HOST_REGEX.slice(1, -1))

/** Host to connect to, or undefined while the field is blank or invalid (nothing is sent then). */
export function configuredHost(config: Partial<ModuleConfig> | undefined): string | undefined {
	const host = typeof config?.host === 'string' ? config.host.trim() : ''
	if (!host || !HOST_PATTERN.test(host)) return undefined
	const address = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
	return URL.canParse(`http://${address}`) ? address : undefined
}

/** Port to connect to, or undefined when it is outside 1–65535. */
export function configuredPort(config: Partial<ModuleConfig> | undefined): number | undefined {
	const port = Number(config?.port ?? DEFAULT_PORT)
	return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : undefined
}

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'static-text',
			id: 'info',
			width: 12,
			label: 'QPTZ API',
			value:
				'Point this module to the computer running QPTZ. The API is enabled by default on port 2234 (QPTZ → Settings → API).',
		},
		{
			type: 'textinput',
			id: 'host',
			label: 'QPTZ host',
			width: 8,
			default: '',
			regex: HOST_REGEX,
			tooltip:
				'Enter 127.0.0.1 when QPTZ runs on this computer, or the IP address / host name of the computer running QPTZ. Nothing is sent until a host is entered.',
		},
		{
			type: 'number',
			id: 'port',
			label: 'QPTZ port',
			width: 4,
			default: DEFAULT_PORT,
			min: 1,
			max: 65535,
		},
		{
			type: 'checkbox',
			id: 'presetThumbnails',
			label: 'Show saved preset thumbnails on buttons',
			width: 12,
			default: false,
		},
		{
			type: 'static-text',
			id: 'thumbnailInfo',
			label: 'Preset images (optional)',
			width: 12,
			value:
				'Uses the captures already saved in QPTZ for CAM and QPTZ presets. Ready-made recall buttons include the image feedback. On existing/custom buttons, add "Preset: saved thumbnail" with the same camera and preset, or preset 0 to follow the last recall. Requires QPTZ with preset image API support.',
		},
	]
}
