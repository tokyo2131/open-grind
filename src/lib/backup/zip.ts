const encoder = new TextEncoder();
const decoder = new TextDecoder();

function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc ^= byte;
		for (let i = 0; i < 8; i++) {
			crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function u16(value: number): Uint8Array {
	return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff);
}

function u32(value: number): Uint8Array {
	return Uint8Array.of(
		value & 0xff,
		(value >>> 8) & 0xff,
		(value >>> 16) & 0xff,
		(value >>> 24) & 0xff,
	);
}

function concat(parts: Uint8Array[]): Uint8Array {
	const size = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(size);
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

export type ZipEntry = { name: string; data: Uint8Array };

export function writeZip(entries: readonly ZipEntry[]): Uint8Array {
	const locals: Uint8Array[] = [];
	const centrals: Uint8Array[] = [];
	let offset = 0;
	for (const entry of entries) {
		const name = encoder.encode(entry.name);
		const crc = crc32(entry.data);
		const local = concat([
			u32(0x04034b50),
			u16(20),
			u16(0),
			u16(0),
			u16(0),
			u16(0),
			u32(crc),
			u32(entry.data.length),
			u32(entry.data.length),
			u16(name.length),
			u16(0),
			name,
			entry.data,
		]);
		locals.push(local);
		centrals.push(
			concat([
				u32(0x02014b50),
				u16(20),
				u16(20),
				u16(0),
				u16(0),
				u16(0),
				u16(0),
				u32(crc),
				u32(entry.data.length),
				u32(entry.data.length),
				u16(name.length),
				u16(0),
				u16(0),
				u16(0),
				u16(0),
				u32(0),
				u32(offset),
				name,
			]),
		);
		offset += local.length;
	}
	const central = concat(centrals);
	const end = concat([
		u32(0x06054b50),
		u16(0),
		u16(0),
		u16(entries.length),
		u16(entries.length),
		u32(central.length),
		u32(offset),
		u16(0),
	]);
	return concat([...locals, central, end]);
}

export function readZip(bytes: Uint8Array): ZipEntry[] {
	const entries: ZipEntry[] = [];
	let offset = 0;
	while (offset + 30 <= bytes.length) {
		const signature =
			bytes[offset]! |
			(bytes[offset + 1]! << 8) |
			(bytes[offset + 2]! << 16) |
			(bytes[offset + 3]! << 24);
		if (signature !== 0x04034b50) break;
		const method = bytes[offset + 8]! | (bytes[offset + 9]! << 8);
		const size =
			bytes[offset + 18]! |
			(bytes[offset + 19]! << 8) |
			(bytes[offset + 20]! << 16) |
			(bytes[offset + 21]! << 24);
		const nameLen = bytes[offset + 26]! | (bytes[offset + 27]! << 8);
		const extraLen = bytes[offset + 28]! | (bytes[offset + 29]! << 8);
		const nameStart = offset + 30;
		const dataStart = nameStart + nameLen + extraLen;
		const dataEnd = dataStart + size;
		if (method !== 0 || dataEnd > bytes.length) {
			throw new Error("Unsupported ZIP entry");
		}
		entries.push({
			name: decoder.decode(
				bytes.subarray(nameStart, nameStart + nameLen),
			),
			data: bytes.subarray(dataStart, dataEnd),
		});
		offset = dataEnd;
	}
	return entries;
}

export function zipText(
	entries: readonly ZipEntry[],
	name: string,
): string | null {
	const found = entries.find((entry) => entry.name === name);
	return found === undefined ? null : decoder.decode(found.data);
}
