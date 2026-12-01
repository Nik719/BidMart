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
    liveIn: 'Now live in {{count}} cities · 0% seller commission',
  },
  city: {
    pick: 'Choose your city',
    pickText: 'You see items, sellers and NGOs in this city. Delivery is within the city.',
    search: 'Search your city',
    change: 'Change city',
    none: 'No city matches. More cities are coming soon.',
    failed: 'Couldn’t load cities. Check your connection.',
    in: 'in {{city}}',
    all: 'All of {{city}}',
  },
  state: {
    loading: 'Loading…',
    retry: 'Try again',
    error: 'Something went wrong',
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
    liveIn: 'अब {{count}} शहरों में · बेचने वाले से 0% कमीशन',
  },
  city: {
    pick: 'अपना शहर चुनें',
    pickText: 'आपको इसी शहर का सामान, विक्रेता और NGO दिखेंगे। डिलीवरी शहर के अंदर होती है।',
    search: 'अपना शहर खोजें',
    change: 'शहर बदलें',
    none: 'कोई शहर नहीं मिला। और शहर जल्द आ रहे हैं।',
    failed: 'शहर लोड नहीं हो सके। इंटरनेट जाँचें।',
    in: '{{city}} में',
    all: 'पूरा {{city}}',
  },
  state: {
    loading: 'लोड हो रहा है…',
    retry: 'फिर से कोशिश करें',
    error: 'कुछ गड़बड़ हो गई',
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
