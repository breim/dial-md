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

const COUNTRY_DEFAULT_LANGUAGE: Array<[string, string]> = [
  ['+55', 'pt-BR'],
  ['+351', 'pt-PT'],
  ['+33', 'fr-FR'],
  ['+49', 'de-DE'],
  ['+39', 'it-IT'],
  ['+34', 'es-ES']
]

export function defaultLanguageFor(toNumber: string): string {
  return (
    COUNTRY_DEFAULT_LANGUAGE.find(([prefix]) =>
      toNumber.startsWith(prefix)
    )?.[1] ?? 'en-US'
  )
}
