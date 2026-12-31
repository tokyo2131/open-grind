use std::fs;
use std::io::ErrorKind;

use resvg::tiny_skia::{Color, Pixmap, Transform};
use resvg::usvg::{Options, Tree};

use crate::vector::TILE;
use crate::{art, parse, repo, write, Preset};

const ICONS_DIR: &str = "src-tauri/gen/apple/DisguiseIcons";
const INFO_PLIST: &str = "src-tauri/Info.ios.plist";
const ICON_POINTS: u32 = 60;
const SCALES: [u32; 2] = [2, 3];
const BACKDROP: [u8; 3] = [0x0A, 0x0A, 0x0A];
const ALTERNATES_KEY: &str = "\t\t<key>CFBundleAlternateIcons</key>\n";
const PRIMARY_KEY: &str = "\t\t<key>CFBundlePrimaryIcon</key>\n";
const BLOCK_END: &str = "\n\t\t</dict>\n";
const NIGHT_INDEX_ENTRY: &str = "\t\t\t<key>NightIndex</key>\n\t\t\t<dict>\n\t\t\t\t<key>CFBundleIconName</key>\n\t\t\t\t<string>NightIndex</string>\n\t\t\t</dict>\n";

fn icon_file(preset: &Preset) -> String {
	format!("disguise-{}", preset.id)
}

pub fn palette(id: &str) -> Option<([u8; 3], [u8; 3])> {
	match id {
		"open-back-door" => Some(([0x1B, 0x3A, 0x2F], [0xE8, 0xF5, 0xE9])),
		"navigaitor" => Some(([0x1A, 0x73, 0xE8], [0xFF, 0xFF, 0xFF])),
		"papizza" => Some(([0xC0, 0x39, 0x2B], [0xFF, 0xF3, 0xE0])),
		"hook-app" => Some(([0x0E, 0x3A, 0x4A], [0xF4, 0xF7, 0xF8])),
		"bus-sy" => Some(([0xF9, 0xA8, 0x25], [0x1A, 0x1A, 0x1A])),
		"food-amarelo" => Some(([0xE6, 0x7E, 0x22], [0xFF, 0xFB, 0xF5])),
		"kvirchat" => Some(([0x5B, 0x2C, 0x6F], [0xF8, 0xF0, 0xFF])),
		"vibrogym" => Some(([0xB7, 0x1C, 0x1C], [0xFF, 0xFF, 0xFF])),
		"taps24" => Some(([0x6D, 0x4C, 0x41], [0xFF, 0xF8, 0xE1])),
		"sosim-settings" => Some(([0x3A, 0x3A, 0x3C], [0xF2, 0xF2, 0xF7])),
		"cogsoccer" => Some(([0x1B, 0x5E, 0x20], [0xFF, 0xFF, 0xFF])),
		"cornball" => Some(([0xE6, 0x51, 0x00], [0xFF, 0xFF, 0xFF])),
		"twinkies" => Some(([0xF5, 0xE6, 0xC8], [0x5D, 0x40, 0x37])),
		"peaches-online" => Some(([0xE8, 0x8A, 0x6A], [0x4E, 0x2A, 0x1E])),
		"myeggplants" => Some(([0x4A, 0x14, 0x8C], [0xF3, 0xE5, 0xF5])),
		"picdictionary" => Some(([0x15, 0x65, 0xC0], [0xFF, 0xFF, 0xFF])),
		"hayman" => Some(([0x33, 0x69, 0x1E], [0xF1, 0xF8, 0xE9])),
		"pasact" => Some(([0x37, 0x47, 0x4F], [0xEC, 0xEF, 0xF1])),
		"blow-today" => Some(([0x02, 0x88, 0xD1], [0xFF, 0xFF, 0xFF])),
		"greener" => Some(([0x2E, 0x7D, 0x32], [0xFF, 0xFF, 0xFF])),
		"catfishers" => Some(([0x00, 0x60, 0x64], [0xE0, 0xF7, 0xFA])),
		"bible" => Some(([0x3E, 0x14, 0x14], [0xF5, 0xE6, 0xC8])),
		"grindle" => Some(([0x37, 0x41, 0x4F], [0xFF, 0xE0, 0x82])),
		_ => None,
	}
}

fn hex([red, green, blue]: [u8; 3]) -> String {
	format!("#{red:02X}{green:02X}{blue:02X}")
}

fn replace_paint(svg: &str, from: &str, to: &str) -> String {
	let mut out = svg.to_owned();
	for attr in ["fill", "stroke", "stop-color"] {
		out = out.replace(
			&format!("{attr}=\"{from}\""),
			&format!("{attr}=\"{to}\""),
		);
	}
	out
}

fn recolor_svg(
	svg: &str,
	id: &str,
	background: [u8; 3],
	foreground: [u8; 3],
) -> String {
	let bg = hex(background);
	let fg = hex(foreground);
	let amber_target = if id == "greener" { &bg } else { &fg };
	let mut out = replace_paint(svg, "#0A0A0A", &bg);
	out = replace_paint(&out, "black", &bg);
	for amber in ["#FDB002", "#FFB100", "#F4BC4D", "#FFCC4A"] {
		out = replace_paint(&out, amber, amber_target);
	}
	if id == "twinkies" {
		if let Some(start) = out.find("<g id=\"Twinkies_2\">") {
			let wordmark = replace_paint(&out[start..], "white", &fg);
			out.replace_range(start.., &wordmark);
		}
	}
	out
}

fn parse_icon(path: &std::path::Path, id: &str) -> Result<Tree, String> {
	let Some((background, foreground)) = palette(id) else {
		return parse(path);
	};
	let svg = fs::read_to_string(path)
		.map_err(|error| format!("{}: {error}", path.display()))?;
	let recolored = recolor_svg(&svg, id, background, foreground);
	Tree::from_data(recolored.as_bytes(), &Options::default())
		.map_err(|error| format!("{}: {error}", path.display()))
}

fn icon(tree: &Tree, size: u32, backdrop: [u8; 3]) -> Vec<u8> {
	let mut pixmap = Pixmap::new(size, size).expect("a non-empty canvas");
	let [red, green, blue] = backdrop;
	pixmap.fill(Color::from_rgba8(red, green, blue, 255));
	let scale = size as f32 / TILE;
	resvg::render(
		tree,
		Transform::from_scale(scale, scale),
		&mut pixmap.as_mut(),
	);
	pixmap.encode_png().expect("an in-memory PNG")
}

fn alternates(presets: &[Preset]) -> String {
	let mut block = format!("{ALTERNATES_KEY}\t\t<dict>\n{NIGHT_INDEX_ENTRY}");
	for preset in presets {
		block.push_str(&format!(
			"\t\t\t<key>{}</key>\n\t\t\t<dict>\n\t\t\t\t<key>CFBundleIconFiles</key>\n\t\t\t\t<array>\n\t\t\t\t\t<string>{}</string>\n\t\t\t\t</array>\n\t\t\t</dict>\n",
			preset.id,
			icon_file(preset)
		));
	}
	block.push_str("\t\t</dict>\n");
	block
}

fn with_alternates(info: &str, presets: &[Preset]) -> Result<String, String> {
	let block = alternates(presets);
	if let Some(start) = info.find(ALTERNATES_KEY) {
		let end = info[start..]
			.find(BLOCK_END)
			.map(|offset| start + offset + BLOCK_END.len())
			.ok_or("CFBundleAlternateIcons has no closing </dict>")?;
		return Ok(format!("{}{block}{}", &info[..start], &info[end..]));
	}
	let primary = info
		.find(PRIMARY_KEY)
		.ok_or("CFBundleIcons has no CFBundlePrimaryIcon")?;
	Ok(format!("{}{block}{}", &info[..primary], &info[primary..]))
}

pub fn alternate_icons(presets: &[Preset]) -> Result<(), String> {
	let dir = repo().join(ICONS_DIR);
	match fs::remove_dir_all(&dir) {
		Err(error) if error.kind() != ErrorKind::NotFound => {
			return Err(format!("{}: {error}", dir.display()));
		}
		_ => {}
	}
	let color = art().join("color");
	for preset in presets {
		let tree =
			parse_icon(&color.join(format!("{}.svg", preset.id)), &preset.id)?;
		let backdrop =
			palette(&preset.id).map_or(BACKDROP, |(background, _)| background);
		for scale in SCALES {
			write(
				dir.join(format!("{}@{scale}x.png", icon_file(preset))),
				icon(&tree, ICON_POINTS * scale, backdrop),
			)?;
		}
	}
	let path = repo().join(INFO_PLIST);
	let info = fs::read_to_string(&path)
		.map_err(|error| format!("{}: {error}", path.display()))?;
	write(path, with_alternates(&info, presets)?)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn every_recolored_preset_has_a_distinct_palette() {
		let presets = crate::read_presets().expect("presets.json");
		assert_eq!(presets.len(), 24);
		for preset in &presets {
			if preset.id == "ultra-calculator" {
				assert!(palette(&preset.id).is_none());
			} else {
				let (bg, fg) = palette(&preset.id).unwrap_or_else(|| {
					panic!("missing palette for {}", preset.id)
				});
				assert_ne!(bg, BACKDROP, "{}", preset.id);
				assert_ne!(bg, fg, "{}", preset.id);
			}
		}
	}

	#[test]
	fn recolored_svgs_drop_raw_backdrop_and_amber_tokens() {
		let presets = crate::read_presets().expect("presets.json");
		let color = art().join("color");
		for preset in &presets {
			let Some((bg, fg)) = palette(&preset.id) else {
				continue;
			};
			let path = color.join(format!("{}.svg", preset.id));
			let svg = fs::read_to_string(&path).expect("svg");
			let recolored = recolor_svg(&svg, &preset.id, bg, fg);
			for forbidden in [
				"\"#0A0A0A\"",
				"\"#FDB002\"",
				"\"#FFB100\"",
				"\"#F4BC4D\"",
				"\"#FFCC4A\"",
			] {
				assert!(
					!recolored.contains(forbidden),
					"{} still contains {forbidden}",
					preset.id
				);
			}
			parse_icon(&path, &preset.id).expect("recolored svg parses");
		}
	}

	#[test]
	fn alternates_block_preserves_night_index_and_every_preset() {
		let presets = crate::read_presets().expect("presets.json");
		let block = alternates(&presets);
		assert!(block.contains("<key>NightIndex</key>"));
		for preset in &presets {
			assert!(block.contains(&format!("<key>{}</key>", preset.id)));
			assert!(block
				.contains(&format!("<string>disguise-{}</string>", preset.id)));
		}
	}
}
