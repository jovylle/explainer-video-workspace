# Environment guide: the world around the story

Every video needs a place, not a floating subject. A viewer should feel they are standing in a Philippine barrio or a mountain town. Use the environment kit; it builds the hundreds of small objects for you and passes the geometry gate.

## One command

```
npm run env-kit -- projects/<id> --biome barrio     # lowland village
npm run env-kit -- projects/<id> --biome bundok     # highland, pine forest, road, terraces
```

Options: `--seed 1` (another seed gives another layout), `--stage-radius 5` (empty circle around the origin where your actors work), `--clear "x0,z0,x1,z1;x0,z0,x1,z1"` (more empty rectangles, for example where the camera path or a table goes), `--keep-lighting` (by default the kit sets the biome's sky colour, ambient light and sun, replacing the example's lights).

- It adds objects whose ids start with `env_` and replaces older `env_` objects each time. Your own objects are never touched.
- Put your story objects (the pig, the table, the tools) within 2.5 m of the origin (grass is kept out of that circle; trees, houses and bigger props stay out of the larger `--stage-radius`), **after** running the kit. Do not name your objects `env_...`.
- Camera: usually at +z looking toward -z. Close objects (grass blades, tree bark) must be 2 to 14 m from the camera, houses and trees 8 to 30 m, mountains far behind.
- Then run `npm run spec` and `npm run gate`. They must pass. Take stills and look (step 6 of the loop).
- A kit scene has 900 to 1600 objects. That is normal. Measured: 6 stills with Three.js `--compat` on an Intel Iris Xe laptop took about 2.5 s; the gate takes about 1 s.

## What each biome contains (so you can describe and check it)

### Ground and grass (both)
- A large grass ground (`env_ground`, flagged `terrain`), with 40+ flat patches in 4 greens so the field is not one flat colour.
- Grass tufts: 3 to 5 thin blades each, tilted, two greens, bigger and denser near the camera (about 250 within 14 m), thinner farther away. Small flowers (yellow, pink, white, purple) near the camera.

### Trees
- **Pine (bundok):** a tall bark trunk in two tapering parts, dark vertical bark ridges, six side branches spiralling up the trunk (thin brown cylinders) each ending in a flat needle cluster, and four stacked cone tiers on top in two greens. Close pines (near camera) show bark and branches clearly.
- **Coconut palm (barrio):** a curved trunk of five segments with dark rings, eleven drooping fronds (dark rib plus a broad leaf blade), and three coconuts under the crown.
- **Mango-like tree (barrio):** brown trunk, three branches forking up, a crown of five faceted blobs in three greens.

### Houses
- **Bahay kubo / bahay na bato style (barrio):** raised on six posts, wooden floor and a front deck with five stairs, woven wall panels (alternating light and dark diamonds, like amakan), wooden frame beams, a door, two windows with slats, a green corrugated roof with ribs and a ridge cap, porch posts, and six potted plants with flowers in front.
- **Concrete house (bundok):** grey two-storey box, green-framed windows, tin roof in two slopes.

### Road, rocks, poles (bundok)
- A curving concrete road with dirt shoulders, wooden electric poles with a cross arm, and pale rocks on the bank.

### Far field (both)
- Four layers of mountains (large cones with a lighter facet on the flank). The nearest layer is green; each farther layer fades toward blue, so the distance feels deep.
- Faceted white clouds. In `bundok`, stepped rice terraces (alternating yellow-green tiers).

## Describing the environment (for the story and the report)

When you write the story (`video.json`) and describe the scene to the user, name what is near, in the middle and far, for example: "In front, long grass and a pine trunk with rough dark bark and branches; in the middle, a bahay kubo with a green roof and woven walls, potted plants on the porch; far behind, layers of green mountains fading to blue, with white clouds."

## Reference photos the maintainer wants to match

1. A bahay na bato style house with a green corrugated roof, woven amakan walls with a diamond pattern, a wooden porch with railings and stairs, potted plants in front, tall coconut palms behind, bright green lawn.
2. A mountain road in a pine forest: a curved concrete road, tall pines with rough bark and long thin branches close to the camera, a small concrete house, electric poles, rocky bank, warm backlight.
3. Highland scenery: layered green mountains, rice terraces in the valley, a river, pine branches in the foreground.

Do not copy photos into the repo. The kit is the way to reproduce this look.

## Extending the kit

If a story needs something the kit does not have (a market stall, a river, a fence), build it as ONE `group` object plus parts that all name that group as `parent` (parts of the same group never count as overlapping each other), place it with the same rules: stay out of the stage circle, keep 1 m from other props, and run the gate. Ask the user before changing `tools/env-kit.mjs`.

## Notes from the palay test (for story objects)

- Parts of one group never count against each other in the gate, even when groups are nested. `overlap_ok` on a group does nothing: list the exact child ids on each mesh object.
- `keep_in_frame` covers the whole video and checks the box centre only. Use it only on things that are never cropped (a torso, one leaf per clump).
- Props never grow in the camera lane (x within 2.5 m of the axis, z 1 to 15), and a wedge of grass sits in front of the usual camera. Keep your camera near the axis.
- `npm run score` counts only story objects, not `env_` ones. Aim for 8 to 80.
- Narration tags like `[chuckling]` are removed before the `say` test voice reads the text, so timing matches.
- If `npm run spec` complains after you retimed shots, re-run `npm run voice` and `npm run subtitles` first: it reads the old `build/` files.
