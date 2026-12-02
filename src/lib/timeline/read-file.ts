const CHUNK_BYTES = 4 * 1024 * 1024;

export const READ_FAILED_MESSAGE =
  "ファイルを読み込めませんでした。クラウド上のファイルは、いったん端末に保存してから選び直してください。";

type ChunkSource = Pick<Blob, "size" | "slice">;

const readWithFileReader =  async (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      resolve(reader.result as ArrayBuffer);
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error(READ_FAILED_MESSAGE));
    });
    reader.readAsArrayBuffer(blob);
  });

const readChunk = async (blob: Blob) => {
  try {
    return typeof blob.arrayBuffer === "function"
      ? await blob.arrayBuffer()
      : await readWithFileReader(blob);
  } catch {
    throw new Error(READ_FAILED_MESSAGE);
  }
};

export const streamFileText = async (
  file: ChunkSource,
  onChunk: (text: string, loadedBytes: number) => void,
) => {
  const decoder = new TextDecoder();
  for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
    const end = Math.min(offset + CHUNK_BYTES, file.size);
    const buffer = await readChunk(file.slice(offset, end));
    onChunk(decoder.decode(new Uint8Array(buffer), { stream: true }), end);
  }
  const rest = decoder.decode();
  if (rest) {
    onChunk(rest, file.size);
  }
};
