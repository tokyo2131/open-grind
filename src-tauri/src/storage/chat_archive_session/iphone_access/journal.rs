//! The webview never supplies a profile ID, file path, key or unlock proof.

use super::*;
use crate::storage::journal::{Entry as JournalEntry, Journal, NewEntry};

pub(super) struct View {
	token: String,
	scope: AccessContext,
	lease: Lease,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenJournal {
	ticket: String,
	enabled: bool,
}

fn error(_: io::Error) -> String {
	"Private journal is unavailable in this session.".to_owned()
}

fn require_journal_scope(
	state: &NativeArchive,
	chat: Lease,
	scope: AccessContext,
) -> io::Result<Lease> {
	if cfg!(demo)
		|| !state.access.allows_protected_journal(Some(scope))
		|| context(chat)? != scope
	{
		return Err(denied());
	}
	state
		.journal_index
		.active
		.filter(|lease| lease.account == chat.account)
		.ok_or_else(denied)
}

fn verify_ticket(
	state: &NativeArchive,
	ticket: &str,
	scope: AccessContext,
	lease: Lease,
) -> io::Result<()> {
	if state.journal_view.as_ref().is_some_and(|view| {
		view.scope == scope && view.lease == lease && view.token == ticket
	}) {
		Ok(())
	} else {
		Err(denied())
	}
}

fn check_window(window: &WebviewWindow) -> Result<(), String> {
	require_main_window(window).map_err(|_| error(denied()))
}

fn with_ticket<T>(
	app: &AppHandle,
	ticket: &str,
	run: impl FnOnce(&mut NativeArchive, Lease) -> io::Result<T>,
) -> Result<T, String> {
	with_context(app, |state, chat, scope| {
		let lease = require_journal_scope(state, chat, scope)?;
		verify_ticket(state, ticket, scope, lease)?;
		let result = run(state, lease)?;
		if context(chat)? != scope {
			return Err(denied());
		}
		Ok(result)
	})
	.map_err(error)
}

#[tauri::command]
pub(crate) fn private_journal_open(
	app: AppHandle,
	window: WebviewWindow,
) -> Result<OpenJournal, String> {
	check_window(&window)?;
	with_context(&app, |state, chat, scope| {
		let lease = require_journal_scope(state, chat, scope)?;
		let enabled = state.journal_index.is_enabled(lease)?;
		if context(chat)? != scope {
			return Err(denied());
		}
		let ticket = uuid::Uuid::new_v4().to_string();
		state.journal_view = Some(View {
			token: ticket.clone(),
			scope,
			lease,
		});
		Ok(OpenJournal { ticket, enabled })
	})
	.map_err(error)
}

#[tauri::command]
pub(crate) fn private_journal_close(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
) -> Result<(), String> {
	check_window(&window)?;
	with_ticket(&app, &ticket, |state, _| {
		state.journal_view = None;
		Ok(())
	})
}

#[tauri::command]
pub(crate) fn private_journal_enable(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
) -> Result<(), String> {
	check_window(&window)?;
	with_ticket(&app, &ticket, |state, lease| {
		state.journal_index.enable(lease)
	})
}

#[tauri::command]
pub(crate) fn private_journal_erase(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
) -> Result<(), String> {
	check_window(&window)?;
	with_ticket(&app, &ticket, |state, lease| {
		state.journal_view = None;
		state.journal_index.disable(lease)
	})
}

fn access_data<T>(
	app: &AppHandle,
	ticket: &str,
	run: impl FnOnce(Journal<'_>) -> io::Result<T>,
) -> Result<T, String> {
	with_ticket(app, ticket, |state, lease| {
		let key = state.journal_index.active_key(lease)?;
		run(Journal::new(&state.journal_index.file, lease.account, &key))
	})
}

#[tauri::command]
pub(crate) fn private_journal_list(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
) -> Result<Vec<JournalEntry>, String> {
	check_window(&window)?;
	access_data(&app, &ticket, |journal| journal.load())
}

#[tauri::command]
pub(crate) fn private_journal_add(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
	details: NewEntry,
) -> Result<JournalEntry, String> {
	check_window(&window)?;
	access_data(&app, &ticket, |journal| journal.add(details))
}

#[tauri::command]
pub(crate) fn private_journal_remove(
	app: AppHandle,
	window: WebviewWindow,
	ticket: String,
	id: u64,
) -> Result<bool, String> {
	check_window(&window)?;
	access_data(&app, &ticket, |journal| journal.remove(id))
}
