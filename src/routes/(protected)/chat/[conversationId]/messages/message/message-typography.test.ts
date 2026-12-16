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

	it("goes back to body size past three emoji", () => {
		expect(messageTypography("😂😂😂😂")).toBe("body");
	});
});
