// btter writer abstaction

type aFile = { filename: string; content: string };
export function zip_v2(files: aFile[]) {
  const xor = 0xedb88320;

  const b_table = new Array(256).fill(0).map((_, c, a) => {
    for (let k = 8; k; k--) {
      c = c & 1 ? xor ^ (c >>> 1) : c >>> 1;
    }
    return c;
  });

  function b_crc32(str: string) {
    let crc = -1;
    for (let i = 0, iTop = str.length; i < iTop; i++) {
      crc = (crc >>> 8) ^ b_table[(crc ^ str.charCodeAt(i)) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  function writer(len: number) {
    let b = new Uint8Array(len);
    let off = 0;
    return {
      b,
      // write number as array of bytes, if len negative write bytes in reverse order
      f(value: number, len: number) {
        let o = len > 0 ? 1 : -1,
          k = o < 0 ? 0 : len - 1;
        len = o * len;
        while (len--) b[off++] = (value >>> ((k - o * len) * 8)) & 0xff;
      },
      a(arr: ArrayLike<number>) {
        b.set(arr, off);
        off += arr.length;
      },
    };
  }

  const filename = (f: string) => f.split("").map((v) => v.charCodeAt(0));
  function localFileHeader(file: aFile & { crc: number }) {
    const len = file.content.length;
    let { f, a, b } = writer(30 + file.filename.length);

    // a([0x50, 0x4b, 0x03, 0x04]); // signature
    // a([0x14, 0x0]); //version 2.0
    f(0x504b0304, -4);
    f(0x1400, -2);
    f(0, 4);
    // a([0, 0]); // no flags
    // a([0, 0]); // no compression

    // a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time
    f(0x1c7d4b35, -4);

    f(file.crc, 4); // crc32 of content
    f(len, 4); // compressed size
    f(len, 4); // uncompressed file.name

    f(file.filename.length, 2); // filename length
    // a([0, 0]); //extra fields length
    f(0, 2);
    a(filename(file.filename));

    return b;
  }

  function centralDirectoryFileHeader(
    file: aFile & { crc: number },
    fileOffset: number
  ) {
    const len = file.content.length;

    let { f, a, b } = writer(46 + file.filename.length);

    // a([0x50, 0x4b, 0x01, 0x02]); // signature
    f(0x504b0102, -4);
    // a([0x14, 0x0]); //version 2.0
    // a([0x14, 0x0]); //version needed 2.0
    f(0x14001400, -4);
    // a([0, 0]); // no flags
    // a([0, 0]); // no compression
    f(0, 4);

    a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time

    f(file.crc, 4); // crc32 of content
    f(len, 4); // compressed size
    f(len, 4); // uncompressed file.name

    f(file.filename.length, 2); // filename length
    // a([0, 0]); //extra fields length
    // a([0, 0]); //file comment  length
    // a([0, 0]); // disk number
    // a([0, 0]); // internal file attributes
    // a([0, 0, 0, 0]); // external file attributes
    f(0, 12);

    f(fileOffset, 4); // relative file offset
    a(filename(file.filename));
    return b;
  }

  function endOfCentralDirectory(
    entriesCount: number,
    cd_fh_size: number,
    cd_offset: number
  ) {
    let { f, a, b } = writer(22);

    // a([0x50, 0x4b, 0x05, 0x06]); //end of central directory signature
    f(0x504b0506, -4);
    f(0, 4); // disk info
    f(entriesCount, 2); //files count
    f(entriesCount, 2); // files count

    f(cd_fh_size, 4); // size of central directory
    f(cd_offset, 4); // offset for central directory start
    // a([0, 0]); // comment length
    f(0, 2);

    return b;
  }

  let local: [Uint8Array, aFile][] = [];
  let cda: Uint8Array[] = [];

  let foffset = 0;
  let arr_size = 0;
  for (const file of files.map((v) => ({ ...v, crc: b_crc32(v.content) }))) {
    let lfh = localFileHeader(file);
    let cd = centralDirectoryFileHeader(file, foffset);
    foffset += lfh.length + file.content.length;

    local.push([lfh, file]);
    cda.push(cd);

    arr_size += lfh.length + file.content.length + cd.length;
  }

  let eocd = endOfCentralDirectory(
    files.length,
    cda.reduce((p, c) => p + c.length, 0),
    foffset
  );
  arr_size += eocd.length;

  let { a, b } = writer(arr_size);
  for (const [lfh, file] of local) {
    a(lfh);
    a(file.content.split("").map((v) => v.charCodeAt(0)));
  }

  for (const cd of cda) {
    a(cd);
  }
  a(eocd);

  return b;
}
