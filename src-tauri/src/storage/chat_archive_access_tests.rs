use super::chat_archive_access::{AccessContext, ArchiveAccess};

fn scope() -> AccessContext {
	AccessContext {
		foreground: 8,
		account_epoch: 1,
		lock_revision: 9,
		pin_set: true,
	}
}

#[test]
fn a_protected_foreground_requires_native_verification() {
	let mut gate = ArchiveAccess::default();
	let current = scope();
	assert!(!gate.allows(Some(current)));
	let proof = gate.begin(Some(current)).unwrap();
	gate.finish(proof, Some(current), false);
	assert!(!gate.allows(Some(current)));
	let proof = gate.begin(Some(current)).unwrap();
	gate.finish(proof, Some(current), true);
	assert!(gate.allows(Some(current)));
	assert!(!gate.allows(None));
}

#[test]
fn background_or_account_replacement_invalidates_a_late_verification() {
	let mut gate = ArchiveAccess::default();
	let current = scope();
	let next = AccessContext {
		foreground: 10,
		..current
	};
	let switched = AccessContext {
		account_epoch: 2,
		..current
	};
	let proof = gate.begin(Some(current)).unwrap();
	gate.finish(proof, Some(next), true);
	assert!(!gate.allows(Some(next)));
	let proof = gate.begin(Some(next)).unwrap();
	gate.finish(proof, Some(switched), true);
	assert!(!gate.allows(Some(switched)));
}

#[test]
fn only_the_current_verification_can_unlock_and_lock_edits_revoke_it() {
	let mut gate = ArchiveAccess::default();
	let current = scope();
	let old = gate.begin(Some(current)).unwrap();
	let new = gate.begin(Some(current)).unwrap();
	gate.finish(old, Some(current), true);
	assert!(!gate.allows(Some(current)));
	gate.finish(new, Some(current), true);
	assert!(gate.allows(Some(current)));
	let edited = AccessContext {
		lock_revision: 10,
		..current
	};
	assert!(!gate.allows(Some(edited)));
}

#[test]
fn a_native_unprotected_context_still_requires_verified_account_and_foreground()
{
	let mut gate = ArchiveAccess::default();
	let current = AccessContext {
		pin_set: false,
		..scope()
	};
	assert!(gate.allows(Some(current)));
	assert!(gate.begin(Some(current)).is_none());
	assert!(!gate.allows(None));
	assert!(!gate.allows(Some(scope())));
}

#[test]
fn a_private_journal_requires_an_unlocked_pin_for_the_exact_current_scope() {
	let mut gate = ArchiveAccess::default();
	let account = scope();
	assert!(!gate.allows_protected_journal(Some(account)));
	assert!(!gate.allows_protected_journal(None));
	let no_pin = AccessContext {
		pin_set: false,
		..account
	};
	assert!(!gate.allows_protected_journal(Some(no_pin)));
	let proof = gate.begin(Some(account)).unwrap();
	gate.finish(proof, Some(account), true);
	assert!(gate.allows_protected_journal(Some(account)));
	for stale in [
		AccessContext {
			foreground: 20,
			..account
		},
		AccessContext {
			account_epoch: 2,
			..account
		},
		AccessContext {
			lock_revision: 11,
			..account
		},
		no_pin,
	] {
		assert!(!gate.allows_protected_journal(Some(stale)));
	}
}
