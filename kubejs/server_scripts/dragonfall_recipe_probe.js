// Dragonfall Kingdom: recipe crash probe (CI tool, op-only command, does nothing unless run).
// `/dragonfall_recipe_probe` calls matches() of every furnace / smoker / blast furnace / campfire /
// stonecutter / smithing / crafting recipe with unusual item stacks, the way Hands-On Vanilla's
// hotbar preview and recipe books do every frame. A recipe whose matches() throws crashes the client
// (Survive's purified water bottle recipe did). Results go to the server log as
// "[Dragonfall] crash probe ..." lines; the smoke test runs the command and prints them.
const DF_RP_RecipeType = Java.loadClass('net.minecraft.world.item.crafting.RecipeType')
const DF_RP_SingleInput = Java.loadClass('net.minecraft.world.item.crafting.SingleRecipeInput')
const DF_RP_SmithingInput = Java.loadClass('net.minecraft.world.item.crafting.SmithingRecipeInput')
const DF_RP_CraftingInput = Java.loadClass('net.minecraft.world.item.crafting.CraftingInput')
const DF_RP_ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const DF_RP_Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const DF_RP_ArrayList = Java.loadClass('java.util.ArrayList')
const DF_RP_MATCHES = 'matches(net.minecraft.world.item.crafting.RecipeInput,net.minecraft.world.level.Level)'
const DF_RP_ODD_ITEMS = [
  'minecraft:potion[potion_contents={custom_color:16711680}]',
  'minecraft:potion[potion_contents={custom_effects:[{id:"minecraft:speed",duration:200}]}]',
  'minecraft:splash_potion[potion_contents={custom_color:255}]',
  'minecraft:lingering_potion[potion_contents={custom_color:255}]',
  'minecraft:tipped_arrow[potion_contents={custom_color:255}]',
  'minecraft:potion',
  'minecraft:filled_map',
  'minecraft:written_book',
  'minecraft:writable_book',
  'minecraft:enchanted_book',
  'minecraft:player_head',
  'minecraft:firework_rocket',
  'minecraft:shield',
  'minecraft:suspicious_stew',
  'minecraft:bundle',
  'minecraft:diamond_sword[damage=1500]'
]

function dfRpOddStacks() {
  const out = []
  DF_RP_ODD_ITEMS.forEach(s => {
    try { out.push(Item.of(s)) } catch (e) { console.warn(`[Dragonfall] crash probe: could not build test item ${s}: ${e}`) }
  })
  return out
}

// built from item ids (not Item objects): letting Rhino reflect over modded Item classes logs
// harmless NoClassDefFoundErrors for their client-only methods, which the smoke test would flag
function dfRpAllDefaultStacks() {
  const out = []
  const it = DF_RP_Registries.ITEM.keySet().iterator()
  while (it.hasNext()) {
    var id = String(it.next())
    try { out.push(Item.of(id)) } catch (e) { /* items that cannot be stacked alone */ }
  }
  return out
}

function dfRpInputs(kind, stack) {
  if (kind === 'single') return [new DF_RP_SingleInput(stack)]
  if (kind === 'smithing') {
    var E = DF_RP_ItemStack.EMPTY
    return [new DF_RP_SmithingInput(stack, E, E), new DF_RP_SmithingInput(E, stack, E), new DF_RP_SmithingInput(E, E, stack)]
  }
  var list = new DF_RP_ArrayList()
  list.add(stack)
  for (let i = 1; i < 9; i++) list.add(DF_RP_ItemStack.EMPTY)
  return [DF_RP_CraftingInput.of(3, 3, list)]
}

function dfRunRecipeProbe(server) {
  const level = server.overworld()
  const rm = server.getRecipeManager()
  const types = [
    ['smelting', DF_RP_RecipeType.SMELTING, 'single'], ['blasting', DF_RP_RecipeType.BLASTING, 'single'],
    ['smoking', DF_RP_RecipeType.SMOKING, 'single'], ['campfire', DF_RP_RecipeType.CAMPFIRE_COOKING, 'single'],
    ['stonecutting', DF_RP_RecipeType.STONECUTTING, 'single'], ['smithing', DF_RP_RecipeType.SMITHING, 'smithing'],
    ['crafting', DF_RP_RecipeType.CRAFTING, 'crafting']
  ]
  const odd = dfRpOddStacks()
  const all = dfRpAllDefaultStacks()
  const started = Date.now()
  const bad = {} // recipe class -> {count, example}
  const fullyTested = {}
  let recipes = 0, calls = 0, customRecipes = 0, timedOut = false
  types.forEach(([name, type, kind]) => {
    const holders = rm.getAllRecipesFor(type)
    for (let h = 0; h < holders.size(); h++) {
      var holder = holders.get(h)
      var recipe = holder.value()
      var cls = String(recipe).split('@')[0] // getClass() is not available in KubeJS scripts
      recipes++
      // every recipe gets the odd stacks; the first recipe of each modded class also gets every item in the game
      var custom = !cls.startsWith('net.minecraft.') && !fullyTested[cls]
      if (custom) { fullyTested[cls] = true; customRecipes++ }
      var stacks = custom ? odd.concat(all) : odd
      for (let s = 0; s < stacks.length; s++) {
        if (Date.now() - started > 240000) { timedOut = true; break }
        var inputs = dfRpInputs(kind, stacks[s])
        for (let k = 0; k < inputs.length; k++) {
          calls++
          try {
            recipe[DF_RP_MATCHES](inputs[k], level)
          } catch (e) {
            var key = `${name} ${cls}`
            if (!bad[key]) bad[key] = { count: 0, example: `${holder.id()} with ${stacks[s]} ${stacks[s].getComponentsPatch()}: ${e}` }
            bad[key].count++
          }
        }
      }
    }
  })
  const keys = Object.keys(bad)
  keys.forEach(k => console.warn(`[Dragonfall] crash probe CRASH ${k}: ${bad[k].count} failing calls, e.g. ${bad[k].example}`))
  console.info(`[Dragonfall] crash probe done: ${recipes} recipes (${customRecipes} modded recipe classes tested with every item), ${calls} calls, ${keys.length} crashing recipe classes${timedOut ? ', TIMED OUT (partial)' : ''}, ${Math.round((Date.now() - started) / 1000)}s`)
}

ServerEvents.commandRegistry(event => {
  const { commands: Commands } = event
  event.register(Commands.literal('dragonfall_recipe_probe')
    .requires(src => src.hasPermission(2))
    .executes(ctx => {
      try {
        dfRunRecipeProbe(ctx.source.server)
      } catch (e) {
        console.error(`[Dragonfall] crash probe failed to run: ${e}`)
      }
      return 1
    }))
})
