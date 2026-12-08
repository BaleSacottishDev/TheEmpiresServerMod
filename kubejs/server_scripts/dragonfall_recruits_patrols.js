// Villager Recruits patrols without the caravan crash.
// Recruits 1.15.2 (1.21.1) crashes the whole server when it spawns a caravan: fillMuleInventory() writes to
// slot 16 of a mule whose inventory has 16 slots (0-15), so the server tick throws
// ArrayIndexOutOfBoundsException and the world closes. Every caravan does it (1 of the 13 patrol kinds), so a world
// crashed sooner or later once a recruit patrol picked "caravan" (the client smoke test hit it after ~20 minutes).
// The mod has no option to turn off only caravans, so:
//  1. Recruits' own patrol spawner is switched off (ShouldRecruitPatrolsSpawn = false, written on every server start)
//  2. this script runs the same spawner instead (same interval, chance, placement and patrol kinds), minus the caravan
// Set DF_RECRUIT_PATROLS.ENABLED = false to have no recruit patrols at all. Remove this file once Recruits fixes
// the bug, then set ShouldRecruitPatrolsSpawn back to true in serverconfig/recruits-server.toml of the world.
const DF_RECRUIT_PATROLS = {
  ENABLED: true,
  // the client smoke test (.github/workflows/client-test.yml) sets TEST = true from an extra script so that a patrol
  // is tried every 20 seconds near the test player, and each attempt says why it did or did not spawn
  TEST: false,
}

const DF_RP_CONFIG = Java.loadClass('com.talhanation.recruits.config.RecruitsServerConfig')
const DF_RP_SPAWN = Java.loadClass('com.talhanation.recruits.world.RecruitsPatrolSpawn')
const DF_RP_GAMERULES = Java.loadClass('net.minecraft.world.level.GameRules')
const DF_RP_ARRAYLIST = Java.loadClass('java.util.ArrayList')

// the patrol kinds of RecruitsPatrolSpawn.attemptSpawnPatrol() with the same weights, caravan left out
const DF_RP_KINDS = [
  'spawnSmallPatrol', 'spawnLargePatrol', 'spawnLargePatrol', 'spawnHugePatrol', 'spawnHugePatrol',
  'spawnTinyPatrol', 'spawnTinyPatrol', 'spawnRoadPatrol', 'spawnRoadPatrol', 'spawnSmallPatrol',
  'spawnMediumPatrol', 'spawnMediumPatrol',
]

let dfRpTimer = -1
let dfRpFailed = false
let dfRpTestLogs = 0

function dfRpNote(msg) {
  if (DF_RECRUIT_PATROLS.TEST && dfRpTestLogs++ < 60) console.info(`[Dragonfall] recruits patrol attempt: ${msg}`)
}

function dfRpInterval() {
  return DF_RECRUIT_PATROLS.TEST ? 400 : 1200 * DF_RP_CONFIG.RecruitPatrolSpawnInterval.get()
}

function dfRpChance() {
  return DF_RECRUIT_PATROLS.TEST ? 100 : DF_RP_CONFIG.RecruitPatrolsSpawnChance.get()
}

// set() writes the config file, but NeoForge keeps returning the cached old value until clearCache() is called
function dfRpDisableModSpawner() {
  const v = DF_RP_CONFIG.ShouldRecruitPatrolsSpawn
  if (v.get() === true || String(v.get()) === 'true') {
    v.set(false)
    v.clearCache()
  }
  return v.get()
}

// same as RecruitsPatrolSpawn.attemptSpawnPatrol(), without the caravan
function dfRpAttempt(level) {
  const player = level.getRandomPlayer()
  if (player == null) return DF_RECRUIT_PATROLS.TEST ? dfRpNote('no player in the picked level') : null
  // level.dimension is a KubeJS property here (calling dimension() fails); String() gives ResourceKey[... / minecraft:overworld]
  const where = String(level.dimension)
  const random = DF_RP_SPAWN.random
  const playerPos = player.getOnPos()
  const spawnPos = DF_RP_SPAWN.func_221244_a(playerPos, 90, random, level)
  if (spawnPos == null) return dfRpNote(`${where}: no ground spot near the player`)
  if (!DF_RP_SPAWN.func_226559_a_(spawnPos, level)) return dfRpNote(`${where}: spot ${spawnPos.toShortString()} not empty`)
  if (spawnPos.distSqr(playerPos) <= 200) return dfRpNote(`${where}: spot too close to the player`)
  const upPos = spawnPos.above(2)
  const kind = DF_RP_KINDS[random.nextInt(DF_RP_KINDS.length)]
  DF_RP_SPAWN[kind](upPos, level)
  console.info(`[Dragonfall] recruits patrol: ${kind} at ${upPos.getX()} ${upPos.getY()} ${upPos.getZ()} in ${where}`)
}

// Recruits keeps one static timer that every level counts down twice per tick (pre + post), and the level that
// takes it to zero gets the spawn attempt (nothing happens in a level with no players). Same pace here, but the
// level is picked at random: counting down level by level always lands on the same level when the interval divides
// evenly, which could be one nobody is in. In TEST mode the level of a random online player is used.
function dfRpPickLevel(server, levels) {
  if (DF_RECRUIT_PATROLS.TEST) {
    const players = server.getPlayerList().getPlayers()
    if (players.size() > 0) return players.get(DF_RP_SPAWN.random.nextInt(players.size())).level
  }
  return levels.get(DF_RP_SPAWN.random.nextInt(levels.size()))
}

function dfRpTick(server) {
  if (dfRpTimer < 0) dfRpTimer = dfRpInterval()
  const levels = new DF_RP_ARRAYLIST()
  server.getAllLevels().forEach(l => levels.add(l))
  if (levels.size() === 0) return
  dfRpTimer -= DF_RECRUIT_PATROLS.TEST ? 1 : 2 * levels.size() // TEST: one attempt every 400 ticks (20 s)
  if (dfRpTimer > 0) return
  dfRpTimer = dfRpInterval()
  const level = dfRpPickLevel(server, levels)
  if (!level.getGameRules().getBoolean(DF_RP_GAMERULES.RULE_DO_PATROL_SPAWNING)) return dfRpNote('doPatrolSpawning is off')
  if (DF_RP_SPAWN.random.nextInt(100) <= dfRpChance()) dfRpAttempt(level)
}

ServerEvents.loaded(event => {
  const modSpawner = dfRpDisableModSpawner()
  const missing = ['func_221244_a', 'func_226559_a_'].concat(DF_RP_KINDS).filter(m => typeof DF_RP_SPAWN[m] !== 'function')
  if (missing.length > 0) {
    dfRpFailed = true
    console.error(`[Dragonfall] recruits patrols FAILED: RecruitsPatrolSpawn has no ${missing.join(', ')} (Recruits updated?)`)
  }
  console.info(`[Dragonfall] recruits patrols: mod spawner ${modSpawner}, caravan-free spawner ${DF_RECRUIT_PATROLS.ENABLED && !dfRpFailed ? 'on' : 'off'}, every ${DF_RP_CONFIG.RecruitPatrolSpawnInterval.get()} min, chance ${dfRpChance()}${DF_RECRUIT_PATROLS.TEST ? ' (TEST mode)' : ''}`)
})

ServerEvents.tick(event => {
  if (!DF_RECRUIT_PATROLS.ENABLED || dfRpFailed) return
  try {
    dfRpTick(event.server)
  } catch (e) {
    dfRpFailed = true // log once instead of every tick
    console.error(`[Dragonfall] recruits patrols failed: ${e}`)
  }
})
