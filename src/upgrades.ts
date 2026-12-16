import { type CompanionStaticUpgradeScript, FixupNumericOrVariablesValueToExpressions } from '@companion-module/base'
import type { ModuleConfig } from './config.js'

/** Dropdowns that accepted a typed camera or scene number or a "$(…)" variable in earlier local builds. */
const VARIABLE_DROPDOWNS = ['camera', 'left', 'right', 'scene']

/**
 * With module API 2.1, Companion parses
 * text fields marked for variables, and any field the user switches to an expression. A camera or
 * scene typed as "$(internal:…)" in a dropdown becomes that expression, so it keeps following it.
 */
const upgradeDropdownExpressions: CompanionStaticUpgradeScript<ModuleConfig> = (_context, props) => {
	const updatedActions = props.actions.filter((action) => {
		let changed = false
		for (const key of VARIABLE_DROPDOWNS) {
			const option = action.options[key]
			if (!option || option.isExpression || typeof option.value !== 'string' || !option.value.includes('$(')) continue
			action.options[key] = FixupNumericOrVariablesValueToExpressions(option)
			changed = true
		}
		return changed
	})
	return { updatedConfig: null, updatedActions, updatedFeedbacks: [] }
}

/**
 * Earlier local builds used 127.0.0.1 when the host field was blank. Preserve
 * that address when upgrading a saved connection.
 */
const preserveLegacyLoopback: CompanionStaticUpgradeScript<ModuleConfig> = (_context, props) => {
	const config = props.config
	if (!config || (typeof config.host === 'string' && config.host.trim())) {
		return { updatedConfig: null, updatedActions: [], updatedFeedbacks: [] }
	}
	return { updatedConfig: { ...config, host: '127.0.0.1' }, updatedActions: [], updatedFeedbacks: [] }
}

export const UpgradeScripts: CompanionStaticUpgradeScript<ModuleConfig>[] = [
	upgradeDropdownExpressions,
	preserveLegacyLoopback,
]
