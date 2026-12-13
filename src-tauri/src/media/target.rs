use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use grindr::MediaFetcher;

pub struct Target {
	pub url: String,
	pub fetcher: MediaFetcher,
}

/// The tag is a base64url character so that `convertFileSrc`, which percent-
/// encodes the whole path, still emits none — wry's android scheme rewrite is a
/// naive string replace over the url.
fn tagged_fetcher(tag: char) -> Option<MediaFetcher> {
	match tag {
		'i' => Some(MediaFetcher::ImageLoader),
		'v' => Some(MediaFetcher::MediaPlayer),
		_ => None,
	}
}

/// Hosts the UI actually proxies through `ogmedia://`:
/// - `cdns.grindr.com` — profile, chat, album, voice, video, and Gaymoji images
/// - `*.cloudfront.net` — signed chat and album bytes (`media/cache.rs` keys
///   those URLs on the CloudFront host)
/// - `media.giphy.com` and `media0`–`media4.giphy.com` — GIF tiles
pub(crate) fn media_url_allowed(raw: &str) -> bool {
	crate::https::https_domain(raw).is_some_and(|host| {
		host == "cdns.grindr.com"
			|| is_cloudfront_host(&host)
			|| crate::https::is_giphy_media_host(&host)
	})
}

fn is_cloudfront_host(host: &str) -> bool {
	host == "cloudfront.net"
		|| host
			.strip_suffix(".cloudfront.net")
			.is_some_and(|prefix| !prefix.is_empty() && !prefix.ends_with('.'))
}

pub fn decode_target(path: &str) -> Option<Target> {
	let tagged = path.strip_prefix('/')?;
	let (tag, encoded) = tagged.split_at_checked(1)?;
	let fetcher = tagged_fetcher(tag.chars().next()?)?;
	let decoded = URL_SAFE_NO_PAD.decode(encoded).ok()?;
	let url = String::from_utf8(decoded).ok()?;
	media_url_allowed(&url).then_some(Target { url, fetcher })
}

pub fn host_of(url: &str) -> &str {
	url.split_once("://")
		.map(|(_, rest)| rest.split('/').next().unwrap_or(rest))
		.unwrap_or("unknown")
}

#[cfg(test)]
mod tests {
	use super::*;

	fn encoded(url: &str) -> String {
		format!("/i{}", URL_SAFE_NO_PAD.encode(url))
	}

	#[test]
	fn an_encoded_https_url_round_trips() {
		let url = "https://d3lyqctnm3b6pb.cloudfront.net/a.jpg?Expires=1&Signature=x/y+z";

		assert_eq!(decode_target(&encoded(url)).unwrap().url, url);
	}

	#[test]
	fn anything_that_is_not_an_https_url_decodes_to_nothing() {
		for url in [
			"http://cdns.grindr.com/x",
			"file:///etc/passwd",
			"ogmedia://localhost/loop",
			"",
		] {
			assert!(decode_target(&encoded(url)).is_none(), "{url}");
		}
		assert!(decode_target("/inot base64!").is_none());
		assert!(decode_target("no leading slash").is_none());
		assert!(decode_target("/").is_none());
	}

	#[test]
	fn the_encoding_never_contains_a_character_the_url_form_rewrites() {
		let encoded = encoded(
			"https://cdns.grindr.com/images/thumb/320x320/ff?a=b&c=d/e+f",
		);

		assert!(!encoded.contains("://"), "{encoded}");
		assert!(!encoded.contains('%'), "{encoded}");
	}

	#[test]
	fn the_tag_picks_the_stack_and_an_unknown_tag_is_refused() {
		let payload = URL_SAFE_NO_PAD.encode("https://cdns.grindr.com/x");

		assert_eq!(
			decode_target(&format!("/i{payload}")).unwrap().fetcher,
			MediaFetcher::ImageLoader
		);
		assert_eq!(
			decode_target(&format!("/v{payload}")).unwrap().fetcher,
			MediaFetcher::MediaPlayer
		);
		assert!(decode_target(&format!("/x{payload}")).is_none());
		assert!(decode_target(&format!("/{payload}")).is_none());
	}

	#[test]
	fn a_host_carries_none_of_the_signed_query() {
		let host = host_of(
			"https://d3lyqctnm3b6pb.cloudfront.net/a.jpg?Signature=secret",
		);

		assert_eq!(host, "d3lyqctnm3b6pb.cloudfront.net");
	}

	#[test]
	fn media_urls_allow_grindr_cloudfront_and_giphy_media_over_https() {
		for url in [
			"https://cdns.grindr.com/images/thumb/320x320/ff",
			"https://cdns.grindr.com/images/profile/1024x1024/abc",
			"https://cdns.grindr.com/grindr/chat/gaymoji/1_2_Yass.png",
			"https://cdns.grindr.com/videos/clip.mp4",
			"https://CDNS.GRINDR.COM/images/thumb/abc",
			"https://d3lyqctnm3b6pb.cloudfront.net/a.jpg?Expires=1&Signature=x/y+z",
			"https://d3.cloudfront.net/albums/c.jpg?Signature=OLD",
			"https://d3w4wp6rol9nvz.cloudfront.net/clip.mp4",
			"https://a.b.cloudfront.net/nested.jpg",
			"https://cloudfront.net/apex.jpg",
			"https://media.giphy.com/media/abc/giphy.gif",
			"https://media0.giphy.com/media/abc/200.gif",
			"https://media2.giphy.com/media/abc/200.webp",
			"https://media4.giphy.com/media/x.gif",
		] {
			assert!(media_url_allowed(url), "{url}");
			assert!(decode_target(&encoded(url)).is_some(), "{url}");
		}
	}

	#[test]
	fn media_urls_reject_lookalikes_userinfo_and_non_https() {
		for url in [
			"https://api.giphy.com/v1/gifs/trending",
			"https://i.giphy.com/abc.gif",
			"https://giphy.com/gifs/abc",
			"https://media5.giphy.com/x.gif",
			"https://media.giphy.com.evil.com/x.gif",
			"https://a.media2.giphy.com/x.gif",
			"https://cdns.grindr.com.evil.com/x",
			"https://evil.cdns.grindr.com/x",
			"https://notcdns.grindr.com/x",
			"https://grindr.com/x",
			"https://notcloudfront.net/a.jpg",
			"https://cloudfront.net.evil.com/a.jpg",
			"https://evil.cloudfront.net.evil.com/a.jpg",
			"https://d3.cloudfront.net.evil.com/a.jpg",
			"http://cdns.grindr.com/images/thumb/ff",
			"http://d3.cloudfront.net/a.jpg",
			"http://media.giphy.com/media/abc/200.gif",
			"file:///etc/passwd",
			"ogmedia://localhost/loop",
			"https://user:secret@cdns.grindr.com/x",
			"https://cdns.grindr.com@evil.com/x",
			"https://evil.com@cdns.grindr.com/x",
			"https://media.giphy.com@d1abcdef.cloudfront.net/200.gif",
			"https://cdns.grindr.com:8443/x",
			"https://127.0.0.1/x",
			"https://[::1]/x",
			"",
			"not a url",
		] {
			assert!(!media_url_allowed(url), "{url}");
			assert!(decode_target(&encoded(url)).is_none(), "{url}");
		}
	}
}
