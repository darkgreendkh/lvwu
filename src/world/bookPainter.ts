import { pagePicture } from './bookPages';
import type { Page } from './notes';

/** Paints pages off the main thread, where it would hold up the picture for four frames each. */
export interface Order { page: Page; n: number; hand: boolean }
const here = self as unknown as { onmessage: (e: MessageEvent<Order>) => void; postMessage(message: unknown, transfer: Transferable[]): void };
here.onmessage = ({ data: { page, n, hand } }) => { const picture = pagePicture(page, n, { hand }, true).transferToImageBitmap(); here.postMessage({ n, picture }, [picture]); };
