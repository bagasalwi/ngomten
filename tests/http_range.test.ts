import { expect, test } from "bun:test";
import { parseByteRange } from "../apps/web/src/lib/http-range";

test("tanpa header → null", () => expect(parseByteRange(null, 100)).toBeNull());
test("range biasa", () => expect(parseByteRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 }));
test("range terbuka", () => expect(parseByteRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 }));
test("suffix range", () => expect(parseByteRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 }));
test("end melebihi ukuran dipotong", () => expect(parseByteRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 }));
test("start di luar ukuran → unsatisfiable", () => expect(parseByteRange("bytes=100-", 100)).toBe("unsatisfiable"));
test("start > end → unsatisfiable", () => expect(parseByteRange("bytes=9-3", 100)).toBe("unsatisfiable"));
test("multi-range diabaikan", () => expect(parseByteRange("bytes=0-1,5-6", 100)).toBeNull());
