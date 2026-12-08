// Dragonfall Kingdom: some mods ship tags that point at things from mods we do not have
// (an unused Create: Bionics item, a Magic From The East raw jade item).
// A tag with a missing required entry fails to load completely (KubeJS reports it as an error,
// and Medieval Buildings' structure biome tags failing means those buildings never spawn).
// Removing just the missing entries lets the rest of each tag load normally.
ServerEvents.tags('item', event => {
  event.remove('create:upright_on_belt', 'createbionics:replete_item')
  event.remove('c:raw_materials/jade', 'iss_magicfromtheeast:raw_jade')
})

// Medieval Buildings' structure biome tags (has_structure/tower, fort, house_1, house_2) list Terralith,
// Biomes We've Gone and Regions Unexplored biomes as required entries. They are overridden in
// kubejs/data/medieval_buildings/tags/worldgen/biome/has_structure/ with every modded biome marked optional.
