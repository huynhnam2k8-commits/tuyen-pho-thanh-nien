import { shrink } from './shrink';
onmessage = async (e: MessageEvent<{ file: Blob; sides: number[] }>) => {
  try { postMessage(await shrink(e.data.file, e.data.sides)); } catch { postMessage(null); }
};
