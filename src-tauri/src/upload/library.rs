use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::staged::StagedMedia;
use crate::error::AppError;
use crate::media::MediaProxy;
use crate::photo;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaLibraryStatus {
	cached_items: usize,
	cached_bytes: usize,
	staged_items: usize,
	staged_bytes: u64,
}

async fn status(app: &AppHandle) -> Result<MediaLibraryStatus, AppError> {
	let (cached_items, cached_bytes) =
		app.state::<MediaProxy>().cache_stats().await;
	let staged = photo::off_thread({
		let app = app.clone();
		move || StagedMedia::of(&app)?.stats()
	})
	.await?
	.map_err(super::media_error)?;
	Ok(MediaLibraryStatus {
		cached_items,
		cached_bytes,
		staged_items: staged.0,
		staged_bytes: staged.1,
	})
}

#[tauri::command]
pub async fn media_library_status(
	app: AppHandle,
) -> Result<MediaLibraryStatus, AppError> {
	status(&app).await
}

#[tauri::command]
pub async fn clear_media_library(
	app: AppHandle,
) -> Result<MediaLibraryStatus, AppError> {
	app.state::<MediaProxy>().forget_everything().await;
	photo::off_thread({
		let app = app.clone();
		move || StagedMedia::of(&app)?.discard_all()
	})
	.await?
	.map_err(super::media_error)?;
	status(&app).await
}
