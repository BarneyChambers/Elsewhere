# Human appearance

The [appearance module](../characters/appearance.js) is shared by browser clients, server code and offline tools. It depends only on ECMAScript. No renderer, textures or geometry are loaded. The 3D game imports this code through its existing Elsewhere pin. Characters live outside the geography inputs, so a new character library leaves the world ID and the interpretation of existing coordinates intact.

## Create and edit

```js
import {
  generateAppearance, populationAt, relatedAppearance, varyAppearance,
  encodeAppearance, decodeAppearance, validAppearance, updateAppearanceState
} from './characters/appearance.js';

const resident = populationAt(512, 409, {
  weights: { Civilian: 9, Medic: 1, Builder: 2 },
  climate: 'cold', minAge: 24, maxAge: 75
});
const sibling = relatedAppearance(resident, 934);
const draft = varyAppearance(sibling, 65, { fields: ['hair', 'hairColor'], strength: 1 });
draft.morphs['l-eye-scale-decr-incr'] = 0.15;
draft.style.irisLeft = 0x506b75;
draft.state = updateAppearanceState(draft.state, { dirt: 0.2, infection: 1 });
const code = encodeAppearance(draft);
if (validAppearance(code)) console.log(decodeAppearance(code));
```

Use unsigned 32-bit integers for seeds and local population indices. Keep the local index stable across visits. A named preset can store a code, or a seed and a key from `profileNames` such as `generateAppearance(213, 'Elder')`. Occupation weights are nonnegative integers with a total from 1 to 4294967295. Object key order has no effect. Optional population inputs include a fabric `palette` of 1 to 64 RGB integers, `climate` of mild, cold, hot or arid, a permitted range within 18 to 90 years and `diversity` of 0 to 2 for the amount of body and face variation. Regional configuration is applied at generation and any differences from the standard resident travel in the code.

The seeded body sampler combines correlated frame, tissue, face and age variables. A left and right pair gets a shared base and a smaller independent offset. Each choice uses a numbered stream, so an occupation or garment choice cannot shift the entire face. A relative inherits a proportion of facial dimensions, complexion and eye colour. They keep their own age and clothing and start with clean state. Variations can target specific channel IDs. Neither operation generates private traits.

## Data contract

| Field | Meaning |
| --- | --- |
| `version` and `assets` | Independent integer schema and compatible asset revisions, currently 1 |
| `seed` and `profile` | The deterministic baseline to reconstruct |
| `morphs` | Adult macro values and sparse nondefault detail values. Use `person.morphs[item.id] ?? item.default` for the [control table](../characters/modifiers.js) |
| `style` | Clothing, hair and accessory IDs from `styleOptions`, 24-bit sRGB integers, and normalized controls from `styleDefaults` |
| `state` | Gameplay changes kept separate from inherited identity. Infection uses integer stages −1 to 5, weight change runs from −1 to 1, other intensities from 0 to 1 |

Use `normalizeAppearance` for a validated and quantized development object. Missing details take their neutral defaults, even when the original seed supplied a different value. `updateAppearanceState` accepts absolute values, preserves the remaining fields and returns a fresh object. Use one descriptor for the permanent identity during injury and infection. Local animation and expression values stay outside it.

The supported population consists entirely of adults. An omitted age resolves to 30 and an age below 18 fails validation. Adult-specific controls are marked `adult` in the metadata. Rendering permission and visibility are always local. A shared code cannot switch off modesty or request a remote asset. A client that disables these controls must omit them when applying geometry. The metadata contains scalar ranges and mirror relationships only.

## Wire and saves

An unedited generated person uses a 13-character code. A record starts with `H1` and an unpadded base64url body. The binary header stores one byte each for the compatible assets and profile index followed by four little-endian seed bytes. Edits are sorted by channel number. Each begins with a positive gap from the preceding index, starting at −1. Gaps use one or two little-endian groups of seven bits with a continuation bit. The channel specifies the byte count and scale. The value is a nonnegative little-endian integer measured from the channel minimum. Numeric morphology uses 3,000 increments per unit, age uses hundredths of a year and normalized cosmetic and state amounts use thousandths. Colours are three bytes. Enumerated choices and the infection stage use one byte.

The final two bytes are a running sum and sum of sums modulo 251 to detect copying mistakes. They confer no authority. The decoder checks size, alphabet, padding bits, versions, profile, sorted unique channel indices, lengths, ranges and canonical omission of unchanged values. It performs no general decompression or recursive parsing. `validAppearance` returns false for untrusted invalid data and remembers at most 64 accepted strings. `decodeAppearance` throws on failure and returns independent objects on success. Use a known local fallback when a peer is incompatible. Keep gameplay permissions and server state authoritative.

Preserve existing save fields. A missing new field remains a legacy profile. To upgrade a legacy look, derive a generated adult using the original seed, map the available cosmetics and controls, validate the result and store its code with the legacy profile. Do not reinterpret an old record by feeding it to another version's decoder.

## Extend and verify

The [control table](../characters/modifiers.js) is generated by the game asset compiler from CC0 MPFB2 graphical data. The source commit and license link are recorded in its header. Update the compiler and regenerate from the pinned data. Keep the renderer and its pinned table in the same paired release. New styles require a registered local asset and a channel entry. Preserve the original H1 order, defaults, sampling logic and fixtures. Changes to the meaning of previously released data need a new schema decoder, explicit migration and a new asset version for incompatible geometry. Retain all supported old decoders and test old codes against the expected values.

Run `node tools/check.cjs tests/appearance.test.js tests/world-contract.test.js`. The fixtures exercise shared-code stability, deterministic population, malformed data, every control changed at once, age boundaries, independent clients and infection transitions.
