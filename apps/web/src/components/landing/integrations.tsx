type Destination = {
  name: string
  flag: string
}

const DESTINATIONS: Destination[] = [
  { name: 'United States', flag: '🇺🇸' },
  { name: 'Brazil', flag: '🇧🇷' },
  { name: 'Germany', flag: '🇩🇪' },
  { name: 'India', flag: '🇮🇳' },
  { name: 'France', flag: '🇫🇷' },
  { name: 'Spain', flag: '🇪🇸' },
  { name: 'Italy', flag: '🇮🇹' },
  { name: 'Netherlands', flag: '🇳🇱' },
  { name: 'Portugal', flag: '🇵🇹' },
  { name: 'Ireland', flag: '🇮🇪' },
  { name: 'Sweden', flag: '🇸🇪' },
  { name: 'Poland', flag: '🇵🇱' },
  { name: 'Austria', flag: '🇦🇹' },
  { name: 'Denmark', flag: '🇩🇰' },
  { name: 'Norway', flag: '🇳🇴' },
  { name: 'Greece', flag: '🇬🇷' },
  { name: 'and 17 more destinations', flag: '🌍' }
]

function DestinationTrack() {
  return (
    <ul className="animate-marquee flex w-max items-center">
      {DESTINATIONS.map(item => (
        <li
          key={item.name}
          className="flex shrink-0 items-center gap-2.5 px-8 sm:px-10"
        >
          <span className="text-2xl leading-none select-none">{item.flag}</span>
          <span className="text-sm font-semibold whitespace-nowrap text-slate-600">
            {item.name}
          </span>
        </li>
      ))}
      {DESTINATIONS.map(item => (
        <li
          key={`${item.name}-clone`}
          data-marquee-clone
          aria-hidden="true"
          className="flex shrink-0 items-center gap-2.5 px-8 sm:px-10"
        >
          <span className="text-2xl leading-none select-none">{item.flag}</span>
          <span className="text-sm font-semibold whitespace-nowrap text-slate-600">
            {item.name}
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function Integrations() {
  return (
    <section id="coverage" className="relative bg-white">
      <div className="reveal-group relative mx-auto max-w-[1200px] px-6 pt-20 pb-20">
        <div className="text-center">
          <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
            33 destinations, one prepaid balance
          </h2>
          <p className="mx-auto mt-4 max-w-xl leading-relaxed text-pretty text-slate-600">
            The US, the 30 countries of the EEA, Brazil, and India, with local
            calling hours respected and AI disclosure everywhere. Everything
            else stays blocked until we can do it right.
          </p>
        </div>

        <div
          className="marquee-mask relative mt-12 overflow-hidden py-3"
          aria-label="Supported destinations"
        >
          <DestinationTrack />
        </div>
      </div>
    </section>
  )
}
