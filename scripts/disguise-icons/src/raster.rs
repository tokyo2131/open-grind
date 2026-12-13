use resvg::tiny_skia::{FilterQuality, Pixmap, PixmapPaint, Transform};
use resvg::usvg::Tree;

use crate::vector::{content_bounds, TILE};

const LAYER: u32 = 432;
const LAYER_TILE: u32 = 288;
const NOTIFICATION: u32 = 96;
const NOTIFICATION_LIVE_AREA: f32 = 80.0;

fn render(tree: &Tree, size: u32, transform: Transform) -> Pixmap {
	let mut pixmap = Pixmap::new(size, size).expect("a non-empty canvas");
	resvg::render(tree, transform, &mut pixmap.as_mut());
	pixmap
}

fn png(pixmap: &Pixmap) -> Vec<u8> {
	pixmap.encode_png().expect("an in-memory PNG")
}

pub fn foreground(tree: &Tree) -> Vec<u8> {
	let scale = LAYER_TILE as f32 / TILE;
	let tile = render(tree, LAYER_TILE, Transform::from_scale(scale, scale));
	let inset = (LAYER - LAYER_TILE) / 2;
	let mut layer = Pixmap::new(LAYER, LAYER).expect("a non-empty canvas");
	let source = tile.pixels();
	let width = LAYER as usize;
	for (index, pixel) in layer.pixels_mut().iter_mut().enumerate() {
		let x = (index % width) as u32;
		let y = (index / width) as u32;
		let sx = x.saturating_sub(inset).min(LAYER_TILE - 1);
		let sy = y.saturating_sub(inset).min(LAYER_TILE - 1);
		*pixel = source[(sy * LAYER_TILE + sx) as usize];
	}
	png(&layer)
}

pub fn monochrome(tree: &Tree) -> Vec<u8> {
	let scale = LAYER_TILE as f32 / TILE;
	let inset = (LAYER - LAYER_TILE) as f32 / 2.0;
	png(&render(
		tree,
		LAYER,
		Transform::from_scale(scale, scale).post_translate(inset, inset),
	))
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

pub fn square(tree: &Tree, size: u32, id: &str) -> Vec<u8> {
	let scale = size as f32 / tree.size().width().max(tree.size().height());
	let mut pixmap = render(tree, size, Transform::from_scale(scale, scale));
	if let Some((background, foreground)) = palette(id) {
		recolor(&mut pixmap, background, foreground);
	}
	png(&pixmap)
}

pub fn notification(tree: &Tree) -> Vec<u8> {
	let bounds = content_bounds(tree).expect("a glyph with content");
	let tile = render(tree, TILE as u32, Transform::identity());
	let scale = NOTIFICATION_LIVE_AREA / bounds.width().max(bounds.height());
	let canvas = NOTIFICATION as f32;
	let mut glyph =
		Pixmap::new(NOTIFICATION, NOTIFICATION).expect("a non-empty canvas");
	glyph.draw_pixmap(
		0,
		0,
		tile.as_ref(),
		&PixmapPaint {
			quality: FilterQuality::Bicubic,
			..PixmapPaint::default()
		},
		Transform::from_translate(-bounds.x(), -bounds.y())
			.post_scale(scale, scale)
			.post_translate(
				(canvas - bounds.width() * scale) / 2.0,
				(canvas - bounds.height() * scale) / 2.0,
			),
		None,
	);
	png(&glyph)
}
