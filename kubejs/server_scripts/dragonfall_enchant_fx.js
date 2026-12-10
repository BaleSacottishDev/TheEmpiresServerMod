// Enchant animation: after a player enchants an item at a listed enchanting table, glyphs fly from around the table
// into it, then a burst of light and a chime. Server-side only (sounds/particles are sent to everyone nearby),
// so players install nothing. The Apothic Enchanting screen (Eterna/Quanta/Arcana) is untouched.
// Plan: docsAgent/planner/PLAN-20261210-01_enchant-fx.md (replaces the Hands-On Apothic bridge of PR #3).
//
// How an enchant is detected, without depending on any one mod's code:
//  - only while the player has a screen open whose menu id is in ENCHANT_FX.tables[].menu
//  - main signal: the player's enchantment seed changes (vanilla Player#onEnchantmentPerformed re-rolls it on every
//    enchant; Apothic's menu extends the vanilla one)
//  - fallback for mods that skip that method: the item in slot 0 gains enchantments while the player's level drops
// The table is the nearest block from ENCHANT_FX.tables[].block within ENCHANT_FX.range of the player.
// On server start every id below is checked; a wrong id logs "[Dragonfall] missing enchant_fx id" and fails CI.

// ===================== config =====================
const ENCHANT_FX = {
  enabled: true,
  // tables that play the animation: the block, and the menu (screen) that block opens. Add a line for another mod.
  tables: [
    { block: 'minecraft:enchanting_table', menu: 'apothic_enchanting:enchanting_table' },             // Apothic takes over the plain table
    { block: 'apothic_enchanting:apothic_enchanting_table', menu: 'apothic_enchanting:enchanting_table' },
    { block: 'minecraft:enchanting_table', menu: 'minecraft:enchantment' },                          // vanilla screen, if Apothic is ever removed
  ],
  range: 8,                      // blocks from the player to look for the table
  glyphs: 48,                    // glyph particles flying into the table
  glyphParticle: 'minecraft:enchant',
  burstDelayTicks: 25,           // glyphs take about this long to arrive
  burstParticles: ['minecraft:end_rod', 'minecraft:enchanted_hit'],
  burstCount: 24,
  sound: 'minecraft:block.amethyst_block.resonate',     // when the glyphs start (the table already plays its own enchant sound)
  burstSound: 'minecraft:entity.illusioner.cast_spell', // with the burst
  volume: 1.0,
  showMessage: false,            // action bar "Enchanted: <item>" for the enchanting player
}
// ==================================================

const DF_EFX_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')
const DF_EFX_REG = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const DF_EFX_BlockPos = Java.loadClass('net.minecraft.core.BlockPos')
const DF_EFX_SoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')
const DF_EFX_EnchantmentHelper = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper')
const DF_EFX_Component = Java.loadClass('net.minecraft.network.chat.Component')
// explicit overloads: Rhino can find the plain calls ambiguous
const DF_EFX_SEND = 'sendParticles(net.minecraft.core.particles.ParticleOptions,double,double,double,int,double,double,double,double)'
const DF_EFX_SOUND = 'playSound(net.minecraft.world.entity.player.Player,double,double,double,net.minecraft.sounds.SoundEvent,net.minecraft.sounds.SoundSource,float,float)'

let dfEfxMenus = {}        // menu id -> [block ids]
let dfEfxState = {}        // player entity id -> { menu, seed, count, level }
let dfEfxReady = false
let dfEfxFailed = false
let dfEfxGlyph = null
let dfEfxBurst = []
let dfEfxSound = null
let dfEfxBurstSound = null

function dfEfxId(reg, id) {
  var rl = DF_EFX_RL.parse(id)
  if (!reg.containsKey(rl)) { console.error(`[Dragonfall] missing enchant_fx id: ${id}`); return null }
  return reg.get(rl)
}

function dfEfxLoad() {
  var bad = 0
  dfEfxMenus = {}
  ENCHANT_FX.tables.forEach(t => {
    var okBlock = dfEfxId(DF_EFX_REG.BLOCK, t.block) != null
    var okMenu = dfEfxId(DF_EFX_REG.MENU, t.menu) != null
    if (!okBlock || !okMenu) { bad++; return }
    if (!dfEfxMenus[t.menu]) dfEfxMenus[t.menu] = []
    dfEfxMenus[t.menu].push(t.block)
  })
  dfEfxGlyph = dfEfxId(DF_EFX_REG.PARTICLE_TYPE, ENCHANT_FX.glyphParticle)
  dfEfxBurst = []
  ENCHANT_FX.burstParticles.forEach(p => { var x = dfEfxId(DF_EFX_REG.PARTICLE_TYPE, p); if (x != null) dfEfxBurst.push(x); else bad++ })
  dfEfxSound = dfEfxId(DF_EFX_REG.SOUND_EVENT, ENCHANT_FX.sound)
  dfEfxBurstSound = dfEfxId(DF_EFX_REG.SOUND_EVENT, ENCHANT_FX.burstSound)
  if (dfEfxGlyph == null || dfEfxSound == null || dfEfxBurstSound == null) bad++
  dfEfxReady = true
  console.info(`[Dragonfall] enchant fx loaded: ${Object.keys(dfEfxMenus).length} menus, ${bad} bad ids`)
}

ServerEvents.loaded(event => {
  // "[Dragonfall] missing" fails the CI smoke test
  try { dfEfxLoad() } catch (e) { dfEfxFailed = true; console.error(`[Dragonfall] missing enchant_fx setup (load failed): ${e}`) }
})

function dfEfxMenuId(player) {
  var menu = player.containerMenu
  if (menu == null || menu.equals(player.inventoryMenu)) return null
  var key = null
  try { key = DF_EFX_REG.MENU.getKey(menu.getType()) } catch (e) { return null } // some menus have no type
  return key == null ? null : String(key)
}

let dfEfxCountFailed = false
function dfEfxEnchantCount(player) {
  if (dfEfxCountFailed) return 0 // fallback signal off; the seed signal still works
  try {
    var stack = player.containerMenu.getSlot(0).getItem()
    if (stack.isEmpty()) return 0
    return DF_EFX_EnchantmentHelper.getEnchantmentsForCrafting(stack).size() // counts stored enchants on books too
  } catch (e) {
    dfEfxCountFailed = true
    console.error(`[Dragonfall] enchant fx: slot check off: ${e}`)
    return 0
  }
}

function dfEfxFindTable(player, blocks) {
  var level = player.level
  var px = Math.floor(player.getX()), py = Math.floor(player.getY()), pz = Math.floor(player.getZ())
  var r = ENCHANT_FX.range
  var best = null, bestD = 1e9
  for (var dx = -r; dx <= r; dx++) {
    for (var dy = -3; dy <= 3; dy++) {
      for (var dz = -r; dz <= r; dz++) {
        var d = dx * dx + dy * dy + dz * dz
        if (d >= bestD) continue
        var pos = new DF_EFX_BlockPos(px + dx, py + dy, pz + dz)
        var id = String(DF_EFX_REG.BLOCK.getKey(level.getBlockState(pos).getBlock()))
        if (blocks.indexOf(id) >= 0) { best = pos; bestD = d }
      }
    }
  }
  return best
}

function dfEfxPlay(server, player, blocks) {
  var level = player.level
  var pos = dfEfxFindTable(player, blocks)
  var cx = pos == null ? player.getX() : pos.getX() + 0.5
  var cy = pos == null ? player.getY() + 1.0 : pos.getY() + 1.25
  var cz = pos == null ? player.getZ() : pos.getZ() + 0.5
  // enchant glyphs start at (target + velocity) and fly to the target, so give each a random offset on a ring
  for (var i = 0; i < ENCHANT_FX.glyphs; i++) {
    var a = Math.PI * 2 * i / ENCHANT_FX.glyphs + Math.random() * 0.3
    var rr = 1.5 + Math.random() * 1.0
    level[DF_EFX_SEND](dfEfxGlyph, cx, cy, cz, 0, Math.cos(a) * rr, 0.3 + Math.random() * 1.4, Math.sin(a) * rr, 1.0)
  }
  level[DF_EFX_SOUND](null, cx, cy, cz, dfEfxSound, DF_EFX_SoundSource.BLOCKS, ENCHANT_FX.volume, 1.2)
  server.scheduleInTicks(ENCHANT_FX.burstDelayTicks, () => {
    try {
      dfEfxBurst.forEach(p => level[DF_EFX_SEND](p, cx, cy + 0.2, cz, ENCHANT_FX.burstCount, 0.25, 0.25, 0.25, 0.12))
      level[DF_EFX_SOUND](null, cx, cy, cz, dfEfxBurstSound, DF_EFX_SoundSource.BLOCKS, ENCHANT_FX.volume * 0.8, 1.4)
    } catch (e) { console.error(`[Dragonfall] enchant fx burst failed: ${e}`) }
  })
  if (ENCHANT_FX.showMessage) {
    var stack = player.containerMenu.getSlot(0).getItem()
    player.displayClientMessage(DF_EFX_Component.literal('Enchanted: ' + stack.getHoverName().getString()), true)
  }
}

function dfEfxTick(server, player) {
  var key = player.getId()
  var menuId = dfEfxMenuId(player)
  var blocks = menuId == null ? null : dfEfxMenus[menuId]
  if (blocks == null) { if (dfEfxState[key]) delete dfEfxState[key]; return }
  var seed = player.getEnchantmentSeed()
  var count = dfEfxEnchantCount(player)
  var lvl = player.experienceLevel
  var s = dfEfxState[key]
  if (s == null || s.menu !== menuId) { dfEfxState[key] = { menu: menuId, seed: seed, count: count, level: lvl }; return }
  var enchanted = seed !== s.seed || (count > s.count && lvl < s.level)
  s.seed = seed; s.count = count; s.level = lvl
  if (enchanted) dfEfxPlay(server, player, blocks)
}

PlayerEvents.tick(event => {
  if (!ENCHANT_FX.enabled || !dfEfxReady || dfEfxFailed) return
  try {
    dfEfxTick(event.server, event.player)
  } catch (e) {
    dfEfxFailed = true // log once instead of every tick
    console.error(`[Dragonfall] enchant fx failed: ${e}`)
  }
})
