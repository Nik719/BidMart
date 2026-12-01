import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

const en = {
  nav: { home: 'Home', browse: 'Browse', sell: 'Sell', chats: 'Chats', account: 'Account' },
  common: {
    search: 'Search phones, laptops, coolers…',
    verifiedSeller: 'Verified seller',
    freeProtection: 'Free protection',
    billAvailable: 'Bill available',
    boosted: 'Boosted',
    sold: 'Sold',
    reserved: 'Reserved',
    quickDeal: 'Quick deal',
    buyNow: 'Buy now',
    makeOffer: 'Make an offer',
    checkout: 'Buy now',
    chat: 'Ask the seller',
    moneyBack: 'Money back if it’s not as described',
    login: 'Log in',
  },
  home: {
    title: 'Buy and sell pre-owned, checked and delivered',
    subtitle: 'Sellers pay nothing. Every order is quality-checked, delivered to your door and covered by a 3-day guarantee.',
    sellCta: 'Sell for free',
    browseCta: 'Start browsing',
    categories: 'Categories',
    fresh: 'Fresh in your area',
    how: 'How BidMart works',
  },
}

const hi: typeof en = {
  nav: { home: 'होम', browse: 'खोजें', sell: 'बेचें', chats: 'चैट', account: 'खाता' },
  common: {
    search: 'फ़ोन, लैपटॉप, कूलर खोजें…',
    verifiedSeller: 'सत्यापित विक्रेता',
    freeProtection: 'फ्री सुरक्षा',
    billAvailable: 'बिल उपलब्ध',
    boosted: 'बूस्टेड',
    sold: 'बिक गया',
    reserved: 'रिज़र्व',
    quickDeal: 'क्विक डील',
    buyNow: 'अभी खरीदें',
    makeOffer: 'ऑफ़र दें',
    checkout: 'अभी खरीदें',
    chat: 'विक्रेता से पूछें',
    moneyBack: 'जैसा बताया वैसा नहीं, तो पैसे वापस',
    login: 'लॉग इन',
  },
  home: {
    title: 'पुराना सामान खरीदें-बेचें: जाँचा हुआ, घर तक डिलीवरी',
    subtitle: 'बेचने वाले से कोई शुल्क नहीं। हर ऑर्डर की जाँच, घर तक डिलीवरी और 3 दिन की गारंटी।',
    sellCta: 'मुफ़्त में बेचें',
    browseCta: 'खोजना शुरू करें',
    categories: 'श्रेणियाँ',
    fresh: 'आपके इलाके में नया',
    how: 'BidMart कैसे काम करता है',
  },
}

let lng = 'en'
try {
  lng = localStorage.getItem('bidmart.lang') ?? 'en'
} catch {
  /* ignore */
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export function setLanguage(next: 'en' | 'hi') {
  void i18n.changeLanguage(next)
  document.documentElement.lang = next
  try {
    localStorage.setItem('bidmart.lang', next)
  } catch {
    /* ignore */
  }
}

export default i18n
