// Dragonfall: vampires come only from Vampirism. Neo Origins' Vampire race is hidden in
// config/neoorigins/content.toml; this script moves players who still have it (picked before v0.10.8,
// or a world whose per-world content.toml still shows it) off the race: the origin is cleared and they get
// an Orb of Origin to pick a new race. Checked on login and every 5 seconds.
// API: com.cyberday1.neoorigins.api.NeoOriginsAPI#getOrigins(ServerPlayer) -> Map<layer, origin>,
//      #clearOrigin(ServerPlayer, layer). If the API is missing, this logs once and does nothing.
const DF_NEO_VAMPIRE = 'neoorigins' + ':vampire' // split so tools/gen_selfcheck.py does not read it as an item id
let DF_NeoOriginsAPI = null
let dfVampireOriginFailed = false

try {
  DF_NeoOriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
} catch (e) {
  console.error(`[Dragonfall] vampire origin guard FAILED: Neo Origins API not found: ${e}`)
}

ServerEvents.loaded(event => {
  if (DF_NeoOriginsAPI) console.info('[Dragonfall] vampire origin guard loaded')
})

// Rhino reports const/let declared directly inside a try block as "redeclaration of var" on the second call,
// so the try body lives in its own function (same fix as dragonfall_coins.js). Returns true if a race was cleared.
function dfClearNeoVampire(player) {
  const origins = DF_NeoOriginsAPI.getOrigins(player)
  let cleared = false
  origins.entrySet().forEach(entry => {
    if (String(entry.getValue()) === DF_NEO_VAMPIRE) {
      DF_NeoOriginsAPI.clearOrigin(player, entry.getKey())
      cleared = true
    }
  })
  return cleared
}

function dfMoveOffNeoVampire(player) {
  if (!DF_NeoOriginsAPI || dfVampireOriginFailed) return
  let cleared = false
  try {
    cleared = dfClearNeoVampire(player)
  } catch (e) {
    dfVampireOriginFailed = true // log once instead of every check
    console.error(`[Dragonfall] vampire origin guard FAILED: ${e}`)
    return
  }
  if (!cleared) return
  player.give('neoorigins:orb_of_origin')
  player.tell(Text.gold('[Dragonfall] ').append(Text.white(
    'The Neo Origins Vampire race is gone from this world: vampires now come only from Vampirism. ' +
    'Use the Orb of Origin you just got to pick a new race. To become a vampire, see the side chapter "Bloodline of the Night".')))
  console.info(`[Dragonfall] moved ${player.username} off the Neo Origins Vampire race`)
}

PlayerEvents.loggedIn(event => dfMoveOffNeoVampire(event.player))

PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % 100 === 0) dfMoveOffNeoVampire(player)
})
