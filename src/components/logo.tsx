import { cn } from "@/lib/utils"

/** GitBoard mark: a "G" whose bar ends in a board tile. Same artwork as public/favicon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={cn("size-10 shrink-0", className)}>
      <rect width="512" height="512" rx="115" fill="#18181b" />
      <path d="M366 170A136 136 0 1 0 392 266H272" fill="none" stroke="#338ced" strokeWidth="56" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="232" y="226" width="80" height="80" rx="20" fill="#84b9f3" />
    </svg>
  )
}
