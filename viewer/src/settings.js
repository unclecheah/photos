export const paletteKeys = ['background', 'surface', 'text', 'muted', 'accent'];

export async function loadSettings() {
	const response = await fetch('./config/viewer.json', { cache: 'no-store' });
	if (!response.ok) throw new Error('Check that the public viewer.json file is available.');

	const config = await response.json();
	validateSettings(config);
	config.branding.logo = '.' + config.branding.logo;
	return config;
}

export function validateSettings(config) {
	const { branding, layout, defaultTheme, themes } = config;
	const dim = config.overlay?.dimFactor;
	if (!Number.isFinite(dim) || dim < 0 || dim > 1) {
		throw new Error('Set overlay.dimFactor to a number from 0 to 1 in viewer.json.');
	}
	for (const name of ['directFolderLinks', 'directMediaLinks', 'wraparound']) {
		if (typeof config.navigation?.[name] !== 'boolean') {
			throw new Error('Set navigation.' + name + ' to true or false in viewer.json.');
		}
	}
	if (![config.zoom?.max, config.zoom?.step].every(value => Number.isFinite(value) && value > 1)) {
		throw new Error('Set zoom.max and zoom.step to numbers greater than 1 in viewer.json.');
	}
	const validTheme = theme => typeof theme?.id === 'string' && theme.id
		&& typeof theme.name === 'string' && theme.name.trim()
		&& ['dark', 'light'].includes(theme.mode)
		&& paletteKeys.every(key => /^#[a-f0-9]{6}$/i.test(theme[key]));

	if (!Array.isArray(themes) || !themes.every(validTheme)
		|| new Set(themes.map(theme => theme.id)).size !== themes.length
		|| !themes.some(theme => theme.id === defaultTheme)) {
		throw new Error('Check the theme names, colours and default theme in viewer.json.');
	}
	if (typeof branding?.logo !== 'string' || !branding.logo.startsWith('/images/')
		|| typeof branding.footer !== 'string'
		|| !Number.isFinite(layout?.maxWidth) || layout.maxWidth < 320
		|| ![layout.albumTargetWidth, layout.rowHeight].every(value => Number.isFinite(value) && value > 0)
		|| ![layout.gap, layout.radius].every(value => Number.isFinite(value) && value >= 0)) {
		throw new Error('Check the branding and layout in viewer.json.');
	}
	return config;
}
