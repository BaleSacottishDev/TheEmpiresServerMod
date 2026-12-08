KubeJS scripts for Dragonfall Kingdom. `server_scripts/dragonfall_recipes.js` holds the cross-mod recipes.
If a recipe fails it is logged as `[Dragonfall] recipe "..." failed` in logs/kubejs/server.log, the rest still load.

`data/` overrides mod data files. `data/survive/recipe/purified_water_bottle_cooking.json` replaces Survive's own
purified-water recipe type, whose matching code crashes on potions that have no base potion (it crashed the client
through Hands-On Vanilla's furnace hotbar preview). The replacement is a plain smelting recipe with a NeoForge
components ingredient: water bottle -> purified water bottle, same time and XP.
