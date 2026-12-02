import { CreditCard, Landmark, Smartphone } from 'lucide-react'

/** Payment methods offered at checkout. The id is what the API passes to the payment gateway. */
export const PAY_METHODS = [
  { id: 'upi', label: 'UPI', sub: 'Any UPI app', icon: Smartphone },
  { id: 'rupay_credit_upi', label: 'RuPay credit card on UPI', sub: 'Pay with your credit card through UPI', icon: CreditCard },
  { id: 'card', label: 'Debit / credit card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { id: 'netbanking', label: 'Net banking', sub: 'All major banks', icon: Landmark },
]

export const payMethodLabel = (id: string) => PAY_METHODS.find((m) => m.id === id)?.label ?? id
