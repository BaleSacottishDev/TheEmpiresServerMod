// Boss scaling by player count: the more players near a boss, the more health it has and the harder it hits.
// Solo play is unchanged (1 player = x1). Tune the numbers below; docs/BOSS_SCALING.md explains them.
// How it works:
//  - every 2 seconds, for each boss within RANGE blocks of a player, count the (non-spectator) players within RANGE of it
//  - health: a permanent max-health modifier (+HP_PER_PLAYER per extra player). The boss keeps the same % of its health,
//    so players joining or leaving mid-fight neither heal it nor hurt it. If everyone walks away it keeps its last value
//  - damage: every hit whose attacker is the boss (melee, its projectiles, spells that name it as the owner) is multiplied
//    by 1 + DMG_PER_PLAYER per extra player. Damage with no owner (some area effects) is not scaled

// ===================== tuning =====================
const DF_SCALE = {
  RANGE: 64,             // blocks: players this close to a boss count toward its scaling
  MAX_PLAYERS: 4,        // players beyond this add nothing (4 players = the strongest version)
  HP_PER_PLAYER: 0.5,    // +50% max health per extra player  (4 players = x2.5)
  DMG_PER_PLAYER: 0.15,  // +15% damage per extra player      (4 players = x1.45)
  // lighter health scaling for these (huge health pools already, or dragons you also raise as pets)
  LIGHT_HP_PER_PLAYER: 0.3,
  LIGHT: ['minecraft:ender_dragon', 'iceandfire:fire_dragon', 'iceandfire:ice_dragon', 'iceandfire:lightning_dragon'],
  // bosses of the adventure acts; anything in the #c:bosses entity tag is scaled too
  BOSSES: [
    'born_in_chaos_v1:supreme_bonescaller', 'born_in_chaos_v1:lord_pumpkinhead', 'mutantmonsters:mutant_zombie',
    'mowziesmobs:ferrous_wroughtnaut', 'mowziesmobs:umvuthi', 'mowziesmobs:frostmaw',
    'block_factorys_bosses:yeti', 'block_factorys_bosses:sandworm', 'block_factorys_bosses:kraken',
    'block_factorys_bosses:underworld_knight', 'block_factorys_bosses:infernal_dragon',
    'bosses_of_mass_destruction:lich', 'bosses_of_mass_destruction:obsidilith', 'bosses_of_mass_destruction:gauntlet',
    'bosses_of_mass_destruction:void_blossom', 'graveyard:lich', 'friendsandfoes:wildfire',
    'aquamirae:captain_cornelia', 'aquamirae:maze_mother', 'dwarfs_tyranny:skeleton_dwarf_king',
    'undergarden:forgotten_guardian', 'deeperdarker:stalker', 'minecraft:warden', 'minecraft:wither', 'minecraft:ender_dragon',
    'aether:slider', 'aether:valkyrie_queen', 'aether:sun_spirit', 'deep_aether:eots_controller',
    'cataclysm:netherite_monstrosity', 'cataclysm:ignis', 'cataclysm:the_harbinger', 'cataclysm:the_leviathan',
    'cataclysm:ancient_remnant', 'cataclysm:maledictus', 'cataclysm:ender_guardian', 'cataclysm:scylla',
    'iceandfire:fire_dragon', 'iceandfire:ice_dragon', 'iceandfire:lightning_dragon', 'illagerinvasion:invoker',
  ],
}
// ==================================================

const DF_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
const DF_Registries = Java.loadClass('net.minecraft.core.registries.Registries')
const DF_BuiltIn = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const DF_TagKey = Java.loadClass('net.minecraft.tags.TagKey')
const DF_Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
const DF_AttrMod = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
const DF_AttrOp = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
const DF_LivingEntity = Java.loadClass('net.minecraft.world.entity.LivingEntity')

const DF_SCALE_ID = DF_RL.parse('dragonfall:player_scaling')
const DF_BOSS_TAG = DF_TagKey.create(DF_Registries.ENTITY_TYPE, DF_RL.parse('c:bosses'))
const DF_BOSS_SET = {}
DF_SCALE.BOSSES.forEach(id => { DF_BOSS_SET[id] = true })
const DF_LIGHT_SET = {}
DF_SCALE.LIGHT.forEach(id => { DF_LIGHT_SET[id] = true })
let dfScaleTick = 0
let dfScaleFailed = false

// KubeJS replaces Entity.getType() with one that returns the id string ("minecraft:wither");
// fall back to the registry key in case a plain EntityType comes back.
function dfTypeId(entity) {
  const t = entity.getType()
  const s = String(t)
  return s.indexOf(':') > 0 ? s : String(DF_BuiltIn.ENTITY_TYPE.getKey(t))
}

// A key that tells entities apart. KubeJS hides some getters behind properties (getStringUUID() was "not a
// function" in the tick), so try the forms in turn and fall back to the numeric entity id.
function dfEntityKey(e) {
  const tries = [
    () => e.getStringUUID(), () => e.stringUUID, () => e.getUUID(), () => e.uuid, () => e.UUID,
    () => e.getId(), () => e.id,
  ]
  for (let i = 0; i < tries.length; i++) {
    let v = null
    try { v = tries[i]() } catch (err) { v = null }
    if (v != null && String(v) !== 'undefined' && String(v) !== '') return String(v)
  }
  return 'unknown'
}

function dfIsBoss(entity) {
  if (entity.isPlayer()) return false
  return DF_BOSS_SET[dfTypeId(entity)] === true || DF_BuiltIn.ENTITY_TYPE.get(DF_RL.parse(dfTypeId(entity)))['is(net.minecraft.tags.TagKey)'](DF_BOSS_TAG) // explicit overload: Rhino finds is(TagKey) ambiguous
}

function dfApplyScale(boss, players) {
  const n = Math.min(Math.max(players, 1), DF_SCALE.MAX_PLAYERS)
  const data = boss.persistentData
  if (data.contains('df_scale_players') && data.getInt('df_scale_players') === n) return
  data.putInt('df_scale_players', n)
  const hpPer = DF_LIGHT_SET[dfTypeId(boss)] ? DF_SCALE.LIGHT_HP_PER_PLAYER : DF_SCALE.HP_PER_PLAYER
  const attr = boss.getAttribute(DF_Attributes.MAX_HEALTH)
  if (attr == null) return
  const oldMax = boss.getMaxHealth()
  const ratio = oldMax > 0 ? boss.getHealth() / oldMax : 1
  attr['removeModifier(net.minecraft.resources.ResourceLocation)'](DF_SCALE_ID) // explicit overload: Rhino finds the plain call ambiguous
  if (n > 1) attr.addPermanentModifier(new DF_AttrMod(DF_SCALE_ID, hpPer * (n - 1), DF_AttrOp.ADD_MULTIPLIED_TOTAL))
  boss.setHealth(Math.max(1, boss.getMaxHealth() * ratio))
}

// Rhino reports const/let declared directly inside a try block as "redeclaration of var",
// so the try bodies live in their own functions.
function dfBossSelfTest(event) {
  const level = event.server.overworld()
  const boss = DF_BuiltIn.ENTITY_TYPE.get(DF_RL.parse('minecraft:wither')).create(level)
  const base = boss.getMaxHealth()
  boss.setHealth(base / 2)
  dfApplyScale(boss, 3)
  const okUp = Math.abs(boss.getMaxHealth() - base * (1 + 2 * DF_SCALE.HP_PER_PLAYER)) < 0.01 && Math.abs(boss.getHealth() - boss.getMaxHealth() / 2) < 0.01
  dfApplyScale(boss, 1)
  const okSolo = Math.abs(boss.getMaxHealth() - base) < 0.01 && Math.abs(boss.getHealth() - base / 2) < 0.01
  // a plain mob goes through the #c:bosses tag check and the UUID key, like the per-tick scan does
  const mob = DF_BuiltIn.ENTITY_TYPE.get(DF_RL.parse('minecraft:zombie')).create(level)
  const mobBoss = dfIsBoss(mob)
  const mobKey = dfEntityKey(mob)
  const okMob = String(mobBoss) === 'false' && mobKey !== 'unknown' && mobKey !== dfEntityKey(boss)
  mob.discard()
  if (okUp && okSolo && okMob && dfIsBoss(boss)) console.info('[Dragonfall] boss scaling self-test ok')
  else console.error(`[Dragonfall] boss scaling self-test FAILED: base ${base}, up ${okUp}, solo ${okSolo}, plain mob ${okMob} (zombie counted as boss: ${mobBoss}, key ${mobKey})`)
  boss.discard()
}

function dfBossScaleTick(event) {
  const all = event.server.getPlayerList().getPlayers()
  const players = []
  for (let i = 0; i < all.size(); i++) { let p = all.get(i); if (!p.isSpectator() && p.isAlive()) players.push(p) }
  if (players.length === 0) return
  const seen = {}
  const r2 = DF_SCALE.RANGE * DF_SCALE.RANGE
  players.forEach(p => {
    let near = p.level.getEntitiesOfClass(DF_LivingEntity, p.getBoundingBox().inflate(DF_SCALE.RANGE))
    for (let i = 0; i < near.size(); i++) {
      let e = near.get(i)
      let key = dfEntityKey(e)
      if (seen[key] || !e.isAlive() || !dfIsBoss(e)) continue
      seen[key] = true
      let count = 0
      players.forEach(q => { if (q.level.equals(e.level) && q.distanceToSqr(e) <= r2) count++ })
      dfApplyScale(e, count)
    }
  })
}

ServerEvents.loaded(event => {
  const unknown = DF_SCALE.BOSSES.filter(id => !DF_BuiltIn.ENTITY_TYPE.containsKey(DF_RL.parse(id)))
  unknown.forEach(id => console.error(`[Dragonfall] missing entity: ${id} (boss scaling)`))
  // self-test on a boss that is created but never added to the world: 3 players -> x2 health, same health %
  try {
    dfBossSelfTest(event)
  } catch (e) {
    console.error(`[Dragonfall] boss scaling self-test FAILED: ${e}`)
  }
  console.info(`[Dragonfall] boss scaling loaded: ${DF_SCALE.BOSSES.length} bosses + #c:bosses, range ${DF_SCALE.RANGE}, +${DF_SCALE.HP_PER_PLAYER * 100}% HP / +${DF_SCALE.DMG_PER_PLAYER * 100}% damage per extra player, max ${DF_SCALE.MAX_PLAYERS}`)
})

ServerEvents.tick(event => {
  if (dfScaleFailed || ++dfScaleTick % 40 !== 0) return
  try {
    dfBossScaleTick(event)
  } catch (e) {
    dfScaleFailed = true // log once instead of every 2 seconds
    console.error(`[Dragonfall] boss scaling failed: ${e}`)
  }
})

// KubeJS wraps DamageSource: the attacker is source.actual (getActual()), not getEntity().
function dfAttacker(source) {
  if (typeof source.getActual === 'function') return source.getActual()
  if (typeof source.getEntity === 'function') return source.getEntity()
  return null
}

let dfHurtFailed = false
function dfBossHurt(event) {
  const attacker = dfAttacker(event.source)
  if (attacker == null || attacker.isPlayer()) return
  const data = attacker.persistentData
  if (!data.contains('df_scale_players')) return
  const n = data.getInt('df_scale_players')
  if (n > 1) event.setDamage(event.getDamage() * (1 + DF_SCALE.DMG_PER_PLAYER * (n - 1)))
}

EntityEvents.beforeHurt(event => {
  if (dfScaleFailed || dfHurtFailed) return
  try {
    dfBossHurt(event)
  } catch (e) {
    dfHurtFailed = true // log once
    console.error(`[Dragonfall] missing boss damage scaling: ${e}`)
  }
})
