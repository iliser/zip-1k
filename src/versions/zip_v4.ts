// no logic changes, just fiddling to fit into 1k
//  change archive file struct
//  extract `var i` to use in all loops, allow throw `let i` from loops
//  from `function f` to `let f=()=>{}`

type InputFile = [string, string];
type ArchiveFile = {
  // name - [filename,filename.length]
  n: [ArrayLike<number>, number];
  // content - [filecontent,length]
  c: [ArrayLike<number>, number];
  // hash (crc32)
  h: number;
};
export function zip_v4(files: InputFile[]) {
  const xor = 0xedb88320;
  var i;

  const b_table = new Array(256).fill(0).map((_, c) => {
    for (i = 8; i--; ) {
      c = c & 1 ? xor ^ (c >>> 1) : c >>> 1;
    }
    return c;
  });
  let b_crc32 = (str: string) => {
    let crc = -1;
    for (i = 0; i < str.length; i++) {
      crc = (crc >>> 8) ^ b_table[(crc ^ str.charCodeAt(i)) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  };

  let writer = (len: number) => {
    let b = new Uint8Array(len);
    let off = 0;
    return {
      b,
      get o() {
        return off;
      },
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
  };

  const filename = (f: string): [ArrayLike<number>, number] => [
    f.split("").map((v) => v.charCodeAt(0)),
    f.length,
  ];
  let localFileHeader = (
    file: ArchiveFile,
    { f, a }: ReturnType<typeof writer>
  ) => {
    // (30 + file.filename.length);

    // a([0x50, 0x4b, 0x03, 0x04]); // signature
    // a([0x14, 0x0]); //version 2.0
    f(0x504b0304, -4);
    f(0x1400, -2);
    f(0, 4);
    // a([0, 0]); // no flags
    // a([0, 0]); // no compression

    // a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time
    f(0x1c7d4b35, -4);

    f(file.h, 4); // crc32 of content

    f(file.c[1], 4); // compressed size
    f(file.c[1], 4); // uncompressed file.name

    f(file.n[1], 2); // filename length
    // a([0, 0]); //extra fields length
    f(0, 2);
    a(file.n[0]);
  };

  let centralDirectoryFileHeader = (
    file: ArchiveFile,
    fileOffset: number,
    { f, a }: ReturnType<typeof writer>
  ) => {
    // writer(46 + file.filename.length);

    // a([0x50, 0x4b, 0x01, 0x02]); // signature
    f(0x504b0102, -4);
    // a([0x14, 0x0]); //version 2.0
    // a([0x14, 0x0]); //version needed 2.0
    f(0x14001400, -4);
    // a([0, 0]); // no flags
    // a([0, 0]); // no compression
    f(0, 4);

    // a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time
    f(0x1c7d4b35, -4);

    f(file.h, 4); // crc32 of content

    f(file.c[1], 4); // compressed size
    f(file.c[1], 4); // uncompressed file.name

    f(file.n[1], 2); // filename length
    // a([0, 0]); //extra fields length
    // a([0, 0]); //file comment  length
    // a([0, 0]); // disk number
    // a([0, 0]); // internal file attributes
    // a([0, 0, 0, 0]); // external file attributes
    f(0, 12);

    f(fileOffset, 4); // relative file offset
    a(file.n[0]);
  };

  function endOfCentralDirectory(
    entriesCount: number,
    cd_fh_size: number,
    cd_offset: number,
    { f }: ReturnType<typeof writer>
  ) {
    //  writer(22);

    // a([0x50, 0x4b, 0x05, 0x06]); //end of central directory signature
    f(0x504b0506, -4);
    f(0, 4); // disk info
    f(entriesCount, 2); //files count
    f(entriesCount, 2); // files count

    f(cd_fh_size, 4); // size of central directory
    f(cd_offset, 4); // offset for central directory start
    // a([0, 0]); // comment length
    f(0, 2);
  }

  let af: ArchiveFile[] = files.map((v) => ({
    n: filename(v[0]),
    c: filename(v[1]),
    h: b_crc32(v[1]),
  }));

  let size =
    af.reduce((p, c) => p + (30 + c.n[1]) + c.c[1] + (46 + c.n[1]), 0) + 22;
  let _writer = writer(size);
  let offsets = [];

  for (i of af) {
    offsets.push(_writer.o);
    localFileHeader(i, _writer);
    _writer.a(i.c[0]);
  }
  let cdof = _writer.o;
  af.forEach((f, id) => centralDirectoryFileHeader(f, offsets[id], _writer));
  endOfCentralDirectory(af.length, _writer.o - cdof, cdof, _writer);

  return _writer.b;
}
