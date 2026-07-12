import AboutStats from '@/components/landing/about-stats'
import CtaFooter from '@/components/landing/cta-footer'
import Faq from '@/components/landing/faq'
import FeatureShowcase from '@/components/landing/feature-showcase'
import Hero from '@/components/landing/hero'
import HowItWorks from '@/components/landing/how-it-works'
import Integrations from '@/components/landing/integrations'
import Pricing from '@/components/landing/pricing'

export default function Home() {
  return (
    <div className="landing-page font-jakarta text-ink bg-white">
      <Hero />
      <AboutStats />
      <HowItWorks />
      <FeatureShowcase />
      <Pricing />
      <Integrations />
      <Faq />
      <CtaFooter />
    </div>
  )
}
