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

export function zip_1k(files: InputFile[]) {
  let i,
    // ua = (l: number) => new Uint8Array(l),
    central_directory_offset,
    central_directory_size,
    crc,
    b_table,
    b_crc32;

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
      crc = (crc >>> 8) ^ b_table[(crc ^ str[i++]) & 0xff]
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
    return [
      // TODO just ascii right now, migrate to `new TextEncoder().encode(f)`
      utf,
      // f.split("").map((v) => v.charCodeAt(0)),
      utf.length,
    ];
  };

  let af: ArchiveFile[] = files.map((v) => ({
    n: filename(v[0]),
    c: [v[1], v[1].length],
    h: b_crc32(v[1]),
  }));

  let size =
    af.reduce((p, c) => p + (30 + c.n[1]) + c.c[1] + (46 + c.n[1]), 0) + 22;
  let { f2, f4, a, b, o } = writer(size);
  let offsets = [];

  // modification date
  // let lm = new Date(Date.now());

  // let modificationDate = (date: Date) =>
  //   (((date.getSeconds() / 2) | 0) +
  //     (date.getMinutes() << 5) +
  //     (date.getHours() << 11)) |
  //   ((date.getDate() +
  //     ((date.getMonth() + 1) << 5) +
  //     ((date.getFullYear() - 1980) << 9)) <<
  //     16);

  for (i of af) {
    offsets.push(o());
    // write local file header

    f4(0x04034b50); //local file header signature
    f2(0x0014); // version
    f4(
      1 << 11, // utf-8 filename encoding flag, no compression
      0, // modification date and time
      i.h, //crc32
      i.c[1], //compressed size
      i.c[1] //uncompressed size
    );

    f2(
      i.n[1], // filename length
      0 //extra fields length
    );

    a(i.n[0]); // filename
    // end of local file header
    // write file content
    a(i.c[0]);
  }

  central_directory_offset = o();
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
      i.c[1] // uncompressed content length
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

  central_directory_size = o() - central_directory_offset;
  // write end of central directory
  f4(
    0x06054b50, // central directory signature
    0 // disk info
  );

  f2(
    af.length, //files count
    af.length // files count
  );

  f4(
    central_directory_size, // offset for central directory start
    central_directory_offset // size of central directory
  );

  f2(0); // comment length

  return b;
}
