// Dragonfall: two races join a Vampirism faction (v0.10.11 Vampire, v0.10.14 Vampire Hunter).
//  - "Vampire" (neoorigins:vampire, its definition replaced by kubejs/data/neoorigins/origins/origins/vampire.json:
//    no base Neo Origins powers, so the two vampire systems never stack) -> Vampirism vampire, level 1.
//  - "Vampire Hunter" (dragonfall:vampire_hunter, kubejs/data/dragonfall/origins/...: a human with no Neo Origins
//    powers) -> Vampirism hunter, level 1.
// This script reacts to Neo Origins' own originChanged event (fired for the normal picker, the character dice,
// the Orb of Origin and admin commands); nothing polls players.
//  - Race set to one of them: join that faction at level 1. A player already in that faction keeps their level.
//    A player in the other faction is refused: the race is cleared and they get an Orb of Origin back.
//  - Race changed to another race: back to human, but only if the race put them in the faction (persistent-data
//    tag). The Orb of Origin first clears the race (no new race yet), so the tag is what remembers it.
//  - A player cured / who left the faction through Vampirism keeps the race label: that is the "born as" choice.
// APIs: com.cyberday1.neoorigins.api.NeoOriginsAPI#clearOrigin(ServerPlayer, layer),
//       de.teamlapen.vampirism.api.VampirismAPI#factionPlayerHandler(Player) -> IFactionPlayerHandler,
//       de.teamlapen.vampirism.api.VReference.VAMPIRE_FACTION / HUNTER_FACTION.
// Race ids are split so tools/gen_selfcheck.py does not read them as item ids.
const DF_FACTION_RACES = {}
DF_FACTION_RACES['neoorigins' + ':vampire'] = { faction: 'vampire', name: 'vampire', other: 'vampire hunter',
  welcome: 'You were born to the night: you are now a vampire (Vampirism level 1). Drink blood, avoid the sun and sleep in a coffin.' }
DF_FACTION_RACES['dragonfall' + ':vampire_hunter'] = { faction: 'hunter', name: 'vampire hunter', other: 'vampire',
  welcome: 'You swore the hunter\'s oath: you are now a vampire hunter (Vampirism level 1). Level up at a Hunter Table.' }
const DF_ORIGIN_LAYER = 'neoorigins' + ':origin'
const DF_RACE_FACTION_TAG = 'dragonfall_race_faction' // 'vampire' | 'hunter': the faction a race gave this player
const DF_OLD_VAMPIRE_TAG = 'dragonfall_vampire_race'   // v0.10.11-v0.10.12 boolean, read once and migrated
let DF_NeoOriginsAPI = null
let DF_VampirismAPI = null
let DF_VReference = null

try {
  DF_NeoOriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
  DF_VampirismAPI = Java.loadClass('de.teamlapen.vampirism.api.VampirismAPI')
  DF_VReference = Java.loadClass('de.teamlapen.vampirism.api.VReference')
} catch (e) {
  DF_VampirismAPI = null
  console.error(`[Dragonfall] vampire origin bridge FAILED: API not found: ${e}`)
}

function dfVampireText(player, msg) {
  player.tell(Text.gold('[Dragonfall] ').append(Text.white(msg)))
}

function dfFaction(key) {
  return key === 'vampire' ? DF_VReference.VAMPIRE_FACTION : DF_VReference.HUNTER_FACTION
}

function dfRaceFactionTag(player) {
  let data = player.persistentData
  if (data.getBoolean(DF_OLD_VAMPIRE_TAG)) {
    data.remove(DF_OLD_VAMPIRE_TAG)
    data.putString(DF_RACE_FACTION_TAG, 'vampire')
  }
  let tag = data.getString(DF_RACE_FACTION_TAG)
  return tag === '' ? null : tag
}

// Rhino reports const/let declared directly inside a try block as "redeclaration of var" on the second call,
// so each try body lives in its own function (same fix as dragonfall_coins.js).
function dfJoinRaceFaction(player, race) {
  let handler = DF_VampirismAPI.factionPlayerHandler(player)
  let faction = dfFaction(race.faction)
  if (handler.isInFaction(faction)) {
    player.persistentData.putString(DF_RACE_FACTION_TAG, race.faction)
    return
  }
  if (handler.getCurrentFaction() != null) {
    // In the other faction (Orb of Origin later in the game). Don't throw away their levels: give the pick back.
    player.server.scheduleInTicks(1, () => dfRefuseRace(player, race))
    return
  }
  if (!handler.setFactionAndLevel(faction, 1)) throw new Error(`setFactionAndLevel(${race.faction}, 1) returned false`)
  player.persistentData.putString(DF_RACE_FACTION_TAG, race.faction)
  dfVampireText(player, race.welcome + ' See the side chapter "Bloodline of the Night".')
  console.info(`[Dragonfall] vampire origin: ${player.username} became a Vampirism ${race.name}`)
}

function dfRefuseRace(player, race) {
  try {
    DF_NeoOriginsAPI.clearOrigin(player, DF_ORIGIN_LAYER)
    player.give('neoorigins:orb_of_origin')
    dfVampireText(player, `A ${race.other} cannot be born a ${race.name}. Leave your faction first, or pick another race with the Orb of Origin you just got back.`)
    console.info(`[Dragonfall] vampire origin: refused the ${race.name} race for ${player.username} (already a ${race.other})`)
  } catch (e) {
    console.error(`[Dragonfall] vampire origin bridge FAILED: ${e}`)
  }
}

function dfLeaveRaceFaction(player, tag) {
  player.persistentData.remove(DF_RACE_FACTION_TAG)
  let handler = DF_VampirismAPI.factionPlayerHandler(player)
  if (!handler.isInFaction(dfFaction(tag))) return // already left / cured
  if (!handler.setFactionAndLevel(null, 0)) throw new Error('setFactionAndLevel(null, 0) returned false')
  dfVampireText(player, 'Your new race leaves the old bloodline behind: you are an ordinary human again.')
  console.info(`[Dragonfall] vampire origin: ${player.username} left the ${tag} race and is human again`)
}

function dfOnOriginChanged(event) {
  if (String(event.layerId) !== DF_ORIGIN_LAYER) return
  let player = event.player
  if (event.newOriginId == null) return // the race was only cleared (Orb of Origin, reset); wait for the new pick
  let race = DF_FACTION_RACES[String(event.newOriginId)]
  let tag = dfRaceFactionTag(player)
  if (tag != null && (race == null || race.faction !== tag)) dfLeaveRaceFaction(player, tag)
  if (race != null) dfJoinRaceFaction(player, race)
}

// A world created before v0.10.11 has `vampire = false` in <world>/serverconfig/neoorigins/content.toml (copied from
// defaultconfigs back when the race was hidden), and that per-world file wins over config/. Turn it back on once at
// server start so old worlds show the race without editing files by hand. The value is set before anyone joins, so
// the config NeoForge syncs to clients already has it.
function dfEnableVampireRaceInWorld() {
  let toggle = Java.loadClass('com.cyberday1.neoorigins.config.ContentTogglesConfig').ORIGIN_TOGGLES.get('vampire')
  if (toggle == null || toggle.get()) return
  toggle.set(true)
  toggle.save()
  console.info('[Dragonfall] vampire origin: turned the Vampire race back on in this world (serverconfig content.toml)')
}

ServerEvents.loaded(event => {
  try {
    dfEnableVampireRaceInWorld()
  } catch (e) {
    console.error(`[Dragonfall] vampire origin bridge FAILED: could not turn the Vampire race on in this world: ${e}`)
  }
})

// v0.10.14: the Vampire Hunter race must be loaded, and the race layer must let the dice roll every race
// (kubejs/data/neoorigins/origins/origin_layers/origin.json empties Neo Origins' exclude_random list).
function dfCheckRaceData() {
  let RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
  let origins = Java.loadClass('com.cyberday1.neoorigins.data.OriginDataManager').INSTANCE
  let layer = Java.loadClass('com.cyberday1.neoorigins.data.LayerDataManager').INSTANCE.getLayer(RL.parse(DF_ORIGIN_LAYER))
  let hunter = RL.parse('dragonfall' + ':vampire_hunter')
  if (origins.getOrigin(hunter) == null) throw new Error('the Vampire Hunter race did not load')
  if (layer == null) throw new Error('race layer not found')
  if (!layer.getAvailableOriginIds().contains(hunter)) throw new Error('the Vampire Hunter race is not in the race layer')
  if (!layer.excludeRandom().isEmpty()) throw new Error(`races still excluded from random: ${layer.excludeRandom()}`)
  console.info(`[Dragonfall] vampire origin: race data ok (Vampire Hunter loaded, all ${layer.getAvailableOriginIds().size()} races can be rolled)`)
}

if (DF_VampirismAPI) {
  if (typeof NeoOriginsEvents === 'undefined') {
    console.error('[Dragonfall] vampire origin bridge FAILED: NeoOriginsEvents (Neo Origins KubeJS events) not found')
  } else {
    NeoOriginsEvents.originChanged(event => {
      try {
        dfOnOriginChanged(event)
      } catch (e) {
        console.error(`[Dragonfall] vampire origin bridge FAILED: ${e}`)
      }
    })
    ServerEvents.loaded(event => {
      console.info('[Dragonfall] vampire origin bridge loaded')
      try {
        dfCheckRaceData()
      } catch (e) {
        console.error(`[Dragonfall] vampire origin bridge FAILED: race data check: ${e}`)
      }
    })
  }
}
