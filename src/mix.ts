// How the page shows the two background layers of a scene: the words for the mix, and the call of `compose` of
// @gaialabs/view, which does the mixing as the console does. Nothing here knows a game.
//
//   TM      ($212C)  layers on the main screen (bit 0 = BG1, bit 1 = BG2)
//   TS      ($212D)  layers on the sub screen (same bits)
//   CGWSEL  ($2130)  bit 1: the color that is added is the sub screen, else the fixed color; bits 4-5: where no math is done
//   CGADSUB ($2131)  bit 0/1: math on BG1/BG2, bit 5: on the backdrop, bit 6: half, bit 7: subtract
//
// A scene record has no fixed color and no window: code sets them while the game runs. The page says so where a scene
// would use them.
import type { Display } from '@gaialabs/core';
import { compose, type Picture, type Plane } from '@gaialabs/view';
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
    // Bits 4-5, where no math is done: 0 nowhere, 1 outside the window, 2 inside it, 3 everywhere. The window is closed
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

/**
 * The layers that are shown, mixed as the console would. One layer alone is shown as it is, whatever the game turns on.
 * The picture has the size of layer 1 when it is shown, and layer 2 repeats under it. Where no layer has a pixel the
 * picture stays clear, unless math changes the backdrop.
 * @param words the 256 colors of the scene @returns nothing when no layer is shown
 */
export function mixed(planes: readonly [Plane | undefined, Plane | undefined], shown: Pair, display: Pick<Display, 'registers'>, words: Uint16Array, part?: { left: number; top: number; width: number; height: number }): Picture | undefined {
    const first = shown[0] ? planes[0] : undefined, second = shown[1] ? planes[1] : undefined, size = first ?? second;
    if (!size) return;
    const registers = first && second ? display.registers ?? PLAIN : { tm: 3 };
    return compose([first, second], words, registers, { width: part?.width ?? size.width, height: part?.height ?? size.height, left: part?.left, top: part?.top, clear: true }).picture;
}
