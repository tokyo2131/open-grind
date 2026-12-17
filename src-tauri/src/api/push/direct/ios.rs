use std::cell::OnceCell;
use std::future::Future;
use std::ptr::NonNull;
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool};
use objc2::{msg_send, MainThreadMarker};
use objc2_foundation::{
	NSArray, NSDictionary, NSError, NSString, NSUserDefaults, NSURL,
};
use objc2_ui_kit::{
	UIApplication, UIApplicationWillEnterForegroundNotification,
	UIBackgroundFetchResult,
};
use objc2_user_notifications::{
	UNAuthorizationOptions, UNAuthorizationStatus,
	UNMutableNotificationContent, UNNotification,
	UNNotificationInterruptionLevel, UNNotificationPresentationOptions,
	UNNotificationRequest, UNNotificationResponse, UNNotificationSettings,
	UNUserNotificationCenter,
};
use push_client::PushClient;
use push_store::{Keychain, Suite};
use relay_protocol::{CheckTrigger, KillSwitch, Ledger};
use tao::platform::ios::{set_remote_notification_handler, RemoteNotification};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tokio::sync::oneshot;

use super::flow::{
	self, Choices, Device, DirectKillSwitch, DirectShutdown, DirectStore, Home,
	WakeNotice,
};
use super::taps::PendingDeeplink;
use crate::api::push::helper::ios::refresh;
use crate::api::push::helper::ios::{SharedGrindr, TauriSpawner};
use crate::api::push::helper::tokens::GrindrRegistry;
use crate::api::push::{
	FastSource, NotificationPermission, NotificationPermissionState,
	PushCategory, PushError, PushMode, PushSignal, RelayStatus,
};
use crate::background_task::{background_hold, BackgroundHold};
use crate::native_strings::NativeText;
use crate::push_server::{active_server, nightgilt_server};
use crate::state::AppState;
use crate::uikit::{observe, on_main_thread, Observer};

const MAIN_THREAD_TAG: &str = "push-direct";
const DEVICE_TOKEN_WAIT: Duration = Duration::from_secs(30);
const BACKGROUND_PUSH_LIMIT: Duration = Duration::from_secs(25);
const RECORD_KEY: &str = "c";
const HOUSEKEEPING_THREAD: &str = "og.housekeeping";
const WAKE_NOTICE_IDENTIFIER: &str = "og.paused";
const NOTIFICATIONS_KEY: &str = "push-direct.notifications";
const MODE_KEY: &str = "push-direct.mode";
const FAST_SOURCE_KEY: &str = "push-direct.fast-source";
const WAKE_NOTICE_KEY: &str = "push-direct.pause";
const WAKE_NOTICE_WAITING: &str = "waiting";
const WAKE_NOTICE_SHOWN: &str = "noticed";
const FAST: &str = "fast";
const SLOW: &str = "slow";
const RELAY: &str = "relay";

static HOME: Home<IosDevice> = Home::new();
static APP: OnceLock<AppHandle> = OnceLock::new();
static DEVICE_TOKEN_WAITERS: Mutex<Vec<oneshot::Sender<Option<String>>>> =
	Mutex::new(Vec::new());
static DEEPLINK: Mutex<Option<PendingDeeplink>> = Mutex::new(None);
static WATCHER: Mutex<Option<Channel<PushSignal>>> = Mutex::new(None);

thread_local! {
	static FOREGROUND: OnceCell<Observer> = const { OnceCell::new() };
}

fn locked<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
	mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Clone)]
struct IosDevice {
	app: AppHandle,
}

impl Device for IosDevice {
	type Vault = Keychain;
	type Preferences = Suite;
	type Registry = GrindrRegistry<SharedGrindr, TauriSpawner>;
	type Server = PushClient;
	type Spawner = TauriSpawner;
	type Hold = BackgroundHold<tauri::Wry>;

	fn home(&self) -> &'static Home<IosDevice> {
		&HOME
	}

	fn applicable(&self) -> bool {
		applicable()
	}

	fn open_store(&self) -> Option<DirectStore<IosDevice>> {
		push_store::shared_group()?.open_for_app().ok()
	}

	fn registry(&self) -> GrindrRegistry<SharedGrindr, TauriSpawner> {
		GrindrRegistry {
			calls: SharedGrindr,
			spawner: TauriSpawner,
		}
	}

	fn kill_switch(
		&self,
		ledger: &'static Ledger<DirectStore<IosDevice>>,
		shutdown: &'static DirectShutdown,
	) -> DirectKillSwitch<IosDevice> {
		KillSwitch::new(ledger, shutdown)
	}

	fn server(&self) -> Option<PushClient> {
		configured_client()
	}

	fn spawner(&self) -> TauriSpawner {
		TauriSpawner
	}

	fn hold(&self) -> impl Future<Output = BackgroundHold<tauri::Wry>> + Send {
		background_hold(&self.app)
	}

	fn now_seconds(&self) -> i64 {
		SystemTime::now()
			.duration_since(UNIX_EPOCH)
			.map_or(0, |elapsed| {
				i64::try_from(elapsed.as_secs()).unwrap_or(i64::MAX)
			})
	}

	fn monotonic_ms(&self) -> i64 {
		static STARTED: OnceLock<Instant> = OnceLock::new();
		let elapsed = STARTED.get_or_init(Instant::now).elapsed();
		i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
	}

	fn random_fraction(&self) -> f64 {
		getrandom::u64()
			.map_or(0.5, |bits| (bits >> 11) as f64 / (1u64 << 53) as f64)
	}

	fn wait(&self, duration: Duration) -> impl Future<Output = ()> + Send {
		tokio::time::sleep(duration)
	}

	fn signed_in_profile(&self) -> Option<String> {
		let state = self.app.try_state::<AppState>()?;
		let sessions = state.client().ok()?.session_receiver();
		let profile_id =
			sessions.borrow().as_ref()?.credentials.profile_id.clone();
		profile_id.filter(|profile_id| !profile_id.is_empty())
	}

	fn device_token(&self) -> impl Future<Output = Option<String>> + Send {
		let (sender, receiver) = oneshot::channel();
		{
			let mut waiters = locked(&DEVICE_TOKEN_WAITERS);
			waiters.retain(|waiter| !waiter.is_closed());
			waiters.push(sender);
		}
		on_main_thread(&self.app, MAIN_THREAD_TAG, |mtm| {
			UIApplication::sharedApplication(mtm)
				.registerForRemoteNotifications();
		});
		async move {
			tokio::time::timeout(DEVICE_TOKEN_WAIT, receiver)
				.await
				.ok()?
				.ok()?
		}
	}

	fn language(&self) -> Option<String> {
		crate::app_language::shown(&self.app)
	}

	fn choices(&self) -> Choices {
		let defaults = NSUserDefaults::standardUserDefaults();
		let text = |key: &str| {
			defaults
				.stringForKey(&NSString::from_str(key))
				.map(|value| value.to_string())
		};
		let fallback = Choices::default();
		Choices {
			notifications: defaults
				.boolForKey(&NSString::from_str(NOTIFICATIONS_KEY)),
			mode: match text(MODE_KEY).as_deref() {
				Some(SLOW) => PushMode::Slow,
				Some(FAST) => PushMode::Fast,
				Some(_) | None => fallback.mode,
			},
			fast_source: match text(FAST_SOURCE_KEY).as_deref() {
				Some(RELAY) => Some(FastSource::Relay),
				Some(_) | None => None,
			},
		}
	}

	fn save_choices(&self, choices: Choices) {
		let defaults = NSUserDefaults::standardUserDefaults();
		defaults.setBool_forKey(
			choices.notifications,
			&NSString::from_str(NOTIFICATIONS_KEY),
		);
		let mode = match choices.mode {
			PushMode::Fast => FAST,
			PushMode::Slow => SLOW,
		};
		put_text(&defaults, MODE_KEY, Some(mode));
		let fast_source = match choices.fast_source {
			Some(FastSource::Relay) => Some(RELAY),
			Some(FastSource::Addon) | None => None,
		};
		put_text(&defaults, FAST_SOURCE_KEY, fast_source);
	}

	fn wake_notice(&self) -> Option<WakeNotice> {
		let stored = NSUserDefaults::standardUserDefaults()
			.stringForKey(&NSString::from_str(WAKE_NOTICE_KEY))?;
		match stored.to_string().as_str() {
			WAKE_NOTICE_SHOWN => Some(WakeNotice { shown: true }),
			_ => Some(WakeNotice { shown: false }),
		}
	}

	fn save_wake_notice(&self, notice: Option<WakeNotice>) {
		let stored = notice.map(|notice| match notice.shown {
			true => WAKE_NOTICE_SHOWN,
			false => WAKE_NOTICE_WAITING,
		});
		put_text(
			&NSUserDefaults::standardUserDefaults(),
			WAKE_NOTICE_KEY,
			stored,
		);
	}

	fn show_wake_notice(&self) {
		let body = crate::app_language::native_strings(&self.app)
			.text(NativeText::PushWakeNotice)
			.to_owned();
		on_main_thread(&self.app, MAIN_THREAD_TAG, move |_| {
			let content = UNMutableNotificationContent::new();
			content.setBody(&NSString::from_str(&body));
			content.setThreadIdentifier(&NSString::from_str(
				WAKE_NOTICE_IDENTIFIER,
			));
			content
				.setInterruptionLevel(UNNotificationInterruptionLevel::Passive);
			let request =
				UNNotificationRequest::requestWithIdentifier_content_trigger(
					&NSString::from_str(WAKE_NOTICE_IDENTIFIER),
					&content,
					None,
				);
			UNUserNotificationCenter::currentNotificationCenter()
				.addNotificationRequest_withCompletionHandler(&request, None);
		});
	}

	fn withdraw_wake_notice(&self) {
		on_main_thread(&self.app, MAIN_THREAD_TAG, |_| {
			let center = UNUserNotificationCenter::currentNotificationCenter();
			let identifiers =
				NSArray::from_retained_slice(&[NSString::from_str(
					WAKE_NOTICE_IDENTIFIER,
				)]);
			center
				.removePendingNotificationRequestsWithIdentifiers(&identifiers);
			center.removeDeliveredNotificationsWithIdentifiers(&identifiers);
		});
	}

	fn clear_notifications(&self) {
		on_main_thread(&self.app, MAIN_THREAD_TAG, |_| {
			let center = UNUserNotificationCenter::currentNotificationCenter();
			center.removeAllPendingNotificationRequests();
			center.removeAllDeliveredNotifications();
		});
	}

	fn submit_refresh(&self, due_seconds: i64) {
		refresh::submit(due_seconds);
	}
}

// This cookie is read directly from the device Keychain, never sent to JS.
fn access_cookie() -> Option<String> {
	use std::ffi::{c_char, CStr, CString};
	extern "C" {
		fn og_relay_access_cookie(origin: *const c_char) -> *mut c_char;
		fn og_relay_access_free(value: *mut c_char);
	}
	let origin = CString::new(nightgilt_server()?.url).ok()?;
	let value = unsafe { og_relay_access_cookie(origin.as_ptr()) };
	if value.is_null() {
		return None;
	}
	let result = unsafe { CStr::from_ptr(value) }
		.to_str()
		.ok()
		.map(str::to_owned);
	unsafe { og_relay_access_free(value) };
	result
}

fn configured_client() -> Option<PushClient> {
	let client = PushClient::new(&active_server()).ok()?;
	if nightgilt_server().is_some() {
		client.with_custom_access_cookie(access_cookie)
	} else {
		Some(client)
	}
}

async fn ensure_access(app: &AppHandle) -> Result<(), PushError> {
	use std::ffi::{c_char, c_void, CString};
	extern "C" {
		fn og_relay_access_sign_in(
			web: *mut c_void,
			origin: *const c_char,
			context: *mut c_void,
			callback: extern "C" fn(*mut c_void, bool),
		) -> bool;
	}
	extern "C" fn completed(context: *mut c_void, success: bool) {
		let sender =
			unsafe { Box::from_raw(context.cast::<oneshot::Sender<bool>>()) };
		let _ = (*sender).send(success);
	}
	let Some(config) = nightgilt_server() else {
		return Ok(());
	};
	static AUTH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
	let _guard = AUTH.lock().await;
	let client =
		configured_client().ok_or(PushError::RelayServerUnavailable)?;
	match client.keys().await {
		Ok(_) => return Ok(()),
		Err(push_client::PushError::Verification(_)) => {
			return Err(PushError::RelayServerUnverified)
		}
		Err(push_client::PushError::Transient(
			push_client::Transient::UnexpectedStatus {
				status: 302 | 303 | 307 | 308 | 401 | 403,
			},
		)) => {}
		Err(_) => return Err(PushError::RelayServerUnavailable),
	}
	let window = app
		.get_webview_window(crate::MAIN_WINDOW_LABEL)
		.ok_or(PushError::RelayActionRequired)?;
	let origin = CString::new(config.url)
		.map_err(|_| PushError::RelayServerUnavailable)?;
	let (sender, receiver) = oneshot::channel();
	window
		.with_webview(move |web| {
			let context = Box::into_raw(Box::new(sender)).cast::<c_void>();
			let opened = unsafe {
				og_relay_access_sign_in(
					web.inner().cast::<c_void>(),
					origin.as_ptr(),
					context,
					completed,
				)
			};
			if !opened {
				completed(context, false);
			}
		})
		.map_err(|_| PushError::RelayActionRequired)?;
	if !tokio::time::timeout(Duration::from_secs(310), receiver)
		.await
		.ok()
		.and_then(Result::ok)
		.unwrap_or(false)
	{
		return Err(PushError::RelayActionRequired);
	}
	// The user logged in, but trust is established only after both pins match.
	client.keys().await.map_err(|error| match error {
		push_client::PushError::Verification(_) => {
			PushError::RelayServerUnverified
		}
		_ => PushError::RelayServerUnavailable,
	})?;
	Ok(())
}

fn put_text(defaults: &NSUserDefaults, key: &str, value: Option<&str>) {
	let key = NSString::from_str(key);
	match value {
		Some(value) => unsafe {
			defaults.setObject_forKey(Some(&NSString::from_str(value)), &key);
		},
		None => defaults.removeObjectForKey(&key),
	}
}

fn applicable() -> bool {
	crate::api::push::delivery::this_build()
		== Some(crate::api::push::delivery::IosDelivery::Direct)
}

fn device() -> Option<IosDevice> {
	Some(IosDevice {
		app: APP.get()?.clone(),
	})
}

fn of(app: &AppHandle) -> IosDevice {
	IosDevice { app: app.clone() }
}

pub(super) fn private_diagnostic_available() -> bool {
	option_env!("NIGHTGILT_PRIVATE_PUSH_TEST") == Some("1")
		&& !cfg!(demo)
		&& crate::api::push::delivery::this_build()
			== Some(crate::api::push::delivery::IosDelivery::Helper)
		&& objc2_foundation::NSBundle::mainBundle()
			.bundleIdentifier()
			.is_some_and(|id| {
				id.to_string() == "dev.estopia.free-grind.v7ZC5GS4A6N"
			})
}

pub(super) async fn private_diagnostic(
	window: tauri::WebviewWindow,
) -> Result<(), String> {
	use std::ffi::{c_char, c_void, CString};
	extern "C" {
		fn og_private_push_token_dialog(
			web: *mut c_void,
			token: *const c_char,
		) -> bool;
	}
	static PROBE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
	if !private_diagnostic_available()
		|| window.label() != crate::MAIN_WINDOW_LABEL
	{
		return Err("Private push test is not available in this build.".into());
	}
	let _guard = PROBE
		.try_lock()
		.map_err(|_| "Private push test is already running.")?;
	let permission = request_notification_permission()
		.await
		.map_err(|_| "Could not request notification permission.")?;
	if !permission.granted {
		return Err(
			"Allow Nightgilt notifications in iPhone Settings, then try again."
				.into(),
		);
	}
	let (tx, rx) = oneshot::channel();
	let waiter = Mutex::new(Some(tx));
	let app = window.app_handle().clone();
	on_main_thread(&app, MAIN_THREAD_TAG, move |mtm| {
		set_remote_notification_handler(
			move |notification| match notification {
				RemoteNotification::Registered { device_token }
					if !device_token.is_empty() =>
				{
					if let Some(sender) = locked(&waiter).take() {
						let token: String = device_token
							.iter()
							.map(|byte| format!("{byte:02x}"))
							.collect();
						let _ = sender.send(Some(token));
					}
				}
				RemoteNotification::Registered { .. }
				| RemoteNotification::RegistrationFailed { .. } => {
					if let Some(sender) = locked(&waiter).take() {
						let _ = sender.send(None);
					}
				}
				RemoteNotification::Received { completion, .. } => {
					completion.call((UIBackgroundFetchResult::NoData,));
				}
			},
		);
		UIApplication::sharedApplication(mtm).registerForRemoteNotifications();
	});
	let token = tokio::time::timeout(DEVICE_TOKEN_WAIT, rx).await
		.ok().and_then(Result::ok).flatten()
		.ok_or("Apple did not return a device token. Keep Nightgilt open and retry.")?;
	let token = CString::new(token)
		.map_err(|_| "Apple returned an invalid device token.")?;
	let (tx, rx) = oneshot::channel();
	window
		.with_webview(move |web| {
			let shown = unsafe {
				og_private_push_token_dialog(
					web.inner().cast::<c_void>(),
					token.as_ptr(),
				)
			};
			let _ = tx.send(shown);
		})
		.map_err(|_| "Could not open the private copy prompt.")?;
	match tokio::time::timeout(Duration::from_secs(2), rx).await {
		Ok(Ok(true)) => Ok(()),
		_ => Err("Could not open the private copy prompt. Return to Notifications and try again.".into()),
	}
}

pub fn install(app: &AppHandle) {
	if !applicable() {
		return;
	}
	APP.set(app.clone()).ok();
	set_remote_notification_handler(remote_notification);
	let foregrounded = app.clone();
	on_main_thread(app, MAIN_THREAD_TAG, move |_| {
		FOREGROUND.with(|observer| {
			observer.get_or_init(|| unsafe {
				observe(
					UIApplicationWillEnterForegroundNotification,
					move |_, _| {
						tidy_housekeeping();
						let device = of(&foregrounded);
						tauri::async_runtime::spawn(async move {
							opened(&device).await;
						});
					},
				)
			});
		});
	});
	tidy_housekeeping();
	let device = of(app);
	tauri::async_runtime::spawn(async move {
		opened(&device).await;
	});
}

async fn opened(device: &IosDevice) {
	if flow::choices(device).fast_source == Some(FastSource::Relay) {
		if let Some(token) = device.device_token().await {
			flow::device_token_arrived(device, &token).await;
		}
	}
	flow::maintain(device, CheckTrigger::AppOpened).await;
}

struct Completion(RcBlock<dyn Fn(UIBackgroundFetchResult)>);

unsafe impl Send for Completion {}

impl Completion {
	fn call(self, result: UIBackgroundFetchResult) {
		self.0.call((result,));
	}

	fn finish(self, app: &AppHandle, new_data: bool) {
		let result = match new_data {
			true => UIBackgroundFetchResult::NewData,
			false => UIBackgroundFetchResult::NoData,
		};
		on_main_thread(app, MAIN_THREAD_TAG, move |_| self.call(result));
	}
}

fn remote_notification(notification: RemoteNotification<'_>) {
	match notification {
		RemoteNotification::Registered { device_token }
			if device_token.is_empty() =>
		{
			for waiter in locked(&DEVICE_TOKEN_WAITERS).drain(..) {
				waiter.send(None).ok();
			}
		}
		RemoteNotification::Registered { device_token } => {
			let token: String = device_token
				.iter()
				.map(|byte| format!("{byte:02x}"))
				.collect();
			for waiter in locked(&DEVICE_TOKEN_WAITERS).drain(..) {
				waiter.send(Some(token.clone())).ok();
			}
			if let Some(device) = device() {
				tauri::async_runtime::spawn(async move {
					flow::device_token_arrived(&device, &token).await;
				});
			}
		}
		RemoteNotification::RegistrationFailed { .. } => {
			for waiter in locked(&DEVICE_TOKEN_WAITERS).drain(..) {
				waiter.send(None).ok();
			}
		}
		RemoteNotification::Received {
			user_info,
			completion,
		} => {
			let completion = Completion(completion);
			let Some(device) = device() else {
				return completion.call(UIBackgroundFetchResult::NoData);
			};
			let record = record_of(user_info);
			tauri::async_runtime::spawn(async move {
				let received = tokio::time::timeout(
					BACKGROUND_PUSH_LIMIT,
					flow::received(&device, record.as_deref()),
				)
				.await
				.unwrap_or(false);
				completion.finish(&device.app, received);
			});
		}
	}
}

fn record_of(user_info: &AnyObject) -> Option<String> {
	let key = NSString::from_str(RECORD_KEY);
	let value: Option<Retained<AnyObject>> =
		unsafe { msg_send![user_info, objectForKey: &*key] };
	Some(value?.downcast::<NSString>().ok()?.to_string())
}

fn record_in(user_info: &NSDictionary) -> Option<String> {
	let value = user_info.objectForKey(&NSString::from_str(RECORD_KEY))?;
	Some(value.downcast::<NSString>().ok()?.to_string())
}

fn tidy_housekeeping() {
	let completion =
		RcBlock::new(|delivered: NonNull<NSArray<UNNotification>>| {
			let housekeeping: Vec<Retained<NSString>> =
				unsafe { delivered.as_ref() }
					.iter()
					.filter(|notification| {
						notification
							.request()
							.content()
							.threadIdentifier()
							.to_string() == HOUSEKEEPING_THREAD
					})
					.map(|notification| notification.request().identifier())
					.collect();
			if !housekeeping.is_empty() {
				UNUserNotificationCenter::currentNotificationCenter()
					.removeDeliveredNotificationsWithIdentifiers(
						&NSArray::from_retained_slice(&housekeeping),
					);
			}
		});
	UNUserNotificationCenter::currentNotificationCenter()
		.getDeliveredNotificationsWithCompletionHandler(&completion);
}

pub fn presentation(
	notification: &UNNotification,
) -> UNNotificationPresentationOptions {
	let thread = notification
		.request()
		.content()
		.threadIdentifier()
		.to_string();
	if thread == HOUSEKEEPING_THREAD {
		tidy_housekeeping();
	}
	if let Some(device) = device() {
		let record = record_in(&notification.request().content().userInfo());
		tauri::async_runtime::spawn(async move {
			flow::received(&device, record.as_deref()).await;
		});
	}
	UNNotificationPresentationOptions::empty()
}

pub fn tapped(response: &UNNotificationResponse) {
	let thread = response
		.notification()
		.request()
		.content()
		.threadIdentifier()
		.to_string();
	let Some(device) = device() else {
		return;
	};
	let Some(pending) =
		PendingDeeplink::new(&thread, device.signed_in_profile())
	else {
		return;
	};
	*locked(&DEEPLINK) = Some(pending);
	if let Some(watcher) = locked(&WATCHER).as_ref() {
		watcher
			.send(PushSignal {
				deeplink_pending: true,
				token_changed: false,
			})
			.ok();
	}
}

pub async fn refreshed() -> Option<bool> {
	Some(flow::refreshed(&device()?).await)
}

pub async fn release_account(
	app: &AppHandle,
	ended: Option<&str>,
	deadline: tokio::time::Instant,
) {
	flow::released(&of(app), ended, deadline).await;
}

pub async fn relay_enable(
	app: &AppHandle,
	profile_id: String,
) -> Result<(), PushError> {
	ensure_access(app).await?;
	flow::enable(&of(app), &profile_id).await
}

pub async fn relay_register(app: &AppHandle) -> Result<(), PushError> {
	ensure_access(app).await?;
	flow::register(&of(app)).await
}

pub async fn relay_unregister(app: &AppHandle) -> Result<(), PushError> {
	flow::unregister(&of(app)).await
}

pub fn relay_cancel(app: &AppHandle) {
	flow::cancel(&of(app));
}

pub async fn relay_forget(app: &AppHandle) -> Result<(), PushError> {
	flow::forget(&of(app)).await
}

pub async fn relay_drop_orphans(app: &AppHandle) -> Result<(), PushError> {
	flow::drop_orphans(&of(app)).await
}

pub async fn relay_status(app: &AppHandle) -> RelayStatus {
	flow::status(&of(app)).await
}

pub async fn relay_maintain(app: &AppHandle) -> RelayStatus {
	flow::maintain(&of(app), CheckTrigger::AppOpened).await
}

pub fn notifications_enabled(app: &AppHandle) -> bool {
	flow::choices(&of(app)).notifications
}

pub fn set_notifications_enabled(app: &AppHandle, enabled: bool) {
	let device = of(app);
	flow::choose(
		&device,
		Choices {
			notifications: enabled,
			..flow::choices(&device)
		},
	);
}

pub fn mode(app: &AppHandle) -> PushMode {
	flow::choices(&of(app)).mode
}

pub fn set_mode(app: &AppHandle, mode: PushMode) {
	let device = of(app);
	flow::choose(
		&device,
		Choices {
			mode,
			..flow::choices(&device)
		},
	);
}

pub fn fast_source(app: &AppHandle) -> Option<FastSource> {
	flow::choices(&of(app)).fast_source
}

pub fn set_fast_source(
	app: &AppHandle,
	source: FastSource,
) -> Result<(), PushError> {
	match source {
		FastSource::Relay => {}
		FastSource::Addon => return Err(PushError::UnsupportedPlatform),
	}
	let device = of(app);
	flow::choose(
		&device,
		Choices {
			fast_source: Some(source),
			..flow::choices(&device)
		},
	);
	Ok(())
}

pub fn categories(app: &AppHandle) -> Result<Vec<PushCategory>, PushError> {
	flow::categories(&of(app))
}

pub fn set_category(
	app: &AppHandle,
	category: &str,
	enabled: bool,
) -> Result<(), PushError> {
	flow::set_category(&of(app), category, enabled)
}

pub fn take_deeplink() -> Option<String> {
	let pending = locked(&DEEPLINK).take()?;
	let profile = device()?.signed_in_profile();
	pending.into_link(profile.as_deref())
}

pub fn deeplink_pending() -> bool {
	let Some(device) = device() else {
		return false;
	};
	let mut pending = locked(&DEEPLINK);
	let profile = device.signed_in_profile();
	if pending
		.as_ref()
		.is_some_and(|tap| tap.for_profile(profile.as_deref()).is_some())
	{
		return true;
	}
	*pending = None;
	false
}

pub fn watch(on_event: Channel<PushSignal>) {
	*locked(&WATCHER) = Some(on_event);
}

fn permission_of(status: UNAuthorizationStatus) -> NotificationPermission {
	match status {
		UNAuthorizationStatus::NotDetermined => NotificationPermission {
			granted: false,
			state: NotificationPermissionState::Prompt,
		},
		UNAuthorizationStatus::Denied => NotificationPermission {
			granted: false,
			state: NotificationPermissionState::Denied,
		},
		_ => NotificationPermission {
			granted: true,
			state: NotificationPermissionState::Granted,
		},
	}
}

fn read_status() -> oneshot::Receiver<UNAuthorizationStatus> {
	let (sender, receiver) = oneshot::channel();
	let sender = Mutex::new(Some(sender));
	let completion =
		RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
			if let Some(sender) = locked(&sender).take() {
				sender
					.send(unsafe { settings.as_ref() }.authorizationStatus())
					.ok();
			}
		});
	UNUserNotificationCenter::currentNotificationCenter()
		.getNotificationSettingsWithCompletionHandler(&completion);
	receiver
}

pub async fn notification_permission(
) -> Result<NotificationPermission, PushError> {
	let status = read_status().await.map_err(|_| PushError::Failed)?;
	Ok(permission_of(status))
}

fn ask() -> oneshot::Receiver<()> {
	let (sender, receiver) = oneshot::channel();
	let sender = Mutex::new(Some(sender));
	let completion =
		RcBlock::new(move |_granted: Bool, _error: *mut NSError| {
			if let Some(sender) = locked(&sender).take() {
				sender.send(()).ok();
			}
		});
	UNUserNotificationCenter::currentNotificationCenter()
		.requestAuthorizationWithOptions_completionHandler(
			UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
			&completion,
		);
	receiver
}

pub async fn request_notification_permission(
) -> Result<NotificationPermission, PushError> {
	ask().await.map_err(|_| PushError::Failed)?;
	notification_permission().await
}

pub fn open_notification_settings(app: &AppHandle) {
	on_main_thread(app, MAIN_THREAD_TAG, |mtm: MainThreadMarker| {
		let Some(url) =
			NSURL::URLWithString(&NSString::from_str("app-settings:"))
		else {
			return;
		};
		let options = NSDictionary::<NSString, AnyObject>::new();
		unsafe {
			UIApplication::sharedApplication(mtm)
				.openURL_options_completionHandler(&url, &options, None);
		}
	});
}

const CHAT_THREAD_PREFIX: &str = "chat:";

fn delivered_threads() -> oneshot::Receiver<Vec<(String, String)>> {
	let (sender, receiver) = oneshot::channel();
	let sender = Mutex::new(Some(sender));
	let completion =
		RcBlock::new(move |delivered: NonNull<NSArray<UNNotification>>| {
			let threads = unsafe { delivered.as_ref() }
				.iter()
				.map(|notification| {
					let request = notification.request();
					(
						request.identifier().to_string(),
						request.content().threadIdentifier().to_string(),
					)
				})
				.collect();
			if let Some(sender) = locked(&sender).take() {
				sender.send(threads).ok();
			}
		});
	UNUserNotificationCenter::currentNotificationCenter()
		.getDeliveredNotificationsWithCompletionHandler(&completion);
	receiver
}

pub async fn shown_conversations() -> Vec<String> {
	delivered_threads()
		.await
		.unwrap_or_default()
		.into_iter()
		.filter_map(|(_, thread)| {
			thread.strip_prefix(CHAT_THREAD_PREFIX).map(str::to_owned)
		})
		.collect()
}

pub fn dismiss_conversation(conversation_id: &str) {
	let thread = format!("{CHAT_THREAD_PREFIX}{conversation_id}");
	let threads = delivered_threads();
	tauri::async_runtime::spawn(async move {
		let shown: Vec<String> = threads
			.await
			.unwrap_or_default()
			.into_iter()
			.filter(|(_, delivered)| *delivered == thread)
			.map(|(identifier, _)| identifier)
			.collect();
		if let (false, Some(app)) = (shown.is_empty(), APP.get()) {
			on_main_thread(app, MAIN_THREAD_TAG, move |_| {
				let identifiers: Vec<Retained<NSString>> = shown
					.iter()
					.map(|identifier| NSString::from_str(identifier))
					.collect();
				UNUserNotificationCenter::currentNotificationCenter()
					.removeDeliveredNotificationsWithIdentifiers(
						&NSArray::from_retained_slice(&identifiers),
					);
			});
		}
	});
}
