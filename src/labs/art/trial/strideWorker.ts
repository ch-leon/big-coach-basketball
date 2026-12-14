// Review lab only. One stride per player with no simulation, scene or save in the worker.
import { drawFrame, frameKey } from './frame';
import { remainingStride, type GaitJob, type Prepared } from './gait';
import { storeFrame } from './codec';

self.onmessage = ({ data }: MessageEvent<GaitJob>) => {
  const { person, size, epoch } = data;
  for (const { picture, half } of remainingStride(data)) {
    const frame = storeFrame(drawFrame(person, picture, half, size));
    const result: Prepared = { key: frameKey(person, picture, half, size), epoch, frame };
    const transfer = frame.format === 'rgba' ? [frame.pixels.buffer] : [frame.rows.buffer, frame.palette.buffer];
    self.postMessage(result, { transfer });
  }
};
