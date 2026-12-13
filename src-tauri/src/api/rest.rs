use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use crate::error::AppError;
use crate::state::AppState;

const SIGNED_UPLOAD_PATHS: [&str; 2] =
	["/v5/media/upload", "/v6/chat/media/upload"];

fn requires_device_signature(path: &str) -> bool {
	let path = path.split(['?', '#']).next().unwrap_or(path);
	SIGNED_UPLOAD_PATHS.contains(&path)
}

pub(crate) fn refuse_signed_path(path: &str) -> Result<(), AppError> {
	if requires_device_signature(path) {
		return Err(AppError::Api {
			code: 400,
			message: format!("{path} needs the signed upload command"),
		});
	}
	Ok(())
}

pub(crate) fn parse_method(method: &str) -> Result<grindr::Method, AppError> {
	grindr::Method::from_str(method).map_err(|_| AppError::Api {
		code: 400,
		message: format!("Invalid method: {method}"),
	})
}

#[derive(Serialize, Deserialize)]
pub struct RawResponse {
	pub status: u16,
	#[serde(with = "serde_bytes")]
	pub body: Vec<u8>,
}

#[derive(Deserialize)]
struct RequestPayload {
	method: String,
	path: String,
	#[serde(with = "serde_bytes")]
	#[serde(default)]
	body: Option<Vec<u8>>,
}

fn decode_request(payload: &str) -> Result<RequestPayload, AppError> {
	let bytes = STANDARD.decode(payload).map_err(|e| {
		AppError::Http(format!("Failed to decode base64 payload: {e}"))
	})?;
	rmp_serde::from_slice(&bytes).map_err(|e| {
		AppError::Http(format!("Failed to decode request payload: {e}"))
	})
}

pub(crate) fn encode_response(
	response: &RawResponse,
) -> Result<String, AppError> {
	rmp_serde::encode::to_vec_named(response)
		.map(|bytes| STANDARD.encode(&bytes))
		.map_err(|e| AppError::Http(e.to_string()))
}

#[tauri::command]
pub async fn request(
	state: tauri::State<'_, AppState>,
	payload: String,
) -> Result<String, AppError> {
	let payload = decode_request(&payload)?;

	refuse_signed_path(&payload.path)?;
	let method = parse_method(&payload.method)?;

	let json_body: Option<serde_json::Value> = match payload.body {
		Some(b) => Some(
			rmp_serde::from_slice::<serde_json::Value>(&b).map_err(|e| {
				AppError::Http(format!("Failed to decode msgpack body: {e}"))
			})?,
		),
		None => None,
	};

	let client = state.client()?;
	let request = client.request(method, &payload.path);
	let request = match &json_body {
		Some(body) => request.json(body),
		None => request,
	};
	let raw = request
		.send()
		.await
		.map_err(|e| AppError::from_client_error(e, client))?;

	encode_response(&RawResponse {
		status: raw.status,
		body: raw.body,
	})
}

const MAX_EXTERNAL_BYTES: usize = 4 * 1024 * 1024;

/// Callers, and the hosts they actually request:
/// - `gifs.ts` — `api.giphy.com` (trending and search JSON)
/// - `giphy-link.ts` — `media.giphy.com` (GIF header via a range request);
///   `media0`–`media4.giphy.com` are the same CDN family the GIF schema accepts
/// - `gaymoji.ts` — `cdns.grindr.com` (Gaymoji manifest)
pub(crate) fn external_fetch_allowed(raw: &str) -> bool {
	crate::https::https_domain(raw).is_some_and(|host| {
		host == "api.giphy.com"
			|| host == "cdns.grindr.com"
			|| crate::https::is_giphy_media_host(&host)
	})
}

#[tauri::command]
pub async fn fetch_external(
	state: tauri::State<'_, AppState>,
	url: String,
	range: Option<String>,
) -> Result<String, AppError> {
	if !external_fetch_allowed(&url) {
		return Err(AppError::Http("That address is not allowed".to_owned()));
	}
	let client = state.client()?;
	let response = client
		.fetch_media(grindr::MediaRequest {
			url: &url,
			range: range.as_deref(),
			max_bytes: MAX_EXTERNAL_BYTES,
			fetcher: grindr::MediaFetcher::Plain,
		})
		.await
		.map_err(|e| AppError::from_client_error(e, client))?;

	encode_response(&RawResponse {
		status: response.status,
		body: Vec::from(response.body),
	})
}

#[cfg(test)]
mod tests {
	use super::*;

	#[derive(Serialize)]
	struct RequestAsFetchRestSendsIt<'a> {
		method: &'a str,
		path: &'a str,
		#[serde(with = "serde_bytes")]
		body: Option<Vec<u8>>,
	}

	fn as_payload<T: Serialize>(value: &T) -> String {
		STANDARD.encode(rmp_serde::encode::to_vec_named(value).unwrap())
	}

	fn position(haystack: &[u8], needle: &[u8]) -> Option<usize> {
		haystack
			.windows(needle.len())
			.position(|window| window == needle)
	}

	#[test]
	fn a_request_carrying_a_json_body_decodes_to_the_same_json() {
		let body = serde_json::json!({ "targetProfileIds": [1, 2], "q": null });
		let payload = as_payload(&RequestAsFetchRestSendsIt {
			method: "POST",
			path: "/v3/profiles",
			body: Some(rmp_serde::encode::to_vec_named(&body).unwrap()),
		});

		let decoded = decode_request(&payload).unwrap();

		assert_eq!(decoded.method, "POST");
		assert_eq!(decoded.path, "/v3/profiles");
		assert_eq!(
			rmp_serde::from_slice::<serde_json::Value>(&decoded.body.unwrap())
				.unwrap(),
			body
		);
	}

	#[test]
	fn a_null_body_and_a_missing_body_both_decode_to_none() {
		let with_null = as_payload(&RequestAsFetchRestSendsIt {
			method: "GET",
			path: "/v7/profiles/1",
			body: None,
		});
		let without_key = as_payload(&serde_json::json!({
			"method": "GET",
			"path": "/v7/profiles/1",
		}));

		assert!(decode_request(&with_null).unwrap().body.is_none());
		assert!(decode_request(&without_key).unwrap().body.is_none());
	}

	#[test]
	fn the_signed_upload_paths_are_the_ones_the_rest_bridge_refuses() {
		assert!(requires_device_signature("/v5/media/upload"));
		assert!(requires_device_signature(
			"/v6/chat/media/upload?takenOnGrindr=true"
		));

		assert!(!requires_device_signature(
			"/v5/chat/media/upload?takenOnGrindr=false"
		));
		assert!(!requires_device_signature("/v7/profiles/1"));
	}

	#[test]
	fn a_signed_upload_path_is_refused_with_a_client_error() {
		assert!(matches!(
			refuse_signed_path("/v5/media/upload"),
			Err(AppError::Api { code: 400, .. })
		));
		assert!(
			refuse_signed_path("/v1/albums/1/content?isFresh=false").is_ok()
		);
	}

	#[test]
	fn a_payload_that_is_not_base64_or_not_msgpack_is_an_error() {
		assert!(decode_request("not base64!!").is_err());
		assert!(decode_request(&STANDARD.encode(b"not msgpack")).is_err());
	}

	#[test]
	fn a_response_is_keyed_by_name_and_carries_its_body_as_msgpack_bin() {
		let body = vec![0x00, 0xff, 0x7b, 0x22, 0x61, 0x22, 0x7d];

		let encoded = encode_response(&RawResponse {
			status: 404,
			body: body.clone(),
		})
		.unwrap();

		let bytes = STANDARD.decode(&encoded).unwrap();
		assert!(position(&bytes, b"status").is_some());
		let body_key = position(&bytes, b"body").unwrap();
		assert!(
			matches!(bytes[body_key + 4], 0xc4..=0xc6),
			"fetchRest parses body with z.instanceof(Uint8Array), which needs msgpack bin"
		);

		let round_tripped: RawResponse = rmp_serde::from_slice(&bytes).unwrap();
		assert_eq!(round_tripped.status, 404);
		assert_eq!(round_tripped.body, body);
	}

	#[test]
	fn external_fetches_allow_giphy_and_the_gaymoji_host_over_https() {
		for url in [
			"https://api.giphy.com/v1/gifs/trending?api_key=secret",
			"https://API.GIPHY.COM/v1/gifs/search?q=hi",
			"https://api.giphy.com:443/v1/gifs/trending",
			"https://media.giphy.com/media/abc/giphy.gif",
			"https://media0.giphy.com/media/abc/200.gif",
			"https://media1.giphy.com/media/abc/200.gif",
			"https://media2.giphy.com/media/abc/200.gif",
			"https://media3.giphy.com/media/abc/200.gif",
			"https://media4.giphy.com/media/abc/200.gif",
			"https://cdns.grindr.com/grindr/chat/gaymoji",
			"https://cdns.grindr.com/grindr/chat/gaymoji/1_2_Yass.png",
		] {
			assert!(external_fetch_allowed(url), "{url}");
		}
	}

	#[test]
	fn external_fetches_reject_lookalike_hosts_userinfo_and_other_schemes() {
		for url in [
			"https://api.giphy.com.evil.com/v1/gifs",
			"https://api.giphy.com.evil.com",
			"https://evilapi.giphy.com/v1",
			"https://api.giphy.com%2eevil.com/v1",
			"https://cdn.api.giphy.com/v1",
			"https://giphy.com/gifs/abc",
			"https://www.giphy.com/gifs/abc",
			"https://i.giphy.com/abc.gif",
			"https://media5.giphy.com/media/abc/200.gif",
			"https://a.media.giphy.com/media/abc/200.gif",
			"https://media.giphy.com.evil.com/x.gif",
			"https://notcdns.grindr.com/x",
			"https://evil.cdns.grindr.com/x",
			"https://cdns.grindr.com.evil.com/x",
			"https://d3.cloudfront.net/a.jpg",
			"http://api.giphy.com/v1/gifs/trending",
			"http://cdns.grindr.com/grindr/chat/gaymoji",
			"http://media.giphy.com/media/abc/200.gif",
			"file:///etc/passwd",
			"javascript:alert(1)",
			"https://user:secret@api.giphy.com/v1",
			"https://api.giphy.com@evil.com/v1",
			"https://evil.com@api.giphy.com/v1",
			"https://media.giphy.com@d1abcdef.cloudfront.net/200.gif",
			"https://api.giphy.com:8443/v1",
			"https://127.0.0.1/v1",
			"https://[::1]/v1",
			"",
			"not a url",
			" https://api.giphy.com/v1",
		] {
			assert!(!external_fetch_allowed(url), "{url}");
		}
	}
}
