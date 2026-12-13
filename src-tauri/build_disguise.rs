use std::fmt::Write;
use std::fs;
use std::path::{Path, PathBuf};

use resvg::tiny_skia::{Mask, MaskType, Pixmap, Transform};
use resvg::usvg::{Options, Tree};

const ART: &str = "disguise/color";
const PRESETS: &str = "src/disguise/presets.json";
const SHIPPED_IOS_ICON: &str = "gen/apple/AppIcon/AppIcon60x60@2x.png";
const TILE: f32 = 512.0;
const PREVIEW: u32 = 128;
const LINUX: u32 = 256;
const MACOS: u32 = 512;
const MACOS_BODY: f32 = 412.0;
const MACOS_RADIUS: f32 = 92.7;
const WINDOWS: [u32; 8] = [256, 64, 48, 40, 32, 24, 20, 16];

fn parse(path: &Path) -> Tree {
	let data = fs::read(path)
		.unwrap_or_else(|error| panic!("read {}: {error}", path.display()));
	Tree::from_data(&data, &Options::default())
		.unwrap_or_else(|error| panic!("parse {}: {error}", path.display()))
}

fn fitted(tree: &Tree, size: f32) -> Transform {
	let scale = size / tree.size().width().max(tree.size().height());
	Transform::from_scale(scale, scale)
}

fn render(tree: &Tree, size: u32, transform: Transform) -> Pixmap {
	let mut pixmap = Pixmap::new(size, size).expect("a non-empty canvas");
	resvg::render(tree, transform, &mut pixmap.as_mut());
	pixmap
}

fn png(pixmap: &Pixmap) -> Vec<u8> {
	pixmap.encode_png().expect("an in-memory PNG")
}

fn original_preview(manifest_dir: &Path) -> Vec<u8> {
	// Home screen artwork from TestFlight run 18. The flat SVG mark is a
	// different picture and must not replace this one in the picker.
	fs::read(manifest_dir.join(SHIPPED_IOS_ICON))
		.expect("the shipped iOS app icon")
}

fn palette(id: &str) -> Option<([u8; 3], [u8; 3])> {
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

fn recolor(pixmap: &mut Pixmap, background: [u8; 3], foreground: [u8; 3]) {
	for pixel in pixmap.pixels_mut() {
		let color = pixel.demultiply();
		let (red, green, blue, alpha) =
			(color.red(), color.green(), color.blue(), color.alpha());
		if alpha < 16 {
			continue;
		}
		let next = if red < 36 && green < 36 && blue < 36 {
			Some(background)
		} else if red > 190 && green > 100 && blue < 80 {
			Some(foreground)
		} else {
			None
		};
		if let Some([next_red, next_green, next_blue]) = next {
			if let Some(painted) =
				resvg::tiny_skia::PremultipliedColorU8::from_rgba(
					next_red, next_green, next_blue, alpha,
				) {
				*pixel = painted;
			}
		}
	}
}

fn varied(id: &str, mut pixmap: Pixmap) -> Pixmap {
	if let Some((background, foreground)) = palette(id) {
		recolor(&mut pixmap, background, foreground);
	}
	pixmap
}

fn macos(tree: &Tree) -> Vec<u8> {
	let inset = (MACOS as f32 - MACOS_BODY) / 2.0;
	let mut icon = render(
		tree,
		MACOS,
		Transform::from_scale(MACOS_BODY / TILE, MACOS_BODY / TILE)
			.post_translate(inset, inset),
	);
	let shape = Tree::from_str(
		&format!(
			"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{MACOS}\" height=\"{MACOS}\"><rect x=\"{inset}\" y=\"{inset}\" width=\"{MACOS_BODY}\" height=\"{MACOS_BODY}\" rx=\"{MACOS_RADIUS}\"/></svg>"
		),
		&Options::default(),
	)
	.expect("a rounded square");
	let shape = render(&shape, MACOS, Transform::identity());
	icon.apply_mask(&Mask::from_pixmap(shape.as_ref(), MaskType::Alpha));
	png(&icon)
}

fn windows(tree: &Tree) -> Vec<u8> {
	let frames: Vec<(u32, Vec<u8>)> = WINDOWS
		.iter()
		.map(|&size| {
			(size, png(&render(tree, size, fitted(tree, size as f32))))
		})
		.collect();
	let directory = 6 + 16 * frames.len();
	let mut ico = Vec::new();
	ico.extend_from_slice(&[0, 0, 1, 0]);
	ico.extend_from_slice(&(frames.len() as u16).to_le_bytes());
	let mut offset = directory as u32;
	for (size, data) in &frames {
		ico.push((size % 256) as u8);
		ico.push((size % 256) as u8);
		ico.extend_from_slice(&[0, 0, 1, 0, 32, 0]);
		ico.extend_from_slice(&(data.len() as u32).to_le_bytes());
		ico.extend_from_slice(&offset.to_le_bytes());
		offset += data.len() as u32;
	}
	for (_, data) in frames {
		ico.extend_from_slice(&data);
	}
	ico
}

fn table(name: &str, entries: &[(String, PathBuf)]) -> String {
	let mut rust = format!("pub(super) const {name}: &[(&str, &[u8])] = &[\n");
	for (id, path) in entries {
		let _ = writeln!(
			rust,
			"\t({id:?}, include_bytes!({:?})),",
			path.display().to_string()
		);
	}
	rust.push_str("];\n");
	rust
}

pub fn generate(manifest_dir: &Path, out_dir: &Path, target_os: &str) {
	println!("cargo:rerun-if-changed={ART}");
	println!("cargo:rerun-if-changed={PRESETS}");
	println!("cargo:rerun-if-changed={SHIPPED_IOS_ICON}");
	let presets: Vec<serde_json::Value> = serde_json::from_str(
		&fs::read_to_string(manifest_dir.join(PRESETS))
			.expect("read presets.json"),
	)
	.expect("parse presets.json");
	let ids: Vec<String> = presets
		.iter()
		.map(|preset| preset["id"].as_str().expect("a preset id").to_owned())
		.collect();
	let dir = out_dir.join("disguise");
	fs::create_dir_all(&dir).expect("create the disguise output folder");
	let write = |name: String, data: Vec<u8>| {
		let path = dir.join(name);
		fs::write(&path, data).expect("write a disguise icon");
		path
	};

	let mut previews = vec![(
		"original".to_owned(),
		write("original.png".into(), original_preview(manifest_dir)),
	)];
	let mut icons = Vec::new();
	for id in &ids {
		let tree = parse(&manifest_dir.join(ART).join(format!("{id}.svg")));
		previews.push((
			id.clone(),
			write(
				format!("{id}.preview.png"),
				png(&varied(
					id,
					render(&tree, PREVIEW, fitted(&tree, PREVIEW as f32)),
				)),
			),
		));
		let icon = match target_os {
			"linux" => Some((
				format!("{id}.png"),
				png(&render(&tree, LINUX, fitted(&tree, LINUX as f32))),
			)),
			"macos" => Some((format!("{id}.png"), macos(&tree))),
			"windows" => Some((format!("{id}.ico"), windows(&tree))),
			"android" | "ios" => None,
			other => panic!("no disguise icon format for {other}"),
		};
		if let Some((name, data)) = icon {
			icons.push((id.clone(), write(name, data)));
		}
	}

	let mut rust = table("PREVIEWS", &previews);
	if !icons.is_empty() {
		rust.push_str(&table("ICONS", &icons));
	}
	fs::write(out_dir.join("disguise_icons.rs"), rust)
		.expect("write disguise_icons.rs");
}
