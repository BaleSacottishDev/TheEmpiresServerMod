// Dragonfall: every player gets one Orb of Origin (Neo Origins) the first time they join, so they can
// change their race later. Given once per player: a flag in the player's persistent data
// (saved with the player) stops it on later logins, deaths and respawns.
// The Neo Origins chooser opens on first join anyway; the orb's first use is free.
PlayerEvents.loggedIn(event => {
  const player = event.player
  if (player.persistentData.getBoolean('dragonfall_origin_orb_given')) return
  player.persistentData.putBoolean('dragonfall_origin_orb_given', true)
  player.give('neoorigins:orb_of_origin')
  player.tell(Text.gold('[Dragonfall] ').append(Text.white('You received an Orb of Origin. Use it any time to choose a different race (first use is free).')))
})
