# Failed outgoing text recovery (§09.14, §09.15)

Ordinary failed outgoing texts offer **Edit failed message**. It restores
the exact locally stored text to an empty composer and reuses the original
quote only while the target is a loaded, sent message. It does not replace
an existing draft or reply, act during a recording or attachment sheet, nor
transfer text to a different conversation.

The failed bubble remains visible. Editing does not transmit a message.
Subsequent sending is a separate, deliberate action and may duplicate a
message whose earlier delivery was ambiguous. Media failures are unchanged.
This is not idempotent retry, background resend, or proof of delivery.

The composer regression tests cover exact multiline recovery, preserving
another draft and preventing cross-conversation restoration. The message
row tests verify the edit control and the explicit duplicate warning.
Verify real-device keyboard, VoiceOver and ambiguous connection loss before
claiming iPhone or live delivery coverage.
