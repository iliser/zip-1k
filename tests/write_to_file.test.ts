import { expect, test } from "bun:test";
import { zip_1k as zip_min } from "../dist/zip.min";
import { zip_1k } from "../src/zip";
import { zip_v0 } from "../src/versions/zip_v0";
import { $, file } from "bun";

const files = [
  {
    filename: "filename.ts",
    content: "console.log('hello there general kenobi')",
  },
  {
    filename: "filename2.ts",
    content: "console.log('helloas dasdasd there general kenobi')",
  },
];

test("result match with v0", async () => {
  const tmpFile = "/tmp/_test_arch.zip";
  const encoder = new TextEncoder();
  const cvt = (v: typeof files) =>
    v.map(
      (v) =>
        [v.filename, encoder.encode(v.content)] as [string, ArrayLike<number>]
    );

  async function check(fn: (f: typeof files) => Uint8Array) {
    await Bun.write(tmpFile, fn(files));

    const testResult = await $`unzip -t ${tmpFile}`.quiet();
    expect(testResult.exitCode).toBe(0);

    for (const file of files) {
      const fileContent = await $`unzip -p ${tmpFile} ${file.filename}`.text();
      expect(fileContent).toBe(file.content);
    }
  }

  await check(zip_v0);

  await check((v) => zip_1k(cvt(v)));
  await check((v) => zip_min(cvt(v)));

  await Bun.file(tmpFile).delete();
});
