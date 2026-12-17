//! Escalating delay after wrong PINs.
//!
//! The failure count and the wall-clock time of the last failure are kept in
//! the app-lock record in the Keychain, so quitting or restarting the app
//! never resets the wait. Inside one process a monotonic clock is used too,
//! and the longer of the two remaining waits wins, so moving the device clock
//! forward while the app is running does not shorten a wait either. Moving the
//! clock backwards never shortens one: a failure stamped in the "future" keeps
//! the full wait.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Wrong PINs allowed before the first wait.
pub(crate) const FREE_ATTEMPTS: u32 = 4;

/// Longest single wait. Further failures keep waiting this long each time.
pub(crate) const MAX_WAIT_SECONDS: u64 = 60 * 60;

/// The wait, in seconds, that starts after `failures` wrong PINs in a row.
///
/// Mirrors the iOS passcode schedule: four free attempts, then 30 s, 1 min,
/// 5 min, 15 min and 1 h for every further failure.
pub(crate) fn wait_after(failures: u32) -> u64 {
	match failures {
		0..=FREE_ATTEMPTS => 0,
		5 => 30,
		6 => 60,
		7 => 5 * 60,
		8 => 15 * 60,
		_ => MAX_WAIT_SECONDS,
	}
}

/// Now, read from both clocks at once.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Now {
	/// Seconds since the Unix epoch.
	pub(crate) wall: u64,
	pub(crate) mono: Instant,
}

impl Now {
	pub(crate) fn read() -> Self {
		let wall = SystemTime::now()
			.duration_since(UNIX_EPOCH)
			.map_or(0, |since| since.as_secs());
		Self {
			wall,
			mono: Instant::now(),
		}
	}
}

fn ceil_seconds(duration: Duration) -> u64 {
	let whole = duration.as_secs();
	if duration.subsec_nanos() > 0 {
		whole.saturating_add(1)
	} else {
		whole
	}
}

/// Seconds left before another PIN may be tried.
///
/// `failures` and `last_failure_wall` come from the stored record;
/// `last_failure_mono` is this process's monotonic stamp of the same failure,
/// when it happened while the app was running.
pub(crate) fn remaining(
	failures: u32,
	last_failure_wall: u64,
	last_failure_mono: Option<Instant>,
	now: Now,
) -> u64 {
	let wait = wait_after(failures);
	if wait == 0 {
		return 0;
	}
	let wall_left = if now.wall < last_failure_wall {
		// The clock went backwards since the failure: keep the full wait.
		wait
	} else {
		last_failure_wall
			.saturating_add(wait)
			.saturating_sub(now.wall)
			.min(wait)
	};
	let mono_left = last_failure_mono.map_or(0, |at| {
		let elapsed = now.mono.saturating_duration_since(at);
		ceil_seconds(Duration::from_secs(wait).saturating_sub(elapsed))
	});
	wall_left.max(mono_left)
}

#[cfg(test)]
mod tests {
	use super::*;

	fn at(wall: u64, mono: Instant) -> Now {
		Now { wall, mono }
	}

	#[test]
	fn four_wrong_pins_are_free_and_then_the_wait_grows() {
		assert_eq!(wait_after(0), 0);
		assert_eq!(wait_after(FREE_ATTEMPTS), 0);
		assert_eq!(wait_after(5), 30);
		assert_eq!(wait_after(6), 60);
		assert_eq!(wait_after(7), 300);
		assert_eq!(wait_after(8), 900);
		assert_eq!(wait_after(9), MAX_WAIT_SECONDS);
		assert_eq!(wait_after(u32::MAX), MAX_WAIT_SECONDS);
		let mut previous = 0;
		for failures in 0..20 {
			let wait = wait_after(failures);
			assert!(wait >= previous, "the wait never shrinks");
			previous = wait;
		}
	}

	#[test]
	fn the_wait_counts_down_on_the_wall_clock() {
		let mono = Instant::now();
		assert_eq!(remaining(5, 1_000, None, at(1_000, mono)), 30);
		assert_eq!(remaining(5, 1_000, None, at(1_010, mono)), 20);
		assert_eq!(remaining(5, 1_000, None, at(1_030, mono)), 0);
		assert_eq!(remaining(5, 1_000, None, at(9_999, mono)), 0);
		assert_eq!(remaining(3, 1_000, None, at(1_000, mono)), 0);
	}

	#[test]
	fn moving_the_clock_back_keeps_the_full_wait() {
		let mono = Instant::now();
		assert_eq!(remaining(6, 1_000, None, at(10, mono)), 60);
		assert_eq!(remaining(9, 5_000, None, at(0, mono)), MAX_WAIT_SECONDS);
	}

	#[test]
	fn moving_the_clock_forward_while_running_does_not_skip_the_wait() {
		let failed = Instant::now();
		let later = failed + Duration::from_secs(10);
		// Wall clock jumped a day ahead, but only 10 s really passed.
		assert_eq!(remaining(5, 1_000, Some(failed), at(87_400, later)), 20);
		let done = failed + Duration::from_secs(30);
		assert_eq!(remaining(5, 1_000, Some(failed), at(1_030, done)), 0);
	}

	#[test]
	fn part_seconds_round_up_so_the_wait_never_ends_early() {
		let failed = Instant::now();
		let later = failed + Duration::from_millis(29_500);
		assert_eq!(remaining(5, 1_000, Some(failed), at(1_029, later)), 1);
	}
}
