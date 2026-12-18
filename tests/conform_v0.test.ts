import { expect, test } from "bun:test";
import { zip_1k as zip_min } from "../dist/zip.min";
import { zip_1k } from "../src/zip";
import { zip_v0 } from "../src/versions/zip_v0";
import { zip_stream_iter } from "../src/zip_stream";

const files = [
	{
		filename: "filename.ts",
		content: "console.log('hello there general kenobi')",
	},
];

const ab = await new Blob([files[0].content]).bytes();

const buffer = [
	80, 75, 3, 4, 20, 0, 0, 0, 0, 0, 28, 125, 75, 53, 157, 171, 224, 105, 41, 0,
	0, 0, 41, 0, 0, 0, 11, 0, 0, 0, 102, 105, 108, 101, 110, 97, 109, 101, 46,
	116, 115, 99, 111, 110, 115, 111, 108, 101, 46, 108, 111, 103, 40, 39, 104,
	101, 108, 108, 111, 32, 116, 104, 101, 114, 101, 32, 103, 101, 110, 101, 114,
	97, 108, 32, 107, 101, 110, 111, 98, 105, 39, 41, 80, 75, 1, 2, 20, 0, 20, 0,
	0, 0, 0, 0, 28, 125, 75, 53, 157, 171, 224, 105, 41, 0, 0, 0, 41, 0, 0, 0, 11,
	0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 102, 105, 108, 101, 110,
	97, 109, 101, 46, 116, 115, 80, 75, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, 57, 0, 0, 0,
	82, 0, 0, 0, 0, 0,
];

const new_buffer = new Uint8Array([
	80, 75, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0, 0, 157, 171, 224, 105, 41, 0, 0, 0,
	41, 0, 0, 0, 11, 0, 0, 0, 102, 105, 108, 101, 110, 97, 109, 101, 46, 116, 115,
	99, 111, 110, 115, 111, 108, 101, 46, 108, 111, 103, 40, 39, 104, 101, 108,
	108, 111, 32, 116, 104, 101, 114, 101, 32, 103, 101, 110, 101, 114, 97, 108,
	32, 107, 101, 110, 111, 98, 105, 39, 41, 80, 75, 1, 2, 20, 0, 20, 0, 0, 8, 0,
	0, 0, 0, 0, 0, 157, 171, 224, 105, 41, 0, 0, 0, 41, 0, 0, 0, 11, 0, 0, 0, 0,
	0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 102, 105, 108, 101, 110, 97, 109, 101,
	46, 116, 115, 80, 75, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, 57, 0, 0, 0, 82, 0, 0, 0,
	0, 0,
]);

test("result match with v0", async () => {
	expect([...zip_v0(files)]).toEqual(buffer);

	// in `zip_v6` date is set to 0 by default
	// expect([...zip_v0(files)]).toEqual([
	//   ...zip_v6(files.map((v) => [v.filename, ab])),
	// ]);
	expect(zip_min(files.map((v) => [v.filename, ab]))).toMatchSnapshot(
		"v6_output",
	);

	expect(zip_min(files.map((v) => [v.filename, ab]))).toEqual(new_buffer);

	expect(zip_1k(files.map((v) => [v.filename, ab]))).toMatchSnapshot(
		"v6_output",
	);

	expect(zip_min(files.map((v) => [v.filename, ab]))).toEqual(
		zip_1k(files.map((v) => [v.filename, ab])),
	);

	let res_buffer: number[] = [];
	await zip_stream_iter(
		async function* () {
			for (const file of files) yield [file.filename, ab];
		},
		async (buf) => (res_buffer = res_buffer.concat(Array.from(buf))),
	);

	expect(new Uint8Array(res_buffer)).toEqual(new_buffer);
});
