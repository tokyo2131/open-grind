/** WCAG relative luminance for six-digit sRGB colours. */
export function luminance(hex: string): number {
	const channels = [1, 3, 5].map((offset) => {
		const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

export function contrast(a: string, b: string): number {
	const x = luminance(a);
	const y = luminance(b);
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function mix(a: string, b: string, amount: number): string {
	return '#' + [1, 3, 5].map((offset) => {
		const x = Number.parseInt(a.slice(offset, offset + 2), 16);
		const y = Number.parseInt(b.slice(offset, offset + 2), 16);
		return Math.round(x + (y - x) * amount).toString(16).padStart(2, '0');
	}).join('');
}

export function readableForeground(background: string): string {
	const dark = '#1a140c';
	const light = '#f7f4ee';
	const preferred = luminance(background) > 0.179 ? dark : light;
	if (contrast(background, preferred) >= 4.5) return preferred;
	return contrast(background, '#000000') >= contrast(background, '#ffffff')
		? '#000000' : '#ffffff';
}

/** Make decorative accent readable as text or a focus indicator, without changing its stored colour. */
export function readableAccent(accent: string, background: string): string {
	if (contrast(accent, background) >= 4.5) return accent;
	const target = readableForeground(background);
	for (let i = 1; i <= 100; i++) {
		const candidate = mix(accent, target, i / 100);
		if (contrast(candidate, background) >= 4.5) return candidate;
	}
	return target;
}
