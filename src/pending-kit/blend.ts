// PENDING FOR @gaialabs/view (M3 of the migration plan). Delete it here once view has it.
// How two background layers are mixed, from the registers of a scene's display. After display.ts and compositor.ts of the
// old gaia-mapper. All of it is the console's, none of it a game's.
//
//   TM      ($212C)  layers on the main screen (bit 0 = BG1, bit 1 = BG2)
//   TS      ($212D)  layers on the sub screen (same bits)
//   CGWSEL  ($2130)  bit 1: the color that is added is the sub screen, else the fixed color; bits 4-5: where the window allows it
//   CGADSUB ($2131)  bit 0/1: math on BG1/BG2, bit 5: on the backdrop, bit 6: half, bit 7: subtract
//
// Without color math layer 1 covers layer 2. Not drawn: sprites and BG3, color windows (an empty window is assumed), mosaic,
// and the fixed color, which code sets while the game runs.
import type { Picture } from '@gaialabs/view';
import type { Display } from './scenes.ts';

export type BlendKind = 'overlay' | 'additive' | 'average' | 'subtractive';
type Pair = readonly [boolean, boolean];
export interface Blend {
    kind: BlendKind;
    /** On the main screen, on the sub screen: layer 1, layer 2 */
    main: Pair; sub: Pair;
    /** The sub screen is added, and the window does not stop it */
    subscreenMath: boolean;
    /** Color math on the pixels of layer 1, layer 2, and on the backdrop */
    math: Pair; backdropMath: boolean;
    subtract: boolean; half: boolean;
    /** The priority bit is set on every tile of layer 1, layer 2 */
    forced: Pair;
    /** Math with the fixed color is set up. Its value is not in the record: not drawn */
    fixedColorMath: boolean;
    /** Math only inside the color window, which is empty until code opens it: not drawn */
    windowGatedMath: boolean;
}

/** A scene without registers: both layers on the main screen, no color math */
const PLAIN = { tm: 0x17, ts: 0, cgwsel: 0, cgadsub: 0 };

export function blendOf(display: Pick<Display, 'registers' | 'forced'>): Blend {
    const { tm, ts, cgwsel, cgadsub } = display.registers ?? PLAIN;
    const main: Pair = [!!(tm & 1), !!(tm & 2)], sub: Pair = [!!(ts & 1), !!(ts & 2)], math: Pair = [!!(cgadsub & 1), !!(cgadsub & 2)];
    const backdropMath = !!(cgadsub & 0x20), fromSub = !!(cgwsel & 2), subtract = !!(cgadsub & 0x80), half = !!(cgadsub & 0x40);
    // Bits 4-5: 0 everywhere, 1 only inside the window, 2 only outside it, 3 never. The window is empty
    const gate = cgwsel >> 4 & 3, allowed = gate === 0 || gate === 2;
    const anyMath = (math[0] && main[0]) || (math[1] && main[1]) || backdropMath, subHasLayer = sub[0] || sub[1];
    const subscreenMath = fromSub && allowed;
    return {
        kind: subscreenMath && anyMath && subHasLayer ? subtract ? 'subtractive' : half ? 'average' : 'additive' : 'overlay',
        main, sub, subscreenMath, math, backdropMath, subtract, half,
        forced: [!!display.forced?.[0], !!display.forced?.[1]],
        fixedColorMath: !fromSub && allowed && anyMath,
        windowGatedMath: fromSub && gate === 1 && anyMath && subHasLayer,
    };
}

const KINDS: Record<BlendKind, string> = { overlay: 'Layer 1 over layer 2', additive: 'Layer 2 added to layer 1', average: 'Layers added and halved', subtractive: 'Layer 2 subtracted from layer 1' };
/** In words, for the page. @param present which layers the scene has a map for */
export function describeBlend(blend: Blend, present: Pair): string {
    let text = present[0] && present[1] ? KINDS[blend.kind] : 'One layer';
    if (blend.fixedColorMath) text += ' (the fade with the fixed color is not shown)';
    if (blend.windowGatedMath) text += ' (the blend inside the color window is not shown)';
    for (const i of [0, 1]) if (present[i] && !blend.main[i] && !blend.sub[i]) text += `; the game does not turn on layer ${i + 1}`;
    return text;
}

/** A painted layer, and for each tile of 8 x 8 pixels whether its priority bit is set */
export interface Plane { picture: Picture; priority: Uint8Array; across: number }

// Color math runs on the 5 bits of a channel, as the console does it
const TO5 = Uint8Array.from({ length: 256 }, (_, i) => Math.round(i * 31 / 255)), TO8 = Uint8Array.from({ length: 32 }, (_, i) => Math.round(i * 255 / 31));
function channel(main: number, sub: number, subtract: boolean, half: boolean): number {
    if (subtract) { const d = Math.max(0, main - sub); return half ? d >> 1 : d; }
    return Math.min(31, half ? main + sub >> 1 : main + sub);
}

/** The size of the mixed picture: that of layer 1 when it is shown, else that of layer 2 */
export const sizeOf = (planes: readonly [Plane | undefined, Plane | undefined], shown: Pair): { width: number; height: number } | undefined => {
    const plane = shown[0] && planes[0] ? planes[0] : shown[1] ? planes[1] : undefined;
    return plane && { width: plane.picture.width, height: plane.picture.height };
};

/**
 * Mixes the two layers as the console would: on each screen the order is layer 1 with priority, layer 2 with priority,
 * layer 1, layer 2. A pixel of the main screen whose layer has color math takes the pixel of the sub screen with it.
 * Layer 2 repeats when it is smaller than layer 1. One layer alone is shown as it is, whatever the game turns on.
 * @param backdrop color 0, for math on the backdrop @returns nothing when no layer is shown
 */
export function mix(planes: readonly [Plane | undefined, Plane | undefined], shown: Pair, blend: Blend, backdrop: readonly [number, number, number]): Picture | undefined {
    const size = sizeOf(planes, shown), p1 = shown[0] ? planes[0] : undefined, p2 = shown[1] ? planes[1] : undefined;
    if (!size) return;
    if (!p1 || !p2) { const { picture } = (p1 ?? p2)!; return { width: picture.width, height: picture.height, data: picture.data.slice() }; }
    const out = new Uint8ClampedArray(size.width * size.height * 4), d1 = p1.picture.data, d2 = p2.picture.data, w2 = p2.picture.width, h2 = p2.picture.height;
    const top = (a: boolean, b: boolean, firstAbove: boolean) => a && b ? firstAbove ? 1 : 2 : a ? 1 : b ? 2 : 0;
    for (let y = 0, o = 0; y < size.height; y++) for (let x = 0; x < size.width; x++, o += 4) {
        const x2 = x % w2, y2 = y % h2, s1 = (y * size.width + x) * 4, s2 = (y2 * w2 + x2) * 4, has1 = d1[s1 + 3] !== 0, has2 = d2[s2 + 3] !== 0;
        if (!has1 && !has2) continue;
        // Layer 1 is above, unless the tile of layer 2 has priority and that of layer 1 has not
        const above = !(has1 && has2) || blend.forced[0] || !!p1.priority[(y >> 3) * p1.across + (x >> 3)] || !(blend.forced[1] || p2.priority[(y2 >> 3) * p2.across + (x2 >> 3)]);
        const mainTop = top(has1 && blend.main[0], has2 && blend.main[1], above), subTop = top(has1 && blend.sub[0], has2 && blend.sub[1], above);
        const from = (which: number) => which === 1 ? [d1, s1] as const : [d2, s2] as const;
        if (blend.subscreenMath && subTop && (mainTop === 0 ? blend.backdropMath : blend.math[mainTop - 1])) {
            const [sd, ss] = from(subTop), [md, ms] = mainTop ? from(mainTop) : [backdrop, 0] as const;
            for (let c = 0; c < 3; c++) out[o + c] = TO8[channel(TO5[md[ms + c]], TO5[sd[ss + c]], blend.subtract, blend.half)];
            out[o + 3] = 255;
        } else if (mainTop) { const [md, ms] = from(mainTop); out[o] = md[ms]; out[o + 1] = md[ms + 1]; out[o + 2] = md[ms + 2]; out[o + 3] = 255; }
    }
    return { ...size, data: out };
}
