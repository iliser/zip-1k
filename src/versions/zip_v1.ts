// initial code for pack zip archive

type aFile = { filename: string; content: string };
export function zip_v1(files: aFile[]) {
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

  const writer = (buffer: Uint8Array) => {
    let offset = 0;
    return {
      writeArr: (data: ArrayLike<number>) => {
        buffer.set(data, offset);
        offset += data.length;
      },
      writeVal(value: number, len: number) {
        while (len--) {
          buffer[offset] = value & 0xff;
          value >>>= 8;
          offset += 1;
        }
      },
    };
  };
  function localFileHeader(file: aFile & { crc: number }) {
    const len = file.content.length;
    let buf = new Uint8Array(30 + file.filename.length);
    let { writeArr, writeVal } = writer(buf);
    writeArr([0x50, 0x4b, 0x03, 0x04]); // signature
    writeArr([0x14, 0x0]); //version 2.0
    writeArr([0, 0]); // no flags
    writeArr([0, 0]); // no compression

    writeArr([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time

    writeVal(file.crc, 4); // crc32 of content
    writeVal(len, 4); // compressed size
    writeVal(len, 4); // uncompressed file.name

    writeVal(file.filename.length, 2); // filename length
    writeArr([0, 0]); //extra fields length
    writeArr(file.filename.split("").map((v) => v.charCodeAt(0)));

    return buf;
  }

  function centralDirectoryFileHeader(
    file: aFile & { crc: number },
    fileOffset: number
  ) {
    const len = file.content.length;

    let buf = new Uint8Array(46 + file.filename.length);
    let { writeArr, writeVal } = writer(buf);
    writeArr([0x50, 0x4b, 0x01, 0x02]); // signature
    writeArr([0x14, 0x0]); //version 2.0
    writeArr([0x14, 0x0]); //version needed 2.0
    writeArr([0, 0]); // no flags
    writeArr([0, 0]); // no compression

    writeArr([0x1c, 0x7d, 0x4b, 0x35]); // modification date and time

    writeVal(file.crc, 4); // crc32 of content
    writeVal(len, 4); // compressed size
    writeVal(len, 4); // uncompressed file.name

    writeVal(file.filename.length, 2); // filename length
    writeArr([0, 0]); //extra fields length
    writeArr([0, 0]); //file comment  length
    writeArr([0, 0]); // disk number
    writeArr([0, 0]); // internal file attributes
    writeArr([0, 0, 0, 0]); // external file attributes

    writeVal(fileOffset, 4); // relative file offset
    writeArr(file.filename.split("").map((v) => v.charCodeAt(0)));
    return buf;
  }

  function endOfCentralDirectory(
    entriesCount: number,
    cd_fh_size: number,
    cd_offset: number
  ) {
    let buf = new Uint8Array(22);
    let { writeArr, writeVal } = writer(buf);

    writeArr([0x50, 0x4b, 0x05, 0x06]); //end of central directory signature
    writeVal(0, 4); // disk info
    writeVal(entriesCount, 2); //files count
    writeVal(entriesCount, 2); // files count

    writeVal(cd_fh_size, 4); // size of central directory
    writeVal(cd_offset, 4); // offset for central directory start
    writeArr([0, 0]); // comment length

    return buf;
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

  let arr_buf = new Uint8Array(arr_size);
  let { writeArr } = writer(arr_buf);
  for (const [lfh, file] of local) {
    writeArr(lfh);
    writeArr(file.content.split("").map((v) => v.charCodeAt(0)));
  }

  for (const cd of cda) {
    writeArr(cd);
  }
  writeArr(eocd);

  return arr_buf;
}
