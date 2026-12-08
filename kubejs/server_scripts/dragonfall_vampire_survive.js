// Vampire players (Vampirism) are exempt from Survive's thirst, body temperature and stamina/energy
// (heat, cold, rain/snow wetness all act through body temperature in Survive).
// Stamina: Survive only regenerates energy (the lightning bar) when the vanilla food level is high enough
// or when sleeping at night, and Vampirism vampires have a blood bar instead of food and sleep by day,
// so their energy never came back.
// Vampirism's own sun damage and burning are untouched: this script only resets Survive's data.
// Method names checked against Survive 1.21.1-10.2.0 bytecode:
//   IRealisticEntity#waterData() / #temperatureData(), WaterData#setWaterLevel(int),
//   WaterData#setWaterHydrationLevel(float), TemperatureData#setTemperatureLevel(int); 37 = normal body temp.
//   IRealisticEntity#staminaData(), StaminaData#getLTS() / #getMaxLTS() / #setEnergyLevel(int).
const DF_VampireHelper = Java.loadClass('de.teamlapen.vampirism.util.Helper')
const DF_NORMAL_BODY_TEMP = 37
let dfVampireSurviveFailed = false

ServerEvents.loaded(event => {
  try {
    Java.loadClass('com.stereowalker.survive.needs.WaterData')
    Java.loadClass('com.stereowalker.survive.needs.TemperatureData')
    Java.loadClass('com.stereowalker.survive.needs.StaminaData')
    console.info('[Dragonfall] vampire survive exemption loaded')
  } catch (e) {
    console.error(`[Dragonfall] missing Survive classes for vampire exemption: ${e}`)
  }
})

PlayerEvents.tick(event => {
  if (dfVampireSurviveFailed) return
  const player = event.player
  if (!DF_VampireHelper.isVampire(player)) return
  try {
    player.temperatureData().setTemperatureLevel(DF_NORMAL_BODY_TEMP)
    const water = player.waterData()
    if (water.getWaterLevel() < 20) water.setWaterLevel(20)
    if (water.getHydrationLevel() < 5) water.setWaterHydrationLevel(5)
    const stamina = player.staminaData()
    if (stamina.getLTS() < stamina.getMaxLTS()) stamina.setEnergyLevel(stamina.getMaxLTS())
  } catch (e) {
    dfVampireSurviveFailed = true // log once instead of every tick
    console.error(`[Dragonfall] vampire survive exemption failed: ${e}`)
  }
})
