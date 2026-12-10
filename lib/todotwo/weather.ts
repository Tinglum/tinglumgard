/**
 * Weather for the house screen, from MET Norway (api.met.no, free, no key).
 *
 * MET requires an identifying User-Agent and asks clients to cache; Next's
 * fetch cache holds each answer for 30 minutes so a wall tablet refreshing
 * every minute costs at most two calls an hour.
 *
 * FARM_LOCATION is approximate (Namdalseid). Adjust to the farm's exact
 * coordinates if the forecast looks off.
 */
export const FARM_LOCATION = { lat: 64.25, lon: 11.22 } as const

export interface WeatherHour {
  time: string
  temp: number
  symbol: string
  precip: number
  wind: number
}

export interface FarmWeather {
  now: WeatherHour
  hours: WeatherHour[]
  todayMin: number
  todayMax: number
  tomorrow: { min: number; max: number; symbol: string } | null
}

interface MetTimestep {
  time: string
  data: {
    instant: { details: { air_temperature: number; wind_speed: number } }
    next_1_hours?: { summary: { symbol_code: string }; details: { precipitation_amount: number } }
    next_6_hours?: { summary: { symbol_code: string }; details: { precipitation_amount: number } }
  }
}

export async function getFarmWeather(): Promise<FarmWeather | null> {
  try {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${FARM_LOCATION.lat}&lon=${FARM_LOCATION.lon}`
    const response = await fetch(url, {
      headers: { 'User-Agent': 'TodoTwo-house-screen/1.0 https://github.com/Tinglum/tinglumgard' },
      next: { revalidate: 1800 },
    })
    if (!response.ok) return null
    const json = (await response.json()) as { properties: { timeseries: MetTimestep[] } }
    const series = json.properties.timeseries
    if (!series?.length) return null

    const toHour = (step: MetTimestep): WeatherHour => {
      const next = step.data.next_1_hours ?? step.data.next_6_hours
      return {
        time: step.time,
        temp: Math.round(step.data.instant.details.air_temperature),
        wind: Math.round(step.data.instant.details.wind_speed),
        symbol: next?.summary.symbol_code ?? 'cloudy',
        precip: next?.details.precipitation_amount ?? 0,
      }
    }

    const nowMs = Date.now()
    const upcoming = series.filter((s) => new Date(s.time).getTime() >= nowMs - 60 * 60 * 1000)
    const hours = upcoming.slice(0, 13).map(toHour)
    if (!hours.length) return null

    const dayKey = (iso: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(new Date(iso))
    const todayKey = dayKey(new Date().toISOString())
    const tomorrowKey = dayKey(new Date(nowMs + 24 * 60 * 60 * 1000).toISOString())

    const temps = (key: string) =>
      series.filter((s) => dayKey(s.time) === key).map((s) => s.data.instant.details.air_temperature)

    const todayTemps = temps(todayKey)
    if (!todayTemps.length) todayTemps.push(hours[0].temp)
    const tomorrowTemps = temps(tomorrowKey)
    const tomorrowNoon = series.find(
      (s) => dayKey(s.time) === tomorrowKey && new Date(s.time).getUTCHours() >= 11
    )

    return {
      now: hours[0],
      hours: hours.slice(1),
      todayMin: Math.round(Math.min(...todayTemps)),
      todayMax: Math.round(Math.max(...todayTemps)),
      tomorrow:
        tomorrowTemps.length > 0
          ? {
              min: Math.round(Math.min(...tomorrowTemps)),
              max: Math.round(Math.max(...tomorrowTemps)),
              symbol: tomorrowNoon ? toHour(tomorrowNoon).symbol : 'cloudy',
            }
          : null,
    }
  } catch {
    return null
  }
}
