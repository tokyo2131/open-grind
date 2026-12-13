use url::Host;

/// Host of an `https` URL with no userinfo and no explicit port.
///
/// `url::Url` is the parser the HTTP stack uses, so a lookalike such as
/// `api.giphy.com.evil.com`, `api.giphy.com@evil.com`, or an address with a
/// user and a password cannot present a different host than the one checked
/// here. IP addresses are refused: nothing this app fetches is addressed that
/// way.
pub(crate) fn https_domain(raw: &str) -> Option<String> {
	// A space is never part of a URL this app builds. Rejecting it keeps a
	// leading space from being ignored by the parser and still matching.
	if raw.bytes().any(|byte| byte.is_ascii_whitespace()) {
		return None;
	}
	let url = url::Url::parse(raw).ok()?;
	if url.scheme() != "https" {
		return None;
	}
	if !url.username().is_empty() || url.password().is_some() {
		return None;
	}
	if url.port().is_some() {
		return None;
	}
	match url.host()? {
		Host::Domain(host) => {
			// A trailing root dot is the same DNS name. One dot is folded
			// away; anything left over is not a host we list.
			let host = host.strip_suffix('.').unwrap_or(host);
			if host.is_empty() || host.ends_with('.') {
				return None;
			}
			Some(host.to_owned())
		}
		Host::Ipv4(_) | Host::Ipv6(_) => None,
	}
}

/// `media.giphy.com` and `media0.giphy.com` through `media4.giphy.com`.
/// A further label (`a.media.giphy.com`) or a different sibling
/// (`i.giphy.com`, `api.giphy.com`) is not a media host.
pub(crate) fn is_giphy_media_host(host: &str) -> bool {
	let Some(name) = host.strip_suffix(".giphy.com") else {
		return false;
	};
	matches!(
		name,
		"media" | "media0" | "media1" | "media2" | "media3" | "media4"
	)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_normal_https_url_yields_its_lowercased_domain() {
		assert_eq!(
			https_domain("https://API.GIPHY.COM/v1/gifs?q=a").as_deref(),
			Some("api.giphy.com")
		);
		assert_eq!(
			https_domain("https://api.giphy.com:443/v1").as_deref(),
			Some("api.giphy.com")
		);
		assert_eq!(
			https_domain("https://api.giphy.com./v1").as_deref(),
			Some("api.giphy.com")
		);
	}

	#[test]
	fn userinfo_ports_and_non_https_schemes_yield_nothing() {
		for raw in [
			"http://api.giphy.com/v1",
			"file:///etc/passwd",
			"javascript:alert(1)",
			"https://user:secret@api.giphy.com/v1",
			"https://api.giphy.com@evil.com/v1",
			"https://evil.com@api.giphy.com/v1",
			"https://:secret@api.giphy.com/v1",
			"https://api.giphy.com:8443/v1",
			"https://127.0.0.1/",
			"https://[::1]/",
			"api.giphy.com/v1",
			"",
			" https://api.giphy.com/v1",
		] {
			assert!(https_domain(raw).is_none(), "{raw}");
		}
	}

	#[test]
	fn giphy_media_hosts_are_only_the_numbered_media_labels() {
		for host in [
			"media.giphy.com",
			"media0.giphy.com",
			"media1.giphy.com",
			"media2.giphy.com",
			"media3.giphy.com",
			"media4.giphy.com",
		] {
			assert!(is_giphy_media_host(host), "{host}");
		}
		for host in [
			"media5.giphy.com",
			"media.giphy.com.evil.com",
			"a.media.giphy.com",
			"i.giphy.com",
			"api.giphy.com",
			"giphy.com",
			"media.giphy.com.",
			"notgiphy.com",
		] {
			assert!(!is_giphy_media_host(host), "{host}");
		}
	}
}
