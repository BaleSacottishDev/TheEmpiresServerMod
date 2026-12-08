// Checks that Survive picked up the warming/cooling food data from kubejs/data (tools/gen_food_temperature.py).
// A miss is logged as "[Dragonfall] missing ..." which fails the CI smoke test.
// (No const/let inside try blocks here: Rhino reports those as "redeclaration of var".)
const DF_SURVIVE_DATAMAPS = Java.loadClass('com.stereowalker.survive.world.DataMaps$Server')
const DF_FOOD_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
const DF_FOOD_PROBES = ['farmersdelight:beef_stew', 'farmersdelight:melon_popsicle', 'kaleidoscope_tavern:whiskey']

ServerEvents.loaded(event => {
  const map = DF_SURVIVE_DATAMAPS.consummableItem
  DF_FOOD_PROBES.forEach(id => {
    if (!map.containsKey(DF_FOOD_RL.parse(id))) console.error(`[Dragonfall] missing survive food data: ${id}`)
  })
  console.info(`[Dragonfall] survive food data: ${map.size()} consumables loaded`)
})
