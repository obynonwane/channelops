import { MegaNav } from '../components/MegaNav';
import { PublicFooter } from '../components/PublicLayout';
import ClosingBand from '../components/landing/ClosingBand';
import Faq from '../components/landing/Faq';
import Hero from '../components/landing/Hero';
import HowItWorks from '../components/landing/HowItWorks';
import Platforms from '../components/landing/Platforms';
import PricingPointer from '../components/landing/PricingPointer';
import ProductView from '../components/landing/ProductView';
import '../components/landing/landing.css';

export default function Home() {
  return (
    <div className="lp" style={{ minHeight: '100vh' }}>
      <MegaNav />
      <main style={{ paddingTop: 60 }}>
        <Hero />
        <HowItWorks />
        <ProductView />
        <Platforms />
        <PricingPointer />
        <Faq />
        <ClosingBand />
      </main>
      <PublicFooter />
    </div>
  );
}
