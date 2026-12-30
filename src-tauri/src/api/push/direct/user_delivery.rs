const HOUSEKEEPING_THREAD: &str = "og.housekeeping";

pub fn counts_as_user_delivery(thread: &str) -> bool {
	thread != HOUSEKEEPING_THREAD
}

#[cfg(test)]
mod tests {
	use super::counts_as_user_delivery;

	#[test]
	fn counts_chat_and_tap_threads_and_ignores_housekeeping() {
		assert!(counts_as_user_delivery("chat:100001:123456000"));
		assert!(counts_as_user_delivery("taps"));
		assert!(!counts_as_user_delivery("og.housekeeping"));
	}
}
