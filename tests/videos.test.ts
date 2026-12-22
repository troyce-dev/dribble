import { describe, it, expect } from 'vitest';
import { parseYouTube } from '../src/core/videos';

describe('parseYouTube', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ', 0],
    ['https://youtu.be/dQw4w9WgXcQ?t=42', 'dQw4w9WgXcQ', 42],
    ['https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=1m5s', 'dQw4w9WgXcQ', 65],
    ['https://youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ', 0],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&start=90', 'dQw4w9WgXcQ', 90],
  ])('%s', (url, id, start) => {
    expect(parseYouTube(url)).toEqual({ id, start });
  });
  it('rejects non-YouTube links', () => { expect(parseYouTube('https://example.com/video')).toBeNull(); });
});
