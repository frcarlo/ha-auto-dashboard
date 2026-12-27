import { shouldRegenerate } from './regenerate'
import { asViewStrategies, carriedView, LEGACY_VIEW_STRATEGY_TAG, VIEW_STRATEGY_TAG } from './view-strategy'
import { generateDashboard } from './strategy'
import { AdTile } from './cards/tile'
import { AdRoomCard } from './cards/room-card'
import { AdMeters } from './cards/meters'
import { AdHistory } from './cards/history'
import { AdSchedules } from './cards/schedules'
import { AdPresetSchedule } from './cards/preset-schedule'
import { AdFloorTabs } from './cards/floor-tabs'
import { AdStatusBar } from './cards/status-bar'
import { AdActivity } from './cards/activity'
import { AdLookPreview } from './cards/look-preview'
import { AdSettings } from './cards/settings'
import { AdHeader } from './cards/header'
import { AdNavBar } from './cards/nav-bar'
import { AdPopPlayer } from './cards/pop-player'
import { AdGroupHeading } from './cards/group-heading'
import { AdRoomHeader } from './cards/room-header'
import { AdClimateRoom } from './cards/climate-room'
import { AdClimateRooms } from './cards/climate-rooms'
import { AdClimateTrend } from './cards/climate-trend'
import { AdOccupancy } from './cards/occupancy'
import { AdRoomIndex } from './cards/room-index'
import { AdScenes } from './cards/scenes'
import { AdTimers } from './cards/timers'
import { AdNowPlaying } from './cards/now-playing'
import { AdHouseInfo } from './cards/house-info'
import { AdWeather } from './cards/weather'
import { AdPower } from './cards/power'
import { AdMaintenanceList } from './cards/maintenance-list'
import { AdPrinters } from './cards/printers'
import { AdSystem } from './cards/system'
import { AdAppliance } from './cards/appliance'
import { AdSatellite } from './cards/satellite'
import { AdDevice } from './cards/device'
import { AdArrange } from './cards/arrange'
import { AdTv } from './cards/tv'
import { AdLightDetail } from './cards/light-detail'
import { AdClimateDetail } from './cards/climate-detail'
import { AdLockDetail } from './cards/lock-detail'
import { AdVacuumDetail } from './cards/vacuum-detail'
import { AdSensorDetail } from './cards/sensor-detail'
import { AdReadingDetail } from './cards/reading-detail'
import { AdSwitchDetail } from './cards/switch-detail'
import { AdCoverDetail } from './cards/cover-detail'
import { AdAlarmDetail } from './cards/alarm-detail'
import { AdPersonDetail } from './cards/person-detail'
import { AdRunDetail } from './cards/run-detail'
import { AdUpdateDetail } from './cards/update-detail'
import { AdHelperDetail } from './cards/helper-detail'
import { AdMediaDetail } from './cards/media-detail'
import { AdCameraDetail } from './cards/camera-detail'
import { AdRow } from './cards/row'
import { AdCalendar } from './cards/calendar'
import { AdLists } from './cards/lists'
import { AdCameras } from './cards/cameras'
import { AdMusic } from './cards/music'
import { AdPopup } from './cards/popup'
import { AdSchool } from './cards/school'
import { AdAreaPresence } from './cards/area-presence'
import { AdStrategyEditor } from './editor'
import { AdRoomSettings } from './editor-rooms'
import type { HomeAssistant, StrategyConfig } from './types'

declare const __VERSION__: string

declare global {
  interface Window {
    customStrategies?: Array<{
      type: string
      strategyType: 'dashboard' | 'view'
      name: string
      description?: string
      documentationURL?: string
    }>
  }
}

const STRATEGY_TYPE = 'harmony-strategy'
/** The name the strategy had before; dashboards made back then still say custom:auto-dashboard */
const LEGACY_STRATEGY_TYPE = 'auto-dashboard'
const REPO_URL = 'https://github.com/frcarlo/ha-auto-dashboard'

const define = (name: string, ctor: CustomElementConstructor) => {
  if (!customElements.get(name)) customElements.define(name, ctor)
}

// The strategy is registered first and synchronously: HA waits only a few seconds for it.
class HarmonyStrategy extends HTMLElement {
  static async generate(config: StrategyConfig, hass: HomeAssistant) {
    const dashboard = await generateDashboard(config, hass)
    // Each page carries itself, so HA rebuilding the dashboard on a reconnect leaves unchanged pages as they are
    return { ...dashboard, views: asViewStrategies(dashboard.views as Record<string, unknown>[]) }
  }

  // Built anew only when something the dashboard is made of changed, not on every new firmware or timestamp
  static shouldRegenerate(_config: StrategyConfig, oldHass: HomeAssistant, newHass: HomeAssistant) {
    return shouldRegenerate(oldHass, newHass)
  }

  // HA opens this in edit mode; only admins can edit dashboards
  static async getConfigElement() {
    return document.createElement('ad-strategy-editor')
  }
}
define(`ll-strategy-dashboard-${STRATEGY_TYPE}`, HarmonyStrategy)
define(`ll-strategy-dashboard-${LEGACY_STRATEGY_TYPE}`, class extends HarmonyStrategy {})

// The page each view strategy carries (view-strategy.ts). It changes only with the dashboard, which HA regenerates
// itself, so registry changes don't regenerate the page on their own
class CarriedView extends HTMLElement {
  static registryDependencies = []
  static async generate(config: { view?: Record<string, unknown> }) {
    return carriedView(config)
  }
}
define(VIEW_STRATEGY_TAG, CarriedView)
// Pages of a dashboard taken over while it was still called Auto Dashboard
define(LEGACY_VIEW_STRATEGY_TAG, class extends CarriedView {})

define('ad-tile', AdTile)
define('ad-room-card', AdRoomCard)
define('ad-meters', AdMeters)
define('ad-history', AdHistory)
define('ad-schedules', AdSchedules)
define('ad-preset-schedule', AdPresetSchedule)
define('ad-floor-tabs', AdFloorTabs)
define('ad-status-bar', AdStatusBar)
define('ad-header', AdHeader)
define('ad-nav-bar', AdNavBar)
define('ad-group-heading', AdGroupHeading)
define('ad-room-header', AdRoomHeader)
define('ad-climate-room', AdClimateRoom)
define('ad-climate-rooms', AdClimateRooms)
define('ad-climate-trend', AdClimateTrend)
define('ad-occupancy', AdOccupancy)
define('ad-room-index', AdRoomIndex)
define('ad-scenes', AdScenes)
define('ad-timers', AdTimers)
define('ad-now-playing', AdNowPlaying)
define('ad-house-info', AdHouseInfo)
define('ad-weather', AdWeather)
define('ad-power', AdPower)
define('ad-maintenance-list', AdMaintenanceList)
define('ad-printers', AdPrinters)
define('ad-system', AdSystem)
define('ad-appliance', AdAppliance)
define('ad-device', AdDevice)
define('ad-satellite', AdSatellite)
define('ad-arrange', AdArrange)
define('ad-tv', AdTv)
define('ad-light-detail', AdLightDetail)
define('ad-climate-detail', AdClimateDetail)
define('ad-lock-detail', AdLockDetail)
define('ad-vacuum-detail', AdVacuumDetail)
define('ad-sensor-detail', AdSensorDetail)
define('ad-reading-detail', AdReadingDetail)
define('ad-switch-detail', AdSwitchDetail)
define('ad-cover-detail', AdCoverDetail)
define('ad-alarm-detail', AdAlarmDetail)
define('ad-person-detail', AdPersonDetail)
define('ad-run-detail', AdRunDetail)
define('ad-update-detail', AdUpdateDetail)
define('ad-helper-detail', AdHelperDetail)
define('ad-media-detail', AdMediaDetail)
define('ad-camera-detail', AdCameraDetail)
define('ad-row', AdRow)
define('ad-calendar', AdCalendar)
define('ad-lists', AdLists)
define('ad-cameras', AdCameras)
define('ad-activity', AdActivity)
define('ad-look-preview', AdLookPreview)
define('ad-settings', AdSettings)
define('ad-music', AdMusic)
define('ad-pop-player', AdPopPlayer)
define('ad-popup', AdPopup)
define('ad-school', AdSchool)
define('ad-area-presence', AdAreaPresence)
define('ad-strategy-editor', AdStrategyEditor)
define('ad-room-settings', AdRoomSettings)

// Lists the dashboard under "Community dashboards" in HA's Add dashboard dialog (HA 2026.5+)
window.customStrategies ??= []
if (Array.isArray(window.customStrategies) &&
    !window.customStrategies.some(s => s?.type === STRATEGY_TYPE && s?.strategyType === 'dashboard')) {
  window.customStrategies.push({
    type: STRATEGY_TYPE,
    strategyType: 'dashboard',
    name: 'HArmony Strategy',
    description: 'Erzeugt Räume, Etagen und Übersichten automatisch aus deinen Bereichen und Geräten.',
    documentationURL: REPO_URL,
  })
}

console.info(`%c HARMONY-STRATEGY %c ${__VERSION__} `, 'background:#6366f1;color:#fff;border-radius:4px 0 0 4px', 'background:#1e293b;color:#f1f5f9;border-radius:0 4px 4px 0')
