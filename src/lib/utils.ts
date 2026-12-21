import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }
export const inr = (n: number) => '₹' + Number(n || 0).toLocaleString('en-IN')
export const uid = () => Math.random().toString(36).slice(2, 9)
