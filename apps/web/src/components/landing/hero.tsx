import type { CSSProperties } from 'react'
import Image from 'next/image'
import Link from 'next/link'

import WaitlistForm from './waitlist-form'

function Nav() {
  return (
    <nav className="relative flex items-center justify-between pt-6">
      <Link href="#top" className="flex items-center gap-2 text-white">
        <Image
          src="/landing/logo.svg"
          alt=""
          width={52}
          height={52}
          priority
          className="h-[52px] w-[52px]"
        />
        <span className="text-2xl font-extrabold tracking-tight" translate="no">
          Dial.md
        </span>
      </Link>

      <div className="shadow-pill absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full bg-white/15 px-2 py-2.5 text-sm font-medium text-white/85 ring-1 ring-white/30 backdrop-blur md:flex">
        <a
          href="#how-it-works"
          className="rounded-full px-4 py-1.5 transition hover:text-white"
        >
          How it works
        </a>
        <a
          href="#pricing"
          className="rounded-full px-4 py-1.5 transition hover:text-white"
        >
          Pricing
        </a>
        <a
          href="#coverage"
          className="rounded-full px-4 py-1.5 transition hover:text-white"
        >
          Coverage
        </a>
      </div>

      <a
        href="#start"
        className="text-ink shadow-pill rounded-full bg-white px-5 py-3 text-sm font-semibold transition hover:text-black active:scale-[0.98]"
      >
        Join waitlist
      </a>
    </nav>
  )
}

function HeroIntro() {
  return (
    <div className="relative z-20 flex flex-col items-center pt-40 text-center md:pt-52">
      <h1
        className="hero-rise hero-copy max-w-3xl text-5xl leading-[1.07] font-extrabold tracking-tight text-balance text-white sm:text-6xl md:text-7xl"
        style={{ '--i': 0 } as CSSProperties}
      >
        Your agent dials the real world
      </h1>

      <p
        className="hero-rise hero-copy mt-6 max-w-2xl text-lg leading-relaxed font-medium text-white md:text-xl"
        style={{ '--i': 1 } as CSSProperties}
      >
        It books the table, calls the clinic, and comes back with the answer.
      </p>

      <div
        id="start"
        className="hero-rise mt-8 flex w-full flex-col items-center gap-3"
        style={{ '--i': 2 } as CSSProperties}
      >
        <WaitlistForm tone="hero" />
      </div>
    </div>
  )
}

export default function Hero() {
  return (
    <header
      id="top"
      className="relative m-1.5 overflow-hidden rounded-t-[28px] sm:m-3.5 sm:rounded-t-[28px]"
    >
      <div className="hero-sky-fade absolute inset-0 bg-gradient-to-b from-[#0C6FDB] via-[#1173D8] to-[#2A93EB]" />
      <div
        className="cloud-band absolute inset-0 bg-cover bg-bottom"
        style={{ backgroundImage: "url('/landing/cloud.webp')" }}
      />
      <div className="hero-legibility absolute inset-0" />
      <div className="relative z-20 mx-auto max-w-[1200px] px-6 pb-44 md:pb-64">
        <Nav />
        <HeroIntro />
      </div>
    </header>
  )
}
