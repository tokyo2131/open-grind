// This proof stays native. The UI cannot choose the account or forge an unlock.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct AccessContext {
	pub(super) foreground: u64,
	pub(super) account_epoch: u64,
	pub(super) lock_revision: u64,
	pub(super) pin_set: bool,
}

#[derive(Clone, Copy)]
pub(crate) struct VerificationAttempt {
	scope: AccessContext,
	sequence: u64,
}

#[derive(Default)]
pub(super) struct ArchiveAccess {
	sequence: u64,
	granted: Option<AccessContext>,
}

impl ArchiveAccess {
	#[cfg(target_os = "ios")]
	pub(super) fn invalidate(&mut self) {
		self.sequence = self.sequence.saturating_add(1);
		self.granted = None;
	}

	pub(super) fn begin(
		&mut self,
		scope: Option<AccessContext>,
	) -> Option<VerificationAttempt> {
		let scope = scope.filter(|scope| scope.pin_set)?;
		self.sequence = self.sequence.checked_add(1)?;
		self.granted = None;
		Some(VerificationAttempt {
			scope,
			sequence: self.sequence,
		})
	}

	pub(super) fn finish(
		&mut self,
		attempt: VerificationAttempt,
		scope: Option<AccessContext>,
		verified: bool,
	) {
		if attempt.sequence != self.sequence {
			return;
		}
		// A completion can be consumed only once; no delayed successful
		// attempt can reopen a session after a failed or obsolete reply.
		let Some(next) = self.sequence.checked_add(1) else {
			self.granted = None;
			return;
		};
		self.sequence = next;
		self.granted = if verified && scope == Some(attempt.scope) {
			scope
		} else {
			None
		};
	}

	#[cfg(any(target_os = "ios", test))]
	pub(super) fn allows_protected_journal(
		&self,
		scope: Option<AccessContext>,
	) -> bool {
		scope.is_some_and(|current| {
			current.pin_set && self.allows(Some(current))
		})
	}

	pub(super) fn allows(&self, scope: Option<AccessContext>) -> bool {
		scope.is_some_and(|scope| !scope.pin_set || self.granted == Some(scope))
	}
}
