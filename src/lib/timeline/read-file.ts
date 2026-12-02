export const streamFileText = async (
  file: Pick<Blob, "size" | "stream">,
  onChunk: (text: string, loadedBytes: number) => void,
) => {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let loadedBytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    loadedBytes += value.byteLength;
    onChunk(decoder.decode(value, { stream: true }), loadedBytes);
  }
  const rest = decoder.decode();
  if (rest) {
    onChunk(rest, loadedBytes);
  }
};
