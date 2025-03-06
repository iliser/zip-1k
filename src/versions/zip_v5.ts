// writer `f2` `f4` functions that can accepts multiple args

type InputFile = [string, ArrayLike<number>];
type ArchiveFile = {
  // name - [filename,filename.length]
  n: [ArrayLike<number>, number];
  // content - [filecontent,length]
  c: [ArrayLike<number>, number];
  // hash (crc32)
  h: number;
};
export function zip_v5(files: InputFile[]) {
  const xor = 0xedb88320;
  var i;

  const b_table = new Array(256).fill(0).map((_, c) => {
    for (i = 8; i--; ) {
      c = c & 1 ? xor ^ (c >>> 1) : c >>> 1;
    }
    return c;
  });
  let b_crc32 = (str: ArrayLike<number>) => {
    let crc = -1;
    for (i = 0; i < str.length; i++) {
      crc = (crc >>> 8) ^ b_table[(crc ^ str[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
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
      get o() {
        return off;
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
    f(0x04034b50, 4);
    f(0x0014, 2);
    f(0, 4);
    // a([0, 0]); // no flags
    // a([0, 0]); // no compression

    // a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time
    f(0x354b7d1c, 4);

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
    { f,f4,f2, a }: ReturnType<typeof writer>
  ) => {
    // writer(46 + file.filename.length);

    // a([0x50, 0x4b, 0x01, 0x02]); // signature
    // f(0x02014b50, 4);
    // // a([0x14, 0x0]); //version 2.0
    // // a([0x14, 0x0]); //version needed 2.0
    // f(0x00140014, 4);
    // // a([0, 0]); // no flags
    // // a([0, 0]); // no compression
    // f(0, 4);

    // // a([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time
    // f(0x354b7d1c, 4);

    // f(file.h, 4); // crc32 of content

    // f(file.c[1], 4); // compressed size
    // f(file.c[1], 4); // uncompressed file.name

    f4(0x02014b50,0x00140014,0,0x354b7d1c,file.h,file.c[1],file.c[1]);

    f2(file.n[1]); // filename length
    // a([0, 0]); //extra fields length
    // a([0, 0]); //file comment  length
    // a([0, 0]); // disk number
    // a([0, 0]); // internal file attributes
    // a([0, 0, 0, 0]); // external file attributes
    f(0, 12);

    f4(fileOffset); // relative file offset
    a(file.n[0]);

    // f4(0x02014b50,0x00140014,0,0x354b7d1c,file.c[1],file.c[1]);
    // f2(file.n[1]); // filename length
    // // a([0, 0]); //extra fields length
    // // a([0, 0]); //file comment  length
    // // a([0, 0]); // disk number
    // // a([0, 0]); // internal file attributes
    // // a([0, 0, 0, 0]); // external file attributes
    // f(0, 12);
    // f4(fileOffset); // relative file offset
    // a(file.n[0]);
  };

  function endOfCentralDirectory(
    entriesCount: number,
    cd_fh_size: number,
    cd_offset: number,
    { f4, f2 }: ReturnType<typeof writer>
  ) {
    //  writer(22);

    // a([0x50, 0x4b, 0x05, 0x06]); //end of central directory signature
    f4(0x06054b50,0);
    // f4(0); // disk info
    f2(entriesCount,entriesCount); //files count
    // f2(entriesCount); // files count

    f4(cd_fh_size,cd_offset); // size of central directory
    // f4(cd_offset); // offset for central directory start
    // a([0, 0]); // comment length
    f2(0);
  }

  let af: ArchiveFile[] = files.map((v) => ({
    n: filename(v[0]),
    c: [v[1], v[1].length],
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
