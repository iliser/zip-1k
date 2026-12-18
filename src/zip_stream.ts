// inline functiions that write archive parts

type InputFile = [string, ArrayLike<number>];
type ArchiveFile = {
	// name - [filename,filename.length]
	n: [ArrayLike<number>, number];
	// content - [filecontent,filecontent.length]
	c: [ArrayLike<number>, number];
	// hash (crc32)
	h: number;
};

/// generator interface pack zip files, accept first file as param and other through `iter.next(file)`
/// emit generated parts of zip file with each `iter.next` call
/// to complete archive(when files ends) call `iter.next(null | undefined)` resuted buffer will be last part of zip file
///
/// zip can't been streamed on file chunks level cause file crc32 meet earlier then file content itself, to calculate it we need to iterate over file content
/// so to implement chunk based steaming we need to double pass over file content, or seek write into final file/buffer
export function* zip_stream(
	file: InputFile,
): Generator<Uint8Array<ArrayBuffer>, undefined, InputFile | null> {
	let i: number,
		// ua = (l: number) => new Uint8Array(l),
		central_directory_offset: number,
		central_directory_size: number,
		crc: number,
		b_table: Uint32Array,
		b_crc32: (v: ArrayLike<number>) => number;

	// init value for crc32
	const xor = 0xedb88320;

	b_table = new Uint32Array(256).map((_, c) => {
		for (i = 8; i--; ) {
			c = c & 1 ? xor ^ (c >>> 1) : c >>> 1;
		}
		return c;
	});
	b_crc32 = (str: ArrayLike<number>) => {
		crc = -1;
		for (
			i = 0;
			i < str.length;
			crc = (crc >>> 8) ^ b_table![(crc ^ str[i++]) & 0xff]
		);
		return crc ^ -1;
	};

	let writer = (len: number) => {
		let b = new Uint8Array(len);

		let off = 0;
		let r = {
			b,

			f(value: number, len: number) {
				let k = len - 1;
				while (len--) b[off++] = (value >>> ((k - len) * 8)) & 0xff;
			},
			a(arr: ArrayLike<number>) {
				b.set(arr, off);
				off += arr.length;
			},
		};
		let fk =
			(l: number) =>
			(...v: number[]) =>
				v.map((v) => r.f(v, l));

		return {
			...r,
			f2: fk(2),
			f4: fk(4),
			o: () => off,
		};
	};

	const filename = (f: string): [ArrayLike<number>, number] => {
		let utf = new TextEncoder().encode(f);
		return [utf, utf.length];
	};

	const af: ArchiveFile[] = [];
	const offsets: number[] = [];
	let current_offset: number = 0;

	while (file) {
		const name = filename(file[0]);
		const content = [file[1], file[1].length] as const;
		const hash = b_crc32(file[1]);

		af.push({
			n: name,
			c: [new Uint8Array(), content[1]],
			h: hash,
		});

		const size = 30 + name[1] + content[1];
		const { f2, f4, a, b } = writer(size);

		offsets.push(current_offset);
		f4(0x04034b50); //local file header signature
		f2(0x0014); // version
		f4(
			1 << 11, // utf-8 filename encoding flag, no compression
			0, // modification date and time
			hash, //crc32
			content[1], //compressed size
			content[1], //uncompressed size
		);

		f2(
			name[1], // filename length
			0, //extra fields length
		);

		a(name[0]); // filename
		// end of local file header
		// write file content
		a(content[0]);
		current_offset += size;

		file = yield b;
	}

    // write central directory
	{
		const size = af.reduce((p, c) => p + (46 + c.n[1]), 0) + 22;
		const { f2, f4, a, b, o } = writer(size);

		central_directory_offset = current_offset;
		// write central directory headers
		af.forEach((i, id) => {
			f4(
				0x02014b50, // central directory signature
				// TODO write for archive ver and modification date
				0x00140014, // archive version, version for extract
				1 << 11, // utf-8 filename encoding flag, no compression
				// 0, // bit flags (2), compression (2),
				0, // mofidication date and time
				i.h, // crc32
				i.c[1], // compressed content length
				i.c[1], // uncompressed content length
			);

			f2(i.n[1]); // filename length

			// extra fields length - 2
			// file comment  length - 2
			// disk number - 2
			// internal file attributes - 2
			// external file attributes - 4
			// relative file offset - 4
			f4(0, 0, 0, offsets[id]);
			// filename
			a(i.n[0]);
		});

		central_directory_size = size - 22;
		// write end of central directory
		f4(
			0x06054b50, // central directory signature
			0, // disk info
		);

		f2(
			af.length, //files count
			af.length, // files count
		);

		f4(
			central_directory_size, // offset for central directory start
			central_directory_offset, // size of central directory
		);

		f2(0); // comment length
		yield b;
	}

	return undefined;
}

/// utility to communicate with `zip_stream` allow to simplify integration
/// ```ts
/// await fs.truncate("data.zip");
/// await zip_stream_iter(
///     async function* () {
///         for (const file of files)
///             yield [file.name, new Uint8Array(await fs.readFile(file.full_path))];
///     },
///     (buf) => fs.appendFile("data.zip", buf),
/// );
export async function zip_stream_iter(
	next_file_gen:
		| (() => AsyncIterator<[string, Uint8Array]>)
		| AsyncIterator<[string, Uint8Array]>,
	write: (buf: Uint8Array) => Promise<unknown>,
) {
	const next_file =
		typeof next_file_gen === "function" ? next_file_gen() : next_file_gen;
	let iter_res = await next_file.next();
	if (iter_res.done) return;

	const gen = zip_stream(iter_res.value);
	while (true) {
		const res = gen.next(iter_res.value);
		if (res.done) break;

		await write(res.value);

		iter_res = await next_file.next();
	}
}
