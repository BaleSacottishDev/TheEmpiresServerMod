// Log spam fixes.
// Villager Recruits' "arrow cleaner" asks the world for entities inside an infinite box every few
// seconds. Sable (Create Aeronautics physics) refuses that query and prints an ERROR with a full
// stack trace each time, which floods logs/latest.log. Turning the cleaner off stops it.
// Side effect: arrows shot by recruits stay on the ground until they despawn normally (1 minute).
// (Copycats+ physics data naming removed blocks is overridden in kubejs/data/copycats/physics_block_properties.)
const DF_RECRUITS_CONFIG = Java.loadClass('com.talhanation.recruits.config.RecruitsServerConfig')

// set() writes the config file, but NeoForge keeps returning the cached old value until
// clearCache() is called, so call both. Runs on every server start (also fixes old worlds).
function dfDisableArrowCleaning() {
  const v = DF_RECRUITS_CONFIG.AllowArrowCleaning
  if (v.get() === true || String(v.get()) === 'true') {
    v.set(false)
    v.clearCache()
  }
  console.info(`[Dragonfall] recruits arrow cleaning: ${v.get()}`)
}

ServerEvents.loaded(event => dfDisableArrowCleaning())
