// Dragonfall: every race except Human has its own heat/cold tolerance in Survive (v0.10.12).
// Survive's body temperature uses two player attributes, survive:generic.heat_resistance and
// survive:generic.cold_resistance: degrees C of tolerance around 37, 2 each by default (= Human here).
// Neo Origins only ships tolerances for the Cold Sweat mod (*_coldsweat_* powers), which this pack doesn't have,
// so the table below is the pack's own. Values are added to the default 2; the result never goes below 0.
// For the 18 races Neo Origins gave Cold Sweat values, those are converted (+0.25 -> +1, +0.5 -> +2,
// +0.75 -> +3, +1.0 -> +5, weakness -0.25 -> -0.5, -0.5 -> -1); the rest follow each race's theme.
// Vampire is left out: Vampirism vampires ignore temperature entirely (dragonfall_vampire_survive.js).
//
// Applied as permanent attribute modifiers (saved with the player, kept on respawn) when the race changes
// (NeoOriginsEvents.originChanged: picker, dice, Orb of Origin, commands) and once at login (players who picked
// before this version, or after a table change). Nothing runs per tick.
// To tune: edit a row, [heat, cold]. A race missing from the table gets the Human default.
const DF_RACE_TEMPERATURE = {
  // converted from Neo Origins' Cold Sweat values
  frostborn: [-1, 5], blazeling: [5, -1], strider: [5, -1], piglin: [3, -0.5], cinderborn: [2, -0.5],
  fire_mage: [2, -0.5], cave_dragon: [2, 0], sea_dragon: [-0.5, 2], merling: [0, 2], kraken: [0, 2],
  abyssal: [0, 2], avian: [0, 1], enderian: [0, 1], enderite: [0, 1], sculkborn: [0, 1], siren: [0, 1],
  warden: [0, 1], windwalker: [0, 1],
  // by theme
  draconic: [3, -0.5],       // dragon fire in the blood
  forest_dragon: [1, 1],     // hardy dragon of the deep woods
  dwarf: [2, 1],             // forge heat, cold mountain halls
  golem: [-1, 2],            // iron: weak to heat, shrugs off cold
  automaton: [2, 2],         // machine body
  stoneguard: [1, 1],        // living stone
  gorgon: [2, -1],           // cold-blooded stone serpent of hot lands
  shulk: [1, 1],             // armored shell
  caveborn: [-1, 1],         // steady cave air, withers in sun
  sporeling: [-1, 0.5],      // damp dark fungus
  sylvan: [-1, 1],           // forest spirit, scorched by fire
  verdant: [-1, 0.5],        // green life, ruined by the Nether
  feline: [1, -0.5],         // desert cat, hates the wet cold
  arachnid: [1, -0.5],       // warm-loving crawler
  hiveling: [1, -1],         // bees freeze in winter
  elytrian: [0, 1],          // high, cold skies
  air_mage: [-0.5, 2],       // rides the cold upper winds
  breeze: [1, 0],            // hot Trial Chamber winds
  phantom: [-1, 2],          // night sky, burned by sun
  umbral: [-1, 1],           // shadow, burned by sun
  darkness_mage: [-1, 1],    // shadow, burned by sun
  revenant: [-1, 2],         // undead: no warmth to lose
  skeleton: [-0.5, 2],       // no flesh to freeze
  wraith: [-0.5, 3],         // spirit of the grave cold
  necromancer: [-0.5, 2],    // bound to death's chill
  voidwalker: [-0.5, 2],     // the cold void of the End
  water_mage: [-1, 1],       // withers in arid wastes
  slime: [-1, 0.5],          // dries out in heat
  tiny: [-0.5, -0.5],        // small bodies lose heat and dry fast
  inchling: [-0.5, -0.5],
  earth_mage: [1, 1],        // rooted in stone
  gravity_mage: [0.5, 0.5],
  monster_tamer: [0.5, 0.5], // hardened wilds handler
  asura: [2, 0],             // demon-blooded fury
  qi_cultivator: [1, 1],     // tempered body
  golden_body: [2, 2],       // body like gold
  iron_monk: [1, 2],         // mountain monastery
  sword_immortal: [1, 1],
}
const DF_TEMP_ORIGIN_LAYER = 'neoorigins' + ':origin'
let DF_TEMP = null

// Rhino: no const/let directly inside try blocks (see AGENTS.md), so each try body is its own function.
function dfTempInit() {
  const RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  const Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
  const Operation = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
  // 'survive' + ':' split so tools/gen_selfcheck.py does not read these as item ids
  let heat = BuiltInRegistries.ATTRIBUTE.getHolder(RL.parse('survive' + ':generic.heat_resistance'))
  let cold = BuiltInRegistries.ATTRIBUTE.getHolder(RL.parse('survive' + ':generic.cold_resistance'))
  if (!heat.isPresent() || !cold.isPresent()) throw new Error('Survive heat/cold resistance attributes not found')
  DF_TEMP = {
    RL: RL, Modifier: Modifier, ADD: Operation.ADD_VALUE, heat: heat.get(), cold: cold.get(),
    heatId: RL.parse('dragonfall:race_heat_tolerance'), coldId: RL.parse('dragonfall:race_cold_tolerance'),
    api: Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI'),
  }
}

function dfTempSet(player, holder, id, amount) {
  let attr = player.getAttribute(holder)
  if (attr == null) return
  attr['removeModifier(net.minecraft.resources.ResourceLocation)'](id)
  if (amount !== 0) attr.addPermanentModifier(new DF_TEMP.Modifier(id, amount, DF_TEMP.ADD))
}

// race: the origin id string, or null for none / Human / not in the table
function dfTempApply(player, race) {
  let path = race == null ? null : race.substring(race.indexOf(':') + 1)
  let row = path != null && Object.prototype.hasOwnProperty.call(DF_RACE_TEMPERATURE, path) ? DF_RACE_TEMPERATURE[path] : [0, 0]
  dfTempSet(player, DF_TEMP.heat, DF_TEMP.heatId, row[0])
  dfTempSet(player, DF_TEMP.cold, DF_TEMP.coldId, row[1])
}

function dfTempCurrentRace(player) {
  let race = DF_TEMP.api.getOrigin(player, DF_TEMP.RL.parse(DF_TEMP_ORIGIN_LAYER))
  return race.isPresent() ? String(race.get()) : null
}

try {
  dfTempInit()
} catch (e) {
  DF_TEMP = null
  console.error(`[Dragonfall] origin temperature FAILED: ${e}`)
}

ServerEvents.loaded(event => {
  if (DF_TEMP) console.info(`[Dragonfall] origin temperature ok: ${Object.keys(DF_RACE_TEMPERATURE).length} races have their own Survive heat/cold tolerance`)
})

if (DF_TEMP) {
  NeoOriginsEvents.originChanged(event => {
    if (String(event.layerId) !== DF_TEMP_ORIGIN_LAYER) return
    try {
      dfTempApply(event.player, event.newOriginId == null ? null : String(event.newOriginId))
    } catch (e) {
      console.error(`[Dragonfall] origin temperature FAILED: ${e}`)
    }
  })
  PlayerEvents.loggedIn(event => {
    try {
      dfTempApply(event.player, dfTempCurrentRace(event.player))
    } catch (e) {
      console.error(`[Dragonfall] origin temperature FAILED: ${e}`)
    }
  })
}
