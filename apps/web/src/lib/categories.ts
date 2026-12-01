import { Armchair, Bike, BookOpen, Camera, Gamepad2, Laptop, Package, Refrigerator, Smartphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Category, Condition } from '../types'

export const CATEGORIES: { id: Category; label: string; icon: LucideIcon; tint: string; fields: string[] }[] = [
  { id: 'phones', label: 'Phones', icon: Smartphone, tint: 'from-sky-100 to-sky-200 text-sky-700', fields: ['Brand', 'Model', 'Storage', 'RAM', 'Battery health', 'Warranty'] },
  { id: 'laptops', label: 'Laptops', icon: Laptop, tint: 'from-indigo-100 to-indigo-200 text-indigo-700', fields: ['Brand', 'Model', 'Processor', 'RAM', 'Storage', 'Age'] },
  { id: 'gaming', label: 'Gaming', icon: Gamepad2, tint: 'from-violet-100 to-violet-200 text-violet-700', fields: ['Brand', 'Model', 'Controllers', 'Age'] },
  { id: 'cameras', label: 'Cameras', icon: Camera, tint: 'from-orange-100 to-orange-200 text-orange-700', fields: ['Brand', 'Model', 'Shutter count', 'Age'] },
  { id: 'appliances', label: 'Home appliances', icon: Refrigerator, tint: 'from-teal-100 to-teal-200 text-teal-700', fields: ['Brand', 'Capacity', 'Age', 'Power'] },
  { id: 'furniture', label: 'Furniture', icon: Armchair, tint: 'from-amber-100 to-amber-200 text-amber-700', fields: ['Material', 'Size', 'Age'] },
  { id: 'cycles', label: 'Cycles', icon: Bike, tint: 'from-lime-100 to-lime-200 text-lime-700', fields: ['Brand', 'Size', 'Gears', 'Age'] },
  { id: 'books', label: 'Books', icon: BookOpen, tint: 'from-rose-100 to-rose-200 text-rose-700', fields: ['Exam', 'Books', 'Edition'] },
  { id: 'other', label: 'Other', icon: Package, tint: 'from-stone-100 to-stone-200 text-stone-600', fields: ['Brand', 'Age'] },
]

export function categoryMeta(id: Category) {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]
}

export const CONDITIONS: Record<Condition, string> = {
  like_new: 'Like new',
  good: 'Good',
  fair: 'Fair',
}
