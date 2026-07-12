import Image from 'next/image'
import Link from 'next/link'

import { SUPPORT_EMAIL } from '@/lib/site'

import WaitlistForm from './waitlist-form'

function Cta() {
  return (
    <>
      <h2 className="text-ink text-3xl leading-[1.1] font-extrabold tracking-tight text-balance md:text-4xl lg:text-5xl">
        Ready to hand your
        <br className="hidden sm:block" /> agent the phone?
      </h2>
      <p className="mt-4 max-w-xl leading-relaxed text-slate-600">
        Join the waitlist: when the lines open, one pasted line does the rest.
      </p>

      <div className="mt-8 flex w-full justify-center">
        <WaitlistForm tone="light" />
      </div>
    </>
  )
}

function FooterNav() {
  return (
    <nav className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm font-medium text-slate-600">
      <a
        href="#top"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Home
      </a>
      <a
        href="#how-it-works"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        How it works
      </a>
      <a
        href="#features"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Features
      </a>
      <a
        href="#agents"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Agents
      </a>
      <a
        href="#pricing"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Pricing
      </a>
      <a
        href="#coverage"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Coverage
      </a>
    </nav>
  )
}

function TrustRow() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm text-slate-500">
      <span className="py-2">© 2026 Dial.md</span>
      <Link
        href="/privacy"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Privacy
      </Link>
      <Link
        href="/terms"
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        Terms
      </Link>
      <a
        href={`mailto:${SUPPORT_EMAIL}`}
        className="hover:text-ink inline-block px-1 py-2 transition"
      >
        {SUPPORT_EMAIL}
      </a>
    </div>
  )
}

function Hills() {
  return (
    <div className="mask-top-soft relative h-96 overflow-hidden sm:h-[30rem]">
      <Image
        src="/landing/footer.webp"
        alt=""
        fill
        loading="lazy"
        sizes="100vw"
        className="object-cover object-[center_65%]"
      />
    </div>
  )
}

export default function CtaFooter() {
  return (
    <footer className="relative overflow-hidden bg-gradient-to-b from-white via-[#EAF3FC] to-[#DDEEFA]">
      <div className="relative z-10 mx-auto max-w-[1200px] px-6 pt-20">
        <div
          id="start"
          className="reveal-group flex scroll-mt-24 flex-col items-center text-center"
        >
          <Cta />
          <FooterNav />
          <TrustRow />
        </div>
      </div>
      <Hills />
    </footer>
  )
}
