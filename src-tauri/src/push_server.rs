#[cfg(any(feature = "push-e2e", target_os = "ios", test))]
use push_client::CustomAnchors;
#[cfg(not(feature = "push-e2e"))]
use push_client::OfficialAnchors;
use push_client::{Anchors, ServerConfig};
use serde::Serialize;
use tauri::Url;

#[cfg(not(feature = "push-e2e"))]
const CONFIDENTIAL_SPACE_ROOT_SHA256: &str =
	"148b293821bb0c6a317f413c8ba475814091cb22d49b9e3c94198db8e8f86c39";

#[cfg(not(feature = "push-e2e"))]
const PROJECT_ID: &str = "opengrind-push";

#[cfg(not(feature = "push-e2e"))]
const TOKENS_FROM: i64 = 1_795_392_000;

const OFFICIAL_PRIVACY_POLICY: &str =
	"https://opengrind.org/privacy#push-opengrind-org";

// WARNING: a push server reads every Grindr notification in plaintext: who
// wrote, what they wrote, every tap. A build that points this anywhere else
// trusts whoever runs that server with all of it.
#[cfg(not(feature = "push-e2e"))]
pub const PUSH_SERVER: ServerConfig<'static> = ServerConfig {
	url: "https://push.opengrind.org",
	anchors: Anchors::Official(OfficialAnchors {
		attestation_root_sha256: CONFIDENTIAL_SPACE_ROOT_SHA256,
		approved_digests: &["sha256:34a4bce0073085233cd4c76ec22f2c27f4013bc9a2e8b6f613d389bed11fb6cd"],
		tokens_from: TOKENS_FROM,
		project_id: PROJECT_ID,
	}),
};

#[cfg(feature = "push-e2e")]
pub const PUSH_SERVER: ServerConfig<'static> = ServerConfig {
	url: env!("OG_PUSH_E2E_URL"),
	anchors: Anchors::Custom(CustomAnchors {
		relay_key: env!("OG_PUSH_E2E_RELAY_KEY"),
		vapid_key: env!("OG_PUSH_E2E_VAPID_KEY"),
		extra_root: Some(include_bytes!(env!("OG_PUSH_E2E_ROOT"))),
	}),
};

// A custom relay is deliberately opt-in at build time. These are PUBLIC keys,
// not Apple provider credentials. Keep the APNs .p8 on the relay host.
#[cfg(all(any(target_os = "ios", test), not(feature = "push-e2e")))]
fn independent_config<'a>(
	url: Option<&'a str>,
	relay_key: Option<&'a str>,
	vapid_key: Option<&'a str>,
) -> Option<ServerConfig<'a>> {
	let url = url?;
	let parsed = Url::parse(url).ok()?;
	if parsed.scheme() != "https"
		|| parsed.host_str().is_none()
		|| parsed.host_str() == Some("push.opengrind.org")
		|| !parsed.username().is_empty()
		|| parsed.password().is_some()
		|| parsed.path() != "/"
		|| parsed.query().is_some()
		|| parsed.fragment().is_some()
	{
		return None;
	}
	let config = ServerConfig {
		url,
		anchors: Anchors::Custom(CustomAnchors {
			relay_key: relay_key?,
			vapid_key: vapid_key?,
		}),
	};
	push_client::PushClient::new(&config).ok()?;
	Some(config)
}

#[cfg(target_os = "ios")]
pub fn nightgilt_server() -> Option<ServerConfig<'static>> {
	#[cfg(feature = "push-e2e")]
	return None;
	#[cfg(not(feature = "push-e2e"))]
	{
		use std::sync::OnceLock;
		static CONFIG: OnceLock<Option<ServerConfig<'static>>> =
			OnceLock::new();
		let bundle = objc2_foundation::NSBundle::mainBundle()
			.bundleIdentifier()
			.map(|id| id.to_string());
		if cfg!(demo)
			|| bundle.as_deref()
				!= Some(crate::api::push::delivery::NIGHTGILT_BUNDLE_IDENTIFIER)
		{
			return None;
		}
		*CONFIG.get_or_init(|| {
			independent_config(
				option_env!("TAURI_NIGHTGILT_PUSH_PUBLIC_ORIGIN")
					.or(option_env!("NIGHTGILT_PUSH_URL")),
				option_env!("TAURI_NIGHTGILT_PUSH_RELAY_PUBLIC_POINT")
					.or(option_env!("NIGHTGILT_PUSH_RELAY_KEY")),
				option_env!("TAURI_NIGHTGILT_PUSH_VAPID_PUBLIC_POINT")
					.or(option_env!("NIGHTGILT_PUSH_VAPID_KEY")),
			)
		})
	}
}

pub fn active_server() -> ServerConfig<'static> {
	#[cfg(target_os = "ios")]
	if let Some(config) = nightgilt_server() {
		return config;
	}
	PUSH_SERVER
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushServerLinks {
	pub host: String,
	pub official: bool,
	pub privacy_policy: Option<String>,
}

pub fn links(server: &ServerConfig<'_>) -> PushServerLinks {
	let root = server.url.trim_end_matches('/');
	let host = Url::parse(root)
		.ok()
		.and_then(|url| url.host_str().map(str::to_owned))
		.unwrap_or_else(|| root.to_owned());
	match server.anchors {
		Anchors::Official(_) => PushServerLinks {
			host,
			official: true,
			privacy_policy: Some(OFFICIAL_PRIVACY_POLICY.to_owned()),
		},
		Anchors::Custom(_) => PushServerLinks {
			host,
			official: false,
			privacy_policy: Some(format!("{root}/privacy")),
		},
	}
}

#[cfg(test)]
mod tests {
	#[cfg(not(feature = "push-e2e"))]
	use std::time::{SystemTime, UNIX_EPOCH};

	use push_client::{CustomAnchors, PushClient};

	use super::*;

	#[cfg(not(feature = "push-e2e"))]
	#[test]
	fn independent_relay_requires_https_and_both_valid_pins() {
		// Public P-256 generator point, for validation tests only.
		let relay = concat!(
			"046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296",
			"4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5",
		);
		let vapid = concat!(
			"BGsX0fLhLEJH-Lzm5WOkQPJ3A32BLeszoPShOUXYmMKW",
			"sBy9HAHlgGVxGBS1g_Bh6dQxzKmUzqExNEm_l8hArgo",
		);
		let origin = "https://relay.example.net";
		let configured =
			independent_config(Some(origin), Some(relay), Some(vapid)).unwrap();
		assert!(matches!(configured.anchors, Anchors::Custom(_)));
		assert_eq!(
			links(&configured).privacy_policy.as_deref(),
			Some("https://relay.example.net/privacy")
		);
		assert!(!links(&configured).official);
		for url in [
			"http://relay.example.net",
			"https://push.opengrind.org",
			"https://relay.example.net/path",
			"https://user@relay.example.net",
			"https://relay.example.net/?x=1",
			"https://relay.example.net/#x",
		] {
			assert!(
				independent_config(Some(url), Some(relay), Some(vapid))
					.is_none(),
				"{url}"
			);
		}
		assert!(independent_config(None, Some(relay), Some(vapid)).is_none());
		assert!(independent_config(Some(origin), None, Some(vapid)).is_none());
		assert!(independent_config(Some(origin), Some(relay), None).is_none());
		assert!(independent_config(Some(origin), Some("bad"), Some(vapid))
			.is_none());
		assert!(independent_config(Some(origin), Some(relay), Some("bad"))
			.is_none());
	}

	fn custom(url: &str) -> ServerConfig<'_> {
		ServerConfig {
			url,
			anchors: Anchors::Custom(CustomAnchors {
				relay_key: "",
				vapid_key: "",
				#[cfg(feature = "push-e2e")]
				extra_root: None,
			}),
		}
	}

	#[cfg(not(feature = "push-e2e"))]
	#[test]
	fn the_official_server_names_its_host_and_its_part_of_our_privacy_policy() {
		assert_eq!(
			links(&PUSH_SERVER),
			PushServerLinks {
				host: "push.opengrind.org".to_owned(),
				official: true,
				privacy_policy: Some(
					"https://opengrind.org/privacy#push-opengrind-org"
						.to_owned(),
				),
			}
		);
	}

	#[cfg(not(feature = "push-e2e"))]
	#[test]
	fn the_official_server_refuses_tokens_from_before_its_launch() {
		let Anchors::Official(anchors) = PUSH_SERVER.anchors else {
			panic!("the release build trusts a custom server");
		};
		let now = SystemTime::now()
			.duration_since(UNIX_EPOCH)
			.unwrap()
			.as_secs();
		let floor = u64::try_from(anchors.tokens_from).unwrap();
		assert!(floor > 0, "any token however old is accepted");
		assert!(floor <= now, "no token is accepted yet");
		assert_eq!(floor, 20_780 * 24 * 60 * 60);
	}

	#[test]
	fn the_official_server_is_reached_over_https_at_its_root() {
		let url = Url::parse(PUSH_SERVER.url).unwrap();
		assert_eq!(url.scheme(), "https");
		assert_eq!(url.path(), "/");
	}

	#[test]
	fn the_compiled_in_server_and_its_anchors_make_a_usable_client() {
		assert!(PushClient::new(&PUSH_SERVER).is_ok());
	}

	#[cfg(feature = "push-e2e")]
	#[test]
	fn the_e2e_build_links_the_policy_on_its_own_server() {
		assert_eq!(
			links(&PUSH_SERVER).privacy_policy.as_deref(),
			Some(
				format!("{}/privacy", PUSH_SERVER.url.trim_end_matches('/'))
					.as_str()
			)
		);
	}

	#[cfg(feature = "push-e2e")]
	#[test]
	fn the_e2e_build_trusts_its_local_ca_on_the_custom_server() {
		let Anchors::Custom(anchors) = PUSH_SERVER.anchors else {
			panic!("the e2e build trusts the official server");
		};
		assert!(anchors.extra_root.is_some_and(|root| !root.is_empty()));
	}

	#[test]
	fn a_custom_server_shows_its_bare_host_and_keeps_its_path_for_the_policy() {
		assert_eq!(
			links(&custom("https://relay.example.net:8443/push/")),
			PushServerLinks {
				host: "relay.example.net".to_owned(),
				official: false,
				privacy_policy: Some(
					"https://relay.example.net:8443/push/privacy".to_owned(),
				),
			}
		);
	}

	#[cfg(not(feature = "push-e2e"))]
	#[test]
	fn the_frontend_reads_the_links_by_their_camel_case_names() {
		assert_eq!(
			serde_json::to_value(links(&PUSH_SERVER)).unwrap(),
			serde_json::json!({
				"host": "push.opengrind.org",
				"official": true,
				"privacyPolicy":
					"https://opengrind.org/privacy#push-opengrind-org",
			})
		);
	}
}
