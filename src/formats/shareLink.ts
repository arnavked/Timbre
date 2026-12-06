import { BAND_COUNT, type Band, type Channel, type FilterType } from '../model/band';
import { normalizeProfile, type Profile } from '../model/profile';
import { TARGET_CUSTOM, type TargetAdjust } from '../model/target';

/**
 * Profile links: the whole curve travels in the URL fragment, so a share is a
 * plain link with no upload and no account. The fragment is never sent to a
 * server — browsers keep it client-side — which is what makes this fit the
 * "nothing leaves your device" promise.
 *
 * Payload layout, in order:
 *   'p='  prefix
 *   mode  '0' plain UTF-8, '1' deflate-raw, '2' deflate
 *   body  base64url bytes of the compact JSON below
 *
 * Bands are tuples rather than objects because it shrinks both the JSON and the
 * deflated stream; a 10-band curve lands well under the 2 KB budget.
 */

const FILTER_ORDER: FilterType[] = [
  'peaking',
  'lowshelf',
  'highshelf',
  'lowpass',
  'highpass',
  'notch',
];

const CHANNEL_ORDER: Channel[] = ['stereo', 'L', 'R'];

/** Refuse absurd fragments rather than trying to decompress them. */
const MAX_BODY = 8192;
/** Decompressed JSON is sanitised by normalizeProfile, but cap it anyway. */
const MAX_JSON = 65536;

interface ShareData {
  v: 1;
  n: string;
  /** [model, connection, codec, anc] */
  d: [string, string, string, string];
  p: number;
  /** [type, freq, gain, q, slope, channel, enabled] */
  b: number[][];
  /** Target id. */
  t?: string;
  /** [tilt, bass, treble, earGain] */
  a?: number[];
}

/** Encode a profile as a fragment body, e.g. `p=1eNp...`. */
export async function encodeShare(profile: Profile): Promise<string> {
  const adjust = profile.targetAdjust;
  const hasAdjust =
    adjust !== undefined &&
    (adjust.tilt !== 0 || adjust.bass !== 0 || adjust.treble !== 0 || adjust.earGain !== 0);

  const data: ShareData = {
    v: 1,
    n: profile.name,
    d: [
      profile.device.model,
      profile.device.connection,
      profile.device.codec,
      profile.device.anc,
    ],
    p: round(profile.preamp, 100),
    b: profile.bands.slice(0, BAND_COUNT).map((band) => [
      Math.max(0, FILTER_ORDER.indexOf(band.type)),
      round(band.freq, 100),
      round(band.gain, 100),
      round(band.q, 1000),
      round(band.slope, 1000),
      Math.max(0, CHANNEL_ORDER.indexOf(band.channel)),
      band.enabled ? 1 : 0,
    ]),
    ...(profile.targetId && profile.targetId !== TARGET_CUSTOM ? { t: profile.targetId } : {}),
    ...(hasAdjust
      ? {
          a: [
            round(adjust.tilt, 100),
            round(adjust.bass, 100),
            round(adjust.treble, 100),
            round(adjust.earGain, 100),
          ],
        }
      : {}),
  };

  const { mode, bytes } = await compress(JSON.stringify(data));
  return `p=${mode}${toBase64Url(bytes)}`;
}

/** The fragment body of a share link, or null when the hash is something else. */
export function readShareHash(hash: string): string | null {
  const body = hash.startsWith('#') ? hash.slice(1) : hash;
  return body.startsWith('p=') ? body : null;
}

/** Full share URL for a profile, based on the current page. */
export async function shareUrl(profile: Profile, base?: string): Promise<string> {
  const url = new URL(base ?? (typeof location === 'undefined' ? 'https://timbre.app/' : location.href));
  url.hash = await encodeShare(profile);
  return url.toString();
}

/** Decode a fragment body back into a validated profile. */
export async function decodeShare(payload: string): Promise<Profile> {
  const body = payload.startsWith('p=') ? payload.slice(2) : payload;
  if (body.length > MAX_BODY) throw new Error('That link is too long to be a Timbre profile.');

  const mode = body.charAt(0);
  if (mode !== '0' && mode !== '1' && mode !== '2') {
    throw new Error('That does not look like a Timbre share link.');
  }

  const json = await decompress(mode, fromBase64Url(body.slice(1)));

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That share link is damaged.');
  }

  if (!parsed || typeof parsed !== 'object') throw new Error('That share link is empty.');
  const value = parsed as Partial<ShareData>;
  if (value.v !== 1) throw new Error('That share link was made by a newer version of Timbre.');
  if (!Array.isArray(value.b)) throw new Error('That share link has no bands.');

  const device = Array.isArray(value.d) ? value.d : [];
  const adjust = Array.isArray(value.a) && value.a.length === 4 ? value.a : null;

  const bands = value.b.map((tuple, index) => {
    const entry = Array.isArray(tuple) ? tuple : [];
    return {
      id: index,
      enabled: Boolean(entry[6]),
      type: FILTER_ORDER[Number(entry[0])] ?? 'peaking',
      freq: numeric(entry[1], 1000),
      gain: numeric(entry[2], 0),
      q: numeric(entry[3], 1),
      slope: numeric(entry[4], 1),
      channel: CHANNEL_ORDER[Number(entry[5])] ?? 'stereo',
    } satisfies Band;
  });

  const profile = normalizeProfile({
    name: typeof value.n === 'string' ? value.n : 'Shared curve',
    device: {
      model: typeof device[0] === 'string' ? device[0] : '',
      connection: device[1],
      codec: typeof device[2] === 'string' ? device[2] : '',
      anc: device[3],
    },
    preamp: numeric(value.p, 0),
    bands,
    ...(typeof value.t === 'string' ? { targetId: value.t } : {}),
    ...(adjust ? { targetAdjust: adjustOf(adjust) } : {}),
  });

  if (!profile) throw new Error('That share link did not contain a profile.');
  return profile;
}

function adjustOf(values: number[]): TargetAdjust {
  return {
    tilt: numeric(values[0], 0),
    bass: numeric(values[1], 0),
    treble: numeric(values[2], 0),
    earGain: numeric(values[3], 0),
  };
}

function numeric(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round(value: number, factor: number): number {
  return Math.round(value * factor) / factor;
}

// ------------------------------------------------------------------ encoding

async function compress(text: string): Promise<{ mode: '0' | '1' | '2'; bytes: Uint8Array }> {
  const input = new TextEncoder().encode(text);

  if (typeof CompressionStream !== 'undefined') {
    for (const [mode, format] of [
      ['1', 'deflate-raw'],
      ['2', 'deflate'],
    ] as const) {
      try {
        const stream = new Blob([input]).stream().pipeThrough(new CompressionStream(format));
        return { mode, bytes: new Uint8Array(await new Response(stream).arrayBuffer()) };
      } catch {
        // Older engines may only know one of the two formats; try the next.
      }
    }
  }

  return { mode: '0', bytes: input };
}

async function decompress(mode: string, bytes: Uint8Array): Promise<string> {
  if (mode === '0') return new TextDecoder().decode(bytes);
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot open compressed share links.');
  }
  const format = mode === '1' ? 'deflate-raw' : 'deflate';
  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream(format));
  const buffer = await new Response(stream).arrayBuffer();
  if (buffer.byteLength > MAX_JSON) {
    throw new Error('That share link expands to more data than a profile should.');
  }
  return new TextDecoder().decode(buffer);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
