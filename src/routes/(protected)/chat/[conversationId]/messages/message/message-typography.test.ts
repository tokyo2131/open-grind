import { describe, expect, it } from "vitest";

import { messageTypography } from "./message-typography";

describe("message typography", () => {
	it("keeps ordinary text at body size", () => {
		expect(messageTypography("hello there")).toBe("body");
		expect(messageTypography("hi 👋")).toBe("body");
		expect(messageTypography("123")).toBe("body");
		expect(messageTypography("#1")).toBe("body");
		expect(messageTypography("")).toBe("body");
		expect(messageTypography("   ")).toBe("body");
	});

	it("enlarges one to three emoji on their own", () => {
		expect(messageTypography("😂")).toBe("emoji");
		expect(messageTypography(" 🔥 🔥 ")).toBe("emoji");
		expect(messageTypography("👍🏽❤️🇬🇧")).toBe("emoji");
		expect(messageTypography("👨‍👩‍👧")).toBe("emoji");
	});

	it("enlarges complete keycap emoji but not bare keys or a run of four", () => {
		expect(messageTypography("1️⃣")).toBe("emoji");
		expect(messageTypography("#️⃣ *️⃣ 9️⃣")).toBe("emoji");
		expect(messageTypography("1️⃣👍🏽")).toBe("emoji");
		expect(messageTypography("1️⃣2️⃣3️⃣4️⃣")).toBe("body");
		expect(messageTypography("# * 9")).toBe("body");
		expect(messageTypography("9️")).toBe("body");
	});

	it("goes back to body size past three emoji", () => {
		expect(messageTypography("😂😂😂😂")).toBe("body");
	});
});
