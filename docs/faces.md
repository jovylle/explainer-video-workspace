# Faces and emotions

`npm run faces` gives a character's head a readable faceted face and animates its feeling, blinking and talking. It writes only ordinary `scene.json` objects and tracks (`pos`, `rot`, `scale`, `color`), so both engines show it the same way and no engine change is needed.

![Face sheet: ten emotions, one character through four emotions, and three characters](faces-sheet.png)

Left: the ten emotions. Middle: Maria through neutral, laughing, sad and surprised. Right: Lola (elder, proud), Totoy (child, cap, happy) and Mang Ben (man, salakot, thinking). Rendered with Godot from `examples/faces/` (`node examples/faces/build.mjs` makes it again).

## One command per character

```
npm run faces -- projects/<id> --parent <head-id> --name lola --style elder --skin "#a86c40" --hair "#b9b3ab" --emotion proud
npm run faces -- projects/<id> --parent ben_head --name ben --style man --skin "#7a4a2c" --hat salakot --timeline "0:neutral,4.2:laughing,9:sad" --talk ben-says
```

| Option | Meaning |
|---|---|
| `--parent` | Id of the head object. It must be a `sphere` (or `box`) whose `size` is the real head size; parts are sized from it. Head width 0.5 to 1 m works well; height about 1.1 times the width. |
| `--name` | Short lowercase name. Every part id is `face_<name>_...`. |
| `--style` | `man` (thick brows, short hair), `woman` (bob hair with side locks, red lips), `child` (bigger eyes, small nose, a tuft), `elder` (grey hair with a bun, grey brows, smile lines). Default `man`. |
| `--skin`, `--hair` | `#RRGGBB`. Use the head's own colour for `--skin`. Filipino skin, light to dark brown: `#d09a6a`, `#c68a5a`, `#b07848`, `#a86c40`, `#8a5634`, `#7a4a2c`, `#6e4228`. Hair `#1a1410` (black), `#2a1c14` (dark brown), elder grey `#b9b3ab`. |
| `--hat` | `none` (default), `salakot`, `straw`, `cap`. |
| `--emotion` | One emotion for the whole video. |
| `--timeline` | `"t:emotion,t:emotion"`, for example `"0:neutral,4.2:laughing"`. Each change blends over 0.2 s. |
| `--talk` | `all`, `none` (default) or shot ids `a,b`. The mouth opens and closes during the narration of those shots (from the shot start + 0.15 s to the shot end - 0.45 s). |
| `--seed` | Another seed gives other blink and talk timing. Blinks come every 3 to 5 s. `--no-blink` turns them off. |
| `--touch` | Your own objects the hair or hat may touch (a torso, a collar): added as `overlap_ok`. |
| `--look` | `classic` (default), `anime-soft`, `anime-sparkle`, `anime-sharp`, `chibi`, `anime-calm`. See "Anime looks" below. |
| `--hair-style` | Anime looks only: `long`, `bob`, `short`, `spiky`, `ponytail`, `twintails`, `bun`. Default by `--style`: woman `long`, man `short` (`spiky` with `anime-sharp`), child `bob`, elder `bun`. See "Anime hair" below. |
| `--remove` | Deletes the face `<name>` and its tracks. |

Without `--emotion` or `--timeline`, the kit reads `projects/<id>/faces.json` if it exists:

```json
{ "lola": [ { "t": 0, "emotion": "neutral" }, { "t": 4.2, "emotion": "laughing" } ] }
```

Run the kit again whenever you change the timeline, the shots or the head size: it replaces the face (it never adds a second one). Then `npm run spec` and `npm run gate`.

## Anime looks (`--look`)

`--look` changes how the face is drawn; `--style`, emotions, blinking, talking and the timeline work the same in every look. `classic` (default) is the face above, unchanged.

![Anime looks: one character in every look, each anime look in four emotions, and close-ups](faces-anime-sheet.png)

From left: classic and the five looks, neutral; each anime look happy, angry, surprised, sad; each look front (neutral) and turned 30 degrees (happy); close-ups turned 20 degrees. Rendered with Godot from `examples/faces-anime/` and `examples/faces-hair/` (`node examples/faces-anime/build.mjs`, `node examples/faces-hair/build.mjs`).

```
npm run faces -- projects/<id> --parent maria_head --name maria --style woman --look anime-soft --emotion happy
```

| Look | Use it for |
|---|---|
| `classic` | The original friendly faceted face (round white eyes, thick brows, lip line). |
| `anime-soft` | Default anime choice: big tall eyes, two highlights, a dark lash line with a small flick, thin brows, dot nose, rosy cheeks, a fringe parted off-centre and swept to both sides. |
| `anime-sparkle` | Shoujo heroine, dreamy or romantic scenes: very large purple irises with a lighter lower tint, four highlights, long winged lashes, blush stripes, a centre-parted fringe. |
| `anime-sharp` | Shonen hero, rivals, action: narrow eyes, thick slanted brows (looks determined even in neutral), a jagged fringe of thin wedges, a chin point, a line nose. |
| `chibi` | Comedy, children, mascots: huge round eyes low on the face, tiny mouth, no nose, strong blush, four wide fringe wedges. Pair it with a head about 1.3 times the shoulder width. |
| `anime-calm` | Slice of life, gentle narrators, elders: medium solid dark eyes with one highlight, gentle brows, a slight resting smile, a straight, even fringe. |

Anime eyes are stacked flat discs (sclera, iris, tint, pupil, highlights; children of the iris, so they move with it), with extra parts `lash_*`, `lashin_*`, `wing_*`, `hi2_*`, `irislo_*`, `chin`. Faces have 50 to 75 parts with hair. Anime eyes rest fully open; the lash rides the lid edge, so blinks close into a dark line. Anime looks replace the `--style` hair with the anime hair below.

Weak spots: mouths are small, so in wide shots emotions read through the brows and eyes; the neutral mouth is three short boxes and can look like a tiny bow. `anime-sharp` always looks a little angry.

## Anime hair (`--hair-style`)

Every anime look builds faceted, layered hair: a faceted cap and a crown mass that give volume above and behind the head, a light shine band on the crown (a colour derived from `--hair`), a fringe of 4 to 6 angular wedges with a parting (the shape depends on the look), two side locks per side that frame the face, a back layer with a jagged hem, and thin pointed strays at the sides. `--hair-style` picks the length and the extras. Hair has 20 to 32 parts.

![Every hair style on anime-soft, front and turned, and three styles under hats](faces-hair-sheet.png)

| Style | What it is |
|---|---|
| `long` | Hair to below the shoulders: a back mass, side locks past the chin, long strays. Default for `--style woman`. |
| `bob` | Chin length: a rounder back mass, side locks that curve in at the chin. Default for `child`. |
| `short` | Short back and nape, sideburn-length locks, no strays. Default for `man`. |
| `spiky` | `short` plus five spikes on the crown. Default for `man` with `anime-sharp`. |
| `ponytail` | Short back, long side locks, a tie and a tail swinging back from the crown. |
| `twintails` | Two ties high on the sides, with long tails hanging out and down. |
| `bun` | A bun with a band on top of the head (at the nape under a hat). Default for `elder`. |

```
npm run faces -- projects/<id> --parent maria_head --name maria --style woman --look anime-soft --hair-style ponytail
```

- With `--hat`, the crown mass, shine band and spikes are left out, and the cap shrinks to fit under the hat. A bun moves to the nape. Under `cap`, the fringe is short and sits under the visor.
- The fringe stops just above the brows' neutral top. Raised brows (`surprised`, `happy`) can tuck under its tips; that still reads.
- Long hair hangs to about 1.4 head heights below the top of the head. Leave at least 1.85 head heights between stacked heads, and pass `--touch <torso>` when the hair rests on a torso.
- `--hair-style` with `--look classic` is an error: classic keeps its own hair.

Weak spots: in close-ups the back hem shows as dark points above the shoulders; the fringe wedges are all about the same length; twintails and the ponytail are mostly hidden in a straight front view (the ponytail sits at the nape, so the woman reads as long side locks); the shine band reads as a hairband rather than a soft gloss.

## Orientation

- The face looks along the head's **local +Z**. The default camera sits at +Z looking toward -Z, so an unrotated head faces the camera.
- To turn a character, rotate the head (or the group it belongs to) with `rot` `[0, yaw, 0]`: yaw 90 faces +X (screen right), -90 faces -X, 180 faces away. Never rotate the face parts themselves.
- Move or animate the head (nod, turn, bob) with tracks on the head or its parent; the face follows.
- Do not give the head a `scale` track that squashes one axis much: the face squashes with it.

## Parts (26 to 32 per face)

| Part | Ids (`face_<name>_...`) | Notes |
|---|---|---|
| Eyes | `eye_l`, `eye_r` (white), with children `iris_*`, `pupil_*`, `hi_*` (highlight) | Big, slightly tall ovals. Pupils move inside the eye. |
| Eyelids | `lid_*` (upper), `low_*` (lower), children of the eye | Close by scaling down from the top / up from the bottom. |
| Brows | `brow_l`, `brow_r` | Move up and down and tilt. |
| Nose | `nose` | Small faceted wedge. |
| Mouth | `lip_c`, `lip_l`, `lip_r` (lip line), `mouth` (dark opening), `teeth`, `tongue` | The lip corners bend for smile or frown; the opening grows downward. |
| Cheeks | `cheek_l`, `cheek_r` | Blush colour and size change with emotion. |
| Ears | `ear_l`, `ear_r` | |
| Hair, hat | `hair`, `hair_back`, `hair_side_*`, `tuft`, `bun`, `hat`, `hat_*` | Depends on `--style` and `--hat`. |
| Elder only | `wrinkle_l`, `wrinkle_r` | Smile lines under the eyes. |

`_l` is the character's right side (screen left when facing the camera). All parts have `cast_shadow: false`, so they leave no dark spots on the face.

## Emotions

| Emotion | Brows | Eyes | Mouth | Cheeks | Use for |
|---|---|---|---|---|---|
| `neutral` | level | open, lids a little down | small soft line | faint | default, listening |
| `happy` | up a little | lower lids raised (smiling eyes) | wide smile, teeth show | pink | good news, greeting |
| `laughing` | up | almost closed by both lids | wide open D shape, teeth, tongue | pink | a joke, `[laughing]` in narration |
| `surprised` | high | wide, bigger | round O | none | a reveal, "Ay!" |
| `sad` | inner ends up | lids half down, looking down | frown | none | loss, bad news |
| `angry` | low, inner ends down | narrowed | gritted, corners down | a little | conflict |
| `thinking` | one up, one down | looking up to the side | small, pushed to one side | none | a question, "Paano kaya?" |
| `embarrassed` | inner ends up | looking down to the side | small smile | strong red blush | shy, caught |
| `sleepy` | low | mostly closed | small round | none | night, tired |
| `proud` | up | half closed, confident | closed smile | a little | success, "Ako ang gumawa!" |

Blinks are added on top of any emotion. Talking opens the mouth on top of the emotion (a laughing mouth stays open).

## How a cheap model should use it

1. Build the body first: a head `sphere` (`segments` 10, `size` about `[0.8, 0.9, 0.8]`, `color` = skin) on top of a torso, then run the kit once per character.
2. Pick one emotion per story beat from the table. Write them in `faces.json` (one entry per character) with times that match `video.json` shots, for example the start of a shot + 0.3 s. Keep at most one change every 2 s.
3. Use `--talk <shot-ids>` only for the character who speaks in those shots; the others listen (no talk).
4. Run `npm run spec` and `npm run gate`. Then take stills at moments after each emotion change (change time + 0.4 s) and look at the faces.
5. Frame faces big enough: in a close-up the head should be 250 to 450 px tall (camera 5 to 7 m from a 0.9 m head at fov 45; at 3 m the head is about 680 px and the crop gets tight). In a wide shot under 80 px, the emotion does not read.

## Keeping the gate clean

- Parts are children of the head, so they never count against the head or against each other.
- Hair and hats can reach below or around the head. If they touch your torso, pass `--touch <torso-id>` (that is real contact, not a cheat).
- Keep 0.3 m between two characters' heads (more with a salakot or straw hat: the brim is 1.9 times the head width).
- Do not name your own objects `face_...`.

## Weak spots (honest)

- `thinking` and `proud` are the weakest: thinking relies on the pupils and one raised brow, proud can read as smug. Help them with a head tilt or a hand.
- `embarrassed` reads mostly through the blush; on dark skin the blush is less visible.
- The cap's visor is short and reads more like a headband from the front.
- Talking is a simple open-close flap, not lip sync.
