// Dragonfall Kingdom - recipes that tie Create, Iron's Spells, Ice and Fire and MineColonies together.
// KubeJS 2101 (1.21.1) + KubeJS Create. Reload in-game with /reload after editing.

ServerEvents.recipes(event => {
  const create = event.recipes.create
  const safe = (name, fn) => {
    try { fn() } catch (e) { console.error(`[Dragonfall] recipe "${name}" failed: ${e}`) }
  }

  // ---------- Create x Iron's Spells: magic is produced by machines ----------
  if (Platform.isLoaded('irons_spellbooks')) {
    // Arcane Essence from heated mixing
    safe('arcane_essence', () =>
      create.mixing(Item.of('irons_spellbooks:arcane_essence', 2),
        ['minecraft:lapis_lazuli', 'minecraft:amethyst_shard', 'create:experience_nugget']).heated()
        .id('dragonfall:mixing/arcane_essence'))

    // Common ink from ink sac + essence + water
    safe('common_ink', () =>
      create.mixing('irons_spellbooks:common_ink',
        ['minecraft:ink_sac', 'irons_spellbooks:arcane_essence', Fluid.of('minecraft:water', 250)])
        .id('dragonfall:mixing/common_ink'))

    // Blank upgrade orb pressed out of arcane ingots (alternative to the vanilla-style recipe)
    safe('upgrade_orb', () =>
      create.compacting('irons_spellbooks:upgrade_orb',
        ['irons_spellbooks:arcane_ingot', 'minecraft:amethyst_shard', 'minecraft:amethyst_shard',
         'minecraft:amethyst_shard', 'minecraft:amethyst_shard']).heated()
        .id('dragonfall:compacting/upgrade_orb'))
  }

  // ---------- Create x Ice and Fire: dragon loot feeds the factory ----------
  if (Platform.isLoaded('iceandfire')) {
    // Fire dragon blood keeps the blaze burners lit
    safe('blaze_powder', () =>
      create.mixing(Item.of('minecraft:blaze_powder', 4),
        ['iceandfire:fire_dragon_blood', 'minecraft:gunpowder'])
        .id('dragonfall:mixing/blaze_powder_from_dragon_blood'))

    // Ice dragon blood -> packed ice in bulk (handy for cooling / building)
    safe('packed_ice', () =>
      create.mixing(Item.of('minecraft:packed_ice', 16),
        ['iceandfire:ice_dragon_blood', Fluid.of('minecraft:water', 1000)])
        .id('dragonfall:mixing/packed_ice_from_dragon_blood'))

    // Dragon bones are great fertilizer
    safe('dragonbone_crushing', () =>
      create.crushing([Item.of('minecraft:bone_meal', 12), Item.of('create:experience_nugget', 2)],
        'iceandfire:dragonbone')
        .id('dragonfall:crushing/dragonbone'))

    // Ore processing for Ice and Fire ores
    safe('sapphire_crushing', () =>
      create.crushing([Item.of('iceandfire:sapphire_gem', 2)], 'iceandfire:sapphire_ore')
        .id('dragonfall:crushing/sapphire_ore'))
    safe('silver_crushing', () =>
      create.crushing([Item.of('iceandfire:silver_nugget', 18)], 'iceandfire:raw_silver')
        .id('dragonfall:crushing/raw_silver'))
  }

  // ---------- Iron's Spells x Ice and Fire ----------
  if (Platform.isLoaded('irons_spellbooks') && Platform.isLoaded('iceandfire')) {
    // Dragon blood infused essence -> element runes
    // (no top-level name here: another script already declares a global `runes`, which broke this whole event)
    ;[['fire', 'fire'], ['ice', 'ice'], ['lightning', 'lightning']].forEach(([dragon, rune]) => safe(`${rune}_rune`, () =>
      create.mixing(`irons_spellbooks:${rune}_rune`,
        ['irons_spellbooks:blank_rune', `iceandfire:${dragon}_dragon_blood`, 'irons_spellbooks:arcane_essence'])
        .id(`dragonfall:mixing/${rune}_rune_from_dragon_blood`)))
  }
})
