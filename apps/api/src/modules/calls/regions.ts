export type Region = 'us' | 'eu' | 'br' | 'in'

export const RATE_USD_CENTS_PER_MINUTE: Record<Region, number> = {
  us: 20,
  eu: 25,
  br: 28,
  in: 28
}

export const REGIONS = Object.keys(RATE_USD_CENTS_PER_MINUTE) as Region[]

export const configuredRegions = (
  byRegion: Partial<Record<Region, string | undefined>>
): Region[] => REGIONS.filter(region => Boolean(byRegion[region]))

export const BLOCKED_PREFIXES = ['+55900', '+550900', '+1900', '+1976']

const EEA_DIAL_CODES = [
  '+30',
  '+31',
  '+32',
  '+33',
  '+34',
  '+36',
  '+39',
  '+40',
  '+43',
  '+45',
  '+46',
  '+47',
  '+48',
  '+49',
  '+351',
  '+352',
  '+353',
  '+354',
  '+356',
  '+357',
  '+358',
  '+359',
  '+370',
  '+371',
  '+372',
  '+385',
  '+386',
  '+420',
  '+421',
  '+423'
]

// Sovereign Caribbean countries share the +1 country code with US/Canada but
// terminate at much higher cost and are common IRSF fraud destinations.
const CARIBBEAN_NANP_AREA_CODES = new Set([
  '242',
  '246',
  '264',
  '268',
  '284',
  '345',
  '441',
  '473',
  '649',
  '658',
  '664',
  '721',
  '758',
  '767',
  '784',
  '809',
  '829',
  '849',
  '868',
  '869',
  '876'
])

export function resolveRegion(toNumber: string): Region | null {
  if (toNumber.startsWith('+1')) {
    return CARIBBEAN_NANP_AREA_CODES.has(toNumber.slice(2, 5)) ? null : 'us'
  }

  if (toNumber.startsWith('+55')) {
    return 'br'
  }

  if (toNumber.startsWith('+91')) {
    return 'in'
  }

  if (EEA_DIAL_CODES.some(code => toNumber.startsWith(code))) {
    return 'eu'
  }

  return null
}

// Only countries whose dominant language a provider supports: multilingual
// countries (Belgium, Luxembourg, Cyprus) and unsupported languages (Dutch,
// Nordics, Polish…) deliberately keep the English fallback. Longer prefixes
// come first so they are matched before any shorter one.
const COUNTRY_DEFAULT_LANGUAGE: Array<[string, string]> = [
  ['+423', 'de-LI'],
  ['+351', 'pt-PT'],
  ['+353', 'en-IE'],
  ['+55', 'pt-BR'],
  ['+33', 'fr-FR'],
  ['+43', 'de-AT'],
  ['+49', 'de-DE'],
  ['+39', 'it-IT'],
  ['+34', 'es-ES']
]

// Rough but sufficient for greetings and resolving "today": the mainland zone
// stands in for the whole dial code. Offshore territories sharing it are off
// by an hour (Canaries under +34, Azores under +351) and western Brazil by up
// to two, which only matters within an hour of midnight. Dial codes with no
// dominant zone (US/Canada span six) stay unmapped and the prompt falls back
// to server time with a caution.
const DIAL_CODE_TIMEZONE: Array<[string, string]> = [
  ['+423', 'Europe/Vaduz'],
  ['+351', 'Europe/Lisbon'],
  ['+353', 'Europe/Dublin'],
  ['+55', 'America/Sao_Paulo'],
  ['+91', 'Asia/Kolkata'],
  ['+33', 'Europe/Paris'],
  ['+43', 'Europe/Vienna'],
  ['+49', 'Europe/Berlin'],
  ['+39', 'Europe/Rome'],
  ['+34', 'Europe/Madrid']
]

export function timezoneFor(toNumber: string): string | null {
  return (
    DIAL_CODE_TIMEZONE.find(([prefix]) => toNumber.startsWith(prefix))?.[1] ??
    null
  )
}

export function defaultLanguageFor(toNumber: string): string {
  return (
    COUNTRY_DEFAULT_LANGUAGE.find(([prefix]) =>
      toNumber.startsWith(prefix)
    )?.[1] ?? 'en-US'
  )
}
