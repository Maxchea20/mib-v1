/*
|--------------------------------------------------------------------------
| ENHANCE A PHOTO WITH AI: FULL 4:3, COLOUR BALANCE, BETTER QUALITY (pure, unit-tested)
|--------------------------------------------------------------------------
|
| The whole photo is placed on a 4:3 canvas and OpenAI finishes the picture: the empty parts are drawn in as more of the
| same floor, ceiling or sky, and the light, colour and sharpness are improved. Placing the photo first matters: when the
| AI may choose the framing itself, it invents window views and furniture. The photo as it was is kept, so it can be put back.
|
*/

export const ENHANCE_MODEL = "gpt-image-2"; // the only image model that can return 1600 x 1200
export const OUT_WIDTH = 1600;
export const OUT_HEIGHT = 1200;
export const ENHANCE_SIZE = `${OUT_WIDTH}x${OUT_HEIGHT}`;
/** The colour of the empty parts of the canvas: one that a property photo never has. */
export const EMPTY_COLOUR = "#ff00ff";
/** Photos worked on at the same time by the page. */
export const AT_ONCE = 3;

export const ENHANCE_PROMPT = `This is a real property listing photo placed on a 4:3 canvas. The flat magenta areas, if there are any, are empty. Return one finished 4:3 photograph that fills the whole canvas.
1. Fill every magenta area by continuing the scene right next to it: more floor, ceiling, wall, sky or ground, and the rest of any object that is cut off at the edge. Keep these areas plain. No magenta, blur, blank band, seam or mirrored edge may remain.
2. Keep the photo itself at exactly the same position, scale and camera angle on the canvas. Do not zoom out, shift, stretch or redraw the layout.
3. Improve the whole picture like a professional property photographer: neutral white balance, natural colours, bright even light, sharp clean detail, no noise or compression marks.
This is a real property for sale, so it must stay truthful. Keep every wall, door, window, floor, fitting, piece of furniture and object, with the same shape, material and colour. Do not add, remove, replace or tidy anything, do not hide damage, wear or stains, and do not change the view outside a window or the time of day. Do not invent new furniture, windows, doors, lights, rooms or views. No added text, logo, people or border.`;

/** The share of RGB pixels that are still the empty colour, so an unfinished picture is never saved. */
export function emptyShare(rgb: Uint8Array): number {
  const n = Math.floor(rgb.length / 3);
  let left = 0;
  for (let i = 0; i < n; i++) if (rgb[i * 3] > 215 && rgb[i * 3 + 1] < 60 && rgb[i * 3 + 2] > 215) left++;
  return n ? left / n : 0;
}
export const MAX_EMPTY = 0.003;

/** Runs a job for every item, a few at a time. A job must catch its own errors. */
export async function fewAtATime<T>(items: T[], limit: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length) await job(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

/** The "?t=" number of a photo address, which changes with every new picture. */
export const versionOf = (query: string | null | undefined) => /[?&]t=(\d+)/.exec(query ?? "")?.[1] ?? null;

/**
 * Where the photo is kept as it was before it was enhanced. The name carries the version of the ENHANCED photo, so a
 * photo that was replaced or edited since can never be mistaken for it (and an old picture is never put back).
 */
export const beforePath = (propertyId: number | string, name: string, version: string | number) => `${propertyId}/before-enhance/${name}-${version}.jpg`;
