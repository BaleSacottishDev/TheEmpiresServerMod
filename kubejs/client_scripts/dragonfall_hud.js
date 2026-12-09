// Dragonfall HUD: shows the in-game day and time, the season (Serene Seasons), the player's current Act
// (from FTB Quests progress), in a small box on screen. Day and time are the world's own (synced from the server).
// Client only. Hidden with F1 and while the F3 debug screen is open.
//
// ======================= SETTINGS (edit here, then press F3+T or restart) =======================
const DF_HUD = {
  enabled: true,
  corner: 'top_left',   // top_left | top_right | bottom_left | bottom_right (Xaero's minimap sits top right)
  offsetX: 4,           // pixels from the left/right edge (GUI scale pixels)
  offsetY: 4,           // pixels from the top/bottom edge
  background: true,     // dark box behind the text
  shadow: true,         // text shadow
  showDay: true,        // "Day 12  08:30"
  clock24h: true,       // false = "8:30 AM"
  showSeason: true,     // "Early Spring" (Serene Seasons, overworld only)
  showAct: true,        // "Act 2: Beasts of the Wild  5/12"
  showActProgress: true,
  refreshTicks: 10,     // how often the text is rebuilt (20 ticks = 1 second)
  labels: { day: 'Day', act: 'Act', done: 'Legend: every act complete' },
  colors: { day: 0xFFFFFF, time: 0xFFE08A, act: 0xFFAA00, progress: 0xAAAAAA,
            spring: 0x7CFC7C, summer: 0xFFE066, autumn: 0xFF9933, winter: 0x99DDFF }
}
// =================================================================================================

const $DfHudRenderEvent = Java.loadClass('net.neoforged.neoforge.client.event.RenderGuiEvent$Post')

let dfHudLines = []          // [[[text, color], ...], ...]: one entry per line, segments drawn left to right
// KubeJS turns a JS string or a Component into either type, so a plain g.drawString(...) call is ambiguous between
// drawString(Font, String, float, float, int, boolean) and drawString(Font, Component, int, int, int, boolean)
// (client smoke test, v0.10.9). Rhino lets a script name the exact overload by its signature:
const DF_HUD_DRAW = 'drawString(net.minecraft.client.gui.Font,java.lang.String,float,float,int,boolean)'
let dfHudTicks = 0
let dfHudErrors = 0
let dfHudLogged = false
let dfHudSeasons = null      // SeasonHelper class, false if Serene Seasons cannot be read
let dfHudQuestFile = null
let dfHudQuests = null       // quest code -> Quest, rebuilt when FTB Quests replaces its client file

function dfHudPad(n) { return n < 10 ? '0' + n : '' + n }

function dfHudTime(dayTime) {
  const t = ((dayTime % 24000) + 24000) % 24000
  const h = Math.floor(t / 1000 + 6) % 24
  const m = Math.floor((t % 1000) * 60 / 1000)
  if (DF_HUD.clock24h) return dfHudPad(h) + ':' + dfHudPad(m)
  return ((h + 11) % 12 + 1) + ':' + dfHudPad(m) + (h < 12 ? ' AM' : ' PM')
}

function dfHudSeason(level) {
  if (dfHudSeasons === false) return null
  if (dfHudSeasons == null) {
    try {
      dfHudSeasons = Java.loadClass('sereneseasons.api.season.SeasonHelper')
    } catch (e) {
      dfHudSeasons = false
      return null
    }
  }
  // KubeJS exposes level.dimension as a property (its getDimension() id), so it is not called here
  if (String(level.dimension).indexOf('minecraft:overworld') < 0) return null
  const sub = String(dfHudSeasons.getSeasonState(level).getSubSeason())  // enum toString, e.g. EARLY_SPRING
  const words = sub.toLowerCase().split('_')
  const season = words[words.length - 1]
  const text = words.map(w => w.charAt(0).toUpperCase() + w.substring(1)).join(' ')
  return [text, DF_HUD.colors[season] || DF_HUD.colors.day]
}

// The player's act: the first main-story act whose final quest their team has not completed yet.
function dfHudAct() {
  const file = FTBQuestsAPI_dfHud().getQuestFile(true)
  if (file == null) return null
  const team = file.selfTeamData
  if (team == null || team.isLocked()) return null
  if (dfHudQuestFile == null || !(dfHudQuestFile == file)) {
    dfHudQuestFile = file
    dfHudQuests = {}
    file.forAllQuests(q => { dfHudQuests[String(q.getCodeString())] = q })
  }
  for (var i = 0; i < DF_HUD_ACTS.length; i++) {
    var fq = dfHudQuests[DF_HUD_ACTS[i][0]]
    if (!fq || team.isCompleted(fq)) continue
    var done = 0, total = 0
    var quests = fq.getChapter().getQuests()
    for (var k = 0; k < quests.size(); k++) {
      total++
      if (team.isCompleted(quests.get(k))) done++
    }
    return [DF_HUD_ACTS[i][1], done, total]
  }
  return [DF_HUD.labels.done, -1, -1]
}

let dfHudQuestsApi = null
function FTBQuestsAPI_dfHud() {
  if (dfHudQuestsApi == null) dfHudQuestsApi = Java.loadClass('dev.ftb.mods.ftbquests.api.FTBQuestsAPI').api()
  return dfHudQuestsApi
}

function dfHudSeg(text, color) {
  return [String(text), 0xFF000000 | color]
}

function dfHudBuild() {
  const mc = Client
  const level = mc.level
  const lines = []
  if (level == null || mc.player == null) return lines
  if (DF_HUD.showDay || DF_HUD.showSeason) {
    var line = []
    if (DF_HUD.showDay) {
      var dayTime = Number(level.getDayTime())
      line.push(dfHudSeg(DF_HUD.labels.day + ' ' + (Math.floor(dayTime / 24000) + 1) + '  ', DF_HUD.colors.day))
      line.push(dfHudSeg(dfHudTime(dayTime), DF_HUD.colors.time))
    }
    if (DF_HUD.showSeason) {
      var season = null
      try { season = dfHudSeason(level) } catch (e) { season = null; dfHudWarnOnce('season', e) }
      if (season) line.push(dfHudSeg((line.length ? '  ' : '') + season[0], season[1]))
    }
    if (line.length) lines.push(line)
  }
  if (DF_HUD.showAct) {
    var act = null
    try { act = dfHudAct() } catch (e) { act = null; dfHudWarnOnce('act', e) }
    if (act) {
      var line = [dfHudSeg(act[0], DF_HUD.colors.act)]
      if (DF_HUD.showActProgress && act[2] > 0) line.push(dfHudSeg('  ' + act[1] + '/' + act[2], DF_HUD.colors.progress))
      lines.push(line)
    }
  }
  return lines
}

function dfHudDraw(event) {
  const mc = Client
  if (mc.player == null || mc.options.hideGui || mc.getDebugOverlay().showDebugScreen()) return
  if (dfHudLines.length == 0) return
  const g = event.getGuiGraphics()
  const font = mc.font
  const lineH = 10
  let width = 0
  const widths = dfHudLines.map(line => {
    var w = 0
    line.forEach(seg => { w += font.width(seg[0]) })
    if (w > width) width = w
    return w
  })
  const height = dfHudLines.length * lineH - 1
  const right = DF_HUD.corner.indexOf('right') >= 0
  const bottom = DF_HUD.corner.indexOf('bottom') >= 0
  const x0 = right ? g.guiWidth() - DF_HUD.offsetX - width : DF_HUD.offsetX
  const y0 = bottom ? g.guiHeight() - DF_HUD.offsetY - height : DF_HUD.offsetY
  if (DF_HUD.background) g.fill(x0 - 2, y0 - 2, x0 + width + 2, y0 + height + 1, 0x80000000 | 0)
  dfHudLines.forEach((line, i) => {
    var x = right ? x0 + width - widths[i] : x0
    var y = y0 + i * lineH
    line.forEach(seg => {
      g[DF_HUD_DRAW](font, seg[0], x, y, seg[1], DF_HUD.shadow)
      x += font.width(seg[0])
    })
  })
  if (!dfHudLogged) {
    dfHudLogged = true
    console.info('[Dragonfall] HUD ok: ' + dfHudLines.map(l => l.map(s => s[0]).join('')).join(' | '))
  }
}

let dfHudWarned = {}
function dfHudWarnOnce(what, e) {
  if (dfHudWarned[what]) return
  dfHudWarned[what] = true
  console.warn(`[Dragonfall] HUD ${what} line skipped: ${e}`)
}

function dfHudFail(where, e) {
  dfHudErrors++
  console.error(`[Dragonfall] HUD failed (${where}): ${e}`)
  if (dfHudErrors >= 5) {
    DF_HUD.enabled = false
    console.error('[Dragonfall] HUD turned off after 5 errors')
  }
}

if (DF_HUD.enabled) {
  ClientEvents.tick(event => {
    if (!DF_HUD.enabled) return
    if (++dfHudTicks < DF_HUD.refreshTicks) return
    dfHudTicks = 0
    try {
      dfHudLines = dfHudBuild()
    } catch (e) {
      dfHudLines = []
      dfHudFail('update', e)
    }
  })

  NativeEvents.onEvent($DfHudRenderEvent, event => {
    if (!DF_HUD.enabled) return
    try {
      dfHudDraw(event)
    } catch (e) {
      dfHudFail('draw', e)
    }
  })
}
